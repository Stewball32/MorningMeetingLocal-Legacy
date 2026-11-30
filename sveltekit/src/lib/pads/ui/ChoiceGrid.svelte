<!--
	@component
	The choices of a question (the nine feelings) as big tiles that always fit the room the pad
	has: 3 x 3, or 5 + 4 when that makes them bigger on a wide, short screen (a phone on its side).
	Nothing scrolls: the tiles are sized from the box it is given (fill it with flex-1 / min-h-0).
-->
<script lang="ts">
	import { gridFit } from '../padView.ts';
	import type { PadChoice } from '../protocol.ts';
	import ChoiceTile from './ChoiceTile.svelte';

	interface Props {
		choices: readonly PadChoice[];
		/** the ids picked (shown ringed) */
		picked: readonly string[];
		badge: 'mine' | 'theirs';
		avatar?: string;
		onTap: (id: string) => void;
		/** the largest tile, px */
		max?: number;
	}

	let { choices, picked, badge, avatar, onTap, max = 220 }: Props = $props();

	/** room around the grid for the badges that stick out of the corner tiles (6 px) and a
	 *  picked tile's ring */
	const EDGE = 8;
	const GAP = 10;
	/** clientWidth / clientHeight are rounded: a box of 469.6 px says 470, and 5 tiles of 470
	 *  would wrap. Keep a little spare. */
	const SPARE = 2;

	let width = $state(0);
	let height = $state(0);
	const fit = $derived.by(() => {
		const found = gridFit(width - 2 * EDGE - SPARE, height - 2 * EDGE - SPARE, {
			count: choices.length,
			gap: GAP,
			max
		});
		// not laid out yet (or a test without layout): a phone's size
		return found.size > 0
			? found
			: { cols: 3, rows: Math.ceil(choices.length / 3), size: 100, height: 100 };
	});
	const pickedSet = $derived(new Set(picked));
</script>

<div class="choice-box" bind:clientWidth={width} bind:clientHeight={height}>
	<div
		class="choice-grid"
		style:width="{fit.cols * fit.size + (fit.cols - 1) * GAP}px"
		style:gap="{GAP}px"
		data-choice-grid
		data-cols={fit.cols}
		data-size={fit.size}
	>
		{#each choices as choice (choice.id)}
			<ChoiceTile
				{choice}
				picked={pickedSet.has(choice.id)}
				size={fit.size}
				height={fit.height}
				{badge}
				{avatar}
				onTap={() => onTap(choice.id)}
			/>
		{/each}
	</div>
</div>

<style>
	.choice-box {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		width: 100%;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		padding: 8px;
	}
	.choice-grid {
		display: flex;
		flex-shrink: 0;
		flex-wrap: wrap;
		justify-content: center;
	}
</style>
