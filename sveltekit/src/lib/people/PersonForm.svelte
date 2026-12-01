<script lang="ts">
	import { Dialog, SegmentedControl } from '@skeletonlabs/skeleton-svelte';
	import { tick, untrack } from 'svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { changedFields, type SaveOutcome } from '#lib/editor/form.ts';
	import LabeledSwitch from '#lib/editor/LabeledSwitch.svelte';
	import PicturePicker from '#lib/editor/PicturePicker.svelte';
	import type { Person } from '#lib/pb/types.ts';
	import { createPerson, personAvatarUrl, updatePerson } from '#lib/pb/people.ts';
	import type { FileChange } from '#lib/pb/requests.ts';
	import { MONTH_NAMES } from '#lib/birthdays.ts';
	import { clipName } from '#lib/videos.ts';
	import { NEW_VIDEO_NOT_SAVED, videoFieldError } from '#lib/videos/editor.ts';
	import VideoPicker from '#lib/videos/VideoPicker.svelte';
	import {
		birthdayDayChoices,
		DAY_TYPING_MS,
		emptyForm,
		FORM_FIELD_OF,
		fieldsFromForm,
		formFromPerson,
		sameForm,
		typedDay,
		unreadableBirthday,
		validateForm,
		withBirthdayMonth,
		type FormErrors,
		type FormField,
		type PersonFormValues
	} from './form.ts';
	import PersonAvatar from './PersonAvatar.svelte';
	import { displayName, groupOf, PERSON_ERRORS } from './people.ts';

	interface Props {
		/** The person to edit, or null to add someone new. */
		person: Person | null;
		/** Starting values for someone new (e.g. Add teacher). */
		preset?: Partial<PersonFormValues>;
		onSaved: (person: Person, outcome: SaveOutcome) => void;
		onCancel: () => void;
	}

	let { person, preset = {}, onSaved, onCancel }: Props = $props();

	// The form works on its own copy, taken when the dialog opens: a live update to this person
	// from another window never overwrites what is being typed here.
	const original = untrack(() => person);
	/** What the form started with, to tell what the teacher changed. */
	const initial: PersonFormValues = untrack(() =>
		original ? formFromPerson(original) : emptyForm(preset)
	);
	let values: PersonFormValues = $state({ ...initial });
	let errors: FormErrors = $state({});
	let message = $state('');
	/** A save is on its way, or done (the dialog is then closing): the form takes no more input. */
	let saving = $state(false);
	/** The save request is on its way (the button says so; not while the dialog closes). */
	let sending = $state(false);

	const clearError = (field: FormField) => {
		if (errors[field]) errors[field] = undefined;
		if (message && !Object.values(errors).some(Boolean)) message = '';
	};

	// --- Picture -----------------------------------------------------------------------------

	const currentPictureUrl = original?.avatar ? personAvatarUrl(original) : '';
	/** What to send for the picture (see PicturePicker). */
	let picture: FileChange = $state();
	let preparingPicture = $state(false);

	// --- Welcome video -----------------------------------------------------------------------

	// values.video: a video of the Videos list (its id), chosen with the VideoPicker; sent only
	// when it changes. A "New video" typed in the picker and not saved is saved first by Save.
	let picker: ReturnType<typeof VideoPicker> | undefined = $state();
	/** Save is saving the picker's typed "New video" first. */
	let addingVideo = $state(false);

	function setVideo(video: string) {
		values.video = video;
		clearError('video');
	}

	type TextField = 'name' | 'title';
	function setText(field: TextField, text: string) {
		values[field] = text;
		clearError(field);
	}

	// --- Where they show up ------------------------------------------------------------------

	const shownAs = $derived(
		displayName({
			name: values.name.trim() || '(name)',
			title: values.role === 'teacher' ? values.title.trim() : ''
		})
	);
	const showsUp = $derived(
		{
			teachers: 'on the teacher attendance page',
			students: 'on the student attendance page',
			guests: 'only on the guest screen (after the teachers)',
			inactive: ''
		}[groupOf(values)]
	);

	// --- Birthday ----------------------------------------------------------------------------

	/** The Day select's choices: up to 29 in February, none until a month is chosen. */
	const birthdayDays = $derived(birthdayDayChoices(values.birthdayMonth));
	/** A saved birthday that isn't a real day (from the dashboard): kept unless one is chosen. */
	const oddSavedBirthday = unreadableBirthday(original);
	const birthdayWho = $derived(values.name.trim() ? shownAs : 'this person');

	function setBirthdayMonth(month: string) {
		const next = withBirthdayMonth(values, month);
		values.birthdayMonth = next.birthdayMonth;
		values.birthdayDay = next.birthdayDay;
		clearError('birthday');
	}

	/** The digits typed into the Day select so far, and when the last one was (see typedDay). */
	let dayTyped = '';
	let dayTypedAt = -Infinity;
	/** Typing "22" into the Day gives the 22nd (the select's own search would give the 20th). */
	function typeDay(event: KeyboardEvent) {
		if (!/^[0-9]$/.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
		event.preventDefault();
		const soon = event.timeStamp - dayTypedAt < DAY_TYPING_MS;
		const next = typedDay(soon ? dayTyped : '', event.key, birthdayDays);
		dayTyped = next.typed;
		dayTypedAt = event.timeStamp;
		if (next.day === undefined) return;
		values.birthdayDay = String(next.day);
		clearError('birthday');
	}

	// --- Save --------------------------------------------------------------------------------

	const title = original ? `Edit ${displayName(original)}` : 'Add a person';
	const idPrefix = $props.id();
	const id = (field: string) => `${idPrefix}-${field}`;

	async function focusFirstError() {
		await tick();
		const field = document.querySelector<HTMLElement>(`[data-person-form] [aria-invalid="true"]`);
		if (field) field.focus();
		else if (errors.video) picker?.showProblem();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || preparingPicture || addingVideo) return;
		const problems = validateForm(values);
		errors = { ...problems, avatar: errors.avatar };
		if (Object.values(problems).some(Boolean)) {
			message = 'Please fix the highlighted fields.';
			focusFirstError();
			return;
		}
		// A new video pasted in the picker and not saved yet: saved first, and used (Save must
		// never quietly drop it).
		if (picker?.hasUnsavedNew()) {
			addingVideo = true;
			message = '';
			const added = await picker.saveNew();
			addingVideo = false;
			if (!added) {
				message = NEW_VIDEO_NOT_SAVED;
				return;
			}
		}

		const fields = fieldsFromForm(values);
		const avatar = picture;
		const changes = original ? changedFields(fieldsFromForm(initial), fields) : fields;
		// Once saved, the form stays locked while the dialog closes: a second Enter in that moment
		// must not save (or add the person) again.
		saving = true;
		message = '';
		if (original && Object.keys(changes).length === 0 && avatar === undefined) {
			// Nothing to send: no request, no realtime update for every open presenter.
			onSaved(original, 'unchanged');
			return;
		}
		sending = true;
		try {
			const saved = original
				? await updatePerson(original.id, changes, avatar)
				: await createPerson(fields, picture);
			sending = false;
			onSaved(saved, original ? 'saved' : 'created');
		} catch (error) {
			sending = false;
			saving = false;
			const problem = describeError(
				error,
				original ? `save ${displayName(original)}` : `add ${values.name.trim()}`,
				{ ...PERSON_ERRORS, fieldOf: FORM_FIELD_OF }
			);
			errors = { ...problem.fields, video: videoFieldError(error, 'video', problem.fields.video) };
			message = problem.message;
			if (Object.keys(problem.fields).length > 0) focusFirstError();
		}
	}

	/**
	 * For Escape: the dialog stays open while saving, and asks before changes are thrown away. An
	 * open video lookup (or "New video") is closed first.
	 */
	export function canClose(): boolean {
		if (saving || addingVideo) return false;
		if (picker && !picker.canClose()) return false;
		if (picture === undefined && !preparingPicture && sameForm(values, initial)) return true;
		return confirm('Discard your changes?');
	}

	const roleItems = [
		{ value: 'student', label: 'Student' },
		{ value: 'teacher', label: 'Teacher' }
	];
	const pronounItems = [
		{ value: 'he', label: 'He' },
		{ value: 'she', label: 'She' },
		{ value: 'none', label: 'Not set' }
	];
	const segmentItemClass = 'px-4 py-2';
	const inputClass = 'input placeholder:text-surface-400-600 px-3 py-2 text-base';
