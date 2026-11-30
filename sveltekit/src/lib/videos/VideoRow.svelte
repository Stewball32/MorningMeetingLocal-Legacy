<!--
	@component
	One video in the Videos page's list: its thumbnail, name, clip times, "Not a YouTube video" for
	an id that isn't one, what uses it, Edit and Delete.
-->
<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import type { VideoRecord } from '#lib/pb/types.ts';
	import { isYouTubeVideo, usageText, type VideoUsage } from '#lib/videos.ts';
	import { clipLine } from './editor.ts';
	import VideoThumb from './VideoThumb.svelte';

	interface Props {
		video: VideoRecord;
		/** What uses it; null while that isn't known yet. */
		usage: VideoUsage | null;
		onEdit: () => void;
		onDelete: () => void;
	}

	let { video, usage, onEdit, onDelete }: Props = $props();

	const used = $derived(usage ? usageText(usage) : '');
	const tag = 'rounded-full px-2.5 py-0.5 text-sm';
</script>

<li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-video={video.id}>
	<VideoThumb {video} class="w-28 sm:w-32" />
	<div class="min-w-48 flex-1">
		<p class="text-xl font-semibold break-words" data-video-name>{video.name}</p>
		<p class="text-sm opacity-80" data-video-times>{clipLine(video)}</p>
		<p class="mt-1 flex flex-wrap items-center gap-1.5">
			{#if !isYouTubeVideo(video)}
				<span class="{tag} preset-tonal-warning" data-video-odd>Not a YouTube video</span>
			{/if}
			{#if usage}
				<span class="text-sm {used ? '' : 'opacity-70'}" data-video-used>
					{used ? `${used}.` : 'Not used.'}
				</span>
			{/if}
		</p>
	</div>
	<div class="flex items-center gap-2">
		<!-- The space is in the expression: Svelte drops one at the start of an element. -->
		<button type="button" class="btn preset-tonal-primary px-4 py-2" data-edit onclick={onEdit}>
			<Pencil class="size-5" aria-hidden="true" />
			Edit<span class="sr-only">{` ${video.name}`}</span>
		</button>
		<button type="button" class="btn preset-tonal-error px-4 py-2" data-delete onclick={onDelete}>
			<Trash class="size-5" aria-hidden="true" />
			Delete<span class="sr-only">{` ${video.name}`}</span>
		</button>
	</div>
</li>
