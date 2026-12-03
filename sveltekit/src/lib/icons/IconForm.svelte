<!--
	@component
	The Add / Edit icon form (inside IconFormDialog): the name (each icon has its own), its tags
	(where PocketBase has them: chips with a ×, and "Add tag", which can make a new one), a switch
	per use, and the picture with previews of how the slides show it (a new icon needs one).
	Editing, it also says what uses the icon and offers Delete.
	Works like the People form: it edits its own copy, sends only what changed (nothing at all when
	nothing did), can't be saved twice, and asks before Escape throws changes away.
-->
<script lang="ts">
	import { Dialog } from '@skeletonlabs/skeleton-svelte';
	import Trash from '@lucide/svelte/icons/trash-2';
	import X from '@lucide/svelte/icons/x';
	import { onMount, tick, untrack } from 'svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { changedFields, hasErrors, type SaveOutcome } from '#lib/editor/form.ts';
	import LabeledSwitch from '#lib/editor/LabeledSwitch.svelte';
	import { SMALL_PICTURE_SIDE } from '#lib/editor/picture.ts';
	import PicturePicker from '#lib/editor/PicturePicker.svelte';
	import { countIconUses, createIcon, iconPictureUrl, updateIcon } from '#lib/pb/icons.ts';
	import type { FileChange } from '#lib/pb/requests.ts';
	import type { IconRecord, IconTag } from '#lib/pb/types.ts';
	import {
		emptyForm,
		FORM_FIELD_OF,
		fieldsFromForm,
		formFromIcon,
		iconWithName,
		isNameTaken,
		PICTURE_NEEDED,
		PICTURE_RULES,
		picturePolicy,
		sameForm,
		tagChanges,
		takenMessage,
		validateForm,
		type FormErrors,
		type FormField,
		type IconFormValues
	} from './form.ts';
	import IconPreview from './IconPreview.svelte';
	import { ICON_ERRORS, joinWords, usageParts } from './icons.ts';
	import TagPicker from './TagPicker.svelte';
	import { indexTags, tagLabel } from './tags.ts';
	import { USES, type UseCounts } from './uses.ts';

	interface Props {
		/** The icon to edit, or null to add a new one. */
		icon: IconRecord | null;
		/** Every icon (the page's live list): a name another icon has is refused before saving. */
		icons: readonly IconRecord[];
		/** Values to start with: for a new icon (e.g. Guests on), or changes to an icon's. */
		preset?: Partial<IconFormValues>;
		/** Opened because Guests was turned on for an icon without a picture: say it needs one. */
		pictureNeeded?: boolean;
		/** Whether PocketBase has icon tags (migration 11): without, there are no Tags. */
		tagsOn?: boolean;
		/** Every tag (the page's live list). */
		tags?: readonly IconTag[];
		/** Makes a tag from "Add tag" (and puts it in the page's list). */
		onCreateTag?: (name: string, parent: string) => Promise<IconTag>;
		onSaved: (icon: IconRecord, outcome: SaveOutcome) => void;
		onCancel: () => void;
		/** Editing: "Delete…" (the page asks first, in its delete dialog). */
		onDelete?: (icon: IconRecord) => void;
	}

	let {
		icon,
		icons,
		preset = {},
		pictureNeeded = false,
		tagsOn = false,
		tags = [],
		onCreateTag,
		onSaved,
		onCancel,
		onDelete
	}: Props = $props();

	// The form works on its own copy, taken when the dialog opens: a live update to this icon from
	// another window never overwrites what is being typed here.
	const original = untrack(() => icon);
	/** What the form started with, to tell what the teacher changed. */
	const initial: IconFormValues = untrack(() =>
		original ? formFromIcon(original) : emptyForm(preset)
	);
	/** What the dialog opened with: the saved values plus the preset (e.g. Guests turned on). */
	const opened: IconFormValues = untrack(() => ({ ...initial, ...(original ? preset : {}) }));
	let values: IconFormValues = $state({ ...opened });
	let errors: FormErrors = $state(untrack(() => (pictureNeeded ? { image: PICTURE_NEEDED } : {})));
	let message = $state('');
	/** A save is on its way, or done (the dialog is then closing): the form takes no more input. */
	let saving = $state(false);
	/** The save request is on its way (the button says so; not while the dialog closes). */
	let sending = $state(false);

	const clearError = (field: FormField) => {
		if (errors[field]) errors[field] = undefined;
		if (message && !hasErrors(errors)) message = '';
	};

	function setName(text: string) {
		values.name = text;
		clearError('name');
	}

	// --- Tags --------------------------------------------------------------------------------

	const tagIndex = $derived(indexTags(tags));
	/**
	 * The chosen tags that exist (one deleted in another window meanwhile is no longer shown; it is
	 * already off the icon).
	 */
	const chosenTags = $derived(
		values.tags.flatMap((tagId) => {
			const tag = tagIndex.byId.get(tagId);
			return tag ? [tag] : [];
		})
	);
	let picker: ReturnType<typeof TagPicker> | undefined = $state();

	function addTag(tag: IconTag) {
		if (!values.tags.includes(tag.id)) values.tags = [...values.tags, tag.id];
		clearError('tags');
	}

	/** Takes a tag off; focus goes to the next tag's ×, or the previous one's, or "Add tag". */
	async function removeTag(tagId: string) {
		const at = chosenTags.findIndex((tag) => tag.id === tagId);
		values.tags = values.tags.filter((each) => each !== tagId);
		clearError('tags');
		await tick();
		const buttons = document.querySelectorAll<HTMLElement>('[data-icon-form] [data-tag-remove]');
		const next = buttons[Math.min(at, buttons.length - 1)];
		if (next) next.focus();
		else document.querySelector<HTMLElement>('[data-icon-form] [data-tag-search]')?.focus();
	}

	// --- What uses it ------------------------------------------------------------------------

	let uses: UseCounts | null = $state(null);
	let usesFailed = $state(false);
	onMount(() => {
		if (!original) return;
		let stale = false;
		countIconUses(original.id).then(
			(counted) => {
				if (!stale) uses = counted;
			},
			(error) => {
				console.error('Could not count what uses the icon', error);
				if (!stale) usesFailed = true;
			}
		);
		return () => {
			stale = true;
		};
	});
	const usedBy = $derived(uses ? usageParts(uses) : []);

	// --- Picture -----------------------------------------------------------------------------

	const currentPictureUrl = original?.image ? iconPictureUrl(original) : '';
	/** What to send for the picture (see PicturePicker). */
	let picture: FileChange = $state();
	let preparingPicture = $state(false);
	/** Whether the icon has a picture once saved. */
	const hasPicture = $derived(
		picture instanceof File || (picture === undefined && !!original?.image)
	);
	/** Whether saving asks for a picture (the label says so). */
	const policy = $derived(picturePolicy(values, original ?? undefined));

	// --- Save --------------------------------------------------------------------------------

	const title = original ? `Edit ${original.name}` : 'Add an icon';
	const idPrefix = $props.id();
	const id = (field: string) => `${idPrefix}-${field}`;

	async function focusFirstError() {
		await tick();
		const field = document.querySelector<HTMLElement>('[data-icon-form] [aria-invalid="true"]');
		if (field) field.focus();
		else if (errors.image)
			document.querySelector<HTMLElement>('[data-icon-form] [data-picture] button')?.focus();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || preparingPicture) return;
		const problems = validateForm(values, { editing: original ?? undefined, hasPicture, icons });
		// A picture that couldn't be used keeps its message (the saved one stays as it is).
		const pictureError =
			errors.image && PICTURE_RULES.includes(errors.image) ? undefined : errors.image;
		errors = { ...problems, image: problems.image ?? pictureError };
		if (hasErrors(problems)) {
			message = 'Please fix the highlighted fields.';
			focusFirstError();
			return;
		}

		// A tag added here and deleted in another window meanwhile is left out (it no longer exists)
		const tagIds = values.tags.filter(
			(tagId) => tagIndex.byId.has(tagId) || initial.tags.includes(tagId)
		);
		const fields = fieldsFromForm({ ...values, tags: tagIds }, tagsOn);
		const image = picture;
		// An edit sends the tags added and taken off, leaving alone any another window gave it.
		const changes = original
			? {
					...changedFields(fieldsFromForm(initial, false), fieldsFromForm(values, false)),
					...(tagsOn ? tagChanges(initial.tags, tagIds) : {})
				}
			: fields;
		// Once saved, the form stays locked while the dialog closes: a second Enter in that moment
		// must not save (or add the icon) again.
		saving = true;
		message = '';
		if (original && Object.keys(changes).length === 0 && image === undefined) {
			// Nothing to send: no request, no realtime update for every open presenter.
			onSaved(original, 'unchanged');
			return;
		}
		const doing = original ? `save ${original.name}` : `add ${fields.name}`;
		sending = true;
		try {
			const saved = original
				? await updateIcon(original.id, changes, image)
				: await createIcon(fields, image);
			sending = false;
			onSaved(saved, original ? 'saved' : 'created');
		} catch (error) {
			sending = false;
			saving = false;
			if (isNameTaken(error)) {
				// Another window took the name meanwhile (the live list may already have that icon).
				const other = iconWithName(fields.name, icons, original?.id);
				errors = { ...errors, name: takenMessage(other?.name ?? fields.name) };
				message = `Couldn't ${doing}. Please fix the highlighted fields.`;
				focusFirstError();
				return;
			}
			const problem = describeError(error, doing, { ...ICON_ERRORS, fieldOf: FORM_FIELD_OF });
			errors = problem.fields;
			message = problem.message;
			if (hasErrors(problem.fields)) focusFirstError();
		}
	}

	/** For Escape: the dialog stays open while saving, and asks before changes are thrown away. */
	export function canClose(): boolean {
		if (saving) return false;
		// Escape closes the tag list (or the new tag's questions) first
		if (picker?.dismiss()) return false;
		if (picture === undefined && !preparingPicture && sameForm(values, opened)) return true;
		return confirm('Discard your changes?');
	}

	const inputClass = 'input placeholder:text-surface-400-600 px-3 py-2 text-base';
