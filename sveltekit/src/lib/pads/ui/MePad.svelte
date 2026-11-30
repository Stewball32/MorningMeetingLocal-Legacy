<!--
	@component
	Me mode: a child's own pad (or a guest's, for the day). Their picture and name at the top, then:
	- while the board has a question open: the prompt and the faces. A tap picks a feeling, another
	  tap takes it off, any number of them, each saved at once. Under the faces "Saved! Now look at
	  the board." once something is picked, or "A lot of Feelings!" from 4 picks; nothing with none.
	  The faces wait for today's answers to be in: a tap before the saved picks are known would
	  replace them;
	- while no question is open: "Look at the board!", and what they said today;
	- while they aren't on today's list: "You're marked not here today" (it can't answer).
	When the board taps Show, "Look at the board!" flashes big for 3 s. Pads are silent.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { IconRecord, Person } from '#lib/pb/types.ts';
	import { SMALL_PICTURE } from '#lib/slides/people.ts';
	import { FEELINGS, FEELINGS_KEY } from '../feelings.ts';
	import type { LiveAnswers } from '../liveAnswers.svelte.ts';
	import type { PadStatus } from '../padLive.svelte.ts';
	import { meLine, padDateLabel } from '../padView.ts';
	import {
		answererKey,
		answererLook,
		drawnLayout,
		findAnswerer,
		picksOf,
		type Answerer,
		type PadQuestion
	} from '../protocol.ts';
	import AnswersLoading from './AnswersLoading.svelte';
	import AwayCard from './AwayCard.svelte';
	import ChoiceGrid from './ChoiceGrid.svelte';
	import ConnectionDot from './ConnectionDot.svelte';
	import HoldButton from './HoldButton.svelte';
	import LookAtBoard from './LookAtBoard.svelte';
	import NotConnected from './NotConnected.svelte';
	import NotSetUp from './NotSetUp.svelte';
	import Picture from './Picture.svelte';
	import PromptPicture from './PromptPicture.svelte';
	import { TapGuard } from './tapGuard.ts';
	import YesNoButtons from './YesNoButtons.svelte';

	/** How long "Look at the board!" shows when the board taps Show. */
	const FLASH_MS = 3000;

	interface Props {
		answerer: Answerer;
		/** the question the pad shows, or null ("Look at the board!") */
		question: PadQuestion | null;
		/** who the question invites (invitedAnswerers of its `who`) */
		invited: readonly Answerer[];
		/** false: a student or teacher who isn't on today's list (the "not here" card) */
		here: boolean;
		/** the board shows the answers to the question (the eye) */
		revealed: boolean;
		answers: LiveAnswers;
		status: PadStatus;
		peopleById: ReadonlyMap<string, Person>;
		icons: ReadonlyMap<string, IconRecord>;
		today: string;
		onNotMe: () => void;
	}

	let {
		answerer,
		question,
		invited,
		here,
		revealed,
		answers,
		status,
		peopleById,
		icons,
		today,
		onNotMe
	}: Props = $props();

	const taps = new TapGuard();

	const key = $derived(answererKey(answerer));
	const look = $derived(answererLook(answerer, peopleById, icons, SMALL_PICTURE));
	/** this person as the question invites them: only then can the pad save */
	const me = $derived(question ? findAnswerer(invited, key) : undefined);
	const value = $derived(question ? answers.valueOf(question.key, key) : null);
	const picked = $derived(picksOf(value));
	const pending = $derived(question ? answers.isPending(question.key, key) : false);
	const line = $derived(question ? meLine(value, question, pending) : { kind: 'none' as const });
	/** what they said today (Feelings), in the faces' order */
	const said = $derived.by(() => {
		const ids = new Set(picksOf(answers.valueOf(FEELINGS_KEY, key)));
		return FEELINGS.filter((feeling) => ids.has(feeling.id));
	});

	const tap = (id: string) => {
		// (no faces are shown before today's answers are in; this keeps it so)
		if (!question || !me || !answers.loaded || !taps.tap(`face:${id}`)) return;
		answers.toggle({ question, answerer: me, choiceId: id, by: 'self' });
	};

	// Show: "Look at the board!" flashes for 3 s (only when it changes while the pad is open)
	let flashing = $state(false);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;
	let seen: { key: string | undefined; revealed: boolean } | undefined;
	$effect(() => {
		const now = { key: question?.key, revealed };
		untrack(() => {
			if (seen && now.key && now.key === seen.key && now.revealed && !seen.revealed) {
				flashing = true;
				clearTimeout(flashTimer);
				flashTimer = setTimeout(() => {
					flashing = false;
					taps.holdAll();
				}, FLASH_MS);
			}
			seen = now;
		});
	});
	$effect(() => () => clearTimeout(flashTimer));

	// the screen changes under a finger (a new question, Show or Hide, marked here): taps wait
	let shownScreen: string | undefined;
	$effect(() => {
		const screen = `${question?.key}|${revealed}|${!!me}|${here}`;
		if (shownScreen !== undefined && screen !== shownScreen) untrack(() => taps.holdAll());
		shownScreen = screen;
	});
</script>

<div class="me-pad" data-me-pad={key}>
	<header>
		<Picture src={look.picture} class="me-picture" />
		<span class="who" data-me-name>{look.name}</span>
		<ConnectionDot {status} />
		<HoldButton label="Not me" onHold={onNotMe} />
	</header>

	<main>
		{#if answers.status === 'noCollection'}
			<NotSetUp />
		{:else if !here}
			<AwayCard name={look.name} />
		{:else if question && me}
			<h1 class="prompt" data-prompt>
				<PromptPicture src={question.picture} />{question.prompt}
			</h1>
			{#if question.hint}
				<p class="hint">{question.hint}</p>
			{/if}
			{#if answers.loaded}
				{#if drawnLayout(question) === 'yesno'}
					<YesNoButtons
						choices={question.choices}
						{picked}
						badge="mine"
						avatar={look.picture}
						onTap={tap}
					/>
				{:else}
					<ChoiceGrid
						choices={question.choices}
						{picked}
						badge="mine"
						avatar={look.picture}
						onTap={tap}
					/>
				{/if}
				<p class="line" data-line={line.kind} aria-live="polite">
					{#if line.kind === 'lots'}
						<span class="lots">{line.text}</span>
					{:else if line.kind === 'saved'}
						Saved! Now look at the board.
					{:else if line.kind === 'sending'}
						<span class="sending" aria-label="Saving">•</span>
					{/if}
				</p>
			{:else}
				<AnswersLoading />
			{/if}
		{:else}
			<LookAtBoard said={question ? [] : said} date={padDateLabel(today)} />
		{/if}
		<NotConnected since={answers.unsentSince} />
	</main>

	{#if flashing}
		<div class="flash" data-flash role="status">Look at the board!</div>
	{/if}
</div>

<style>
	.me-pad {
		position: relative;
		display: flex;
		height: 100%;
		min-height: 0;
		flex-direction: column;
	}
	header {
		display: flex;
		height: 60px;
		flex-shrink: 0;
		align-items: center;
		gap: 0.6rem;
		padding: 0 0.6rem;
		border-bottom: 2px solid #ece6d6;
	}
	header :global(.me-picture) {
		width: 44px;
		height: 44px;
	}
	.who {
		flex: 1 1 0;
		min-width: 0;
		overflow: hidden;
		font-size: 1.3rem;
		font-weight: 800;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	main {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		flex-direction: column;
		align-items: center;
	}
	.prompt {
		flex-shrink: 0;
		padding: 0.5rem 0.75rem 0;
		font-size: clamp(1.4rem, 5vmin, 2.6rem);
		font-weight: 800;
		line-height: 1.15;
		text-align: center;
	}
	.hint {
		flex-shrink: 0;
		font-size: clamp(0.85rem, 2.4vmin, 1.1rem);
		color: #5b5547;
	}
	.line {
		display: flex;
		height: clamp(2.25rem, 7vmin, 3.5rem);
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		padding: 0 0.75rem;
		font-size: clamp(1.1rem, 4vmin, 1.9rem);
		font-weight: 800;
		color: #1f6b33;
		text-align: center;
	}
	.lots {
		background: linear-gradient(90deg, #d64541, #ee8a2c, #c99a06, #3fa55b, #3b7fd4, #8c5cc7);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}
	.sending {
		color: #b9b4a8;
		font-size: 2rem;
	}
	.flash {
		position: absolute;
		inset: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: rgb(255 253 245 / 0.94);
		font-size: clamp(2.5rem, 12vmin, 6rem);
		font-weight: 800;
		line-height: 1.05;
		text-align: center;
		color: #2f6fcb;
	}
	@media (min-width: 700px) and (min-height: 700px) {
		header {
			height: 76px;
		}
		.who {
			font-size: 1.6rem;
		}
	}
	@media (max-height: 460px) {
		header {
			height: 48px;
		}
		.prompt {
			padding-top: 0.25rem;
			font-size: 1.3rem;
		}
	}
	/* a phone on its side: the question sits in the header row, between the name and Not me, and
	   the hint (for adults) is left out, so the faces keep the height (at least 100 px) */
	@media (orientation: landscape) and (max-height: 460px) {
		header {
			height: 48px;
			gap: 0.5rem;
			padding: 0 0.5rem;
		}
		header :global(.me-picture) {
			width: 34px;
			height: 34px;
		}
		.who {
			max-width: 24%;
			margin-right: auto;
			font-size: 1.15rem;
		}
		.prompt {
			position: absolute;
			top: 0;
			left: 50%;
			max-width: 42%;
			overflow: hidden;
			padding: 0;
			font-size: 1.15rem;
			line-height: 48px;
			text-overflow: ellipsis;
			white-space: nowrap;
			transform: translateX(-50%);
		}
		.hint {
			display: none;
		}
		.line {
			height: 30px;
			font-size: 1.1rem;
		}
	}
</style>
