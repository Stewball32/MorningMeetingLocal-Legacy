<!--
	@component
	A counting screen's "?" box: what was picked last ("?" before), green when right and red when
	wrong. A tap opens a popover of choices (the numbers around the answer, or the follow-up's
	signs); a wrong choice tried once stays red and can't be tried again, and once the box is right
	the others can't be tapped. Picking a choice closes the popover; the screen saves the guess and
	plays its sound (`onguess`). Taken from How Many People? (PeopleAddition), which draws its three
	boxes with it.
-->
<script lang="ts" generics="T extends string | number">
	import { Popover } from '@skeletonlabs/skeleton-svelte';
	import type { Snippet } from 'svelte';
	import { fade } from 'svelte/transition';
	import StagePortal from '#lib/slides/StagePortal.svelte';
	import { answerClass, boxLook, guessDisabled, optionLook } from './math.ts';

	interface Props {
		/** what the box shows (the last guess), or undefined: "?" */
		selected: T | undefined;
		/** the right answer */
		answer: T;
		/** the popover's choices, in order */
		options: readonly T[];
		/** every guess tried, newest first */
		guesses: readonly T[];
		/** a choice was picked (not when the box is already right) */
		onguess: (value: T) => void;
		/** the popover's columns */
		columns?: 2 | 3;
		/** how a choice is drawn (default: the value itself) */
		option?: Snippet<[T]>;
	}

	let { selected, answer, options, guesses, onguess, columns = 2, option }: Props = $props();

	let open = $state(false);
	const pick = (value: T) => {
		// (a right box stays as it is; its right answer can still be tapped, and nothing happens)
		if (selected == answer) return;
		open = false;
		onguess(value);
	};

	// Firefox leaves the text out of an aspect-square button's intrinsic width, so inside the
	// shrink-wrapped popover the options collapsed to slivers (~44px wide) with the numbers
	// spilling out. A length min-width equal to Chrome's natural square (the line height or the
	// digits, whichever is larger, plus the .btn padding of 0.25rem/1rem from app.css and the border) gives both browsers the same grid.
	// ABeeZee's digits are 0.6em wide (not 1ch: Firefox adds its synthetic-bold offset to ch on
	// bold text); each option button sets --option-digits.
	const optionMinWidthClass =
		'min-w-[calc(max(1lh+0.5rem,var(--option-digits)*0.6em+2rem)+6px)] md:min-w-[calc(max(1lh+0.5rem,var(--option-digits)*0.6em+2rem)+12px)]';
	// Skeleton 5's Popover is headless; v3 gave the arrow a 10px size and a surface-200 tip.
	const popoverArrowClass = '[--arrow-size:10px]';
	const popoverArrowTipClass = 'preset-filled-surface-300-700 !bg-surface-200 dark:!bg-surface-800';
	const gridClass = $derived(
		columns === 3 ? 'grid grid-cols-3 gap-2 md:gap-4' : 'grid grid-cols-2 gap-2 md:gap-4'
	);
</script>

<span class={answerClass(boxLook(selected, answer)) + ' w-[50%]'}>
	<Popover {open} onOpenChange={(e) => (open = e.open)} positioning={{ placement: 'top' }}>
		<Popover.Trigger class="btn text-size-8 h-full w-full font-black">
			{selected ?? '?'}
		</Popover.Trigger>
		<StagePortal>
			<Popover.Positioner>
				<Popover.Content>
					{#snippet element(attributes)}
						{#if !attributes.hidden}
							<div {...attributes} transition:fade={{ duration: 100 }}>
								<Popover.Arrow class={popoverArrowClass}>
									<Popover.ArrowTip class={popoverArrowTipClass} />
								</Popover.Arrow>
								<div class="preset-filled-surface-300-700 max-w-[600px] rounded-2xl p-4">
									<div class={gridClass}>
										{#each options as value (value)}
											<button
												class="{answerClass(
													optionLook(value, answer, guesses)
												)} {optionMinWidthClass}"
												style:--option-digits={String(value).length}
												disabled={guessDisabled(value, answer, selected, guesses)}
												onclick={() => pick(value)}
											>
												{#if option}
													{@render option(value)}
												{:else}
													{value}
												{/if}
											</button>
										{/each}
									</div>
								</div>
							</div>
						{/if}
					{/snippet}
				</Popover.Content>
			</Popover.Positioner>
		</StagePortal>
	</Popover>
</span>
