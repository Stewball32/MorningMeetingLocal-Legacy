<!--
	@component
	What the question shows with it on the board: its picture, or its YouTube clip (the Videos
	list's start and end), or nothing. The player waits for a tap on play, like the welcome videos;
	a click on it takes the keyboard focus, which the slide gives back (releaseVideoFocus), so the
	← → keys keep working. Without internet the player stays empty: the YouTube button opens the
	clip in a new tab instead. A picture that doesn't load shows nothing (never a broken image).
-->
<script lang="ts">
	import ImageOff from '@lucide/svelte/icons/image-off';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { questionPictureUrl } from '#lib/pb/questions.ts';
	import { questionMedia, questionVideo } from '#lib/questions.ts';
	import { clipOf } from '#lib/videos.ts';
	import { releaseVideoFocus, youtubeEmbedUrl, youtubeWatchUrl } from '../attendance/video.ts';

	interface Props {
		question: QuestionRecord;
		/** the Videos list by id (live) */
		videoMap: ReadonlyMap<string, VideoRecord>;
	}

	let { question, videoMap }: Props = $props();

	const media = $derived(questionMedia(question, videoMap));
	const picture = $derived(media === 'picture' ? questionPictureUrl(question) : '');
	const clip = $derived(media === 'video' ? clipOf(questionVideo(question, videoMap)) : null);
	const embedUrl = $derived(clip ? youtubeEmbedUrl(clip) : '');
	// the watch page's ?v=…&t=… (the link spells out https://: the linter only recognises a
	// literal https: link as external)
	const watchQuery = $derived(clip ? new URL(youtubeWatchUrl(clip)).search : '');

	/** the picture that didn't load (a new one tries again) */
	let failed = $state('');
</script>

<!-- a click on the video takes the keyboard focus: releaseVideoFocus gives it back to the slide -->
<svelte:window onblur={releaseVideoFocus} />

<div
	class="relative flex h-full min-h-0 w-full min-w-0 items-center justify-center overflow-hidden"
	data-question-media={media}
>
	{#if picture && failed !== picture}
		<img
			class="h-full w-full rounded-3xl object-contain"
			src={picture}
			alt=""
			draggable={false}
			data-question-picture
			onerror={() => (failed = picture)}
		/>
	{:else if picture}
		<ImageOff class="size-[30%] opacity-30" aria-hidden="true" />
	{:else if embedUrl}
		<!-- a new player for a new clip (changing the address of the old one would add to the
		     browser's history, so Back would step through the clips) -->
		<div class="flex max-h-full w-full flex-col items-center gap-[0.4em]">
			{#key embedUrl}
				<iframe
					class="aspect-video max-h-full w-full min-w-0 rounded-3xl bg-black"
					src={embedUrl}
					title="The question's video"
					frameborder="0"
					allowfullscreen
					data-question-video
				></iframe>
			{/key}
			<!-- the same clip on YouTube, in a new tab (when the player can't play it here) -->
			<a
				href={`https://www.youtube.com/watch${watchQuery}`}
				target="_blank"
				rel="noopener noreferrer"
				class="btn text-size-1 h-[2em] shrink-0 overflow-clip rounded-full border bg-white/90 p-0"
				title="Open the video on YouTube"
				aria-label="Open the video on YouTube"
				data-question-youtube
			>
				<img class="h-full" src="/youtube.png" alt="" />
			</a>
		</div>
	{/if}
</div>
