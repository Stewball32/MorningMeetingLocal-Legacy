<!--
	@component
	What a pad shows while no question is open: "Look at the board!" (Me mode, with what the child
	said today, if anything) or "Waiting for the board…" (Helper). The pad's own date sits small in
	a corner, so a pad with a wrong clock can be spotted.
-->
<script lang="ts">
	import Tv from '@lucide/svelte/icons/tv';
	import type { PadChoice } from '../protocol.ts';

	interface Props {
		message?: string;
		/** what this person picked today, in the order of the choices ("Today you said:") */
		said?: readonly PadChoice[];
		/** the pad's own date, e.g. "Mon, Nov 30" */
		date: string;
	}

	let { message = 'Look at the board!', said = [], date }: Props = $props();
</script>

<section class="look" data-look-at-board>
	<Tv class="tv" aria-hidden="true" strokeWidth={1.75} />
	<h1 class="message">{message}</h1>
	{#if said.length}
		<div class="said" data-today-said>
			<h2>Today you said:</h2>
			<ul>
				{#each said as choice (choice.id)}
					<li>
						{#if choice.picture}
							<img src={choice.picture} alt="" draggable={false} />
						{/if}
						<span>{choice.label}</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
	<p class="date" data-pad-date>{date}</p>
</section>

<style>
	.look {
		position: relative;
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		width: 100%;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 1rem 1rem 2.5rem;
		text-align: center;
		overflow: hidden;
	}
	.look :global(.tv) {
		width: clamp(64px, 18vmin, 160px);
		height: clamp(64px, 18vmin, 160px);
		color: #3b7fd4;
	}
	.message {
		font-size: clamp(2rem, 7vmin, 4rem);
		font-weight: 800;
		line-height: 1.1;
	}
	.said h2 {
		margin-bottom: 0.5rem;
		font-size: clamp(1.1rem, 3.5vmin, 1.75rem);
		font-weight: 700;
	}
	.said ul {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem 1rem;
	}
	.said li {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: clamp(1rem, 3vmin, 1.5rem);
		font-weight: 700;
	}
	.said img {
		width: clamp(36px, 8vmin, 64px);
		height: clamp(36px, 8vmin, 64px);
	}
	.date {
		position: absolute;
		right: 0.75rem;
		bottom: 0.5rem;
		font-size: 0.85rem;
		color: #6b6556;
	}
</style>
