<!--
	@component
	"Find a question", on the slide's own screen: a search over every question, the holiday and
	seasonal ones (not in random picks) too. Each one shows its text, its picture or video
	thumbnail, and when it was last asked. A tap picks it (`onpick`); the close button, a tap
	outside or Escape closes it without a change.

	A `role="dialog" aria-modal="true"` element, so the presenter's midnight reload waits for it.
	The slide's ← → arrows stay above it and page at once.
-->
<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { lastAskedText, searchQuestions } from '#lib/questions.ts';
	import QuestionThumb from './QuestionThumb.svelte';

	interface Props {
		/** every question (by text) */
		questions: readonly QuestionRecord[];
		videoMap: ReadonlyMap<string, VideoRecord>;
		/** the presenter's day (YYYY-MM-DD): "Asked today" */
		today: string;
		/** the question on the slide now, if any */
		current?: string;
		/** a tap on a question */
		onpick: (id: string) => void;
		onclose: () => void;
		/** prefers-reduced-motion */
		reduced?: boolean;
	}

	let { questions, videoMap, today, current, onpick, onclose, reduced = false }: Props = $props();

	let search = $state('');
	let searchBox: HTMLInputElement | undefined = $state();
	let dialog: HTMLElement | undefined = $state();
	const found = $derived(searchQuestions(questions, search));

	// The search box takes the focus when a keyboard is likely (a laptop); on a touch screen the
	// dialog does, so the on-screen keyboard only comes up when the box is tapped.
	onMount(() => {
		const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
		(fine && searchBox ? searchBox : dialog)?.focus();
	});
	const onBackdrop = (event: MouseEvent) => {
		if (event.target === event.currentTarget) onclose();
	};
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onclose();
		}
	};
</script>

<div
	class="bg-surface-50/75 absolute inset-0 z-30 flex items-center justify-center backdrop-blur-sm"
	role="presentation"
	onclick={onBackdrop}
	onkeydown={onKeydown}
	data-find-backdrop
	transition:fade={{ duration: reduced ? 0 : 120 }}
>
	<div
		bind:this={dialog}
		role="dialog"
		aria-modal="true"
		aria-labelledby="find-question-title"
		tabindex="-1"
		class="card flex h-[94%] w-[84%] flex-col gap-[1.5%] rounded-3xl border-2 bg-[#fffdf5] p-[1.5%] shadow-xl outline-none"
		data-find-question
	>
		<div class="flex h-[11%] shrink-0 items-center gap-[2%]">
			<h2 id="find-question-title" class="text-size-4 shrink-0 font-black">Find a question</h2>
			<label class="relative flex h-full min-w-0 flex-1 items-center">
				<span class="sr-only">Search the questions</span>
				<Search
					class="text-size-3 pointer-events-none absolute left-[0.7em] size-[1em] opacity-60"
					aria-hidden="true"
				/>
				<input
					bind:this={searchBox}
					bind:value={search}
					class="input text-size-3 h-full w-full rounded-full border-2 pr-[2.4em] pl-[2.2em]"
					type="text"
					inputmode="search"
					enterkeyhint="search"
					autocomplete="off"
					spellcheck="false"
					placeholder="Search…"
					data-find-search
				/>
				{#if search}
					<button
						type="button"
						class="btn-icon text-size-3 absolute right-[0.35em] aspect-square h-[80%] rounded-full hover:bg-black/10"
						aria-label="Clear the search"
						onclick={() => {
							search = '';
							searchBox?.focus();
						}}
					>
						<X class="size-[1em]" aria-hidden="true" strokeWidth={3} />
					</button>
				{/if}
			</label>
			<button
				type="button"
				class="btn preset-tonal text-size-3 aspect-square h-full shrink-0 rounded-full p-0"
				aria-label="Close"
				data-find-close
				onclick={onclose}
			>
				<X class="size-[1.1em]" aria-hidden="true" strokeWidth={3} />
			</button>
		</div>

		<div class="min-h-0 flex-1 overflow-y-auto pr-[0.5%]" data-find-results>
			{#if questions.length === 0}
				<div class="flex h-full flex-col items-center justify-center gap-[0.5em] text-center">
					<p class="text-size-4 font-bold">No questions yet.</p>
					<p class="text-size-2">Add some on the Questions page (Home → Questions).</p>
				</div>
			{:else if found.length === 0}
				<div class="flex h-full items-center justify-center text-center">
					<p class="text-size-3 font-bold">No question has “{search.trim()}”.</p>
				</div>
			{:else}
				<ul class="grid grid-cols-2 gap-[1.2%]" aria-label="Questions">
					{#each found as question (question.id)}
						<li>
							<button
								type="button"
								class={[
									'text-size-2 flex h-[3.6em] w-full items-center gap-[3%] rounded-2xl border-2 bg-white p-[0.25em] text-left shadow-sm hover:brightness-95',
									question.id === current
										? 'border-primary-500 ring-primary-300 ring-4'
										: 'border-surface-300'
								]}
								data-find-question-id={question.id}
								onclick={() => onpick(question.id)}
							>
								<QuestionThumb {question} {videoMap} />
								<span class="flex min-w-0 flex-1 flex-col gap-[0.2em]">
									<span class="line-clamp-2 leading-tight font-bold [overflow-wrap:anywhere]">
										{question.text}
									</span>
									<span class="flex flex-wrap gap-x-[0.8em] text-[0.6em] leading-tight opacity-75">
										<span data-find-asked>{lastAskedText(question.last_asked ?? '', today)}</span>
										{#if question.id === current}
											<span class="font-bold">Today's question</span>
										{/if}
										{#if !question.random}
											<span class="font-semibold" data-find-not-random>Not in random picks</span>
										{/if}
									</span>
								</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>
</div>
