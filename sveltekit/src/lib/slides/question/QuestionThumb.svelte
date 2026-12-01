<!--
	@component
	A question's small picture in the slide's Find list: its picture (PocketBase's small copy), its
	video's thumbnail from YouTube (which needs the internet: without it, a plain video icon,
	never a broken image), or a speech bubble for a question with neither.
-->
<script lang="ts">
	import MessageCircleQuestion from '@lucide/svelte/icons/message-circle-question-mark';
	import Video from '@lucide/svelte/icons/video';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { questionPictureUrl } from '#lib/pb/questions.ts';
	import { questionMedia, questionVideo } from '#lib/questions.ts';
	import { SMALL_PICTURE } from '#lib/slides/people.ts';
	import { thumbnailUrl } from '#lib/videos.ts';

	interface Props {
		question: QuestionRecord;
		videoMap: ReadonlyMap<string, VideoRecord>;
	}

	let { question, videoMap }: Props = $props();

	const media = $derived(questionMedia(question, videoMap));
	const src = $derived(
		media === 'picture'
			? questionPictureUrl(question, SMALL_PICTURE)
			: media === 'video'
				? thumbnailUrl(questionVideo(question, videoMap))
				: ''
	);
	/** the address that didn't load (a new one tries again) */
	let failed = $state('');
</script>

<span
	class="bg-surface-100 flex aspect-square h-full shrink-0 items-center justify-center overflow-hidden rounded-xl"
	data-thumb={media}
>
	{#if src && failed !== src}
		<img
			class="h-full w-full object-cover"
			{src}
			alt=""
			draggable={false}
			onerror={() => (failed = src)}
		/>
	{:else if media === 'video'}
		<Video class="size-[55%] opacity-60" aria-hidden="true" data-thumb-icon="video" />
	{:else}
		<MessageCircleQuestion class="size-[55%] opacity-40" aria-hidden="true" data-thumb-icon />
	{/if}
</span>
