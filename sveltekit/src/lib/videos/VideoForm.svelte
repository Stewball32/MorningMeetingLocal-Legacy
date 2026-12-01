<!--
	@component
	"New video" and Edit video: 1. paste a YouTube link (times in it, like ?t=90, fill in the start),
	2. give it a name (each video has its own), 3. the start and end, 4. a preview in YouTube's
	player from the start time, 5. save (it adds or changes the row of the Videos list).

	Two looks:
	- `variant="dialog"`: the Videos page's Add / Edit dialog (a <form>, inside an EditorDialog);
	- `variant="inline"`: inside the VideoPicker, which sits in another form (People, Settings,
	  Questions): no <form> of its own, its buttons never submit the outer one, and Enter in its
	  boxes saves the video, not the outer form.

	Like the other editor forms: it edits its own copy, sends only what changed (nothing at all
	when nothing did), can't be saved twice, and canClose() asks before changes are thrown away.
-->
<script lang="ts">
	import { Dialog } from '@skeletonlabs/skeleton-svelte';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import { tick, untrack } from 'svelte';
	import { describeError, validationCodes } from '#lib/editor/errors.ts';
	import { changedFields, hasErrors, sameValues, type SaveOutcome } from '#lib/editor/form.ts';
	import { createVideo, updateVideo } from '#lib/pb/videos.ts';
	import type { VideoRecord } from '#lib/pb/types.ts';
	import {
		describeTimeIssues,
		formatTime,
		parseTypedTime,
		parseYouTube
	} from '#lib/people/youtube.ts';
	import { sameClip, timesState, withTypedTime, withVideoText } from '#lib/settings/settings.ts';
	import {
		youtubeEmbedUrl,
		youtubeWatchUrl,
		type VideoClip
	} from '#lib/slides/attendance/video.ts';
	import {
		MAX_VIDEO_NAME,
		clipFromForm,
		emptyVideoForm,
		validateVideoForm,
		videoFieldsFromForm,
		videoFormFrom,
		videoNamed,
		VIDEO_FIELD_OF,
		type VideoFormErrors,
		type VideoFormField,
		type VideoFormValues
	} from '#lib/videos.ts';
	import { playsFor } from './editor.ts';

	interface Props {
		/** The video to edit, or null to add a new one. */
		video: VideoRecord | null;
		/** Every video (a live list): a name another video has is refused before saving. */
		videos: readonly VideoRecord[];
		/** A new video's starting values, e.g. `{ name: "Bluey's video" }`. */
		preset?: Partial<VideoFormValues>;
		variant?: 'dialog' | 'inline';
		/** The Save button's words for a new video (inline: "Save and use it"). */
		addLabel?: string;
		onSaved: (video: VideoRecord, outcome: SaveOutcome) => void;
		onCancel: () => void;
	}

	let {
		video,
		videos,
		preset = {},
		variant = 'dialog',
		addLabel = 'Add video',
		onSaved,
		onCancel
	}: Props = $props();

	// Its own copy, taken when it opens: a live change to this video from another window never
	// overwrites what is being typed here.
	const original = untrack(() => video);
	const initial: VideoFormValues = untrack(() =>
		original ? videoFormFrom(original) : emptyVideoForm(preset)
	);
	let values: VideoFormValues = $state({ ...initial });
	let errors: VideoFormErrors = $state({});
	let message = $state('');
	/** A save is on its way, or done (the form is then closing): it takes no more input. */
	let saving = $state(false);
	/** The save request is on its way (the button says so). */
	let sending = $state(false);
	/** Where the start and end came from (a pasted link's ?t=, or typed). */
	let times = $state.raw(untrack(() => timesState(initial.video)));

	const inline = untrack(() => variant === 'inline');

	const clearError = (...fields: VideoFormField[]) => {
		for (const field of fields) if (errors[field]) errors[field] = undefined;
		if (message && !hasErrors(errors)) message = '';
	};

	function setLink(text: string) {
		const next = withVideoText(values, text, times);
		const timesChanged = next.values.start !== values.start || next.values.end !== values.end;
		values.video = next.values.video;
		values.start = next.values.start;
		values.end = next.values.end;
		times = next.state;
		clearError('video', ...(timesChanged ? (['start', 'end'] as const) : []));
	}

	function setTime(field: 'start' | 'end', text: string) {
		values[field] = text;
		times = withTypedTime(times, field, values.video);
		clearError('start', 'end');
	}

	function setName(text: string) {
		values.name = text;
		clearError('name');
	}

	// --- What the boxes say ------------------------------------------------------------------

	const parsed = $derived(parseYouTube(values.video));
	/** A saved id that isn't a YouTube video (moved by the migration): kept unless it is changed. */
	const oddSaved = $derived(
		!!original &&
			parsed.kind === 'invalid' &&
			values.video.trim() === (original.youtube_id ?? '').trim()
	);

	const TIMES = [
		{ field: 'start', label: 'Start at', placeholder: '0:00', empty: 'from the start' },
		{ field: 'end', label: 'End at', placeholder: 'm:ss', empty: 'to the end of the video' }
	] as const;

	const linkHint = $derived.by(() => {
		if (parsed.kind !== 'video') return null;
		const boxes = TIMES.filter(({ field }) => parsed[field] !== undefined)
			.map(({ label }) => label.replace(' at', ''))
			.join(' and ');
		const note = {
			'': '',
			link: ', times taken from the link',
			reset: ', times cleared for the new video',
			'reset-link': ', times taken from the link (the old ones were for the other video)',
			unused: `. The link's time isn't used: ${boxes || 'the box'} keeps the time set below (empty it to use the link's).`,
			removed: ', the link has no time now: the time it gave was taken out'
		}[times.note];
		const issues = parsed.issues
			? `. ${describeTimeIssues(parsed.issues)} Type the time below.`
			: '';
		return { id: parsed.id, text: note + issues };
	});

	/** Under a time: how it reads ("201" is 3:21), or what an empty one (or 0:00) means. */
	function timeHint(text: string, empty: string): string {
		const value = text.trim();
		if (!value) return empty;
		const seconds = parseTypedTime(value);
		if (seconds === undefined) return 'minutes:seconds, like 3:21';
		if (seconds === 0) return `0:00: ${empty}`;
		return formatTime(seconds) === value ? 'minutes:seconds' : `that is ${formatTime(seconds)}`;
	}

	const nameLength = $derived(Array.from(values.name.trim()).length);

	// --- The preview -------------------------------------------------------------------------

	const clip = $derived(clipFromForm(values));
	// The player follows the link and the times once typing stops for a moment, rather than
	// reloading on every key.
	const PREVIEW_DELAY_MS = 700;
	let preview: VideoClip | null = $state(untrack(() => clipFromForm(values)));
	$effect(() => {
		const next = clip;
		const timer = setTimeout(() => {
			if (!next || !preview || !sameClip(next, preview)) preview = next;
		}, PREVIEW_DELAY_MS);
		return () => clearTimeout(timer);
	});

	// --- Save --------------------------------------------------------------------------------

	const idPrefix = $props.id();
	const id = (part: string) => `${idPrefix}-${part}`;
	let root: HTMLElement | undefined = $state();

	async function focusFirstError() {
		await tick();
		root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}

	const takenMessage = (name: string) => `There is already a video called “${name}”.`;

	/** The save on its way (a second Save while it is waits for it, rather than saving again). */
	let pending: Promise<boolean> = Promise.resolve(false);

	/** Saves the video; true once it is saved (onSaved has had it), false when it couldn't be. */
	function save(event?: Event): Promise<boolean> {
		event?.preventDefault();
		if (!saving) pending = trySave();
		return pending;
	}

	async function trySave(): Promise<boolean> {
		const problems = validateVideoForm(values, videos, original);
		errors = problems;
		if (hasErrors(problems)) {
			message = 'Please fix the highlighted boxes.';
			focusFirstError();
			return false;
		}
		const fields = videoFieldsFromForm(values);
		const changes = original ? changedFields(videoFieldsFromForm(initial), fields) : fields;
		saving = true;
		message = '';
		if (original && Object.keys(changes).length === 0) {
			onSaved(original, 'unchanged');
			return true;
		}
		const doing = original ? `save ${original.name}` : `add ${fields.name}`;
		sending = true;
		try {
			const saved = original ? await updateVideo(original.id, changes) : await createVideo(fields);
			sending = false;
			onSaved(saved, original ? 'saved' : 'created');
			return true;
		} catch (error) {
			sending = false;
			saving = false;
			if (validationCodes(error).name === 'validation_not_unique') {
				// Another window took the name meanwhile (the live list may have that video already).
				const other = videoNamed(videos, fields.name, original?.id);
				errors = { ...errors, name: takenMessage(other?.name ?? fields.name) };
				message = `Couldn't ${doing}. Please fix the highlighted boxes.`;
				focusFirstError();
				return false;
			}
			const problem = describeError(error, doing, {
				noun: 'video',
				fieldOf: VIDEO_FIELD_OF
			});
			errors = problem.fields;
			message = problem.message;
			if (hasErrors(problem.fields)) focusFirstError();
			return false;
		}
	}

	/**
	 * Saves it as its own Save button does (the VideoPicker's host form saves a typed "New video"
	 * this way): true once it is saved, false when it couldn't be (the form says why).
	 */
	export function submit(): Promise<boolean> {
		return save();
	}

	/** Whether anything was typed (Cancel and Escape then ask first). */
	export function changed(): boolean {
		return !sameValues(values, initial);
	}

	/** For Escape: stays open while saving, and asks before changes are thrown away. */
	export function canClose(): boolean {
		if (saving) return false;
		if (!changed()) return true;
		return confirm(original ? 'Discard your changes?' : 'Discard this new video?');
	}

	/** Enter in a box saves this video (inline: never the form it sits in). */
	function onKeydown(event: KeyboardEvent) {
		if (!inline || event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		save();
	}

	const inputClass = 'input placeholder:text-surface-400-600 px-3 py-2 text-base';
	const describedBy = (field: VideoFormField, hint?: string) =>
		[hint && id(hint), errors[field] && id(`${field}-error`)].filter(Boolean).join(' ') ||
		undefined;
</script>

{#snippet fieldError(field: VideoFormField)}
	{#if errors[field]}
		<p id={id(`${field}-error`)} class="text-error-700-300 text-sm font-semibold" data-error>
			{errors[field]}
		</p>
	{/if}
{/snippet}

{#snippet fields()}
	<div class="space-y-1">
		<label class="label" for={id('video')}>
			<span class="label-text">YouTube link <span class="text-error-600-400">*</span></span>
			<input
				id={id('video')}
				class={inputClass}
				autocomplete="off"
				spellcheck="false"
				placeholder="Paste a YouTube link"
				value={values.video}
				disabled={saving}
				oninput={(event) => setLink(event.currentTarget.value)}
				onkeydown={onKeydown}
				aria-required="true"
				aria-invalid={!!errors.video}
				aria-describedby={describedBy('video', 'video-hint')}
				data-field="video"
				data-initial-focus
			/>
		</label>
		<p id={id('video-hint')} class="text-sm break-words opacity-80">
			{#if linkHint}
				Video <code class="font-mono">{linkHint.id}</code>{linkHint.text}
			{:else if oddSaved}
				The saved video <code class="font-mono break-all">{values.video.trim()}</code> isn't a YouTube
				video, so the slides play nothing for it. It is kept as it is unless you paste a link.
			{:else}
				A link from YouTube's address bar or its Share button (also youtu.be and shorts links), or
				an 11-character video ID.
			{/if}
		</p>
		{@render fieldError('video')}
	</div>

	<div class="space-y-1">
		<label class="label" for={id('name')}>
			<span class="label-text">Name <span class="text-error-600-400">*</span></span>
			<input
				id={id('name')}
				class={inputClass}
				autocomplete="off"
				value={values.name}
				disabled={saving}
				oninput={(event) => setName(event.currentTarget.value)}
				onkeydown={onKeydown}
				aria-required="true"
				aria-invalid={!!errors.name}
				aria-describedby={describedBy('name', 'name-hint')}
				data-field="name"
			/>
		</label>
		<p id={id('name-hint')} class="text-sm opacity-80">
			How the lists show it (People, Settings, Questions, Videos); each video has its own.
			{#if nameLength > MAX_VIDEO_NAME - 20}
				<span class={nameLength > MAX_VIDEO_NAME ? 'text-error-700-300 font-semibold' : ''}>
					{nameLength}/{MAX_VIDEO_NAME}
				</span>
			{/if}
		</p>
		{@render fieldError('name')}
	</div>

	<div class="grid gap-3 sm:grid-cols-2">
		{#each TIMES as time (time.field)}
			<div class="space-y-1">
				<label class="label" for={id(time.field)}>
					<span class="label-text">{time.label}</span>
					<input
						id={id(time.field)}
						class={inputClass}
						inputmode="numeric"
						autocomplete="off"
						placeholder={time.placeholder}
						value={values[time.field]}
						disabled={saving}
						oninput={(event) => setTime(time.field, event.currentTarget.value)}
						onkeydown={onKeydown}
						aria-invalid={!!errors[time.field]}
						aria-describedby={describedBy(time.field, `${time.field}-hint`)}
						data-field={time.field}
					/>
				</label>
				<p id={id(`${time.field}-hint`)} class="text-sm opacity-80">
					{timeHint(values[time.field], time.empty)}
				</p>
				{@render fieldError(time.field)}
			</div>
		{/each}
	</div>

	<div class="space-y-2">
		<p class="label-text">Preview</p>
		<div class="flex flex-col gap-3 sm:flex-row sm:items-start">
			<div class="w-full max-w-sm shrink-0">
				{#if preview}
					<!-- No autoplay, like the slides: it waits for play. -->
					<iframe
						class="rounded-base aspect-video w-full bg-black"
						src={youtubeEmbedUrl(preview)}
						title="Preview of the video"
						allow="encrypted-media; picture-in-picture"
						allowfullscreen
						data-preview
					></iframe>
				{:else}
					<div
						class="rounded-base preset-tonal flex aspect-video w-full items-center justify-center p-4 text-center text-sm"
						data-preview-empty
					>
						The preview shows once the link and the times can be read.
					</div>
				{/if}
			</div>
			{#if clip}
				<div class="min-w-0 flex-1 space-y-2">
					<p class="font-semibold" data-plays>{playsFor(clip.start, clip.end)}</p>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- an external YouTube link -->
					<a
						href={youtubeWatchUrl(clip)}
						target="_blank"
						rel="noopener noreferrer"
						class="btn preset-tonal px-3 py-1.5 text-sm"
					>
						<ExternalLink class="size-4" aria-hidden="true" />
						Open on YouTube
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</div>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet buttons()}
	{#if message}
		<p class="card preset-tonal-error px-3 py-2 text-sm font-semibold" role="alert">{message}</p>
	{/if}
	<div class="flex flex-wrap justify-end gap-3">
		<!-- Not while saving: it would close with the save still on its way. -->
		<button
			type="button"
			class="btn preset-tonal px-5 py-2"
			disabled={saving}
			onclick={() => {
				if (!inline || canClose()) onCancel();
			}}
			data-video-cancel
		>
			Cancel
		</button>
		<button
			type={inline ? 'button' : 'submit'}
			class="btn preset-filled-primary-500 px-5 py-2"
			disabled={saving}
			onclick={inline ? () => save() : undefined}
			data-video-save
		>
			{#if sending}
				Saving…
			{:else}
				{original ? 'Save changes' : addLabel}
			{/if}
		</button>
	</div>
{/snippet}

{#if inline}
	<div
		bind:this={root}
		role="group"
		aria-labelledby={id('title')}
		class="card bg-surface-50-950 border-surface-200-800 space-y-4 border p-4"
		data-video-form="inline"
	>
		<p id={id('title')} class="h5">{original ? `Edit ${original.name}` : 'New video'}</p>
		{@render fields()}
		<div class="space-y-3">{@render buttons()}</div>
	</div>
{:else}
	<form
		bind:this={root}
		class="flex min-h-0 flex-1 flex-col"
		novalidate
		onsubmit={save}
		data-video-form="dialog"
	>
		<header class="border-surface-200-800 shrink-0 border-b px-6 py-3">
			<Dialog.Title class="h4 truncate">
				{original ? `Edit ${original.name}` : 'New video'}
			</Dialog.Title>
		</header>
		<div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-3">
			{@render fields()}
		</div>
		<footer class="border-surface-200-800 shrink-0 space-y-3 border-t px-6 py-3">
			{@render buttons()}
		</footer>
	</form>
{/if}
