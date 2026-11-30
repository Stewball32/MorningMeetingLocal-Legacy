<!--
	@component
	The 10th tile on the board's Feelings screen, after Mad: "A lot of Feelings!" (a student's
	words). A person with 4 or more picks sits here once, instead of on each of their faces. It is
	not a choice: it looks different from the faces (a rainbow border, a cluster of faces), it is
	never on a pad or in the sheet, and tapping it does nothing. Only the avatars in it can be
	tapped (their sheet shows every pick). Like every pocket it is empty until Show.
-->
<script lang="ts">
	import { LOTS_POCKET } from '../protocol.ts';
	import AvatarPocket, { type PocketAvatar } from './AvatarPocket.svelte';
	import type { Box } from './flight.ts';

	interface Props {
		/** "A lot of Feelings!" */
		label: string;
		/** its picture (/feelings/lots.svg) */
		picture: string;
		revealed: boolean;
		avatars: readonly PocketAvatar[];
		max: number;
		onpick: (key: string) => void;
		source?: (key: string, pocket: string) => Box | undefined;
		delayOf?: (key: string) => number;
		reduced?: boolean;
		/** the names' size under the avatars (px) */
		nameFont?: number;
	}

	let {
		label,
		picture,
		revealed,
		avatars,
		max,
		onpick,
		source,
		delayOf,
		reduced = false,
		nameFont
	}: Props = $props();

	const RAINBOW =
		'conic-gradient(from 200deg, #d64541, #ee8a2c, #f2c230, #3fa55b, #3b7fd4, #8c5cc7, #d64541)';
</script>

<div
	class="relative flex h-full min-h-0 w-full min-w-0 flex-col rounded-3xl border-[6px] border-transparent"
	style:background="linear-gradient(#fffdf5, #fffdf5) padding-box, {RAINBOW} border-box"
	data-lots
>
	<!-- not a button: it picks nothing -->
	<div
		class="flex min-h-0 w-full shrink-0 flex-col items-center justify-center gap-[2%] px-[3%] pt-[3%]"
		style:height={revealed ? '47%' : '67%'}
	>
		<img
			class="aspect-square min-h-0 flex-1 object-contain"
			src={picture}
			alt=""
			draggable={false}
		/>
		<span class="text-size-1 shrink-0 text-center leading-none font-black" data-lots-label>
			{label}
		</span>
	</div>
	{#if revealed}
		<span
			class="text-size-2 absolute -top-[0.6em] -right-[0.6em] flex aspect-square h-[1.75em] items-center justify-center rounded-full border-4 border-[#8c5cc7] bg-white leading-none font-black shadow"
			data-tile-count={avatars.length}
		>
			{avatars.length}
		</span>
	{/if}
	<div
		class="m-[4%] mt-[2%] min-h-0 flex-1 rounded-2xl border-2 border-dashed border-[#8c5cc7]/50 bg-[#8c5cc7]/8 p-[3%]"
	>
		<AvatarPocket
			id={LOTS_POCKET}
			{avatars}
			{max}
			{onpick}
			{source}
			{delayOf}
			{reduced}
			{nameFont}
			label={`${label}: ${avatars.length}`}
		/>
	</div>
</div>
