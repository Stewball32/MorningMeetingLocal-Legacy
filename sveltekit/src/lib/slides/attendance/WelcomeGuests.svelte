<!--
	@component
	The Welcome screen (only shown when a guest is checked in): "Let's welcome Grandma Rose and
	Officer Dan!", their pictures, and the class's welcome song. The video waits for a tap on
	play, like the students' welcome videos, and it follows the welcome clip setting live.
-->
<script lang="ts">
	import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
	import { appSettings } from '#lib/settings/app-settings.svelte.ts';
	import { SETTINGS_WAIT_MS, settingsLoad } from '#lib/settings/loaded.svelte.ts';
	import { onMount } from 'svelte';
	import {
		DEFAULT_AVATAR,
		guestDisplayName,
		guestPerson,
		guestPictureUrl,
		inCheckInOrder,
		welcomeLine
	} from '#lib/slides/people.ts';
	import { releaseVideoFocus, youtubeEmbedUrl, youtubeWatchUrl } from './video.ts';

	interface Props {
		/** today's check-ins (live) */
		guestDailies: GuestDaily[];
		/** everyone, active or not */
		peopleById: Map<string, Person>;
		/** every icon by id (live) */
		guestAvatarMap: Map<string, IconRecord>;
		pageLeft: () => void;
		pageRight: () => void;
	}

	let { guestDailies, peopleById, guestAvatarMap, pageLeft, pageRight }: Props = $props();

	const guests = $derived(
		inCheckInOrder(guestDailies).map((guest) => {
			const person = guestPerson(guest, peopleById);
			return {
				id: guest.id,
				name: guestDisplayName(guest, person),
				picture: guestPictureUrl(person, guestAvatarMap.get(guest.avatar))
			};
		})
	);
	const title = $derived(welcomeLine(guests.map((guest) => guest.name)));

	// The player waits for the settings to be loaded (at most SETTINGS_WAIT_MS, then the original
	// song), like the calendar: a presenter opened straight on Welcome then loads the class's song
	// once, instead of the original song first and the class's a moment later.
	let waited = $state(false);
	onMount(() => {
		const timer = setTimeout(() => (waited = true), SETTINGS_WAIT_MS);
		return () => clearTimeout(timer);
	});
	const settingsReady = $derived(settingsLoad.done || waited);

	// the Settings page's welcome song (the original one if it can't be loaded)
	const clip = $derived({
		id: appSettings.welcomeClip.id,
		start: appSettings.welcomeClip.start,
		end: appSettings.welcomeClip.end
	});
	const embedUrl = $derived(clip.id ? youtubeEmbedUrl(clip) : '');
	// the watch page's ?v=…&t=… (the link below spells out https://: the linter only recognises a
	// literal https: link as external)
	const watchQuery = $derived(clip.id ? new URL(youtubeWatchUrl(clip)).search : '');

	const isTextEntry = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

	const onKeydown = (event: KeyboardEvent) => {
		if (isTextEntry(event.target)) return;
		if (event.key === 'ArrowLeft') pageLeft();
		else if (event.key === 'ArrowRight') pageRight();
	};
</script>

<!-- a click on the video takes the keyboard focus: releaseVideoFocus gives it back to the slide -->
<svelte:window onkeydown={onKeydown} onblur={releaseVideoFocus} />

<div class="flex h-full w-full flex-col items-center justify-around py-[1%]">
	<h1
		class="text-size-6 w-[92%] text-center font-bold text-pretty [overflow-wrap:anywhere]"
		data-welcome-title
	>
		{title}
	</h1>

	<!-- one row: the pictures get smaller when there are many guests -->
	<ul class="flex w-[80%] items-center justify-center gap-[1.5%]" aria-label="Our guests">
		{#each guests as guest (guest.id)}
			<li class="shrink-0" style:width="{Math.min(14, 92 / guests.length - 1.5)}%">
				<img
					class="border-success-500 aspect-square w-full rounded-full border-4 object-cover"
					src={guest.picture}
					alt={guest.name}
					title={guest.name}
					draggable={false}
					onerror={(e) => {
						const img = e.currentTarget as HTMLImageElement;
						if (!img.src.endsWith(DEFAULT_AVATAR)) img.src = DEFAULT_AVATAR;
					}}
				/>
			</li>
		{/each}
	</ul>

	<div class="flex h-[58%] min-h-0 w-full justify-center">
		{#if !settingsReady}
			<!-- a moment, until the settings say which song it is -->
		{:else if embedUrl}
			<!-- a new player for a new clip (changing the address of the old one would add to the
			     browser's history, so Back would step through the clips) -->
			{#key embedUrl}
				<iframe
					class="aspect-video h-full rounded-4xl bg-black"
					src={embedUrl}
					title="Welcome song"
					frameborder="0"
					allowfullscreen
					data-welcome-video
				></iframe>
			{/key}
		{:else}
			<p class="text-size-3 self-center text-center">There's no welcome song set.</p>
		{/if}
	</div>
</div>

{#if settingsReady && watchQuery}
	<!-- the same song on YouTube, in a new tab (when the player can't play it here) -->
	<a
		href={`https://www.youtube.com/watch${watchQuery}`}
		target="_blank"
		rel="noopener noreferrer"
		class="btn absolute bottom-2 left-2 aspect-square h-1/12 overflow-clip rounded-full border p-0"
		title="Open the welcome song on YouTube"
		aria-label="Open the welcome song on YouTube"
		data-welcome-youtube
	>
		<img class="h-full" src="/youtube.png" alt="" />
	</a>
{/if}
