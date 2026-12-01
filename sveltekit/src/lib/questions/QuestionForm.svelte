<!--
	@component
	The Add / Edit question form (inside QuestionFormDialog): 1. the question, 2. "Use for random
	picks" (on by default; off for holiday and seasonal questions), 3. "Picture or video?" as three
	big choices. Picture: upload one, or "Choose from Icons", which copies an icon's picture into the
	question. Video: the VideoPicker (a video of the Videos list, or a new one). Neither: nothing.

	Like the other editor forms: it edits its own copy, sends only what changed (nothing at all when
	nothing did), can't be saved twice, and asks before Escape throws changes away. A question shows
	only what is chosen: saving with Neither or Video removes a saved picture, and with Neither or
	Picture takes the video off.
-->
<script lang="ts">
	import { Dialog } from '@skeletonlabs/skeleton-svelte';
	import Ban from '@lucide/svelte/icons/ban';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import ImageIcon from '@lucide/svelte/icons/image';
	import Images from '@lucide/svelte/icons/images';
	import { tick, untrack } from 'svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { changedFields, hasErrors, type SaveOutcome } from '#lib/editor/form.ts';
	import LabeledSwitch from '#lib/editor/LabeledSwitch.svelte';
	import type { LiveList } from '#lib/editor/live-list.svelte.ts';
	import PicturePicker from '#lib/editor/PicturePicker.svelte';
	import {
		createQuestion,
		iconPicture,
		questionPictureUrl,
		updateQuestion
	} from '#lib/pb/questions.ts';
	import type { FileChange } from '#lib/pb/requests.ts';
	import type { IconRecord, QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { MAX_QUESTION_TEXT, type QuestionMedia } from '#lib/questions.ts';
	import { questionVideoName } from '#lib/videos.ts';
	import { NEW_VIDEO_NOT_SAVED, videoFieldError } from '#lib/videos/editor.ts';
	import VideoPicker from '#lib/videos/VideoPicker.svelte';
	import {
		emptyQuestionForm,
		pictureToSend,
		QUESTION_FIELD_OF,
		questionFieldsFromForm,
		questionFormFrom,
		questionTextLength,
		sameQuestionForm,
		textCounter,
		validateQuestionForm,
		type QuestionFormErrors,
		type QuestionFormField,
		type QuestionFormValues
	} from './form.ts';
	import IconLookup from './IconLookup.svelte';

	interface Props {
		/** The question to edit, or null to add a new one. */
		question: QuestionRecord | null;
		/** The page's live Videos list (the VideoPicker uses it). */
		videos?: LiveList<VideoRecord>;
		onSaved: (question: QuestionRecord, outcome: SaveOutcome) => void;
		onCancel: () => void;
	}

	let { question, videos, onSaved, onCancel }: Props = $props();

	// Its own copy, taken when the dialog opens: a live change to this question from another window
	// never overwrites what is being typed here.
	const original = untrack(() => question);
	const initial: QuestionFormValues = untrack(() =>
		original ? questionFormFrom(original) : emptyQuestionForm()
	);
	let values: QuestionFormValues = $state({ ...initial });
	let errors: QuestionFormErrors = $state({});
	let message = $state('');
	/** A save is on its way, or done (the dialog is then closing): the form takes no more input. */
	let saving = $state(false);
	/** The save request is on its way (the button says so). */
	let sending = $state(false);

	const clearError = (...fields: QuestionFormField[]) => {
		for (const field of fields) if (errors[field]) errors[field] = undefined;
		if (message && !hasErrors(errors)) message = '';
	};

	// --- The text ----------------------------------------------------------------------------

	const textLength = $derived(questionTextLength(values.text));

	/** Enter saves (a question is one line); it never adds a line break. */
	function onTextKeydown(event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		event.currentTarget.form?.requestSubmit();
	}

	// --- Picture or video? -------------------------------------------------------------------

	const MEDIA_CHOICES: { value: QuestionMedia; label: string; help: string }[] = [
		{ value: 'picture', label: 'Picture', help: 'Upload one, or copy one from Icons.' },
		{ value: 'video', label: 'Video', help: 'A YouTube clip from the Videos list.' },
		{ value: 'none', label: 'Neither', help: 'Just the question.' }
	];

	function chooseMedia(media: QuestionMedia) {
		values.media = media;
		clearError('media', 'image', 'video');
		iconsOpen = false;
		if (media !== 'none')
			reveal(media === 'picture' ? '[data-picture-part]' : '[data-video-picker]');
	}

	/** Brings what just opened into view (it may open below the fold of the dialog). */
	async function reveal(selector: string) {
		await tick();
		document
			.querySelector<HTMLElement>(`[data-question-form] ${selector}`)
			?.scrollIntoView({ block: 'nearest' });
	}

	/** Opens or closes the icon lookup; it opens with the cursor in its search, as the video lookup. */
	async function toggleIcons() {
		iconsOpen = !iconsOpen;
		if (!iconsOpen) return;
		await tick();
		document
			.querySelector<HTMLElement>('[data-question-form] [data-icon-search]')
			?.focus({ preventScroll: true });
		reveal('[data-icon-lookup]');
	}

	// The picture. PicturePicker stays in the page while another choice is shown, so a picture
	// chosen here isn't lost by looking at Video.
	const currentPictureUrl = original?.image ? questionPictureUrl(original) : '';
	let picture: FileChange = $state();
	let preparingPicture = $state(false);
	let picker: ReturnType<typeof PicturePicker> | undefined = $state();
	const hasPicture = $derived(
		picture instanceof File || (picture === undefined && !!original?.image)
	);

	/** "Choose from Icons": the lookup is open, an icon's picture is being copied. */
	let iconsOpen = $state(false);
	let copying = $state('');
	/** The icon the chosen picture was copied from (its name, for the note). */
	let copied = $state.raw<{ name: string; file: File } | null>(null);
	const copiedFrom = $derived(copied && copied.file === picture ? copied.name : '');

	async function copyIcon(icon: IconRecord) {
		if (copying || saving) return;
		copying = icon.id;
		clearError('image');
		const file = await iconPicture(icon);
		if (!file) {
			copying = '';
			errors.image = `Couldn't copy the picture of ${icon.name} just now. Try again, or upload a picture.`;
			return;
		}
		const before = picture;
		await picker?.choose(file);
		copying = '';
		// (a picture that couldn't be used: PicturePicker says why, and the lookup stays open)
		if (!(picture instanceof File) || picture === before) return;
		copied = { name: icon.name, file: picture };
		iconsOpen = false;
		await tick();
		document.querySelector<HTMLElement>('[data-question-form] [data-from-icons]')?.focus();
	}

	// The video. A "New video" typed in the picker and not saved is saved first by Save.
	let videoPicker: ReturnType<typeof VideoPicker> | undefined = $state();
	/** Save is saving the picker's typed "New video" first. */
	let addingVideo = $state(false);

	// --- Save --------------------------------------------------------------------------------

	const title = original ? 'Edit the question' : 'Add a question';
	const idPrefix = $props.id();
	const id = (field: string) => `${idPrefix}-${field}`;

	async function focusFirstError() {
		await tick();
		const form = document.querySelector('[data-question-form]');
		const field =
			form?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
			(errors.media ? form?.querySelector<HTMLElement>('[data-media] input') : null) ??
			(errors.image ? form?.querySelector<HTMLElement>('[data-picture] button') : null);
		if (field) field.focus();
		// (the video's error in view, and the focus where to fix it: an open lookup or "New video")
		else if (errors.video) videoPicker?.showProblem();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || preparingPicture || copying || addingVideo) return;
		const newVideo = values.media === 'video' && !!videoPicker?.hasUnsavedNew();
		const problems = validateQuestionForm(values, { hasPicture, newVideo });
		errors = problems;
		if (hasErrors(problems)) {
			message = 'Please fix the highlighted parts.';
			focusFirstError();
			return;
		}
		// A new video pasted in the picker and not saved yet: saved first, and used (Save must
		// never quietly drop it).
		if (newVideo && videoPicker) {
			addingVideo = true;
			message = '';
			const added = await videoPicker.saveNew();
			addingVideo = false;
			if (!added) {
				message = NEW_VIDEO_NOT_SAVED;
				return;
			}
		}
		const fields = questionFieldsFromForm(values);
		const image = pictureToSend(values.media, picture, !!original?.image);
		const changes = original ? changedFields(questionFieldsFromForm(initial), fields) : fields;
		saving = true;
		message = '';
		if (original && Object.keys(changes).length === 0 && image === undefined) {
			onSaved(original, 'unchanged');
			return;
		}
		sending = true;
		try {
			const saved = original
				? await updateQuestion(original.id, changes, image)
				: await createQuestion(fields, image);
			sending = false;
			onSaved(saved, original ? 'saved' : 'created');
		} catch (error) {
			sending = false;
			saving = false;
			const problem = describeError(error, original ? 'save the question' : 'add the question', {
				noun: 'question',
				fieldOf: QUESTION_FIELD_OF
			});
			errors = { ...problem.fields, video: videoFieldError(error, 'video', problem.fields.video) };
			message = problem.message;
			if (hasErrors(problem.fields)) focusFirstError();
		}
	}

	/**
	 * For Escape: the dialog stays open while saving; an open lookup (icons, videos, "New video")
	 * closes first; it asks before changes are thrown away.
	 */
	export function canClose(): boolean {
		if (saving || addingVideo) return false;
		if (iconsOpen) {
			iconsOpen = false;
			return false;
		}
		if (videoPicker && !videoPicker.canClose()) return false;
		if (picture === undefined && !preparingPicture && sameQuestionForm(values, initial))
			return true;
		return confirm('Discard your changes?');
	}
