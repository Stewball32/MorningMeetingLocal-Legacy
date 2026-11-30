<!--
	@component
	The Helper's big Next → at the thumb: on to the next person in the bar who has no answer yet.
	When nobody else is left without one, a quiet line instead (information, not a celebration).
-->
<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	interface Props {
		/** who Next goes to; undefined: nobody else is left */
		nextName: string | undefined;
		onNext: () => void;
	}

	let { nextName, onNext }: Props = $props();
</script>

{#if nextName !== undefined}
	<button type="button" class="next" data-next onclick={onNext}>
		<span class="name">Next: {nextName}</span>
		<ArrowRight class="arrow" aria-hidden="true" strokeWidth={3} />
	</button>
{:else}
	<p class="nobody" data-nobody-left>No one left to ask. Tap a face to change an answer.</p>
{/if}

<style>
	.next {
		display: flex;
		width: 100%;
		height: var(--next-height, 96px);
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		gap: 0.5em;
		padding: 0 1rem;
		border-radius: 1.25rem;
		background: #2f6fcb;
		color: white;
		font-size: clamp(1.3rem, 4.5vmin, 2rem);
		font-weight: 800;
		box-shadow: 0 3px 0 #1f4f96;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}
	.next:active {
		transform: translateY(2px);
		box-shadow: 0 1px 0 #1f4f96;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.next :global(.arrow) {
		width: 1.2em;
		height: 1.2em;
		flex-shrink: 0;
	}
	.nobody {
		display: flex;
		width: 100%;
		min-height: var(--next-height, 96px);
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		padding: 0 1rem;
		text-align: center;
		font-size: clamp(1rem, 3vmin, 1.25rem);
		color: #5b5547;
	}
</style>
