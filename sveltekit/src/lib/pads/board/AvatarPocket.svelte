<!--
	@component
	A pocket on the board's Feelings screen: the small avatars of the people drawn on one face (or
	in "A lot of Feelings!"), in the board's order. Empty until Show. The avatars are as big as
	they fit (52 px on the TV at most), and smaller in a crowded pocket. Each one is a button: a
	tap opens that person's sheet. They fly in (see flight.ts) and shrink away; the others move
	over to make room.
-->
<script module lang="ts">
	export interface PocketAvatar {
		/** the answerer's key ('p:…' or 'g:…') */
		key: string;
		name: string;
		/** a picture URL (the small copy) */
		picture: string;
	}
</script>

<script lang="ts">
	import { flip } from 'svelte/animate';
	import { DEFAULT_AVATAR } from '#lib/slides/people.ts';
	import { flyIn, shrinkOut, type Box } from './flight.ts';
	import { POCKET_GAP, pocketLayout } from './layout.ts';

	interface Props {
		/** the pocket: a choice id, or LOTS_POCKET */
		id: string;
		/** who is drawn here, in the board's order (none while the answers are hidden) */
		avatars: readonly PocketAvatar[];
		/** the biggest an avatar gets (px) */
		max: number;
		/** a tap on an avatar */
		onpick: (key: string) => void;
		/** where an avatar arriving here flies from (none: it fades in) */
		source?: (key: string, pocket: string) => Box | undefined;
		/** how long an avatar waits before it flies (Show: one after another) */
		delayOf?: (key: string) => number;
		/** prefers-reduced-motion: fades instead of flights */
		reduced?: boolean;
		/** what the pocket is called, for screen readers ("Happy") */
		label: string;
	}

	let {
		id,
		avatars,
		max,
		onpick,
		source = () => undefined,
		delayOf = () => 0,
		reduced = false,
		label
	}: Props = $props();

	let width = $state(0);
	let height = $state(0);
	const layout = $derived(pocketLayout(avatars.length, width, height, max));
	const gap = $derived(Math.max(1, Math.round(layout.size * POCKET_GAP)));

	// a picture that doesn't load shows the default avatar, once
	const showDefault = (event: Event) => {
		const img = event.currentTarget as HTMLImageElement;
		if (!img.src.endsWith(DEFAULT_AVATAR)) img.src = DEFAULT_AVATAR;
	};
</script>

<div
	bind:clientWidth={width}
	bind:clientHeight={height}
	class="grid h-full w-full content-start justify-center"
	style:grid-template-columns="repeat({Math.max(1, layout.columns)}, {layout.size}px)"
	style:grid-auto-rows="{layout.size}px"
	style:gap="{gap}px"
	role="group"
	aria-label={label}
	data-pocket={id}
	data-count={avatars.length}
>
	{#each avatars as avatar (avatar.key)}
		<button
			type="button"
			class="relative block rounded-full p-0"
			style:width="{layout.size}px"
			style:height="{layout.size}px"
			title={avatar.name}
			aria-label={avatar.name}
			data-avatar-key={avatar.key}
			data-pocket={id}
			onclick={() => onpick(avatar.key)}
			in:flyIn={{ from: () => source(avatar.key, id), delay: delayOf(avatar.key), reduced }}
			out:shrinkOut={{ reduced }}
			animate:flip={{ duration: reduced ? 0 : 300 }}
		>
			<img
				class="h-full w-full rounded-full border-2 border-white bg-white object-cover shadow-md"
				src={avatar.picture || DEFAULT_AVATAR}
				alt=""
				draggable={false}
				onerror={showDefault}
			/>
		</button>
	{/each}
</div>
