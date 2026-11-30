<script lang="ts">
	import EditorDialog from '#lib/editor/EditorDialog.svelte';
	import type { SaveOutcome } from '#lib/editor/form.ts';
	import type { VideoRecord } from '#lib/pb/types.ts';
	import VideoForm from './VideoForm.svelte';

	interface Props {
		open: boolean;
		/** A new value for every opening (see EditorDialog). */
		session: number;
		/** The video to edit, or null to add a new one. */
		video: VideoRecord | null;
		/** Every video (the page's live list), for the check that names are not taken. */
		videos: readonly VideoRecord[];
		onSaved: (video: VideoRecord, outcome: SaveOutcome) => void;
		onClose: () => void;
		finalFocusEl?: () => HTMLElement | null;
	}

	let { open, session, video, videos, onSaved, onClose, finalFocusEl }: Props = $props();

	let form: ReturnType<typeof VideoForm> | undefined = $state();
</script>

<EditorDialog
	{open}
	{session}
	{onClose}
	canClose={() => form?.canClose() ?? true}
	closeOnInteractOutside={false}
	initialFocusEl={() =>
		document.querySelector<HTMLElement>(
			video
				? '[data-video-form="dialog"] [data-field="name"]'
				: '[data-video-form="dialog"] [data-initial-focus]'
		)}
	{finalFocusEl}
	class="max-w-3xl"
>
	<VideoForm bind:this={form} {video} {videos} {onSaved} onCancel={onClose} />
</EditorDialog>
