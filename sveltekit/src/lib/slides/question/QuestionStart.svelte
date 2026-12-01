<!--
	@component
	The Question of the Day before a question is picked today: the title and two big buttons,
	"Random question" (a die: a question in random picks, those never asked first) and "Find a
	question" (a magnifier: a search over every question, seasonal ones too). Also shown when
	today's question was deleted, with a line saying so.
-->
<script lang="ts">
	import Dices from '@lucide/svelte/icons/dices';
	import Search from '@lucide/svelte/icons/search';

	interface Props {
		/** a line under the title (today's question was deleted), or '' */
		line?: string;
		/** a note under the buttons (none in random picks, no questions yet), or '' */
		note?: string;
		/** there is a question in random picks */
		canRandom: boolean;
		/** the questions are loaded */
		ready: boolean;
		onrandom: () => void;
		onfind: () => void;
	}

	let { line = '', note = '', canRandom, ready, onrandom, onfind }: Props = $props();

	const button =
		'btn text-size-4 flex h-full w-[38%] flex-col items-center justify-center gap-[0.3em] rounded-[2rem] border-4 px-[0.8em] leading-tight font-black whitespace-normal text-white shadow-lg hover:brightness-105 active:scale-[0.98] disabled:opacity-50';
</script>

<div class="flex h-full w-full flex-col items-center" data-question-start>
	<header class="flex h-[30%] w-full flex-col items-center justify-end">
		<h1 class="text-size-8 text-center leading-none font-black">Question of the Day</h1>
		<p class="text-size-3 mt-[0.4em] min-h-[1.3em] text-center font-semibold opacity-75">
			{line}
		</p>
	</header>
	<div class="flex h-[42%] w-full items-center justify-center gap-[6%] pt-[2%]">
		<button
			type="button"
			class="{button} preset-filled-primary-500 border-primary-700"
			disabled={!ready || !canRandom}
			data-random-question
			onclick={onrandom}
		>
			<Dices class="size-[2.2em]" strokeWidth={2} aria-hidden="true" />
			Random question
		</button>
		<button
			type="button"
			class="{button} preset-filled-secondary-500 border-secondary-700"
			disabled={!ready}
			data-find-a-question
			onclick={onfind}
		>
			<Search class="size-[2.2em]" strokeWidth={2.25} aria-hidden="true" />
			Find a question
		</button>
	</div>
	<p
		class="text-size-2 mt-[2%] min-h-[1.5em] w-[80%] text-center font-semibold"
		aria-live="polite"
		data-question-note
	>
		{#if !ready}
			Loading the questions…
		{:else}
			{note}
		{/if}
	</p>
</div>
