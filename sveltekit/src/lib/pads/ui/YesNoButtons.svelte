<!--
	@component
	A yes-or-no question on a pad (the Question of the Day: layout 'yesno'): two huge buttons side
	by side, Yes (green, a check) on the left and No (red, a cross) on the right, as on the board.
	A pick gets a thick ring in its colour and a badge on its top left corner: "Mine!" with the
	child's tiny picture in Me mode, the person's tiny picture and a check in Helper mode. One pick:
	tapping the other one switches, tapping the picked one again takes it off (the parent applies
	the 0.4 s rule and saves). The buttons are sized from the box they are given (fill it with
	flex-1 / min-h-0): nothing scrolls, in either orientation.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { COLOR_CSS, type PadChoice } from '../protocol.ts';
	import ChoiceMark from './ChoiceMark.svelte';

	interface Props {
		/** the two choices (YES_NO_CHOICES) */
		choices: readonly PadChoice[];
		/** the ids picked (ringed) */
		picked: readonly string[];
		badge: 'mine' | 'theirs';
		/** the answerer's tiny picture, in the badge */
		avatar?: string;
		onTap: (id: string) => void;
	}

	let { choices, picked, badge, avatar, onTap }: Props = $props();

	let avatarFailed = $state(false);
	const colorOf = (choice: PadChoice) => (choice.color ? COLOR_CSS[choice.color] : COLOR_CSS.gray);
</script>

<div class="yesno-box" data-yesno-buttons>
	<div class="yesno-row">
		{#each choices as choice (choice.id)}
			{@const on = picked.includes(choice.id)}
			<button
				type="button"
				class={['yesno', { picked: on }]}
				style:--color={colorOf(choice)}
				aria-pressed={on}
				aria-label={on && badge === 'mine' ? `${choice.label}: mine!` : choice.label}
				data-choice={choice.id}
				onclick={() => onTap(choice.id)}
			>
				<span class="mark" aria-hidden="true">
					<ChoiceMark id={choice.id} class="mark-icon" strokeWidth={3.5} />
				</span>
				<span class="label">{choice.label}</span>
				{#if on}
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
		{/each}
	</div>
</div>

<style>
	.yesno-box {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		width: 100%;
		overflow: hidden;
		padding: 12px;
		container-type: size;
	}
	.yesno-row {
		display: flex;
		width: 100%;
		height: 100%;
		align-items: center;
		justify-content: center;
		gap: 4cqmin;
	}
	.yesno {
		position: relative;
		display: flex;
		/* two side by side, as big as the box lets them be, a little taller than wide at most */
		width: min(44cqw, 92cqh);
		height: min(92cqh, 56cqw);
		flex-shrink: 0;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4%;
		border: max(4px, 1.4cqmin) solid color-mix(in srgb, var(--color) 55%, #b9b4a8);
		border-bottom-width: max(8px, 2.6cqmin);
		border-bottom-color: var(--color);
		border-radius: max(18px, 6cqmin);
		background: #fffefa;
		color: #1f1b14;
		box-shadow: 0 2px 0 rgb(0 0 0 / 0.08);
		container-type: size;
		transition:
			transform 0.08s ease-out,
			background-color 0.12s;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	/* a tall, narrow box (a phone held upright): one above the other, Yes first, so each is as big
	   as half the screen rather than a narrow strip */
	@container (aspect-ratio < 3 / 4) {
		.yesno-row {
			flex-direction: column;
		}
		.yesno {
			width: min(94cqw, 70cqh);
			height: min(46cqh, 84cqw);
		}
	}
	.yesno:active {
		transform: scale(0.97);
	}
	.yesno:focus-visible {
		outline: 4px solid #3b7fd4;
		outline-offset: 2px;
	}
	.picked {
		border-color: var(--color);
		border-width: max(8px, 2.6cqmin);
		background: color-mix(in srgb, var(--color) 16%, white);
		box-shadow: 0 0 0 max(4px, 1.2cqmin) color-mix(in srgb, var(--color) 35%, white);
	}
	.mark {
		display: flex;
		width: min(58cqw, 52cqh);
		height: min(58cqw, 52cqh);
		align-items: center;
		justify-content: center;
		border-radius: 9999px;
		background: var(--color);
		color: white;
	}
	.mark :global(.mark-icon) {
		width: 72%;
		height: 72%;
	}
	.label {
		max-width: 100%;
		overflow: hidden;
		font-size: max(20px, min(24cqw, 17cqh));
		font-weight: 800;
		line-height: 1.15;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pick-badge {
		position: absolute;
		top: -8px;
		left: -8px;
		display: flex;
		align-items: center;
		gap: 0.2em;
		padding: 0.15em 0.5em 0.15em 0.15em;
		border-radius: 9999px;
		/* the pick's own colour (a green badge on No would read as Yes) */
		background: color-mix(in srgb, var(--color) 82%, black);
		color: white;
		font-size: clamp(13px, 9cqw, 22px);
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
