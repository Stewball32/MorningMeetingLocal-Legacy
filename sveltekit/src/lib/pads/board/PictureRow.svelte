<!--
	@component
	The Feelings screen's picture row: everyone invited, in the board's order (students, teachers,
	then today's guests in check-in order), always in the same place: nobody leaves it when they
	answer. A picture with an answer gets a small, soft check (for the teacher: no sound, no
	animation, no count). One or two rows; with more people the pictures get smaller. A tap on a
	picture opens that person's sheet.
-->
<script module lang="ts">
	export interface RowPicture {
		/** the answerer's key ('p:…' or 'g:…') */
		key: string;
		name: string;
		/** a picture URL (the small copy) */
		picture: string;
		/** has a current answer: the small check */
		answered: boolean;
	}
</script>

<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { DEFAULT_AVATAR } from '#lib/slides/people.ts';
	import { ROW_ITEM_HEIGHT, ROW_ITEM_WIDTH, rowLayout } from './layout.ts';

	interface Props {
		pictures: readonly RowPicture[];
		/** the biggest a picture gets (px) */
		max: number;
		/** a tap on a picture (none: the pictures can't be tapped) */
		onpick?: (key: string) => void;
	}

	let { pictures, max, onpick }: Props = $props();

	let width = $state(0);
	let height = $state(0);
	const layout = $derived(rowLayout(pictures.length, width, height, max));
	const size = $derived(layout.size);
	// (the item's box: the picture and its name; the gaps make up the rest of ROW_ITEM_*)
	const itemWidth = $derived(size * (ROW_ITEM_WIDTH - 0.08));
	const gapX = $derived(size * 0.08);
	const gapY = $derived(size * (ROW_ITEM_HEIGHT - 1.3));
	const rowWidth = $derived(layout.columns * itemWidth + Math.max(0, layout.columns - 1) * gapX);

	// a picture that doesn't load shows the default avatar, once
	const showDefault = (event: Event) => {
		const img = event.currentTarget as HTMLImageElement;
		if (!img.src.endsWith(DEFAULT_AVATAR)) img.src = DEFAULT_AVATAR;
	};
</script>

<div
	bind:clientWidth={width}
	bind:clientHeight={height}
	class="flex h-full w-full items-center justify-center"
>
	<ul
		class="flex flex-wrap content-center justify-center"
		style:width={width > 0 ? `${Math.ceil(rowWidth) + 1}px` : '100%'}
		style:column-gap="{gapX}px"
		style:row-gap="{gapY}px"
		aria-label="Everyone"
		data-picture-row
		data-size={size}
		data-rows={layout.rows}
	>
		{#each pictures as picture (picture.key)}
			<li class="flex shrink-0 flex-col items-center" style:width="{itemWidth}px">
				<button
					type="button"
					class="relative block shrink-0 rounded-full p-0 disabled:cursor-default"
					style:width="{size}px"
					style:height="{size}px"
					title={picture.name}
					aria-label={picture.answered ? `${picture.name} (answered)` : picture.name}
					disabled={!onpick}
					data-row-key={picture.key}
					data-answered={picture.answered}
					onclick={() => onpick?.(picture.key)}
				>
					<img
						class="h-full w-full rounded-full border-2 border-white bg-white object-cover shadow"
						src={picture.picture || DEFAULT_AVATAR}
						alt=""
						draggable={false}
						onerror={showDefault}
					/>
					{#if picture.answered}
						<!-- the small, soft check: answered (the teacher's only sign before Show) -->
						<span
							class="bg-success-500/85 absolute -right-[6%] -bottom-[4%] flex aspect-square w-[34%] items-center justify-center rounded-full border-2 border-white text-white"
							aria-hidden="true"
							data-check
						>
							<Check class="size-[70%]" strokeWidth={3.5} />
						</span>
					{/if}
				</button>
				<span
					class="w-full truncate text-center leading-tight font-semibold"
					style:font-size="{Math.max(10, size * 0.2)}px"
					data-row-name
				>
					{picture.name}
				</span>
			</li>
		{/each}
	</ul>
</div>
