<!--
	@component
	"Manage tags" in its dialog (see ManageTags): Escape puts a rename or a delete question away
	first, and a click next to the dialog never closes it.
-->
<script lang="ts">
	import EditorDialog from '#lib/editor/EditorDialog.svelte';
	import type { IconRecord, IconTag } from '#lib/pb/types.ts';
	import ManageTags from './ManageTags.svelte';

	interface Props {
		open: boolean;
		/** A new value for every opening (see EditorDialog). */
		session: number;
		/** Every tag (the page's live list). */
		tags: readonly IconTag[];
		/** Every icon, to count each tag's. */
		icons: readonly IconRecord[];
		onCreate: (name: string, parent: string) => Promise<IconTag>;
		onRename: (tag: IconTag, name: string) => Promise<IconTag>;
		onDelete: (tag: IconTag) => Promise<void>;
		onClose: () => void;
	}

	let { open, session, tags, icons, onCreate, onRename, onDelete, onClose }: Props = $props();

	let manage: ReturnType<typeof ManageTags> | undefined = $state();
</script>

<EditorDialog
	{open}
	{session}
	{onClose}
	canClose={() => !(manage?.dismiss() ?? false)}
	closeOnInteractOutside={false}
	initialFocusEl={() =>
		document.querySelector<HTMLElement>('[data-manage-tags] [data-new-tag-name]')}
	class="max-w-2xl"
>
	<ManageTags bind:this={manage} {tags} {icons} {onCreate} {onRename} {onDelete} {onClose} />
</EditorDialog>
