<!--
	@component
	The content of the delete dialog for a video: says what uses it ("Used by Bluey, Ms. Kay, the
	welcome song and 2 questions"), counted when it opens, and that deleting takes it off them
	(PocketBase clears every link to it by itself: see deleteVideo).
-->
<script lang="ts">
	import DeleteConfirm from '#lib/editor/DeleteConfirm.svelte';
	import { joinWords } from '#lib/icons/icons.ts';
	import type { VideoRecord } from '#lib/pb/types.ts';
	import { deleteVideo, videoUsage } from '#lib/pb/videos.ts';
	import { usageCount, usageText, type VideoUsage } from '#lib/videos.ts';
	import { deleteEffects, endSentence } from './editor.ts';
	import VideoThumb from './VideoThumb.svelte';

	interface Props {
		video: VideoRecord;
		/** `usage`: what used it (null if that couldn't be found out). */
		onDeleted: (video: VideoRecord, usage: VideoUsage | null, alreadyGone: boolean) => void;
	}

	let { video, onDeleted }: Props = $props();

	const name = $derived(video.name);

	let confirm: ReturnType<typeof DeleteConfirm<VideoUsage>> | undefined = $state();

	/** For Escape: the dialog stays open while the delete is on its way. */
	export function canClose(): boolean {
		return confirm?.canClose() ?? true;
	}
</script>

<DeleteConfirm
	bind:this={confirm}
	title="Delete {endSentence(name, '?')}"
	count={() => videoUsage(video.id)}
	remove={() => deleteVideo(video.id)}
	doing="delete {name}"
	errorOptions={{ noun: 'video' }}
	deleteLabel="Delete"
	onDeleted={(usage, alreadyGone) => onDeleted(video, usage, alreadyGone)}
>
	{#snippet picture()}
		<VideoThumb {video} class="w-28" />
	{/snippet}

	{#snippet description(usage, failed)}
		<p aria-live="polite" data-delete-usage>
			{#if failed}
				What uses {name} couldn't be found out just now. If you delete it, whatever uses it (people's
				welcome videos, the welcome song, questions) has no video any more.
			{:else if usage === null}
				Finding out what uses {name}…
			{:else if usageCount(usage) === 0}
				Nothing uses {endSentence(name, '.')} This takes it off the Videos list.
			{:else}
				<strong class="font-semibold">{usageText(usage)}.</strong>
				If you delete it, it is taken off them: {joinWords(deleteEffects(usage))}.
			{/if}
		</p>
		<p>This can't be undone.</p>
	{/snippet}
</DeleteConfirm>
