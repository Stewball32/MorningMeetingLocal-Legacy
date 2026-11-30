<script lang="ts">
	import EditorDialog from '#lib/editor/EditorDialog.svelte';
	import type { VideoRecord } from '#lib/pb/types.ts';
	import type { VideoUsage } from '#lib/videos.ts';
	import DeleteVideoConfirm from './DeleteVideoConfirm.svelte';

	interface Props {
		open: boolean;
		/** A new value for every opening (see EditorDialog). */
		session: number;
		/** The video to delete; keep it set while the dialog closes so it doesn't empty mid-animation. */
		video: VideoRecord | null;
		onClose: () => void;
		onDeleted: (video: VideoRecord, usage: VideoUsage | null, alreadyGone: boolean) => void;
		finalFocusEl?: () => HTMLElement | null;
	}

	let { open, session, video, onClose, onDeleted, finalFocusEl }: Props = $props();

	let confirmation: ReturnType<typeof DeleteVideoConfirm> | undefined = $state();
</script>

<!-- An alert dialog: zag focuses Cancel (the Dialog.CloseTrigger) first and ignores outside clicks. -->
<EditorDialog
	{open}
	{session}
	{onClose}
	canClose={() => confirmation?.canClose() ?? true}
	{finalFocusEl}
	role="alertdialog"
	class="max-w-xl"
>
	{#if video}
		<DeleteVideoConfirm bind:this={confirmation} {video} {onDeleted} />
	{/if}
</EditorDialog>
