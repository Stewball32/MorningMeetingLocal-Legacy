<!--
	@component
	The small "Change question" control in the corner of the Question of the Day: it opens two
	choices, "Random again" and "Find". The slide asks first when the question has answers.
-->
<script lang="ts">
	import Dices from '@lucide/svelte/icons/dices';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';

	interface Props {
		/** a choice was tapped */
		onchange: (kind: 'random' | 'find') => void;
	}

	let { onchange }: Props = $props();

	let open = $state(false);
	let box: HTMLElement | undefined = $state();
	const choose = (kind: 'random' | 'find') => {
		open = false;
		onchange(kind);
	};
	// a tap anywhere else closes the choices
	const onWindowClick = (event: MouseEvent) => {
		if (open && box && event.target instanceof Node && !box.contains(event.target)) open = false;
	};
	const item =
		'btn text-size-2 flex w-full items-center justify-start gap-[0.4em] rounded-xl px-[0.6em] py-[0.35em] font-bold whitespace-nowrap hover:bg-black/5';
</script>

<svelte:window onclick={onWindowClick} />

<div
	bind:this={box}
	class="absolute bottom-[14%] left-[0.4%] z-20 flex h-[72%] items-center"
	data-change-question
>
	<button
		type="button"
		class="btn preset-tonal-surface text-size-1 flex items-center gap-[0.35em] rounded-full border-2 px-[0.8em] py-[0.3em] font-bold"
		aria-expanded={open}
		aria-haspopup="true"
		data-change-question-button
		onclick={() => (open = !open)}
	>
		<RefreshCw class="size-[1em]" strokeWidth={2.5} aria-hidden="true" />
		Change question
	</button>
	{#if open}
		<div
			class="absolute bottom-full left-0 mb-[0.3em] flex flex-col gap-[0.2em] rounded-2xl border-2 bg-white p-[0.3em] shadow-xl"
			data-change-question-choices
		>
			<button type="button" class={item} data-change="random" onclick={() => choose('random')}>
				<Dices class="size-[1.1em]" aria-hidden="true" />
				Random again
			</button>
			<button type="button" class={item} data-change="find" onclick={() => choose('find')}>
				<Search class="size-[1.1em]" aria-hidden="true" />
				Find
			</button>
		</div>
	{/if}
</div>