</script>

{#snippet fieldError(field: FormField)}
	{#if errors[field]}
		<p id={id(`${field}-error`)} class="text-error-700-300 text-sm font-semibold">
			{errors[field]}
		</p>
	{/if}
{/snippet}

<form class="flex min-h-0 flex-1 flex-col" novalidate onsubmit={save} data-person-form>
	<header class="border-surface-200-800 shrink-0 border-b px-6 py-3">
		<Dialog.Title class="h4 truncate">{title}</Dialog.Title>
	</header>

	<div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-3">
		<div class="flex flex-col gap-5 md:flex-row">
			<PicturePicker
				field="avatar"
				currentUrl={currentPictureUrl}
				bind:change={picture}
				bind:preparing={preparingPicture}
				disabled={saving}
				error={errors.avatar}
				onError={(text) => {
					if (text) errors.avatar = text;
					else clearError('avatar');
				}}
				class="md:w-52"
			>
				{#snippet preview(url)}
					<PersonAvatar src={url} alt="" class="size-32" />
				{/snippet}
			</PicturePicker>

			<div class="min-w-0 flex-1 space-y-4">
				<div class="flex gap-3">
					{#if values.role === 'teacher'}
						<label class="label w-28 shrink-0" for={id('title')}>
							<span class="label-text">Title</span>
							<input
								id={id('title')}
								class={inputClass}
								autocomplete="off"
								placeholder="Mr."
								value={values.title}
								oninput={(event) => setText('title', event.currentTarget.value)}
								aria-invalid={!!errors.title}
								aria-describedby={errors.title ? id('title-error') : undefined}
							/>
						</label>
					{/if}
					<label class="label min-w-0 flex-1" for={id('name')}>
						<span class="label-text">Name <span class="text-error-600-400">*</span></span>
						<input
							id={id('name')}
							data-initial-focus
							class={inputClass}
							autocomplete="off"
							aria-required="true"
							value={values.name}
							oninput={(event) => setText('name', event.currentTarget.value)}
							aria-invalid={!!errors.name}
							aria-describedby="{id('shown-as')}{errors.name ? ` ${id('name-error')}` : ''}"
						/>
					</label>
				</div>
				{@render fieldError('title')}
				{@render fieldError('name')}

				<div class="grid gap-4 sm:grid-cols-2">
					<SegmentedControl
						name="role"
						orientation="horizontal"
						value={values.role}
						onValueChange={(details) => {
							if (details.value === 'student' || details.value === 'teacher') {
								values.role = details.value;
								clearError('role');
							}
						}}
						class="gap-1"
					>
						<SegmentedControl.Label>Role</SegmentedControl.Label>
						<SegmentedControl.Control class="p-1">
							<SegmentedControl.Indicator class="preset-filled-primary-500" />
							{#each roleItems as item (item.value)}
								<SegmentedControl.Item value={item.value} class={segmentItemClass}>
									<SegmentedControl.ItemText>{item.label}</SegmentedControl.ItemText>
									<SegmentedControl.ItemHiddenInput />
								</SegmentedControl.Item>
							{/each}
						</SegmentedControl.Control>
					</SegmentedControl>
					<SegmentedControl
						name="pronoun"
						orientation="horizontal"
						value={values.pronoun || 'none'}
						onValueChange={(details) => {
							values.pronoun =
								details.value === 'he' || details.value === 'she' ? details.value : '';
						}}
						class="gap-1"
					>
						<SegmentedControl.Label>Pronoun</SegmentedControl.Label>
						<SegmentedControl.Control class="p-1">
							<SegmentedControl.Indicator class="preset-filled-primary-500" />
							{#each pronounItems as item (item.value)}
								<SegmentedControl.Item value={item.value} class={segmentItemClass}>
									<SegmentedControl.ItemText>{item.label}</SegmentedControl.ItemText>
									<SegmentedControl.ItemHiddenInput />
								</SegmentedControl.Item>
							{/each}
						</SegmentedControl.Control>
					</SegmentedControl>
				</div>
				{@render fieldError('role')}
				{@render fieldError('pronoun')}

				<fieldset class="space-y-1" data-birthday>
					<legend class="label-text">Birthday</legend>
					<div class="flex flex-wrap items-end gap-3">
						<label class="label w-44" for={id('birthday-month')}>
							<span class="text-sm opacity-80">Month</span>
							<select
								id={id('birthday-month')}
								class="select px-3 py-2 text-base"
								value={values.birthdayMonth}
								onchange={(event) => setBirthdayMonth(event.currentTarget.value)}
								aria-invalid={!!errors.birthday && !values.birthdayMonth}
								aria-describedby="{id('birthday-hint')}{errors.birthday
									? ` ${id('birthday-error')}`
									: ''}"
							>
								<option value="">—</option>
								{#each MONTH_NAMES as month, index (month)}
									<option value={String(index + 1)}>{month}</option>
								{/each}
							</select>
						</label>
						<label class="label w-24" for={id('birthday-day')}>
							<span class="text-sm opacity-80">Day</span>
							<select
								id={id('birthday-day')}
								class="select px-3 py-2 text-base"
								value={values.birthdayDay}
								disabled={!values.birthdayMonth}
								onkeydown={typeDay}
								onchange={(event) => {
									values.birthdayDay = event.currentTarget.value;
									clearError('birthday');
								}}
								aria-invalid={!!errors.birthday && !!values.birthdayMonth}
								aria-describedby="{id('birthday-hint')}{errors.birthday
									? ` ${id('birthday-error')}`
									: ''}"
							>
								<option value="">—</option>
								{#each birthdayDays as day (day)}
									<option value={String(day)}>{day}</option>
								{/each}
							</select>
						</label>
					</div>
					<p id={id('birthday-hint')} class="text-sm opacity-80">
						{#if oddSavedBirthday && !values.birthdayMonth}
							The saved birthday <code class="font-mono">{oddSavedBirthday}</code> isn't a real day, so
							the calendar doesn't show it. It is kept as it is unless you choose a month and day.
						{:else}
							Shown on the calendar every year while {birthdayWho} is active. No year needed.{values.birthdayMonth ===
								'2' && values.birthdayDay === '29'
								? ' In years without Feb 29, it is on Feb 28.'
								: ''}
						{/if}
					</p>
					{@render fieldError('birthday')}
				</fieldset>

				<div class="grid gap-x-4 gap-y-2 sm:grid-cols-2">
					<div>
						<LabeledSwitch
							label="Active"
							checked={values.active}
							describedBy={id('active-help')}
							onCheckedChange={(checked) => (values.active = checked)}
							class="-ml-2"
						/>
						<p id={id('active-help')} class="text-sm opacity-80">
							Off hides them from every slide; their attendance history is kept.
						</p>
					</div>
					<div>
						<LabeledSwitch
							label="Guest"
							checked={values.is_guest}
							describedBy={id('guest-help')}
							onCheckedChange={(checked) => (values.is_guest = checked)}
							class="-ml-2"
						/>
						<p id={id('guest-help')} class="text-sm opacity-80">
							Regular visitors: only on the guest screen, not on the attendance pages.
						</p>
					</div>
				</div>
				<p id={id('shown-as')} class="preset-tonal rounded-base px-3 py-2 text-sm">
					{#if values.active}
						Shown as <strong class="font-semibold">{shownAs}</strong>
						{showsUp}.
					{:else}
						<strong class="font-semibold">{shownAs}</strong> is inactive: hidden from the slides, history
						kept.
					{/if}
				</p>
			</div>
		</div>

		<fieldset
			class="border-surface-200-800 rounded-container space-y-2 border px-4 pt-2 pb-3"
			data-welcome-video
		>
			<legend class="label-text px-1">Welcome video</legend>
			<p class="text-sm opacity-80">
				Plays on {birthdayWho}'s page at attendance. Pick one from the Videos list, or add a new
				one.
			</p>
			<VideoPicker
				bind:this={picker}
				value={values.video}
				onChange={setVideo}
				label="Welcome video"
				noneText="No welcome video: their picture shows instead."
				suggestName={() => clipName(values.name.trim() ? shownAs : '')}
				error={errors.video}
				disabled={saving}
			/>
		</fieldset>
	</div>

	<footer class="border-surface-200-800 shrink-0 space-y-3 border-t px-6 py-3">
		{#if message}
			<p class="card preset-tonal-error px-3 py-2 text-sm font-semibold" role="alert">
				{message}
			</p>
		{/if}
		<div class="flex flex-wrap justify-end gap-3">
			<!-- Not while saving: the dialog would close with the save still on its way. -->
			<button
				type="button"
				class="btn preset-tonal px-5 py-2"
				disabled={saving || addingVideo}
				onclick={onCancel}
			>
				Cancel
			</button>
			<button
				type="submit"
				class="btn preset-filled-primary-500 px-5 py-2"
				disabled={saving || preparingPicture || addingVideo}
			>
				{#if sending || addingVideo}
					Saving…
				{:else}
					{original ? 'Save changes' : 'Add person'}
				{/if}
			</button>
		</div>
	</footer>
</form>
