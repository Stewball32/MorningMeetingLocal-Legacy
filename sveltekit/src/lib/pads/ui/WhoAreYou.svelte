<!--
	@component
	"Who are you?": how a pad is set up for someone, once. Pictures first, names always.
	- Every active student (in the board's order), then the teachers, then "Guests today" (every
	  guest checked in today, in check-in order, earlier visitors too: the picture and name the
	  guest screen shows), then "Not here today" (marked absent: faded, still tappable, so a pad can
	  be set up after school).
	- A tap asks "Are you Bluey?" (ConfirmMe). At the bottom: "I'm helping: answer for others".
	It follows attendance and check-ins live (the lists come from the page).
-->
<script lang="ts">
	import HandHelping from '@lucide/svelte/icons/hand-helping';
	import { answererLook, answererKey, type Answerer } from '../protocol.ts';
	import type { IconRecord, Person } from '#lib/pb/types.ts';
	import { SMALL_PICTURE } from '#lib/slides/people.ts';
	import ConfirmMe from './ConfirmMe.svelte';
	import Picture from './Picture.svelte';
	import { TapGuard } from './tapGuard.ts';

	interface Props {
		students: readonly Person[];
		teachers: readonly Person[];
		/** today's guests, in check-in order (guestAnswerers) */
		guests: readonly Answerer[];
		/** marked absent today */
		away: readonly Person[];
		peopleById: ReadonlyMap<string, Person>;
		icons: ReadonlyMap<string, IconRecord>;
		/** "Yes, that's me!" */
		onChoose: (answerer: Answerer) => void;
		/** "I'm helping: answer for others" */
		onHelper: () => void;
	}

	let { students, teachers, guests, away, peopleById, icons, onChoose, onHelper }: Props = $props();

	const taps = new TapGuard();

	const groups = $derived(
		[
			{ key: 'students', title: '', answerers: students.map((person) => ({ person })) },
			{ key: 'teachers', title: 'Teachers', answerers: teachers.map((person) => ({ person })) },
			{ key: 'guests', title: 'Guests today', answerers: [...guests] },
			{ key: 'away', title: 'Not here today', answerers: away.map((person) => ({ person })) }
		].filter((group) => group.answerers.length > 0)
	);

	/** the one being asked "Are you …?" */
	let asking: Answerer | undefined = $state();
	const askingLook = $derived(asking && answererLook(asking, peopleById, icons));

	const choose = (answerer: Answerer) => {
		if (!taps.tap(`person:${answererKey(answerer)}`)) return;
		asking = answerer;
		// the screen changes under the finger: a double tap can't answer the question
		taps.holdAll();
	};
	const close = () => {
		asking = undefined;
		taps.holdAll();
	};
</script>

<section class="who" data-who-are-you>
	<h1>Who are you?</h1>
	<div class="list">
		{#each groups as group (group.key)}
			<div class={['who-group', { away: group.key === 'away' }]} data-group={group.key}>
				{#if group.title}
					<h2><span>{group.title}</span></h2>
				{/if}
				<ul>
					{#each group.answerers as answerer (answererKey(answerer))}
						{@const look = answererLook(answerer, peopleById, icons, SMALL_PICTURE)}
						<li>
							<button
								type="button"
								class="person"
								data-person={look.key}
								onclick={() => choose(answerer)}
							>
								<Picture src={look.picture} class="who-picture" />
								<span class="name">{look.name}</span>
							</button>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
		{#if groups.length === 0}
			<p class="empty">Nobody is on the list yet. Add people on the People page.</p>
		{/if}
		<button
			type="button"
			class="helper"
			data-helper-button
			onclick={() => taps.tap('helper') && onHelper()}
		>
			<HandHelping class="size-7 shrink-0" aria-hidden="true" />
			I'm helping: answer for others
		</button>
	</div>
</section>

{#if asking && askingLook}
	<ConfirmMe
		name={askingLook.name}
		picture={askingLook.picture}
		{taps}
		onYes={() => {
			const chosen = asking;
			close();
			if (chosen) onChoose(chosen);
		}}
		onNo={close}
	/>
{/if}

<style>
	.who {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		width: 100%;
		flex-direction: column;
	}
	h1 {
		flex-shrink: 0;
		padding: 0.75rem 1rem 0.25rem;
		font-size: clamp(1.8rem, 6vmin, 2.6rem);
		font-weight: 800;
		text-align: center;
	}
	.list {
		flex: 1 1 0;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0.5rem 0.75rem 1.5rem;
		-webkit-overflow-scrolling: touch;
	}
	.who-group + .who-group {
		margin-top: 0.75rem;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 0.5rem 0.25rem;
		font-size: 1.15rem;
		font-weight: 700;
		color: #4b4639;
	}
	h2::before,
	h2::after {
		content: '';
		flex: 1;
		border-top: 2px solid #d8d2c4;
	}
	.away h2::before,
	.away h2::after {
		border-top-style: dashed;
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
		gap: 0.5rem;
	}
	.person {
		display: flex;
		width: 100%;
		min-height: 88px;
		flex-direction: column;
		align-items: center;
		gap: 0.3rem;
		padding: 0.5rem 0.25rem;
		border: 3px solid #d8d2c4;
		border-radius: 1.1rem;
		background: #fffefa;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}
	.person:active {
		transform: scale(0.97);
	}
	.person :global(.who-picture) {
		width: min(96px, 22vw);
		height: min(96px, 22vw);
	}
	.name {
		max-width: 100%;
		font-size: 1rem;
		font-weight: 700;
		line-height: 1.15;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.away .person {
		opacity: 0.55;
		border-style: dashed;
	}
	.empty {
		padding: 2rem 1rem;
		text-align: center;
	}
	.helper {
		display: flex;
		width: 100%;
		min-height: 88px;
		align-items: center;
		justify-content: center;
		gap: 0.6rem;
		margin-top: 1.25rem;
		padding: 0.5rem 1rem;
		border: 3px solid #2f6fcb;
		border-radius: 1.25rem;
		background: #e8f0fc;
		color: #1f4f96;
		font-size: 1.25rem;
		font-weight: 800;
		touch-action: manipulation;
	}
</style>