</script>

{#snippet fieldError(field: QuestionFormField)}
	{#if errors[field]}
		<p id={id(`${field}-error`)} class="text-error-700-300 text-sm font-semibold" data-error>
			{errors[field]}
		</p>
	{/if}
{/snippet}

<form class="flex min-h-0 flex-1 flex-col" novalidate onsubmit={save} data-question-form>
	<header class="border-surface-200-800 shrink-0 border-b px-6 py-3">
		<Dialog.Title class="h4 truncate">{title}</Dialog.Title>
	</header>

	<div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-3">
		<div class="space-y-1">
			<label class="label" for={id('text')}>
				<span class="label-text">The question <span class="text-error-600-400">*</span></span>
				<textarea
					id={id('text')}
					class="textarea placeholder:text-surface-400-600 resize-none px-3 py-2 text-lg"
					rows="2"
					placeholder="Do you like snow?"
					autocomplete="off"
					value={values.text}
					disabled={saving}
					oninput={(event) => {
						values.text = event.currentTarget.value;
						clearError('text');
					}}
					onkeydown={onTextKeydown}
					aria-required="true"
					aria-invalid={!!errors.text}
					aria-describedby="{id('text-hint')}{errors.text ? ` ${id('text-error')}` : ''}"
					data-field="text"
					data-initial-focus></textarea>
			</label>
			<p id={id('text-hint')} class="flex flex-wrap justify-between gap-x-3 text-sm opacity-80">
				<span>A question the class answers Yes or No.</span>
				<span
					class={textLength > MAX_QUESTION_TEXT
						? 'text-error-700-300 font-semibold opacity-100'
						: ''}
					data-text-count
				>
					{textCounter(values.text)}
				</span>
			</p>
			{@render fieldError('text')}
		</div>

		<div>
			<LabeledSwitch
				label="Use for random picks"
				name="random"
				checked={values.random}
				disabled={saving}
				describedBy={id('random-help')}
				onCheckedChange={(checked) => (values.random = checked)}
				class="-ml-2"
			/>
			<p id={id('random-help')} class="text-sm opacity-80">
				{#if values.random}
					“Random question” on the slide can pick it. Turn it off for holiday and seasonal
					questions.
				{:else}
					“Random question” leaves it out: find it on the slide when it's the season.
				{/if}
			</p>
		</div>

		<fieldset class="space-y-3" data-media={values.media}>
			<legend class="label-text mb-2">
				Picture or video? <span class="text-error-600-400">*</span>
			</legend>
			<div class="grid grid-cols-3 gap-2 sm:gap-3">
				{#each MEDIA_CHOICES as choice (choice.value)}
					<label
						class="rounded-container border-surface-300-700 hover:preset-tonal-primary has-checked:preset-tonal-primary has-checked:border-primary-500 has-focus-visible:ring-primary-500 flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 border-2 p-2 text-center has-focus-visible:ring-4 {errors.media
							? 'border-error-500'
							: ''}"
						data-media-choice={choice.value}
					>
						<input
							type="radio"
							class="sr-only"
							name={id('media')}
							value={choice.value}
							checked={values.media === choice.value}
							disabled={saving}
							aria-describedby={errors.media ? id('media-error') : undefined}
							onchange={() => chooseMedia(choice.value)}
						/>
						{#if choice.value === 'picture'}
							<ImageIcon class="size-9" aria-hidden="true" />
						{:else if choice.value === 'video'}
							<Clapperboard class="size-9" aria-hidden="true" />
						{:else}
							<Ban class="size-9" aria-hidden="true" />
						{/if}
						<span class="text-lg font-semibold">{choice.label}</span>
						<span class="hidden text-xs opacity-80 sm:block">{choice.help}</span>
					</label>
				{/each}
			</div>
			{@render fieldError('media')}

			<!-- Kept while another choice is shown, so a picture chosen here isn't lost. -->
			<div class="space-y-3 {values.media === 'picture' ? '' : 'hidden'}" data-picture-part>
				<div class="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
					<div data-picture class="contents">
						<PicturePicker
							bind:this={picker}
							field="image"
							currentUrl={currentPictureUrl}
							bind:change={picture}
							bind:preparing={preparingPicture}
							disabled={saving}
							error={errors.image}
							onError={(text) => {
								if (text) errors.image = text;
								else clearError('image');
							}}
							label="The picture"
							chooseLabel="Upload a picture"
							emptyHint="Upload a picture or drop one here, or choose one from Icons."
							removedHint="The picture is removed when you save. Upload another, or choose one from Icons."
							class="sm:w-60"
						>
							{#snippet preview(url)}
								{#if url}
									<img
										src={url}
										alt=""
										draggable={false}
										class="rounded-base bg-surface-100-900 border-surface-200-800 aspect-square w-40 border-2 object-contain"
										data-picture-preview
									/>
								{:else}
									<span
										class="rounded-base bg-surface-100-900 border-surface-200-800 flex aspect-square w-40 items-center justify-center border-2"
										aria-hidden="true"
									>
										<ImageIcon class="size-12 opacity-40" />
									</span>
								{/if}
							{/snippet}
						</PicturePicker>
					</div>
					<div class="min-w-0 flex-1 space-y-2 sm:pt-8">
						<button
							type="button"
							class="btn preset-tonal-primary px-4 py-2"
							aria-expanded={iconsOpen}
							disabled={saving || preparingPicture || !!copying}
							onclick={toggleIcons}
							data-from-icons
						>
							<Images class="size-5" aria-hidden="true" />
							Choose from Icons
						</button>
						<p class="text-sm opacity-80">
							Copies an icon's picture into the question: it keeps it even if the icon changes.
						</p>
						{#if copiedFrom}
							<p class="text-sm font-semibold" data-copied-from>
								The picture of {copiedFrom}, copied from Icons. It is saved with the question.
							</p>
						{/if}
					</div>
				</div>
				{#if iconsOpen && values.media === 'picture'}
					<IconLookup
						onPick={copyIcon}
						onClose={() => (iconsOpen = false)}
						{copying}
						disabled={saving}
					/>
				{/if}
			</div>

			{#if values.media === 'video'}
				<VideoPicker
					bind:this={videoPicker}
					value={values.video}
					onChange={(video) => {
						values.video = video;
						clearError('video');
					}}
					label="Video"
					noneText="No video chosen yet."
					suggestName={() => questionVideoName(values.text)}
					error={errors.video}
					disabled={saving}
					{videos}
				/>
			{/if}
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
				disabled={saving || preparingPicture || !!copying || addingVideo}
				data-question-save
			>
				{#if sending || addingVideo}
					Saving…
				{:else}
					{original ? 'Save changes' : 'Add question'}
				{/if}
			</button>
		</div>
	</footer>
</form>
