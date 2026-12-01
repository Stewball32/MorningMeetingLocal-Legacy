<!--
	@component
	The Question of the Day, the slide after the Calendar. Two pages, like the Calendar's:

	- Page 0, the question. Before one is picked today: "Random question" and "Find a question"
	  (QuestionStart, QuestionFind). With one: the question, its picture or video, the picture row,
	  the Yes and No columns (hidden until the eye), the answer sheet, and "Change question"
	  (QuestionBoard). The pick is saved in class_dailies.question, so every presenter shows it
	  live, and the question's last_asked becomes today. A question changed for another before
	  anyone answered it gets its last_asked back (it wasn't really asked; Random again still
	  leaves it out today). Those dates are saved until they are right: a save that couldn't
	  reach PocketBase is sent again.
	- Page 1, the follow-up: "Do more people say Yes or No?" (FollowUp). Opening it shows the
	  answers (the eye's Show). With no question picked (or today's deleted) it says "Pick a
	  question first!".

	→ and ← are never held. The pads show the question while page 0 shows it, and "Look at the
	board!" otherwise. Each screen keeps its own page; it starts on the saved one.

	Without the questions collection (the migration isn't applied) it says the Question of the Day
	isn't set up, writes nothing, and → and ← work as everywhere.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import type {
		ClassDaily,
		GuestDaily,
		IconRecord,
		Person,
		PersonDaily,
		VideoRecord
	} from '#lib/pb/types.ts';
	import { markAsked } from '#lib/pb/questions.ts';
	import { LiveAnswers } from '#lib/pads/liveAnswers.svelte.ts';
	import {
		answererKey,
		answererLook,
		hasPicks,
		invitedAnswerers,
		isRevealed,
		padsColumn,
		roundOf,
		type Answerer
	} from '#lib/pads/protocol.ts';
	import { NO, qotdKey, YES, yesNoOf } from '#lib/pads/qotd.ts';
	import { dayChanged } from '#lib/present/dayWatch.ts';
	import { isUnreachable } from '#lib/present/saveError.ts';
	import { reportSaveError, clearSaveError } from '#lib/present/saveStatus.svelte.ts';
	import {
		lastAskedWanted,
		pickQuestion,
		questionDayOf,
		type FollowUpProps
	} from '#lib/questions.ts';
	import NavArrows from '../NavArrows.svelte';
	import ConfirmChange from './ConfirmChange.svelte';
	import FollowUp from './FollowUp.svelte';
	import QuestionBoard from './QuestionBoard.svelte';
	import QuestionFind from './QuestionFind.svelte';
	import QuestionStart from './QuestionStart.svelte';
	import { LiveQuestions, type QuestionsSource } from './liveQuestions.svelte.ts';
	import { changeLine, randomFor } from './questionSlide.ts';

	interface Props {
		/** everyone, active or not */
		peopleById: Map<string, Person>;
		/** today's attendance by person id (live) */
		personDailyMap: Map<string, PersonDaily>;
		/** today's check-ins (live; the ones the guest screen shows) */
		guestDailies: GuestDaily[];
		/** every icon by id (live) */
		guestAvatarMap: Map<string, IconRecord>;
		/** the Videos list by id (live) */
		videoMap: Map<string, VideoRecord>;
		/** the presenter's live record of the day */
		classDaily: ClassDaily;
		/** a person navigated onto this slide (its arrows or keys), rather than a load */
		arrived?: boolean;
		slideLeft: () => void;
		slideRight: () => void;
		updateClassDailySlide: (column: string, partial: Partial<ClassDaily>) => Promise<void>;
		/** today's answers (a test passes its own; by default the slide makes and starts one) */
		answers?: LiveAnswers;
		/** the questions, live (a test passes its own; by default the slide makes and starts one) */
		questions?: QuestionsSource;
		/** saves a question's last_asked: today, or its date from before (a test passes its own) */
		saveAsked?: (id: string, date: string) => Promise<unknown>;
		/** reloads the page (a pick after midnight); a test passes its own */
		reload?: () => void;
	}

	let {
		peopleById,
		personDailyMap,
		guestDailies,
		guestAvatarMap,
		videoMap,
		classDaily,
		arrived = false,
		slideLeft,
		slideRight,
		updateClassDailySlide,
		answers: givenAnswers,
		questions: givenQuestions,
		saveAsked = markAsked,
		reload = () => location.reload()
	}: Props = $props();

	// The presenter's day: it never changes while the page is open (it reloads at midnight).
	// svelte-ignore state_referenced_locally
	const today = classDaily.date;
	// svelte-ignore state_referenced_locally
	const answers = givenAnswers ?? new LiveAnswers({ date: today });

	// --- The questions --------------------------------------------------------------------------

	// svelte-ignore state_referenced_locally
	const questions = givenQuestions ?? new LiveQuestions();
	onMount(() => {
		const stopAnswers = answers.start();
		questions.start();
		return () => {
			stopAnswers();
			questions.stop();
		};
	});

	// without the questions collection (or the answers one) nothing is written
	const missing = $derived(questions.missing || answers.status === 'noCollection');
	const ready = $derived(questions.ready);

	// --- The day --------------------------------------------------------------------------------

	const day = $derived(questionDayOf(classDaily.question));
	const question = $derived(day.id ? questions.items.find((q) => q.id === day.id) : undefined);
	/** no question today: none picked, or today's was deleted (once the questions are in) */
	const noQuestion = $derived(!day.id || (ready && !question));
	const reduced = $derived(prefersReducedMotion.current);

	// each screen keeps its own page; it starts on the saved one
	// svelte-ignore state_referenced_locally
	let page = $state(questionDayOf(classDaily.question).page === 1 ? 1 : 0);
	// The question a person moved onto here (an arrow onto the slide or its page 0, or a pick on
	// this screen): its board takes the pads, where a board shown otherwise only adopts (see
	// #lib/pads/padQuestion.svelte.ts). A question picked on another presenter is shown here
	// too, but doesn't take the pads from that presenter.
	// svelte-ignore state_referenced_locally
	let claimFor: string | undefined = $state(
		arrived ? questionDayOf(classDaily.question).id : undefined
	);

	// who is invited (the board's order), and who said Yes or No to today's question
	const invited = $derived(
		invitedAnswerers('present', [...peopleById.values()], personDailyMap, guestDailies)
	);
	const key = $derived(day.id ? qotdKey(day.id) : '');
	const round = $derived(key ? roundOf(classDaily.pads, key) : 0);
	const current = $derived(key ? answers.current(key, round) : new Map());
	const said = (choice: typeof YES | typeof NO): Answerer[] =>
		invited.filter((answerer) => yesNoOf(current.get(answererKey(answerer))) === choice);
	const asRecord = (answerer: Answerer): Person | GuestDaily => answerer.person ?? answerer.guest;
	const yesPeople = $derived(said(YES).map(asRecord));
	const noPeople = $derived(said(NO).map(asRecord));

	// --- Picking --------------------------------------------------------------------------------

	let finding = $state(false);
	/**
	 * A line for the teacher from Random again (no other question in random picks, …), until the
	 * next pick or page, and only while the question it was said for is on the slide (it goes with
	 * the question: changed on another presenter, or deleted).
	 */
	let note: { line: string; question: string | undefined } | undefined = $state();
	const noteLine = $derived(note && note.question === question?.id ? note.line : '');
	/** a change waiting for "Change it" */
	let confirming: { line: string; go: () => void } | undefined = $state();

	const pick = (id: string) => {
		finding = false;
		if (id === day.id) return;
		// after midnight: the page reloads for the new day, rather than pick for yesterday
		if (dayChanged(today)) {
			reload();
			return;
		}
		note = undefined;
		claimFor = id;
		const lastAsked = questions.items.find((q) => q.id === id)?.last_asked ?? '';
		updateClassDailySlide('question', pickQuestion(day, id, { lastAsked, today }));
		// (the last_asked dates follow: see "The dates" below)
	};

	/** asks first when someone answered the question on the slide (in the board's order) */
	const confirmed = (go: () => void) => {
		const names = question
			? invited
					.filter((answerer) => yesNoOf(current.get(answererKey(answerer))) !== null)
					.map((answerer) => answererLook(answerer, peopleById, guestAvatarMap).name)
			: [];
		const line = changeLine(names);
		if (!line) return go();
		confirming = { line, go };
	};

	const random = () => {
		if (!ready) return;
		const result = randomFor(questions.items, day, today);
		if (result.kind === 'pick') confirmed(() => pick(result.id));
		else
			note = {
				line:
					result.kind === 'same'
						? 'No other question is in random picks.'
						: questions.items.length
							? 'No question is in random picks. Use Find.'
							: 'No questions yet. Add some on the Questions page.',
				question: question?.id
			};
	};
	const find = () => {
		if (ready) finding = true;
	};
	const pickFound = (id: string) => {
		if (id === day.id) {
			finding = false;
			return;
		}
		confirmed(() => pick(id));
	};
	const change = (kind: 'random' | 'find') => (kind === 'random' ? random() : find());

	const inRandom = $derived(questions.items.some((q) => q.random === true));
	const startNote = $derived(
		noteLine ||
			(ready && questions.items.length === 0
				? 'No questions yet. Add some on the Questions page.'
				: ready && !inRandom
					? 'No question is in random picks. Use Find.'
					: '')
	);

	// --- The dates (last_asked) -------------------------------------------------------------------

	// Each question picked today gets the last_asked lastAskedWanted says (today, or its date from
	// before for one changed before anyone answered), as soon as the questions and today's answers
	// are in, and again until PocketBase has it: a save that couldn't reach PocketBase is tried
	// again 5 s later (and whenever the questions load again, after a reconnect). Every presenter
	// on this slide does the same, so it doesn't matter which one picked.
	const RETRY_ASKED_MS = 5000;
	/** the last_asked this screen saved (or is saving) per question id */
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, not state
	const savedAsked = new Map<string, string>();
	let retryAsked = $state(0);
	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	onMount(() => () => clearTimeout(retryTimer));
	const answeredToday = (id: string) => {
		const k = qotdKey(id);
		for (const row of answers.rows.values())
			if (row.question === k && hasPicks(row.value)) return true;
		return false;
	};
	$effect(() => {
		void retryAsked;
		if (missing || !ready || !answers.ready) return;
		const ids = new Set([...(day.asked ?? []), ...(day.id ? [day.id] : [])]);
		for (const id of ids) {
			const record = questions.items.find((q) => q.id === id);
			if (!record) continue;
			const wanted = lastAskedWanted(day, id, today, answeredToday(id));
			if (wanted === undefined || (record.last_asked ?? '') === wanted) {
				savedAsked.delete(id);
				continue;
			}
			if (savedAsked.get(id) === wanted) continue;
			savedAsked.set(id, wanted);
			saveAsked(id, wanted).then(
				() => clearSaveError('question:asked'),
				(error) => {
					if (savedAsked.get(id) === wanted) savedAsked.delete(id);
					const retrying = isUnreachable(error);
					reportSaveError(error, 'The date this question was asked', retrying, 'question:asked');
					if (!retrying) return;
					clearTimeout(retryTimer);
					retryTimer = setTimeout(() => retryAsked++, RETRY_ASKED_MS);
				}
			);
		}
	});

	// --- Pages ----------------------------------------------------------------------------------

	const totalPages = 2;
	const goTo = (next: number) => {
		page = next;
		finding = false;
		confirming = undefined;
		note = undefined;
		claimFor = day.id;
		if (!missing) updateClassDailySlide('question', { page: next });
	};
	const pageLeft = () => (page > 0 ? goTo(page - 1) : slideLeft());
	const pageRight = () => (page < totalPages - 1 ? goTo(page + 1) : slideRight());

	// Opening the follow-up shows the answers (the eye's Show, for every presenter), once per visit
	// and question (a Hide tapped on another presenter meanwhile stays), once today's answers are
	// in (nothing is written without the answers collection, nor for a deleted question).
	let shownOnVisit: string | undefined;
	$effect(() => {
		if (page !== 1) {
			shownOnVisit = undefined;
			return;
		}
		if (noQuestion || !answers.ready || shownOnVisit === key) return;
		shownOnVisit = key;
		const pads = untrack(() => classDaily.pads);
		if (isRevealed(pads, key)) return;
		const revealed = padsColumn(pads).revealed ?? {};
		updateClassDailySlide('pads', { revealed: { ...revealed, [key]: true } });
	});

	const saveFollowUp = (followUp: FollowUpProps) => updateClassDailySlide('question', { followUp });

	// (the keys while nothing else takes them: not set up, loading, or Pick a question first)
	const isTextEntry = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
	const keysHere = $derived(missing || (page === 0 && !question) || (page === 1 && noQuestion));
	const onKeydown = (event: KeyboardEvent) => {
		if (!keysHere || isTextEntry(event.target)) return;
		if (event.key === 'ArrowLeft') pageLeft();
		else if (event.key === 'ArrowRight') pageRight();
	};
