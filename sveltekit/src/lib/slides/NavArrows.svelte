<script lang="ts">
	import type { ClassDaily } from '#lib/pb/types.ts';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	interface NavArrowProps {
		classDaily: ClassDaily;
		page: number;
		totalSlides: number;
		positionClass?: string;
		leftDisabled?: boolean;
		rightDisabled?: boolean;
		/** drawn above a sheet over the slide (Feelings), so a tap on an arrow always pages */
		raised?: boolean;
		pageLeft: () => void;
		pageRight: () => void;
	}

	let {
		classDaily,
		page = 0,
		totalSlides = 1,
		positionClass = 'right-1 bottom-1',
		leftDisabled = $bindable(false),
		rightDisabled = $bindable(false),
		raised = false,
		pageLeft = () => {},
		pageRight = () => {}
	}: NavArrowProps = $props();

	const baseClass = 'h-1/12 absolute grid grid-cols-2 w-[8%] items-center justify-center';
</script>

<div class={`${baseClass} ${raised ? 'z-[35]' : 'z-10'} ${positionClass}`} data-nav-arrows>
	<button
		class="cursor-pointer disabled:cursor-not-allowed"
		onclick={pageLeft}
		disabled={leftDisabled}
	>
		<ArrowLeft class="h-full w-full hover:scale-110 active:scale-90" />
	</button>
	<button
		class="cursor-pointer disabled:cursor-not-allowed"
		onclick={pageRight}
		disabled={rightDisabled}
	>
		<ArrowRight class="h-full w-full hover:scale-110 active:scale-90 " />
	</button>
</div>
