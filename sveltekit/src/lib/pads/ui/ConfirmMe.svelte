<!--
	@component
	"Are you Bluey?": the one confirm a pad asks, once, when it is set up for someone. A big
	picture, then Yes, that's me! or No. It is a modal dialog, so the midnight reload waits for it.
-->
<script lang="ts">
	import type { TapGuard } from './tapGuard.ts';
	import Picture from './Picture.svelte';

	interface Props {
		name: string;
		/** the full-size picture */
		picture: string;
		/** the screen's tap guard: a double tap on the picture can't land on Yes */
		taps: TapGuard;
		onYes: () => void;
		onNo: () => void;
	}

	let { name, picture, taps, onYes, onNo }: Props = $props();
</script>

<!-- a tap beside the dialog is No -->
<div
	class="backdrop"
	role="presentation"
	onclick={(event) => event.target === event.currentTarget && taps.tap('confirm:no') && onNo()}
>
	<div
		class="confirm"
		role="dialog"
		aria-modal="true"
		aria-labelledby="confirm-me-title"
		tabindex="-1"
		{@attach (node) => node.focus()}
		data-confirm-me
		onkeydown={(event) => {
			if (event.key === 'Escape') onNo();
		}}
	>
		<Picture src={picture} class="confirm-picture" />
		<h2 id="confirm-me-title">Are you {name}?</h2>
		<div class="buttons">
			<button
				type="button"
				class="yes"
				data-confirm-yes
				onclick={() => taps.tap('confirm:yes') && onYes()}
			>
				Yes, that's me!
			</button>
			<button
				type="button"
				class="no"
				data-confirm-no
				onclick={() => taps.tap('confirm:no') && onNo()}
			>
				No
			</button>
		</div>
	</div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 30;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgb(40 34 20 / 0.45);
	}
	.confirm {
		display: flex;
		width: min(28rem, 100%);
		max-height: 100%;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		overflow: auto;
		padding: 1.5rem;
		border-radius: 1.5rem;
		background: #fffdf5;
		box-shadow: 0 10px 30px rgb(0 0 0 / 0.3);
		outline: none;
	}
	.confirm :global(.confirm-picture) {
		width: min(220px, 45vmin);
		height: min(220px, 45vmin);
		border: 4px solid #d8d2c4;
	}
	h2 {
		font-size: clamp(1.6rem, 6vmin, 2.4rem);
		font-weight: 800;
		line-height: 1.15;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.buttons {
		display: flex;
		width: 100%;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.75rem;
	}
	.buttons button {
		min-height: 88px;
		border-radius: 1.25rem;
		font-size: clamp(1.2rem, 4.5vmin, 1.6rem);
		font-weight: 800;
		touch-action: manipulation;
	}
	.yes {
		flex: 2 1 12rem;
		background: #1f8a3b;
		color: white;
		box-shadow: 0 3px 0 #146129;
	}
	.no {
		flex: 1 1 6rem;
		border: 3px solid #b9b4a8;
		background: #fffefa;
		color: #3d382c;
	}
</style>
