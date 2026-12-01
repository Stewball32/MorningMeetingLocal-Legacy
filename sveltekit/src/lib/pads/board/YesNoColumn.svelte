<!--
	@component
	One of the Question of the Day's two big columns on the board: Yes (green, a check) or No
	(red, a cross), with its pocket under the heading, where the avatars of the people who said
	it sit after Show (with how many on top). Before Show the pocket is empty. Built like the
	Feelings screen's FaceTile, on the same AvatarPocket.

	Tapping the heading picks nothing: answering starts with a person (their picture). It wiggles,
	and the screen says "Tap your picture first!" (`onface`).
-->
<script lang="ts">
	import { COLOR_CSS, type PadChoice } from '../protocol.ts';
	import ChoiceMark from '../ui/ChoiceMark.svelte';
	import AvatarPocket, { type PocketAvatar } from './AvatarPocket.svelte';
	import type { Box } from './flight.ts';

	interface Props {
		choice: PadChoice;
		/** the answers are shown (the eye): the pocket and the count */
		revealed: boolean;
		/** who sits in this column (none while hidden) */
		avatars: readonly PocketAvatar[];
		/** the biggest an avatar gets (px) */
		max: number;
		/** a tap on the heading (not a choice: answering starts with a picture) */
		onface?: () => void;
		/** a tap on an avatar */
		onpick: (key: string) => void;
		source?: (key: string, pocket: string) => Box | undefined;
		delayOf?: (key: string) => number;
		reduced?: boolean;
		/** the names' size under the avatars (px) */
		nameFont?: number;
		/** the names stay while the avatars can be at least this big with them (px) */
		namedLeast?: number;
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
		nameFont,
		namedLeast
	}: Props = $props();

	const color = $derived(choice.color ? COLOR_CSS[choice.color] : COLOR_CSS.gray);
	let wiggling = $state(false);
	const tapHeading = () => {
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
	data-yesno={choice.id}
>
	<button
		type="button"
		class={[
			'text-size-6 flex min-h-0 w-full shrink-0 items-center justify-center gap-[0.3em] rounded-t-[1.25rem] px-[4%] pt-[2%] leading-none font-black',
			{ wiggle: wiggling }
		]}
		style:height={revealed ? '24%' : '42%'}
		aria-label={choice.label}
		data-yesno-heading={choice.id}
		onclick={tapHeading}
		onanimationend={() => (wiggling = false)}
	>
		<span
			class="flex aspect-square h-[1.1em] max-h-full shrink-0 items-center justify-center rounded-full text-white shadow"
			style:background-color={color}
		>
			<ChoiceMark id={choice.id} class="size-[70%]" strokeWidth={4} />
		</span>
		<span style:color>{choice.label}</span>
	</button>
	{#if revealed}
		<!-- how many sit here -->
		<span
			class="text-size-3 absolute -top-[0.55em] -right-[0.55em] flex aspect-square h-[1.75em] items-center justify-center rounded-full border-4 bg-white leading-none font-black shadow"
			style:border-color={color}
			data-tile-count={avatars.length}
		>
			{avatars.length}
		</span>
	{/if}
	<!-- the pocket -->
	<div
		class="m-[3%] mt-[1%] min-h-0 flex-1 rounded-2xl border-2 border-dashed p-[2.5%]"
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
			{namedLeast}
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
			transform: rotate(-3deg);
		}
		40% {
			transform: rotate(3deg);
		}
		60% {
			transform: rotate(-2deg);
		}
		80% {
			transform: rotate(1deg);
		}
	}
</style>