</script>

<svelte:window onkeydown={onKeydown} />

<NavArrows
	{classDaily}
	{page}
	totalSlides={totalPages}
	rightDisabled={page === totalPages - 1}
	raised={page === 0}
	{pageLeft}
	{pageRight}
/>

{#if missing}
	<div
		class="flex h-full w-full flex-col items-center justify-center gap-[0.6em]"
		data-question-missing
	>
		<h1 class="text-size-7 text-center font-black">Question of the Day</h1>
		<p class="text-size-3 text-center font-bold">
			The Question of the Day isn't set up on this server yet.
		</p>
	</div>
{:else if page === 0}
	{#if question}
		{#key question.id}
			<QuestionBoard
				{question}
				{videoMap}
				{peopleById}
				{personDailyMap}
				{guestDailies}
				{guestAvatarMap}
				{classDaily}
				arrived={claimFor === question.id}
				{answers}
				{updateClassDailySlide}
				{pageLeft}
				{pageRight}
				onchange={change}
				note={noteLine}
			/>
		{/key}
	{:else}
		<QuestionStart
			line={ready && day.id ? "Today's question was deleted. Pick another one." : ''}
			note={startNote}
			canRandom={inRandom}
			{ready}
			onrandom={random}
			onfind={find}
		/>
	{/if}
	{#if finding}
		<QuestionFind
			questions={questions.items}
			{videoMap}
			{today}
			current={question?.id}
			onpick={pickFound}
			onclose={() => (finding = false)}
			{reduced}
		/>
	{/if}
	{#if confirming}
		<ConfirmChange
			line={confirming.line}
			onyes={() => {
				const go = confirming?.go;
				confirming = undefined;
				go?.();
			}}
			onno={() => (confirming = undefined)}
			{reduced}
		/>
	{/if}
{:else if noQuestion}
	<div
		class="flex h-full w-full flex-col items-center justify-center gap-[0.5em]"
		data-follow-up-none
	>
		<h1 class="text-size-7 text-center font-black">Do more people say Yes or No?</h1>
		<p class="text-size-5 text-center font-bold">Pick a question first!</p>
	</div>
{:else}
	{#key day.id}
		<FollowUp
			questionText={question?.text.trim() ?? ''}
			yes={yesPeople}
			no={noPeople}
			followUp={day.followUp}
			save={saveFollowUp}
			{guestAvatarMap}
			{peopleById}
			{pageLeft}
			{pageRight}
		/>
	{/key}
{/if}
