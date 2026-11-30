<!--
	@component
	A video's thumbnail (YouTube's, from i.ytimg.com: it needs the internet). Until it has loaded,
	and when it can't (no internet, a video taken down), a plain video icon shows instead, never a
	broken image. A video that isn't a YouTube video (an odd id the migration moved) shows a
	crossed-out one. Size it with `class` (it keeps 16:9), e.g. "w-32".
-->
<script lang="ts">
	import Video from '@lucide/svelte/icons/video';
	import VideoOff from '@lucide/svelte/icons/video-off';
	import type { VideoRecord } from '#lib/pb/types.ts';
	import { thumbnailUrl } from '#lib/videos.ts';

	interface Props {
		/** null: no video (the plain icon). */
		video: Pick<VideoRecord, 'youtube_id'> | null | undefined;
		class?: string;
	}

	let { video, class: className = '' }: Props = $props();

	const src = $derived(thumbnailUrl(video));
	/** The pictures that loaded, and those that couldn't (by address). */
	let loaded = $state('');
	let failed = $state('');
	const showPicture = $derived(!!src && loaded === src && failed !== src);
</script>

<span
	class="bg-surface-200-800 rounded-base relative inline-flex aspect-video shrink-0 items-center justify-center overflow-hidden {className}"
	data-video-thumb={showPicture ? 'picture' : src ? 'icon' : 'none'}
>
	{#if src && failed !== src}
		<img
			{src}
			alt=""
			draggable={false}
			loading="lazy"
			referrerpolicy="no-referrer"
			class="absolute inset-0 size-full object-cover {showPicture ? '' : 'invisible'}"
			onload={() => (loaded = src)}
			onerror={() => (failed = src)}
		/>
	{/if}
	{#if !showPicture}
		{#if video && !src}
			<VideoOff class="size-1/3 max-h-10 max-w-10 opacity-50" aria-hidden="true" />
		{:else}
			<Video class="size-1/3 max-h-10 max-w-10 opacity-50" aria-hidden="true" />
		{/if}
	{/if}
</span>
