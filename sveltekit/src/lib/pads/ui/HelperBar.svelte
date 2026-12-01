<!--
	@component
	The Helper's bar: everyone invited today, in the board's order (students, teachers, then the
	guests in check-in order), as small pictures with names. It scrolls sideways and keeps the
	person the Helper is on in view. Tap a face to jump to that person.

	Before the board shows the answers, someone who answered only gets a check; after Show, the tiny
	faces of their picks, or one "A lot of Feelings!" badge for 4 or more. So the bar doesn't give
	answers away early. On a yes-or-no question (`yesNo`) that check is blue: after Show, Yes is a
	green check and No a red cross, and a green check before it would read as "they all said Yes".
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { prefersReducedMotion } from 'svelte/motion';
	import { LOTS_OF_FEELINGS_PICTURE } from '../feelings.ts';
	import type { BarItem } from '../padView.ts';
	import { COLOR_CSS, type AnswererKey, type PadChoice } from '../protocol.ts';
	import ChoiceMark from './ChoiceMark.svelte';
	import Picture from './Picture.svelte';

	interface Props {
		items: readonly BarItem[];
		/** the person the Helper is on */
		current: AnswererKey | undefined;
		/** the question's choices (the tiny faces' pictures) */
		choices: readonly PadChoice[];
		/** a yes-or-no question (the Question of the Day): the check before Show is blue */
		yesNo?: boolean;
		onPick: (key: AnswererKey) => void;
	}

	let { items, current, choices, yesNo = false, onPick }: Props = $props();

	const pictures = $derived(new Map(choices.map((choice) => [choice.id, choice])));
	let scroller: HTMLElement | undefined = $state();

	// keep the current person in view (centred when the bar scrolls)
	$effect(() => {
		const key = current;
		if (!scroller || !key) return;
		const button = scroller.querySelector<HTMLElement>(`[data-person="${CSS.escape(key)}"]`);
		if (!button) return;
		const left = button.offsetLeft - (scroller.clientWidth - button.offsetWidth) / 2;
		scroller.scrollTo?.({
			left: Math.max(0, left),
			behavior: prefersReducedMotion.current ? 'auto' : 'smooth'
		});
	});
</script>

<div class="bar" bind:this={scroller} data-helper-bar>
	{#each items as item (item.key)}
		<button
			type="button"
			class={['person', { current: item.key === current }]}
			aria-current={item.key === current ? 'true' : undefined}
			aria-label={`${item.name}${item.mark.kind === 'none' ? '' : ': answered'}`}
			data-person={item.key}
			data-mark={item.mark.kind}
			onclick={() => onPick(item.key)}
		>
			<span class="picture">
				<Picture src={item.picture} class="bar-face" />
				{#if item.mark.kind === 'check'}
					<span
						class="check"
						style:background-color={yesNo ? COLOR_CSS.blue : undefined}
						aria-hidden="true"
						data-check={yesNo ? 'answered' : undefined}
					>
						<Check strokeWidth={4} />
					</span>
				{:else if item.mark.kind === 'lots'}
					<span class="lots" title={item.mark.label} data-lots-badge>
						<img src={LOTS_OF_FEELINGS_PICTURE} alt={item.mark.label} draggable={false} />
					</span>
				{:else if item.mark.kind === 'picks'}
					<span class="picks" aria-hidden="true" data-picks={item.mark.ids.join(' ')}>
						{#each item.mark.ids as id (id)}
							{@const choice = pictures.get(id)}
							{#if choice?.picture}
								<img src={choice.picture} alt="" draggable={false} />
							{:else if choice}
								<!-- a choice without a picture (Yes, No): its mark in its colour -->
								<span
									class="mark"
									style:background-color={COLOR_CSS[choice.color ?? 'gray']}
									data-pick-mark={id}
								>
									<ChoiceMark {id} strokeWidth={4} />
								</span>
							{/if}
						{/each}
					</span>
				{/if}
			</span>
			<span class="name">{item.name}</span>
		</button>
	{/each}
</div>

<style>
	.bar {
		display: flex;
		width: 100%;
		flex-shrink: 0;
		gap: 0.25rem;
		overflow-x: auto;
		overflow-y: hidden;
		padding: 0.35rem 0.5rem 0.25rem;
		scrollbar-width: none;
		overscroll-behavior-x: contain;
		touch-action: pan-x;
	}
	.bar::-webkit-scrollbar {
		display: none;
	}
	.person {
		display: flex;
		width: calc(var(--bar-face, 64px) + 16px);
		flex-shrink: 0;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		padding: 3px 2px;
		border-radius: 0.9rem;
		-webkit-tap-highlight-color: transparent;
	}
	.current {
		background: #dbe8fb;
		box-shadow: inset 0 0 0 3px #2f6fcb;
	}
	.picture {
		position: relative;
		display: block;
		width: var(--bar-face, 64px);
		height: var(--bar-face, 64px);
	}
	.picture :global(.bar-face) {
		width: 100%;
		height: 100%;
		border: 2px solid #d8d2c4;
	}
	.check {
		position: absolute;
		right: -4px;
		bottom: -2px;
		display: flex;
		width: 22px;
		height: 22px;
		align-items: center;
		justify-content: center;
		border: 2px solid white;
		border-radius: 9999px;
		background: #3fa55b;
		color: white;
	}
	.check :global(svg) {
		width: 14px;
		height: 14px;
	}
	.lots {
		position: absolute;
		right: -6px;
		bottom: -4px;
		width: 30px;
		height: 30px;
		border-radius: 9999px;
		background: white;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.3);
	}
	.lots img {
		width: 100%;
		height: 100%;
	}
	.picks {
		position: absolute;
		right: -6px;
		bottom: -4px;
		display: flex;
	}
	.picks img {
		width: 22px;
		height: 22px;
		margin-left: -8px;
		border-radius: 9999px;
		background: white;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.3);
	}
	.picks .mark {
		display: flex;
		width: 26px;
		height: 26px;
		align-items: center;
		justify-content: center;
		margin-left: -8px;
		border: 2px solid white;
		border-radius: 9999px;
		color: white;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.3);
	}
	.picks .mark :global(svg) {
		width: 16px;
		height: 16px;
	}
	.name {
		max-width: 100%;
		overflow: hidden;
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.15;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.current .name {
		font-weight: 800;
	}
</style>
