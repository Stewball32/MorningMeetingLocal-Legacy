<!--
	@component
	The Feelings screen's picture row: everyone invited, in the board's order (students, teachers,
	then today's guests in check-in order), always in the same place: nobody leaves it when they
	answer. A picture with an answer gets a small, soft check (for the teacher: no sound, no
	animation, no count): green, or `checkColor` (the Question of the Day's is blue, so it doesn't
	look like its green Yes). One or two rows; with more people the pictures get smaller. Every
	picture has its name under it, never smaller than the stage's least name size (a long name gets
	a little smaller to fit, and the names use the row's spare width after Show). A tap on a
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
	import { nameSize, ROW_GAP_X, ROW_GAP_Y, ROW_NAME, rowItemWidth, rowLayout } from './layout.ts';

	interface Props {
		pictures: readonly RowPicture[];
		/** the biggest a picture gets (px) */
		max: number;
		/** the smallest a name gets (px; see nameLeast) */
		least?: number;
		/** a tap on a picture (none: the pictures can't be tapped) */
		onpick?: (key: string) => void;
		/** the check's colour (a CSS colour; none: the Feelings screen's soft green) */
		checkColor?: string;
	}

	let { pictures, max, least = 10, onpick, checkColor }: Props = $props();

	let width = $state(0);
	let height = $state(0);
	const layout = $derived(rowLayout(pictures.length, width, height, max, least));
	const size = $derived(layout.size);
	// (the item's box: the picture and its name, wider when the row has room to spare)
	const itemWidth = $derived(rowItemWidth(layout, width));
	const gapX = $derived(size * ROW_GAP_X);
	const gapY = $derived(size * ROW_GAP_Y);
	const rowWidth = $derived(layout.columns * itemWidth + Math.max(0, layout.columns - 1) * gapX);
	/** the names' size (px): with the pictures, but never under `least` */
	const nameFont = $derived(Math.max(least, size * ROW_NAME));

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
	<!-- (as wide as its rows, never squeezed narrower: then a row's last picture would wrap) -->
	<ul
		class="flex shrink-0 flex-wrap content-center justify-center"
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
							class={[
								'absolute -right-[6%] -bottom-[4%] flex aspect-square w-[34%] items-center justify-center rounded-full border-2 border-white text-white',
								{ 'bg-success-500/85': !checkColor }
							]}
							style:background-color={checkColor}
							aria-hidden="true"
							data-check
						>
							<Check class="size-[70%]" strokeWidth={3.5} />
						</span>
					{/if}
				</button>
				<span
					class="w-full truncate text-center leading-tight font-semibold"
					style:font-size="{nameSize(picture.name, itemWidth, nameFont)}px"
					data-row-name
				>
					{picture.name}
				</span>
			</li>
		{/each}
	</ul>
</div>