</script>

{#snippet fieldError(field: FormField)}
	{#if errors[field]}
		<p id={id(`${field}-error`)} class="text-error-700-300 text-sm font-semibold">
			{errors[field]}
		</p>
	{/if}
{/snippet}

<form class="flex min-h-0 flex-1 flex-col" novalidate onsubmit={save} data-icon-form>
	<header class="border-surface-200-800 shrink-0 border-b px-6 py-3">
		<Dialog.Title class="h4 truncate">{title}</Dialog.Title>
	</header>

	<div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-3">
		{#if pictureNeeded}
			<p class="card preset-tonal-warning px-3 py-2 text-sm">
				To offer {original?.name ?? 'this icon'} to guests, it needs a picture: guest buttons show it.
				Choose one, then save.
			</p>
		{/if}
		<div class="flex flex-col gap-5 md:flex-row">
			<div data-picture class="contents">
				<PicturePicker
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
					label={policy === 'required'
						? 'Picture (needed)'
						: policy === 'needed for guests'
							? 'Picture (needed for guests)'
							: 'Picture'}
					emptyHint={original
						? 'No picture: the previews show what the slides use instead. Or drop a picture here.'
						: 'Choose a picture, or drop one here: guests and the calendar show it.'}
					removedHint="The picture is removed when you save; the slides then use what the previews show."
					note="Square pictures look best."
					maxSide={SMALL_PICTURE_SIDE}
					class="md:w-60"
				>
					{#snippet preview(url)}
						<IconPreview {url} name={values.name} />
					{/snippet}
				</PicturePicker>
			</div>

			<div class="min-w-0 flex-1 space-y-4">
				<div class="space-y-1">
					<label class="label" for={id('name')}>
						<span class="label-text">Name <span class="text-error-600-400">*</span></span>
						<input
							id={id('name')}
							data-initial-focus
							class={inputClass}
							autocomplete="off"
							aria-required="true"
							value={values.name}
							oninput={(event) => setName(event.currentTarget.value)}
							aria-invalid={!!errors.name}
							aria-describedby="{id('name-hint')}{errors.name ? ` ${id('name-error')}` : ''}"
						/>
					</label>
					<!-- The name is only a label: a guest or a day keeps its own name. -->
					<p id={id('name-hint')} class="text-sm opacity-80">
						A label for finding this icon: Add New Guest (on the guest screen) and the Calendar's
						icon picker show it with the picture, so each icon needs its own. It isn't used as a
						guest's or a day's name.
					</p>
					{@render fieldError('name')}
				</div>

				{#if tagsOn}
					<div class="space-y-1.5" role="group" aria-labelledby={id('tags-label')} data-icon-tags>
						<span id={id('tags-label')} class="label-text block">Tags</span>
						{#if chosenTags.length > 0}
							<ul class="flex flex-wrap gap-1.5" aria-label="Its tags" data-icon-tag-chips>
								{#each chosenTags as tag (tag.id)}
									{@const text = tagLabel(tagIndex, tag.id)}
									<li
										class="preset-tonal-primary flex max-w-full items-center gap-1 rounded-full py-0.5 pr-1 pl-3 text-sm"
										data-tag-chip={tag.id}
									>
										<span class="truncate">{text}</span>
										<button
											type="button"
											class="hover:preset-filled-primary-500 focus-visible:outline-primary-500 flex size-6 shrink-0 items-center justify-center rounded-full focus-visible:outline-2"
											aria-label="Remove the tag {text}"
											disabled={saving}
											onclick={() => removeTag(tag.id)}
											data-tag-remove
										>
											<X class="size-3.5" aria-hidden="true" />
										</button>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="text-sm opacity-80" data-no-tags>No tags yet.</p>
						{/if}
						<TagPicker
							bind:this={picker}
							{tags}
							exclude={values.tags}
							onPick={addTag}
							onCreate={onCreateTag}
							label="Add tag"
							placeholder="Add tag: type to find one, or a new name"
							disabled={saving}
							describedBy={id('tags-hint')}
						/>
						<p id={id('tags-hint')} class="text-sm opacity-80">
							Tags group icons on the Icons page: Animals, Birds (under Animals), or your own, like
							Winter. An icon can have several.
						</p>
						{@render fieldError('tags')}
					</div>
				{/if}

				<fieldset class="grid gap-x-4 gap-y-2 sm:grid-cols-2">
					<legend class="label-text mb-1">Use it for</legend>
					{#each USES as use (use.key)}
						<div>
							<LabeledSwitch
								label={use.label}
								name={use.field}
								checked={values[use.field]}
								describedBy={id(`${use.key}-help`)}
								onCheckedChange={(checked) => {
									values[use.field] = checked;
									if (use.field === 'for_guests' && !checked && errors.image === PICTURE_NEEDED)
										clearError('image');
								}}
								class="-ml-2"
							/>
							<p id={id(`${use.key}-help`)} class="text-sm opacity-80">{use.help}</p>
						</div>
					{/each}
				</fieldset>

				{#if original}
					<p class="text-sm" aria-live="polite" data-icon-uses>
						{#if usesFailed}
							What uses {original.name} couldn't be counted just now.
						{:else if uses === null}
							Counting what uses {original.name}…
						{:else if usedBy.length === 0}
							Nothing uses {original.name} yet.
						{:else}
							Used by {joinWords(usedBy)}.
						{/if}
					</p>
				{/if}
			</div>
		</div>
	</div>

	<footer class="border-surface-200-800 shrink-0 space-y-3 border-t px-6 py-3">
		{#if message}
			<p class="card preset-tonal-error px-3 py-2 text-sm font-semibold" role="alert">
				{message}
			</p>
		{/if}
		<div class="flex flex-wrap justify-end gap-3">
			{#if original && onDelete}
				<!-- The delete dialog asks first (and counts again); changes typed here are dropped. -->
				<button
					type="button"
					class="btn preset-tonal-error mr-auto px-4 py-2"
					disabled={saving}
					onclick={() => {
						if (canClose()) onDelete(original);
					}}
					data-form-delete
				>
					<Trash class="size-5" aria-hidden="true" />
					Delete…
				</button>
			{/if}
			<!-- Not while saving: the dialog would close with the save still on its way. -->
			<button type="button" class="btn preset-tonal px-5 py-2" disabled={saving} onclick={onCancel}>
				Cancel
			</button>
			<button
				type="submit"
				class="btn preset-filled-primary-500 px-5 py-2"
				disabled={saving || preparingPicture}
			>
				{#if sending}
					Saving…
				{:else}
					{original ? 'Save changes' : 'Add icon'}
				{/if}
			</button>
		</div>
	</footer>
</form>
