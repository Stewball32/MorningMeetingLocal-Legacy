<!--
	@component
	One choice on a pad (a feeling): its picture and label in a square tile. A pick gets a thick
	green ring and a badge on the top left corner: "Mine!" with the child's tiny picture in Me
	mode, the person's tiny picture and a check in Helper mode (not the top right, where Tired has
	its "zZ" and Excited a sparkle). A tap picks or takes off (the parent applies the 0.4 s rule).
	When a tile is short (a phone on its side), the face gets smaller, never the label.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { COLOR_CSS, type PadChoice } from '../protocol.ts';

	interface Props {
		choice: PadChoice;
		picked: boolean;
		/** the tile's width, px */
		size: number;
		/** its height, px (the width by default) */
		height?: number;
		/** the badge on a pick: 'mine' ("Mine!", Me mode) or 'theirs' (a check, Helper mode) */
		badge: 'mine' | 'theirs';
		/** the answerer's tiny picture, in the badge */
		avatar?: string;
		onTap: () => void;
	}

	let { choice, picked, size, height = size, badge, avatar, onTap }: Props = $props();

	let avatarFailed = $state(false);
	const zone = $derived(choice.color ? COLOR_CSS[choice.color] : '#b9b4a8');
</script>

<button
	type="button"
	class={['choice-tile', { picked }]}
	style:width="{size}px"
	style:height="{height}px"
	style:--size="{size}px"
	style:--height="{height}px"
	style:--zone={zone}
	aria-pressed={picked}
	aria-label={picked && badge === 'mine' ? `${choice.label}: mine!` : choice.label}
	data-choice={choice.id}
	onclick={onTap}
>
	{#if choice.picture}
		<img class="face" src={choice.picture} alt="" draggable={false} />
	{:else}
		<span class="face swatch" aria-hidden="true"></span>
	{/if}
	<span class="choice-label">{choice.label}</span>
	{#if picked}
		<span class="pick-badge" data-badge={badge} aria-hidden="true">
			{#if avatar && !avatarFailed}
				<img
					class="tiny"
					src={avatar}
					alt=""
					draggable={false}
					onerror={() => (avatarFailed = true)}
				/>
			{/if}
			{#if badge === 'mine'}
				<span>Mine!</span>
			{:else}
				<Check class="check" strokeWidth={4} />
			{/if}
		</span>
	{/if}
</button>

<style>
	.choice-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: calc(var(--size) * 0.03);
		padding: calc(var(--size) * 0.06);
		border: max(3px, calc(var(--size) * 0.03)) solid #b9b4a8;
		border-bottom-color: var(--zone);
		border-bottom-width: max(6px, calc(var(--size) * 0.06));
		border-radius: calc(var(--size) * 0.16);
		background: #fffefa;
		color: #1f1b14;
		box-shadow: 0 2px 0 rgb(0 0 0 / 0.08);
		transition:
			transform 0.08s ease-out,
			background-color 0.12s;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.choice-tile:active {
		transform: scale(0.96);
	}
	.choice-tile:focus-visible {
		outline: 4px solid #3b7fd4;
		outline-offset: 2px;
	}
	.picked {
		border-color: #1f8a3b;
		border-width: max(6px, calc(var(--size) * 0.06));
		border-bottom-color: #1f8a3b;
		background: #e6f6e3;
		box-shadow: 0 0 0 max(2px, calc(var(--size) * 0.02)) #bfe8c3;
	}
	.face {
		width: min(calc(var(--size) * 0.66), calc(var(--height) * 0.58));
		height: min(calc(var(--size) * 0.66), calc(var(--height) * 0.58));
		/* a short tile shrinks the face (kept round), so the label always has its whole line */
		flex: 0 1 auto;
		min-height: 0;
		object-fit: contain;
		pointer-events: none;
	}
	.swatch {
		border-radius: 9999px;
		background: var(--zone);
	}
	.choice-label {
		max-width: 100%;
		flex-shrink: 0;
		overflow: hidden;
		font-size: max(13px, calc(var(--size) * 0.14));
		font-weight: 700;
		/* room for the tails of y and g ("Happy", "Silly") */
		line-height: 1.3;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pick-badge {
		position: absolute;
		top: -6px;
		left: -6px;
		display: flex;
		align-items: center;
		gap: 0.2em;
		padding: 0.15em 0.45em 0.15em 0.15em;
		border-radius: 9999px;
		background: #1f8a3b;
		color: white;
		font-size: clamp(11px, calc(var(--size) * 0.085), 17px);
		font-weight: 800;
		line-height: 1;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
		pointer-events: none;
	}
	.pick-badge[data-badge='theirs'] {
		padding-right: 0.25em;
	}
	.tiny {
		width: 1.8em;
		height: 1.8em;
		border-radius: 9999px;
		border: 2px solid white;
		object-fit: cover;
		background: #ece7da;
	}
	.pick-badge :global(.check) {
		width: 1.4em;
		height: 1.4em;
	}
</style>
