<!--
	@component
	Helper mode: an adult answers for others (their phone, or a shared iPad they hold).
	- The bar lists everyone invited today (HelperBar); tap a face to jump to that person.
	- The body asks about one person: their big picture, "How does Cora feel today?", the faces
	  (their picks ringed; a tap picks or takes off, saved at once), and the big Next → to the next
	  person in the bar without an answer, wrapping round. Next with nothing picked just moves on.
	  When nobody else is left: "No one else left to ask." (the person on screen hasn't answered),
	  or "No one left to ask. Tap a face to change an answer." (they have too).
	- While no question is open, the bar stays and the body says "Waiting for the board…".
	The 0.4 s rule: a double tap on Next moves once, and whenever the person changes (Next, a jump,
	or their leaving the bar) the faces wait 0.4 s, so a tap can't land on the next person.
	Nobody is chosen, and no faces are shown, until today's answers are in: the Helper never starts
	on someone who already answered, and a tap can't replace picks it doesn't know yet.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { IconRecord, Person } from '#lib/pb/types.ts';
	import { SMALL_PICTURE } from '#lib/slides/people.ts';
	import { FEELINGS_QUESTION } from '../feelings.ts';
	import type { LiveAnswers } from '../liveAnswers.svelte.ts';
	import type { PadStatus } from '../padLive.svelte.ts';
	import { barMark, nextToAsk, padDateLabel, startAt, type BarItem } from '../padView.ts';
	import {
		answererKey,
		answererLook,
		askFor,
		drawnLayout,
		findAnswerer,
		picksOf,
		type Answerer,
		type AnswererKey,
		type PadQuestion
	} from '../protocol.ts';
	import AnswersLoading from './AnswersLoading.svelte';
	import ChoiceGrid from './ChoiceGrid.svelte';
	import ConnectionDot from './ConnectionDot.svelte';
	import HelperBar from './HelperBar.svelte';
	import HoldButton from './HoldButton.svelte';
	import LookAtBoard from './LookAtBoard.svelte';
	import NextButton from './NextButton.svelte';
	import NotConnected from './NotConnected.svelte';
	import NotSetUp from './NotSetUp.svelte';
	import Picture from './Picture.svelte';
	import PromptPicture from './PromptPicture.svelte';
	import { TapGuard } from './tapGuard.ts';
	import YesNoButtons from './YesNoButtons.svelte';

	interface Props {
		/** the question the pad shows, or null ("Waiting for the board…") */
		question: PadQuestion | null;
		/** everyone invited, in the board's order (the question's `who`, or 'present') */
		invited: readonly Answerer[];
		/** the board shows the answers (the eye): the bar shows everyone's picks */
		revealed: boolean;
		answers: LiveAnswers;
		status: PadStatus;
		peopleById: ReadonlyMap<string, Person>;
		icons: ReadonlyMap<string, IconRecord>;
		today: string;
		onLeave: () => void;
	}

	let { question, invited, revealed, answers, status, peopleById, icons, today, onLeave }: Props =
		$props();

	const taps = new TapGuard();

	// The bar's checks follow the question on the pads, or the last one shown (Feelings at first).
	let lastQuestion: Pick<PadQuestion, 'key' | 'round' | 'choices' | 'lots' | 'layout'> = {
		...FEELINGS_QUESTION,
		round: 0
	};
	const barQuestion = $derived.by(() => {
		if (question) lastQuestion = question;
		return lastQuestion;
	});
	/** who has an answer (as this device shows it) */
	const answered = $derived(answers.current(barQuestion.key, barQuestion.round));
	const answeredCount = $derived(invited.filter((a) => answered.has(answererKey(a))).length);
	const items: BarItem[] = $derived(
		invited.map((answerer) => {
			const look = answererLook(answerer, peopleById, icons, SMALL_PICTURE);
			return {
				key: look.key,
				name: look.name,
				picture: look.picture,
				mark: barMark(answered.get(look.key), question, revealed && !!question)
			};
		})
	);

	// The person the Helper is on. At first, once today's answers are in: the first without an
	// answer. When they leave the bar (marked absent, a check-in taken back): the first without an
	// answer from where they were. That changes the screen under the finger, so taps wait 0.4 s.
	let chosen: AnswererKey | undefined = $state();
	let lastIndex = 0;
	const person = $derived(chosen ? findAnswerer(invited, chosen) : undefined);
	$effect(() => {
		const list = invited;
		if (person) {
			lastIndex = list.indexOf(person);
			return;
		}
		if (!answers.loaded) return;
		const start = untrack(() => startAt(list, answered, lastIndex));
		const key = start && answererKey(start);
		if (key === chosen) return;
		// (a first choice changes nothing under a finger: no faces were shown)
		if (chosen !== undefined) untrack(() => taps.holdAll());
		chosen = key;
	});

	const personLook = $derived(person && answererLook(person, peopleById, icons));
	const picked = $derived(question && person ? picksOf(answers.valueOf(question.key, person)) : []);
	const next = $derived(person ? nextToAsk(invited, answered, answererKey(person)) : undefined);
	const nextName = $derived(next ? answererLook(next, peopleById, icons).name : undefined);

	const goTo = (key: AnswererKey) => {
		if (key === chosen) return;
		chosen = key;
		// the screen changes under the finger: the faces wait 0.4 s
		taps.holdAll();
	};
	const onNext = () => {
		if (!next || !taps.tap('next')) return;
		goTo(answererKey(next));
	};
	const onPick = (key: AnswererKey) => {
		if (!taps.tap(`bar:${key}`)) return;
		goTo(key);
	};
	const tap = (id: string) => {
		// (no faces are shown before today's answers are in; this keeps it so)
		if (!question || !person || !answers.loaded || !taps.tap(`face:${id}`)) return;
		answers.toggle({ question, answerer: person, choiceId: id, by: 'helper' });
	};

	// a new question, Show or Hide: taps wait 0.4 s
	let shownScreen: string | undefined;
	$effect(() => {
		const screen = `${question?.key}|${revealed}`;
		if (shownScreen !== undefined && screen !== shownScreen) untrack(() => taps.holdAll());
		shownScreen = screen;
	});
</script>

<div class="helper-pad" data-helper-pad>
	<header>
		<span class="title">Helping</span>
		<ConnectionDot {status} />
		<span class="count" data-answered-count>{answeredCount} answered</span>
		<HoldButton label="Stop helping" onHold={onLeave} />
	</header>

	<HelperBar
		{items}
		current={chosen}
		choices={barQuestion.choices}
		yesNo={drawnLayout(barQuestion) === 'yesno'}
		{onPick}
	/>

	<main>
		{#if answers.status === 'noCollection'}
			<NotSetUp />
		{:else if !question}
			<LookAtBoard message="Waiting for the board…" date={padDateLabel(today)} />
		{:else if !answers.loaded}
			<AnswersLoading />
		{:else if !person || !personLook}
			<p class="nobody">Nobody is on today's list yet.</p>
		{:else}
			<div class="ask">
				<div class="pic">
					<Picture src={personLook.picture} class="helper-picture" />
				</div>
				<h1 class="prompt" data-prompt>
					<PromptPicture src={question.picture} />{askFor(question, personLook.name)}
				</h1>
				<div class="faces">
					{#if drawnLayout(question) === 'yesno'}
						<YesNoButtons
							choices={question.choices}
							{picked}
							badge="theirs"
							avatar={answererLook(person, peopleById, icons, SMALL_PICTURE).picture}
							onTap={tap}
						/>
					{:else}
						<ChoiceGrid
							choices={question.choices}
							{picked}
							badge="theirs"
							avatar={answererLook(person, peopleById, icons, SMALL_PICTURE).picture}
							onTap={tap}
						/>
					{/if}
				</div>
				<div class="next">
					<NextButton {nextName} answered={answered.has(answererKey(person))} {onNext} />
				</div>
			</div>
		{/if}
		<NotConnected since={answers.unsentSince} />
	</main>
</div>

<style>
	.helper-pad {
		--bar-face: 64px;
		--pic: 112px;
		--next-height: 96px;
		display: flex;
		height: 100%;
		min-height: 0;
		flex-direction: column;
	}
	header {
		display: flex;
		height: 52px;
		flex-shrink: 0;
		align-items: center;
		gap: 0.6rem;
		padding: 0 0.6rem;
	}
	.title {
		font-size: 1.25rem;
		font-weight: 800;
	}
	.count {
		flex: 1 1 0;
		min-width: 0;
		overflow: hidden;
		font-size: 1rem;
		font-weight: 600;
		text-align: right;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: #4b4639;
	}
	main {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		flex-direction: column;
		border-top: 2px solid #ece6d6;
	}
	.nobody {
		padding: 2rem 1rem;
		text-align: center;
		font-size: 1.25rem;
	}
	/* portrait: the picture over the question, the faces, Next at the thumb */
	.ask {
		display: grid;
		flex: 1 1 0;
		min-height: 0;
		grid-template-areas: 'pic' 'prompt' 'grid' 'next';
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto auto minmax(0, 1fr) auto;
		padding: 0.5rem 0.75rem 0.75rem;
	}
	.pic {
		grid-area: pic;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
	}
	.pic :global(.helper-picture) {
		width: var(--pic);
		height: var(--pic);
		border: 3px solid #d8d2c4;
	}
	.prompt {
		grid-area: prompt;
		align-self: center;
		padding: 0.25rem 0.5rem 0;
		font-size: clamp(1.3rem, 4.6vmin, 2.4rem);
		font-weight: 800;
		line-height: 1.15;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.faces {
		grid-area: grid;
		display: flex;
		min-height: 0;
		flex-direction: column;
	}
	.next {
		grid-area: next;
	}
	/* a narrow phone (an iPhone SE): the header's words a little closer, so "25 answered" fits
	   beside Stop helping (and wraps rather than being cut, if it ever has to) */
	@media (max-width: 400px) {
		header {
			gap: 0.4rem;
			padding: 0 0.5rem;
		}
		.title {
			font-size: 1.1rem;
		}
		.count {
			line-height: 1.1;
			white-space: normal;
		}
	}
	/* a small phone: the picture sits beside the question, so the faces and Next still fit */
	@media (orientation: portrait) and (max-height: 760px) {
		.helper-pad {
			--bar-face: 52px;
			--pic: 60px;
			--next-height: 80px;
		}
		.ask {
			grid-template-areas: 'pic prompt' 'grid grid' 'next next';
			grid-template-columns: auto minmax(0, 1fr);
			grid-template-rows: auto minmax(0, 1fr) auto;
		}
		.prompt {
			text-align: left;
		}
	}
	@media (orientation: portrait) and (max-height: 600px) {
		.helper-pad {
			--bar-face: 40px;
			--pic: 40px;
			--next-height: 64px;
		}
		header {
			height: 44px;
		}
		.ask {
			padding-top: 0.25rem;
			padding-bottom: 0.5rem;
		}
		.prompt {
			font-size: 1.15rem;
		}
	}
	/* on its side: the person, the question and Next on the left, the faces on the right, with
	   the whole height (Safari's bars take some of it) */
	@media (orientation: landscape) {
		.helper-pad {
			--pic: min(180px, 24vh);
			--next-height: 88px;
		}
		.ask {
			grid-template-areas: 'pic grid' 'prompt grid' 'next grid';
			grid-template-columns: minmax(180px, 30%) minmax(0, 1fr);
			grid-template-rows: auto minmax(0, 1fr) auto;
			column-gap: 1rem;
		}
		.prompt {
			align-self: start;
			min-height: 0;
			overflow: hidden;
			padding: 0.5rem 0.25rem 0;
		}
		/* the left side is narrow: the next person's name goes on to more lines rather than being
		   cut ("Next: Grandma / Rose"), and Next grows with it (there is room above it) */
		.next :global([data-next]) {
			height: auto;
			min-height: var(--next-height);
			padding-block: 0.4rem;
		}
		.next :global([data-next] .name) {
			line-height: 1.1;
			text-align: center;
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
	/* a phone on its side: a narrower left side, a smaller bar, so the faces stay at least 88 px */
	@media (orientation: landscape) and (max-height: 500px) {
		.helper-pad {
			--bar-face: 36px;
			--pic: 44px;
			--next-height: 64px;
		}
		header {
			height: 36px;
		}
		header :global([data-hold-button]) {
			min-height: 34px;
			padding-block: 0;
		}
		.helper-pad :global([data-helper-bar]) {
			padding-top: 0.15rem;
			padding-bottom: 0.1rem;
		}
		.ask {
			grid-template-columns: minmax(112px, 18%) minmax(0, 1fr);
			column-gap: 0.5rem;
			padding: 0.25rem 0.5rem 0.5rem;
		}
		.next :global([data-next]) {
			padding: 0 0.5rem;
			font-size: 1.05rem;
		}
		.next :global([data-next] .name) {
			line-height: 1.1;
			text-align: center;
			white-space: normal;
		}
		.prompt {
			padding-top: 0.25rem;
			font-size: 1rem;
		}
	}
</style>
