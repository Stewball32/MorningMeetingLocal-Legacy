<!--
	@component
	What a question shows, small: its picture (PocketBase's 100x100 copy), its video's thumbnail
	(see VideoThumb), or a plain question mark for neither. A picture that doesn't load shows a plain
	one, never a broken image. 16:9, sized with `class` (e.g. "w-28").
-->
<script lang="ts">
	import ImageOff from '@lucide/svelte/icons/image-off';
	import MessageCircleQuestion from '@lucide/svelte/icons/message-circle-question-mark';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { questionPictureUrl } from '#lib/pb/questions.ts';
	import { questionMedia, questionVideo } from '#lib/questions.ts';
	import VideoThumb from '#lib/videos/VideoThumb.svelte';

	interface Props {
		question: QuestionRecord;
		/** The Videos list by id (live); undefined while it loads (the question's expand.video then). */
		videos: ReadonlyMap<string, VideoRecord> | undefined;
		class?: string;
	}

	let { question, videos, class: className = '' }: Props = $props();

	const video = $derived(questionVideo(question, videos));
	const media = $derived(questionMedia(question, videos));
	const pictureUrl = $derived(media === 'picture' ? questionPictureUrl(question, '100x100') : '');
	let failed = $state('');
</script>

{#if media === 'video'}
	<VideoThumb {video} class={className} />
{:else}
	<span
		class="bg-surface-200-800 rounded-base relative inline-flex aspect-video shrink-0 items-center justify-center overflow-hidden {className}"
		data-question-thumb={media}
	>
		{#if pictureUrl && failed !== pictureUrl}
			<img
				src={pictureUrl}
				alt=""
				draggable={false}
				loading="lazy"
				class="size-full object-contain"
				onerror={() => (failed = pictureUrl)}
			/>
		{:else if pictureUrl}
			<ImageOff class="size-1/3 max-h-10 max-w-10 opacity-50" aria-hidden="true" />
		{:else}
			<MessageCircleQuestion class="size-1/3 max-h-10 max-w-10 opacity-40" aria-hidden="true" />
		{/if}
	</span>
{/if}
