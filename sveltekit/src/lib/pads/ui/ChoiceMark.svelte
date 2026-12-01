<!--
	@component
	The mark of a choice that has no picture of its own: a check for Yes and a cross for No (the
	Question of the Day, #lib/pads/qotd.ts), drawn in the current text colour; any other choice
	without a picture gets a plain dot. The board's columns and sheet, the pads' Yes and No buttons
	and the Helper bar draw them, so Yes and No look the same everywhere.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import { NO, YES } from '../qotd.ts';

	interface Props {
		/** the choice's id */
		id: string;
		class?: string;
		strokeWidth?: number;
	}

	let { id, class: className = '', strokeWidth = 3.5 }: Props = $props();
</script>

{#if id === YES}
	<Check class={className} {strokeWidth} aria-hidden="true" data-mark="yes" />
{:else if id === NO}
	<X class={className} {strokeWidth} aria-hidden="true" data-mark="no" />
{:else}
	<span
		class="inline-block aspect-square rounded-full bg-current {className}"
		aria-hidden="true"
		data-mark="dot"
	></span>
{/if}
