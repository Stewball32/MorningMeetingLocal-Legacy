<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { SegmentedControl } from '@skeletonlabs/skeleton-svelte';
	import Save from '@lucide/svelte/icons/save';
	import Undo from '@lucide/svelte/icons/undo-2';
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import EditorHeader from '#lib/editor/EditorHeader.svelte';
	import { describeError, validationCodes } from '#lib/editor/errors.ts';
	import { changedFields, hasErrors } from '#lib/editor/form.ts';
	import { LiveList } from '#lib/editor/live-list.svelte.ts';
	import LoadErrorCard from '#lib/editor/LoadErrorCard.svelte';
	import LoadingCard from '#lib/editor/LoadingCard.svelte';
	import OfflineNotice from '#lib/editor/OfflineNotice.svelte';
	import {
		listSettings,
		saveSettings,
		SETTINGS,
		SETTINGS_WATCH,
		soundFileUrl,
		type SoundFiles
	} from '#lib/pb/settings.ts';
	import type { SettingsRecord } from '#lib/pb/types.ts';
	import type { SoundName, WeekStart } from '#lib/settings/app-settings.svelte.ts';
	import {
		copyForm,
		fieldsFromForm,
		fileChanges,
		formFromRecord,
		mergeSaved,
		partName,
		REFUSED_SOUND,
		sameForm,
		SETTINGS_FIELD_OF,
		SETTINGS_KEY,
		soundField,
		soundFileProblem,
		SOUNDS,
		validateSettings,
		weekdayOrder,
		type SettingsErrors,
		type SettingsForm,
		type SoundChoice
	} from '#lib/settings/settings.ts';
	import SoundRow from '#lib/settings/SoundRow.svelte';
	import { playFile, soundMap, stopSound } from '#lib/sounds.ts';
	import { WELCOME_SONG_NAME } from '#lib/videos.ts';
	import { NEW_VIDEO_NOT_SAVED, videoFieldError } from '#lib/videos/editor.ts';
	import VideoPicker from '#lib/videos/VideoPicker.svelte';

	// --- Loading and live updates ------------------------------------------------------------

	const list = new LiveList<SettingsRecord>({
		collection: SETTINGS,
		load: listSettings,
		doing: 'load the settings',
		// with the welcome song's video, live too
		watch: SETTINGS_WATCH,
		keep: (record) => record.key === SETTINGS_KEY
	});
	/** The saved record; null when there is none (the slides then use the defaults). */
	const record = $derived(list.items[0] ?? null);

	onMount(() => list.start());

	/** What is saved, as a form. */
	let saved = $state<SettingsForm | null>(null);
	/** What the page shows (with the changes not saved yet). */
	let values = $state<SettingsForm | null>(null);
	let errors: SettingsErrors = $state({});
	/** A save is on its way: the page takes no input. */
	let saving = $state(false);
	/** The line in the save bar: what just happened. */
	let message = $state<{ text: string; tone: 'success' | 'error' | 'info' } | null>(null);
	let messageTimer: ReturnType<typeof setTimeout> | undefined;
	/** How long a message stays (errors stay until something else happens). */
	const MESSAGE_MS = { success: 8000, info: 15000 };
	function tell(text: string, tone: 'success' | 'error' | 'info') {
		clearTimeout(messageTimer);
		message = { text, tone };
		if (tone !== 'error') messageTimer = setTimeout(() => (message = null), MESSAGE_MS[tone]);
	}

	const dirty = $derived(!!values && !!saved && !sameForm(values, saved));
	/** The welcome song's VideoPicker. */
	let picker: ReturnType<typeof VideoPicker> | undefined = $state();
	/** Save is adding the picker's typed "New video" first. */
	let addingVideo = $state(false);
	/** A "New video" typed in the welcome song's picker and not saved yet (Save adds it first). */
	const newVideo = $derived(!!picker?.hasUnsavedNew());
	/** Something here isn't saved: Save and Discard work, and leaving the page asks first. */
	const unsaved = $derived(dirty || newVideo);

	// The saved record, whenever it changes (loaded, saved here, or changed in another window).
	$effect(() => {
		if (list.status !== 'ready') return;
		const remote = formFromRecord(record);
		const missing = !record;
		untrack(() => receive(remote, missing));
	});

	function receive(remote: SettingsForm, missing: boolean) {
		if (!saved || !values) {
			saved = remote;
			values = copyForm(remote);
			return;
		}
		if (sameForm(remote, saved)) return;
		const merged = mergeSaved(saved, values, remote);
		saved = remote;
		values = merged.values;
		// During a save, the change is this page's own: the save says how it went.
		if (saving) return;
		if (missing) {
			tell(
				'The saved settings were deleted (in the PocketBase dashboard), so the slides use the defaults now. Press Save to keep what is shown here.',
				'info'
			);
		} else if (merged.kept.length > 0) {
			tell(
				`Another window changed ${merged.kept.map(partName).join(', ')} too. Your changes here are kept: Save uses them, Discard shows the other window's.`,
				'info'
			);
		} else if (merged.updated.length > 0) {
			tell(`Updated from another window: ${merged.updated.map(partName).join(', ')}.`, 'info');
		}
	}

	// --- The welcome song --------------------------------------------------------------------

	// The welcome song is a video of the Videos list (values.welcomeVideo, '' for the original
	// song), chosen with the VideoPicker.
	function setWelcomeVideo(video: string) {
		if (!values) return;
		values.welcomeVideo = video;
		clearErrors('welcomeVideo');
	}

	function clearErrors(...fields: (keyof SettingsErrors)[]) {
		if (fields.some((field) => errors[field])) {
			const next = { ...errors };
			for (const field of fields) delete next[field];
			errors = next;
		}
		if (message?.tone === 'error' && !hasErrors(errors)) message = null;
	}

	// --- The week ----------------------------------------------------------------------------

	const WEEK_CHOICES: { value: WeekStart; label: string }[] = [
		{ value: 'sunday', label: 'Sunday' },
		{ value: 'monday', label: 'Monday' }
	];

	// --- The sounds --------------------------------------------------------------------------

	/** Files chosen here and not saved yet, with an address to play them from. */
	let uploads: Partial<Record<SoundName, { file: File; url: string; duration: number | null }>> =
		$state.raw({});
	let uploadCount = 0;

	function forgetUploads() {
		for (const upload of Object.values(uploads)) if (upload) URL.revokeObjectURL(upload.url);
		uploads = {};
	}

	/** How long a sound is, or null when the browser can't tell; throws when it can't play it. */
	function soundLength(url: string): Promise<number | null> {
		return new Promise((resolve, reject) => {
			const audio = new Audio();
			const timer = setTimeout(() => done(() => resolve(null)), 5000);
			const done = (settle: () => void) => {
				clearTimeout(timer);
				audio.removeAttribute('src');
				settle();
			};
			audio.preload = 'metadata';
			audio.addEventListener('loadedmetadata', () =>
				done(() => resolve(Number.isFinite(audio.duration) ? audio.duration : null))
			);
			audio.addEventListener('error', () => done(() => reject(new Error('unplayable'))));
			audio.src = url;
		});
	}

	async function chooseFile(name: SoundName, file: File) {
		if (!values || saving) return;
		const field = soundField(name);
		const problem = soundFileProblem(file);
		if (problem) {
			errors = { ...errors, [field]: problem };
			return;
		}
		const url = URL.createObjectURL(file);
		const choice = ++uploadCount;
		let duration: number | null;
		try {
			duration = await soundLength(url);
		} catch {
			URL.revokeObjectURL(url);
			errors = {
				...errors,
				[field]: "This browser can't play that file. Please choose an MP3, WAV, OGG or M4A file."
			};
			return;
		}
		// another file chosen meanwhile, or a save started: this one doesn't count
		if (!values || saving || choice !== uploadCount) {
			URL.revokeObjectURL(url);
			return;
		}
		const old = uploads[name];
		if (old) URL.revokeObjectURL(old.url);
		uploads = { ...uploads, [name]: { file, url, duration } };
		values.sounds[name] = { ...values.sounds[name], choice: 'file', upload: String(choice) };
		clearErrors(field);
	}

	/** Forgets the file chosen here for a sound (it isn't sent when saving). */
	function dropUpload(name: SoundName) {
		const upload = uploads[name];
		if (upload) URL.revokeObjectURL(upload.url);
		const { [name]: _dropped, ...rest } = uploads;
		void _dropped;
		uploads = rest;
		if (values) values.sounds[name] = { ...values.sounds[name], upload: '' };
	}

	function setChoice(name: SoundName, choice: SoundChoice) {
		if (!values) return;
		values.sounds[name] = { ...values.sounds[name], choice };
		// back to the built-in sound: the file chosen here is dropped
		if (choice === 'default' && uploads[name]) dropUpload(name);
		clearErrors(soundField(name));
	}

	/** What ▶ plays for a sound: what the slides would play once saved ('' for nothing). */
	function playSrc(name: SoundName): string {
		const sound = values?.sounds[name];
		if (!sound || sound.choice === 'off') return '';
		if (sound.choice === 'default') return soundMap.get(name) ?? '';
		if (uploads[name]) return uploads[name].url;
		return sound.file && record ? soundFileUrl(record, sound.file) : '';
	}

	const PREVIEW = 'settings-preview';
	function play(name: SoundName) {
		const src = playSrc(name);
		if (src) playFile(PREVIEW, src);
	}

	// --- Save and discard --------------------------------------------------------------------

	/**
	 * The control a shown error is about: the one it describes (aria-describedby), else the first
	 * one in its part of the page (e.g. a sound that is off: its choice).
	 */
	function errorControl(line: HTMLElement): HTMLElement | null {
		const described = line.id
			? document.querySelector<HTMLElement>(`[aria-describedby~="${CSS.escape(line.id)}"]`)
			: null;
		return (
			described ??
			line
				.closest('[data-sound], section')
				?.querySelector<HTMLElement>(
					'[aria-invalid="true"], input[type="radio"]:checked:not(:disabled), button:not(:disabled)'
				) ??
			null
		);
	}

	/** The first error on the page (from the top): its control gets the focus, both in view. */
	async function focusFirstError() {
		await tick();
		// the welcome song comes first: its picker shows its problem (a deleted video, say)
		if (errors.welcomeVideo && picker) {
			picker.showProblem();
			return;
		}
		const line = document.querySelector<HTMLElement>('[data-settings] [data-error]');
		if (!line) return;
		const control = errorControl(line);
		control?.focus({ preventScroll: true });
		// in the middle of the window: the error line is right under its control
		(control ?? line).scrollIntoView({ block: 'center' });
	}

	async function save(event?: SubmitEvent) {
		event?.preventDefault();
		if (!values || !saved || saving || addingVideo) return;
		const problems = validateSettings(values);
		errors = problems;
		if (hasErrors(problems)) {
			tell('Please fix the highlighted settings first.', 'error');
			focusFirstError();
			return;
		}
		// A new video pasted in the picker and not saved yet: added first, and used as the
		// welcome song (Save must never quietly drop it).
		if (picker?.hasUnsavedNew()) {
			addingVideo = true;
			message = null;
			const added = await picker.saveNew();
			addingVideo = false;
			if (!added) {
				tell(NEW_VIDEO_NOT_SAVED, 'error');
				return;
			}
			if (!values || !saved) return;
		}
		const all = fieldsFromForm(values);
		const changes = record ? changedFields(fieldsFromForm(saved), all) : all;
		const files: SoundFiles = {};
		for (const [name, change] of Object.entries(fileChanges(values)) as [
			SoundName,
			'upload' | 'remove'
		][]) {
			const upload = uploads[name];
			if (change === 'remove') files[soundField(name)] = null;
			else if (upload) files[soundField(name)] = upload.file;
		}
		if (record && Object.keys(changes).length === 0 && Object.keys(files).length === 0) {
			values = copyForm(saved);
			forgetUploads();
			tell('Nothing to save: this is what is saved already.', 'success');
			return;
		}
		saving = true;
		message = null;
		try {
			const result = await saveSettings(record, { changes, all, files });
			list.upsert(result);
			saved = formFromRecord(result);
			values = copyForm(saved);
			forgetUploads();
			errors = {};
			tell('Saved. Every open presenter screen uses these settings now.', 'success');
		} catch (error) {
			console.error('Could not save the settings', error);
			const codes = validationCodes(error);
			const fileErrors: SettingsErrors = {};
			for (const { name } of SOUNDS) {
				const code = codes[soundField(name)];
				if (code === 'validation_invalid_mime_type') fileErrors[soundField(name)] = REFUSED_SOUND;
				else if (code === 'validation_file_size_limit')
					fileErrors[soundField(name)] = 'That file is too big: a sound can be at most 5 MB.';
				// the refused file is dropped, so the row doesn't say it will be saved
				if (fileErrors[soundField(name)]) dropUpload(name);
			}
			if (hasErrors(fileErrors)) {
				errors = fileErrors;
				tell("Couldn't save the settings. Please fix the highlighted sounds.", 'error');
				focusFirstError();
			} else {
				const problem = describeError(error, 'save the settings', { fieldOf: SETTINGS_FIELD_OF });
				errors = {
					...problem.fields,
					welcomeVideo: videoFieldError(error, 'welcome_video', problem.fields.welcomeVideo)
				};
				tell(problem.message, 'error');
				if (hasErrors(problem.fields)) focusFirstError();
			}
		} finally {
			saving = false;
		}
	}

	function discard() {
		if (!saved || !unsaved || saving || addingVideo) return;
		if (!confirm('Discard your changes?')) return;
		picker?.close();
		values = copyForm(saved);
		forgetUploads();
		errors = {};
		message = null;
	}

	// Leaving with changes not saved: ask first (the browser asks when the tab is closed or
	// reloaded).
	beforeNavigate((navigation) => {
		if (!unsaved) return;
		if (navigation.type === 'leave') {
			navigation.cancel();
			return;
		}
		if (!confirm('Discard your changes?')) navigation.cancel();
	});

	// --- The save bar and the keyboard -------------------------------------------------------

	// The save bar stays at the bottom of the window: what the keyboard focuses (or an error
	// scrolls to) is kept clear of it, whatever height it has (it wraps on narrow screens).
	let bar: HTMLElement | undefined = $state();
	let barHeight = $state(0);
	$effect(() => {
		const root = document.documentElement;
		root.style.scrollPaddingBottom = barHeight ? `${barHeight + 16}px` : '';
		return () => {
			root.style.scrollPaddingBottom = '';
		};
	});

	/** When Tab was last pressed: the focus it moves is checked against the save bar. */
	let tabbedAt = 0;
	/**
	 * After a Tab: the control that got the focus, moved up if the save bar still covers part of
	 * it. (Firefox doesn't scroll a control that is partly in view, and no browser moves the
	 * preview player for the focus going into it.) Not for a click or tap: that must not move the
	 * control under the pointer.
	 */
	function keepClearOfBar() {
		if (Date.now() - tabbedAt > 500) return;
		requestAnimationFrame(() => {
			const control = document.activeElement;
			if (!(control instanceof HTMLElement) || !bar || bar.contains(control)) return;
			if (!control.closest('[data-settings]')) return;
			// a choice's radio button is hidden: its segment is what shows
			const shown = control.matches('input[type="radio"]')
				? (control.closest('label') ?? control)
				: control;
			const box = shown.getBoundingClientRect();
			const covered = box.bottom - (bar.getBoundingClientRect().top - 8);
			if (covered > 0) window.scrollBy({ top: Math.min(covered, box.top - 8) });
		});
	}

	onDestroy(() => {
		list.stop();
		clearTimeout(messageTimer);
		stopSound(PREVIEW);
		forgetUploads();
	});
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Tab') tabbedAt = Date.now();
	}}
	onblur={keepClearOfBar}
