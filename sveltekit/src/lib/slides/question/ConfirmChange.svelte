<!--
	@component
	Asked before changing a question someone answered: "Bluey and 5 others answered this one.
	Change it?", with "Change it" and "Keep it" (also Escape or a tap outside). Their answers stay
	with the old question; the new one starts empty.

	A `role="alertdialog" aria-modal="true"` element (the presenter's midnight reload waits for an
	open dialog).

	It covers the board and Find (z-30), but not the slide's ← → arrows (raised to z-[35] on the
	question): a tap on them pages at once, and the change isn't made, as with the sheet open.
-->
<script lang="ts">
	import { fade } from 'svelte/transition';

	interface Props {
		line: string;
		onyes: () => void;
		onno: () => void;
		reduced?: boolean;
	}

	let { line, onyes, onno, reduced = false }: Props = $props();

	// "Keep it" takes the focus: Enter by mistake changes nothing
	const focusOnOpen = (node: HTMLElement) => node.focus();
	const onBackdrop = (event: MouseEvent) => {
		if (event.target === event.currentTarget) onno();
	};
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onno();
		}
	};
</script>

<div
	class="bg-surface-50/75 absolute inset-0 z-[34] flex items-center justify-center backdrop-blur-sm"
	role="presentation"
	onclick={onBackdrop}
	onkeydown={onKeydown}
	transition:fade={{ duration: reduced ? 0 : 120 }}
>
	<div
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="change-question-line"
		class="card flex w-[56%] flex-col items-center gap-[1.2em] rounded-3xl border-2 bg-[#fffdf5] p-[2.5%] shadow-xl"
		data-confirm-change
	>
		<p id="change-question-line" class="text-size-4 text-center leading-tight font-black">
			{line}
		</p>
		<p class="text-size-1 -mt-[0.6em] text-center opacity-75">
			Their answers stay with this question; the new one starts empty.
		</p>
		<div class="flex w-full justify-center gap-[6%]">
			<button
				type="button"
				class="btn preset-filled-primary-500 text-size-3 rounded-full border-2 px-[1.2em] py-[0.3em] font-black"
				data-confirm-yes
				onclick={onyes}
			>
				Change it
			</button>
			<button
				{@attach focusOnOpen}
				type="button"
				class="btn preset-tonal-surface text-size-3 rounded-full border-2 px-[1.2em] py-[0.3em] font-black"
				data-confirm-no
				onclick={onno}
			>
				Keep it
			</button>
		</div>
	</div>
</div>
