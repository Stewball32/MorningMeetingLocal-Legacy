<!--
	@component
	One feeling on the board's Feelings screen: its face and name in a card bordered with its
	zone colour, and under them its pocket, where the avatars of the people who picked it sit
	after Show (with how many in the corner). Before Show the pocket is empty.

	Tapping the face picks nothing: answering starts with a person (their picture). It wiggles,
	and the screen says "Tap your picture first!" (`onface`).
-->
<script lang="ts">
	import { COLOR_CSS, type PadChoice } from '../protocol.ts';
	import AvatarPocket, { type PocketAvatar } from './AvatarPocket.svelte';
	import type { Box } from './flight.ts';

	interface Props {
		choice: PadChoice;
		/** the answers are shown (the eye): the pocket and the count */
		revealed: boolean;
		/** who sits on this face (none while hidden) */
		avatars: readonly PocketAvatar[];
		/** the biggest an avatar gets (px) */
		max: number;
		/** a tap on the face itself (not a choice: answering starts with a picture) */
		onface?: () => void;
		/** a tap on an avatar */
		onpick: (key: string) => void;
		source?: (key: string, pocket: string) => Box | undefined;
		delayOf?: (key: string) => number;
		reduced?: boolean;
		/** the names' size under the avatars (px) */
		nameFont?: number;
	}

	let {
		choice,
		revealed,
		avatars,
		max,
		onface,
		onpick,
		source,
		delayOf,
		reduced = false,
		nameFont
	}: Props = $props();

	const color = $derived(choice.color ? COLOR_CSS[choice.color] : COLOR_CSS.gray);
	let wiggling = $state(false);
	const tapFace = () => {
		onface?.();
		if (reduced) return;
		// (again from the start, if it was still wiggling)
		wiggling = false;
		requestAnimationFrame(() => (wiggling = true));
	};
</script>

<div
	class="relative flex h-full min-h-0 w-full min-w-0 flex-col rounded-3xl border-4 bg-white/90"
	style:border-color={color}
	data-face={choice.id}
>
	<button
		type="button"
		class={[
			'flex min-h-0 w-full shrink-0 flex-col items-center justify-center gap-[2%] rounded-t-[1.25rem] px-[4%] pt-[3%]',
			{ wiggle: wiggling }
		]}
		style:height={revealed ? '47%' : '67%'}
		aria-label={choice.label}
		data-face-button={choice.id}
		onclick={tapFace}
		onanimationend={() => (wiggling = false)}
	>
		<img
			class="aspect-square min-h-0 flex-1 object-contain"
			src={choice.picture}
			alt=""
			draggable={false}
		/>
		<span class="text-size-2 shrink-0 leading-none font-bold">{choice.label}</span>
	</button>
	{#if revealed}
		<!-- how many sit here: the avatars on this face -->
		<span
			class="text-size-2 absolute -top-[0.55em] -right-[0.55em] flex aspect-square h-[1.75em] items-center justify-center rounded-full border-4 bg-white leading-none font-black shadow"
			style:border-color={color}
			data-tile-count={avatars.length}
		>
			{avatars.length}
		</span>
	{/if}
	<!-- the pocket -->
	<div
		class="m-[4%] mt-[2%] min-h-0 flex-1 rounded-2xl border-2 border-dashed p-[3%]"
		style:border-color="color-mix(in srgb, {color} 55%, transparent)"
		style:background-color="color-mix(in srgb, {color} 9%, transparent)"
	>
		<AvatarPocket
			id={choice.id}
			{avatars}
			{max}
			{onpick}
			{source}
			{delayOf}
			{reduced}
			{nameFont}
			label={`${choice.label}: ${avatars.length}`}
		/>
	</div>
</div>

<style>
	.wiggle {
		animation: wiggle 0.5s ease-in-out;
	}
	@keyframes wiggle {
		0%,
		100% {
			transform: rotate(0deg);
		}
		20% {
			transform: rotate(-4deg);
		}
		40% {
			transform: rotate(4deg);
		}
		60% {
			transform: rotate(-3deg);
		}
		80% {
			transform: rotate(2deg);
		}
	}
</style>