/>

<div class="mx-auto max-w-5xl space-y-4 px-4 pt-10 pb-10">
	<EditorHeader
		title="Settings"
		description="The guests' welcome song, the first day of the week on the calendar, and the sounds the slides play."
		live={list.status === 'ready' ? list.live : null}
	/>

	{#if list.status === 'ready' && list.live === 'offline'}
		<OfflineNotice />
	{/if}

	{#if list.status === 'loading' || (list.status === 'ready' && !values)}
		<LoadingCard text="Loading the settings…" rows={2} />
	{:else if list.status === 'error'}
		<LoadErrorCard
			title="Can't load the settings"
			message={list.loadError}
			retrying={list.retrying}
			onRetry={list.load}
		/>
	{:else if values && saved}
		<form class="space-y-4" novalidate onsubmit={save} onfocusin={keepClearOfBar} data-settings>
			{#if !record}
				<p class="card preset-tonal-warning p-4" role="status" data-no-record>
					Nothing is saved yet, so the slides use these defaults. Saving here keeps them.
				</p>
			{/if}

			<fieldset class="m-0 min-w-0 space-y-4 border-0 p-0" disabled={saving}>
				<section
					class="card bg-surface-50-950 space-y-4 p-6 shadow-lg"
					aria-labelledby="welcome-title"
					data-welcome-song
				>
					<div>
						<h2 id="welcome-title" class="h4">Welcome song for guests</h2>
						<p class="text-sm opacity-80">
							Plays on the Welcome screen, which comes after the guests when someone is checked in.
							It doesn't start by itself: press play on the board.
						</p>
					</div>
					<VideoPicker
						bind:this={picker}
						value={values.welcomeVideo}
						onChange={setWelcomeVideo}
						label="Welcome song"
						noneText="The original song the guests always had."
						removeLabel="Use the original song"
						suggestName={() => WELCOME_SONG_NAME}
						error={errors.welcomeVideo}
						disabled={saving}
					/>
				</section>

				<section
					class="card bg-surface-50-950 space-y-4 p-6 shadow-lg"
					aria-labelledby="week-title"
					data-week
				>
					<div>
						<h2 id="week-title" class="h4">The week starts on</h2>
						<p class="text-sm opacity-80">
							The first day of each week on the calendar: the month page, and the weekdays to pick
							from on "Find the date".
						</p>
					</div>
					<SegmentedControl
						name="week-start"
						orientation="horizontal"
						value={values.weekStart}
						disabled={saving}
						class="max-w-md"
						onValueChange={(details) => {
							if (values && (details.value === 'sunday' || details.value === 'monday')) {
								values.weekStart = details.value;
								clearErrors('weekStart');
							}
						}}
					>
						<SegmentedControl.Label class="sr-only">The week starts on</SegmentedControl.Label>
						<SegmentedControl.Control class="p-1">
							<SegmentedControl.Indicator class="preset-filled-primary-500" />
							{#each WEEK_CHOICES as item (item.value)}
								<SegmentedControl.Item
									value={item.value}
									class="px-6 py-3 text-lg"
									data-week={item.value}
								>
									<SegmentedControl.ItemText>{item.label}</SegmentedControl.ItemText>
									<SegmentedControl.ItemHiddenInput />
								</SegmentedControl.Item>
							{/each}
						</SegmentedControl.Control>
					</SegmentedControl>
					<ol
						class="flex flex-wrap gap-1"
						aria-label="The calendar's weekdays, in order"
						data-week-order
					>
						{#each weekdayOrder(values.weekStart) as day, index (day)}
							<li
								class="rounded-base px-2 py-1 text-sm font-semibold {index === 0
									? 'preset-filled-primary-500'
									: 'preset-tonal'}"
							>
								{day.slice(0, 3)}
							</li>
						{/each}
					</ol>
					{#if errors.weekStart}
						<p class="text-error-700-300 text-sm font-semibold" data-error>{errors.weekStart}</p>
					{/if}
				</section>

				<section class="card bg-surface-50-950 p-6 shadow-lg" aria-labelledby="sounds-title">
					<h2 id="sounds-title" class="h4">Sounds</h2>
					<p class="text-sm opacity-80">
						Press ▶ to hear what the slides will play. Your own file replaces the built-in sound on
						every screen; Off plays nothing.
					</p>
					<ul class="mt-2">
						{#each SOUNDS as sound (sound.name)}
							<SoundRow
								{sound}
								value={values.sounds[sound.name]}
								upload={uploads[sound.name] ?? null}
								playSrc={playSrc(sound.name)}
								error={errors[soundField(sound.name)]}
								disabled={saving}
								onChoice={(choice) => setChoice(sound.name, choice)}
								onFile={(file) => chooseFile(sound.name, file)}
								onPlay={() => play(sound.name)}
							/>
						{/each}
					</ul>
				</section>
			</fieldset>

			<!-- Always in reach: stays at the bottom of the window while the page scrolls. -->
			<div
				class="card bg-surface-50-950 border-surface-200-800 sticky bottom-2 z-10 flex flex-wrap items-center gap-3 border p-3 shadow-xl"
				data-save-bar
				bind:this={bar}
				bind:offsetHeight={barHeight}
			>
				<p
					class="min-w-48 flex-1 text-sm {message?.tone === 'error'
						? 'text-error-700-300 font-semibold'
						: ''}"
					role={message?.tone === 'error' ? 'alert' : 'status'}
					data-message
				>
					{#if message}
						{message.text}
					{:else if saving || addingVideo}
						Saving…
					{:else if newVideo}
						The new video isn't saved yet: Save adds it and makes it the welcome song.
					{:else if dirty}
						You have changes that aren't saved yet.
					{:else}
						Everything is saved. The slides use these settings.
					{/if}
				</p>
				<button
					type="button"
					class="btn preset-tonal px-4 py-2"
					disabled={!unsaved || saving || addingVideo}
					data-discard
					onclick={discard}
				>
					<Undo class="size-5" aria-hidden="true" />
					Discard changes
				</button>
				<button
					type="submit"
					class="btn preset-filled-primary-500 px-5 py-2"
					disabled={saving || addingVideo || (!unsaved && !!record)}
					data-save
				>
					<Save class="size-5" aria-hidden="true" />
					{saving || addingVideo ? 'Saving…' : 'Save'}
				</button>
			</div>
		</form>
	{/if}
</div>
