<!--
	@component
	The rail: a cream sticky-note strip in the binder-ring margin left of the slide (the presenter
	layout's rail, scaled with the stage), shown only on Feelings and on the Question of the Day's
	question. Every other screen looks exactly as before.

	- The eye: Show / Hide the answers, shared by every presenter. Hidden by default; it never
	  pulses, counts or shows itself.
	- The pads: a green dot when the pads show this question. When they show another one: "Pads
	  are on: …" and a big "Show on pads".
	- For adults: "Not connected" when a tap on the board hasn't reached PocketBase for a while.

	Outside the presenter (no rail), it is drawn where it is.
-->
<script lang="ts">
	import { Portal } from '@skeletonlabs/skeleton-svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import { getStageContext } from '#lib/slides/stage.ts';
	import type { PadQuestion } from '../protocol.ts';

	interface Props {
		/** the answers are shown */
		revealed: boolean;
		/** the eye can be used (the answers have loaded once) */
		ready: boolean;
		/** the pads show this question */
		onPads: boolean;
		/** the question the pads show, when it isn't this one */
		other: PadQuestion | null;
		/** not connected: a tap here hasn't reached PocketBase for a while */
		unsent?: boolean;
		/** a tap on the eye */
		ontoggle: () => void;
		/** "Show on pads" */
		onshowonpads: () => void;
		/** what the eye shows and hides ("Show the feelings") */
		what?: string;
	}

	let {
		revealed,
		ready,
		onPads,
		other,
		unsent = false,
		ontoggle,
		onshowonpads,
		what = 'feelings'
	}: Props = $props();

	const stage = getStageContext();
	const target = $derived(stage?.railElement);
</script>

{#snippet rail()}
	<div
		class="[container-type:inline-size] pointer-events-auto absolute top-[8.5%] right-[4%] left-[4%] flex -rotate-1 flex-col items-center gap-[0.35em] rounded-xl bg-[#fff6c8] px-[6%] pt-[10%] pb-[12%] shadow-lg"
		data-pads-rail
	>
		<button
			type="button"
			class="btn flex aspect-square w-[86%] items-center justify-center rounded-full border-4 p-0 shadow disabled:opacity-40 {revealed
				? 'preset-filled-primary-500 border-primary-700'
				: 'border-surface-500 bg-white'}"
			aria-pressed={revealed}
			aria-label={revealed ? `Hide the ${what}` : `Show the ${what}`}
			disabled={!ready}
			data-eye={revealed ? 'shown' : 'hidden'}
			onclick={ontoggle}
		>
			{#if revealed}
				<EyeOff class="size-[55%]" strokeWidth={2.25} aria-hidden="true" />
			{:else}
				<Eye class="size-[55%]" strokeWidth={2.25} aria-hidden="true" />
			{/if}
		</button>
		<span class="text-[19cqw] leading-none font-black" aria-hidden="true">
			{revealed ? 'Hide' : 'Show'}
		</span>

		<span
			class="mt-[0.4em] flex items-center gap-[0.3em] text-[13cqw] leading-tight font-semibold"
			data-pads-status={onPads ? 'on' : other ? 'other' : 'off'}
		>
			<span
				class="inline-block aspect-square w-[0.8em] shrink-0 rounded-full border-2 {onPads
					? 'bg-success-500 border-success-700'
					: 'bg-surface-300 border-surface-500'}"
				aria-hidden="true"
			></span>
			{onPads ? 'On pads' : 'Not on pads'}
		</span>
		{#if other}
			<p class="text-center text-[13cqw] leading-tight" data-pads-other>
				Pads are on: <b>{other.prompt}</b>
			</p>
			<button
				type="button"
				class="btn preset-filled-primary-500 w-full rounded-xl px-[0.2em] py-[0.7em] text-[15cqw] leading-tight font-black whitespace-normal"
				data-show-on-pads
				onclick={onshowonpads}
			>
				Show on pads
			</button>
		{/if}
		{#if unsent}
			<p class="text-error-700 text-center text-[12cqw] leading-tight font-bold" data-unsent>
				Not connected
			</p>
		{/if}
	</div>
{/snippet}

{#if !stage}
	<!-- (outside the presenter: in place) -->
	<div class="relative h-[480px] w-34">{@render rail()}</div>
{:else if target}
	<!-- (in the presenter it waits for the rail to be mounted, rather than flash on the slide) -->
	<Portal {target}>
		{@render rail()}
	</Portal>
{/if}
