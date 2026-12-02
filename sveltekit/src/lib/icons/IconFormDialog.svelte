<script lang="ts">
	import EditorDialog from '#lib/editor/EditorDialog.svelte';
	import type { SaveOutcome } from '#lib/editor/form.ts';
	import type { IconRecord, IconTag } from '#lib/pb/types.ts';
	import type { IconFormValues } from './form.ts';
	import IconForm from './IconForm.svelte';

	interface Props {
		open: boolean;
		/** A new value for every opening (see EditorDialog). */
		session: number;
		/** The icon to edit, or null to add a new one. */
		icon: IconRecord | null;
		/** Every icon (the page's live list), for the check that names are not taken. */
		icons: readonly IconRecord[];
		preset?: Partial<IconFormValues>;
		/** Opened because Guests was turned on for an icon without a picture. */
		pictureNeeded?: boolean;
		/** Whether PocketBase has icon tags (migration 11). */
		tagsOn?: boolean;
		/** Every tag (the page's live list). */
		tags?: readonly IconTag[];
		/** Makes a tag from the form's "Add tag" (and puts it in the page's list). */
		onCreateTag?: (name: string, parent: string) => Promise<IconTag>;
		onSaved: (icon: IconRecord, outcome: SaveOutcome) => void;
		onClose: () => void;
		/** Editing: the form's Delete button. */
		onDelete?: (icon: IconRecord) => void;
		finalFocusEl?: () => HTMLElement | null;
	}

	let {
		open,
		session,
		icon,
		icons,
		preset = {},
		pictureNeeded = false,
		tagsOn = false,
		tags = [],
		onCreateTag,
		onSaved,
		onClose,
		onDelete,
		finalFocusEl
	}: Props = $props();

	let form: ReturnType<typeof IconForm> | undefined = $state();
</script>

<EditorDialog
	{open}
	{session}
	{onClose}
	canClose={() => form?.canClose() ?? true}
	closeOnInteractOutside={false}
	initialFocusEl={() =>
		document.querySelector<HTMLElement>(
			pictureNeeded
				? '[data-icon-form] [data-picture] button'
				: '[data-icon-form] [data-initial-focus]'
		)}
	{finalFocusEl}
	class="max-w-3xl"
>
	<IconForm
		bind:this={form}
		{icon}
		{icons}
		{preset}
		{pictureNeeded}
		{tagsOn}
		{tags}
		{onCreateTag}
		{onSaved}
		onCancel={onClose}
		{onDelete}
	/>
</EditorDialog>
