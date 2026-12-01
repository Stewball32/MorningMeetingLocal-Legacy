<!--
	@component
	The name over a counting screen's "?" box ("Students", "Yes"), with the hint switch before it
	when the box has one: on, the pictures above are shown to count; off, the number ("?" until
	it is right). Taken from How Many People? (PeopleAddition).
-->
<script lang="ts">
	import { Switch } from '@skeletonlabs/skeleton-svelte';
	import GripHorizontal from '@lucide/svelte/icons/grip-horizontal';
	import Hash from '@lucide/svelte/icons/hash';
	import type { Snippet } from 'svelte';

	interface Props {
		/** the hint switch, when the box has one: on shows the pictures */
		hint?: { checked: boolean; ontoggle: () => void };
		/** the name (none: an empty line, so the box lines up with its neighbours) */
		children?: Snippet;
	}

	let { hint, children }: Props = $props();

	// Skeleton 5's Switch ships base-layer styles for a sliding pill (fixed w/h, padding, moving
	// thumb); these utilities override them to keep v3's `compact` look: a round button that
	// is as tall as half the label line, with the thumb filling it and the icon swapped.
	const hintSwitchClass = 'inline-flex h-1/2 items-center gap-4';
	const hintStateClass =
		'preset-filled-surface-200-800 data-[state=checked]:preset-filled-primary-500';
	const hintControlClass = `${hintStateClass} flex aspect-square h-full w-auto cursor-pointer items-center justify-center rounded-full p-0 hover:brightness-90 dark:hover:brightness-110`;
	const hintThumbClass = `${hintStateClass} flex aspect-square h-full transform-none cursor-pointer items-center justify-center rounded-full transition duration-200 ease-in-out`;
</script>

<h1
	class="text-size-4 hidden w-full items-center justify-center truncate px-[10%] text-center font-semibold text-nowrap sm:flex"
>
	{#if hint}
		<Switch
			name="one"
			class={hintSwitchClass}
			checked={hint.checked}
			onCheckedChange={() => {
				hint.ontoggle();
			}}
		>
			<Switch.HiddenInput />
			<Switch.Control class={hintControlClass}>
				<Switch.Thumb class={hintThumbClass}>
					<span class="pointer-events-none">
						{#if hint.checked}<GripHorizontal size="20" />{:else}<Hash size="20" />{/if}
					</span>
				</Switch.Thumb>
			</Switch.Control>
		</Switch>
	{/if}
	{#if children}{@render children()}{:else}&nbsp;{/if}
</h1>
