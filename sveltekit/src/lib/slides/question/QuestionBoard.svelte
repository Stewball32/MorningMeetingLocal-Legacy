<!--
	@component
	The Question of the Day with today's question (the slide's page 0), built on the Feelings
	screen's parts:

	- The question in big text, with its picture or its YouTube clip (QuestionMedia), or nothing.
	- The picture row: everyone invited, as on Feelings (present students, present teachers, then
	  every guest checked in today, in check-in order). A small, soft check on each picture that
	  has answered, in blue (a green one would look like Yes); nothing else changes when someone
	  answers, and the row keeps its size after Show.
	- Two big columns, Yes (green, a check) and No (red, a cross). They stay empty until the eye in
	  the rail (Show); then each person's picture sits in their column, with how many on top. The
	  pictures there are big (about twice Feelings'), so the children find themselves from the
	  carpet.
	- Answering on the board: tap a picture (or, after Show, an avatar), then a big Yes or No, then
	  Done (AnswerSheet). One pick: the other one switches, the same again takes it off. The pads
	  answer too: this screen publishes the question for them while it is shown (padQuestion,
	  layout 'yesno').
	- "Change question" (Random again / Find), in the corner: the slide asks first when someone
	  answered.
	- → and ← are never held: nobody has to answer, and nothing waits for an answer.

	The slide shows one of these per question (keyed by its id): a new question starts with a new
	publisher, so the pads follow the change, and its own Show (hidden).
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
		QuestionRecord,
		VideoRecord
	} from '#lib/pb/types.ts';
	import { questionPictureUrl } from '#lib/pb/questions.ts';
	import { questionMedia, questionVideo } from '#lib/questions.ts';
	import { clipOf } from '#lib/videos.ts';
	import { SMALL_PICTURE } from '#lib/slides/people.ts';
	import type { LiveAnswers } from '#lib/pads/liveAnswers.svelte.ts';
	import { padQuestion } from '#lib/pads/padQuestion.svelte.ts';
	import {
		answererKey,
		answererLook,
		askFor,
		COLOR_CSS,
		findAnswerer,
		invitedAnswerers,
		picksOf,
		pocketsOf,
		roundOf,
		tally,
		type AnswererKey,
		type AnswererLook
	} from '#lib/pads/protocol.ts';
	import { qotdKey, qotdQuestion, YES_NO_CHOICES } from '#lib/pads/qotd.ts';
	import { TapGuard } from '#lib/pads/ui/tapGuard.ts';
	import AnswerSheet from '#lib/pads/board/AnswerSheet.svelte';
	import type { PocketAvatar } from '#lib/pads/board/AvatarPocket.svelte';
	import type { Box } from '#lib/pads/board/flight.ts';
	import { nameLeast, ROW_PICTURE, showDelay } from '#lib/pads/board/layout.ts';
	import PadsRail from '#lib/pads/board/PadsRail.svelte';
	import PictureRow, { type RowPicture } from '#lib/pads/board/PictureRow.svelte';
	import YesNoColumn from '#lib/pads/board/YesNoColumn.svelte';
	import ChangeQuestion from './ChangeQuestion.svelte';
	import QuestionMedia from './QuestionMedia.svelte';
	import {
		questionTextSize,
		YES_NO_AVATAR,
		YES_NO_NAME,
		YES_NO_NAMED_LEAST
	} from './questionSlide.ts';

	interface Props {
		/** today's question */
		question: QuestionRecord;
		/** the Videos list by id (live) */
		videoMap: ReadonlyMap<string, VideoRecord>;
		/** everyone, active or not */
		peopleById: Map<string, Person>;
		/** today's attendance by person id (live) */
		personDailyMap: Map<string, PersonDaily>;
		/** today's check-ins (live; the ones the guest screen shows) */
		guestDailies: GuestDaily[];
		/** every icon by id (live) */
		guestAvatarMap: Map<string, IconRecord>;
		/** the presenter's live record of the day (pads.now, pads.revealed) */
		classDaily: ClassDaily;
		/** a person navigated onto this question (an arrow, or a pick here), rather than a load */
		arrived: boolean;
		/** today's answers (the slide's) */
		answers: LiveAnswers;
		updateClassDailySlide: (column: string, partial: Partial<ClassDaily>) => Promise<void>;
		pageLeft: () => void;
		pageRight: () => void;
		/** "Change question": Random again or Find */
		onchange: (kind: 'random' | 'find') => void;
		/** a line for the teacher under the question (e.g. no other question in random picks) */
		note?: string;
	}

	let {
		question,
		videoMap,
		peopleById,
		personDailyMap,
		guestDailies,
		guestAvatarMap,
		classDaily,
		arrived,
		answers,
		updateClassDailySlide,
		pageLeft,
		pageRight,
		onchange,
		note = ''
	}: Props = $props();

	// --- The question ----------------------------------------------------------------------------

	const media = $derived(questionMedia(question, videoMap));
	/** a picture, or a clip that can play (an odd id plays nothing) */
	const showsMedia = $derived(
		media === 'picture' || (media === 'video' && !!clipOf(questionVideo(question, videoMap)))
	);
	/** what the pads show (with the picture's small copy) */
	const spec = $derived(
		qotdQuestion(
			question,
			media === 'picture' ? questionPictureUrl(question, SMALL_PICTURE) : undefined
		)
	);
	const key = $derived(qotdKey(question.id));

	const pad = padQuestion({
		spec: () => spec,
		classDaily: () => classDaily,
		// (one key of the pads column: ClassDailySync.updateColumn merges it)
		write: (pads) => updateClassDailySlide('pads', pads),
		arrived: () => arrived,
		ready: () => answers.ready
	});

	const round = $derived(roundOf(classDaily.pads, key));
	const padQ = $derived({ ...spec, round });
	const revealed = $derived(pad.revealed);

	// who is invited, and how they are drawn (the small pictures)
	const invited = $derived(
		invitedAnswerers(padQ.who, [...peopleById.values()], personDailyMap, guestDailies)
	);
	const looks = $derived(
		new Map<string, AnswererLook>(
			invited.map((answerer) => {
				const look = answererLook(answerer, peopleById, guestAvatarMap, SMALL_PICTURE);
				return [look.key, look];
			})
		)
	);
	const boardIndex = $derived(
		new Map<string, number>(invited.map((answerer, i) => [answererKey(answerer), i]))
	);

	// the answers as this screen shows them (its own taps at once), and where each one sits
	const current = $derived(answers.current(key, round));
	const pockets = $derived(tally(current, invited, padQ));
	const pocketsByKey = $derived(
		new Map<string, string[]>(
			invited.map((answerer) => {
				const k = answererKey(answerer);
				return [k, pocketsOf(current.get(k), padQ)];
			})
		)
	);
	const avatarsIn = (pocket: string): PocketAvatar[] =>
		revealed
			? (pockets.get(pocket) ?? []).flatMap((answerer) => {
					const look = looks.get(answererKey(answerer));
					return look ? [{ key: look.key, name: look.name, picture: look.picture }] : [];
				})
			: [];

	const rowPictures: RowPicture[] = $derived(
		[...looks.values()].map((look) => ({
			key: look.key,
			name: look.name,
			picture: look.picture,
			answered: current.has(look.key)
		}))
	);

	// --- Sizes ------------------------------------------------------------------------------------

	let root: HTMLElement | undefined = $state();
	let slideHeight = $state(0);
	// (jsdom lays nothing out: the TV's size then)
	const height = $derived(slideHeight > 0 ? slideHeight : 987);
	// (the picture row keeps its size after Show: the two columns have the room ten Feelings tiles
	// don't, and the columns' avatars are drawn big, with names as big as the row's)
	const rowMax = $derived(height * ROW_PICTURE);
	const names = $derived(nameLeast(height));
	const avatarMax = $derived(height * YES_NO_AVATAR);
	const avatarNames = $derived(Math.max(names, height * YES_NO_NAME));
	const namedLeast = $derived(height * YES_NO_NAMED_LEAST);
	const reduced = $derived(prefersReducedMotion.current);

	// --- Taps -------------------------------------------------------------------------------------

	// the 0.4 s rule: a double tap counts once, and a tap aimed at what was there before the
	// screen changed (the sheet opening or closing, Show or Hide) waits
	const taps = new TapGuard();

	/** whose sheet is open */
	let sheetKey: AnswererKey | undefined = $state();
	const sheetAnswerer = $derived(sheetKey ? findAnswerer(invited, sheetKey) : undefined);
	const sheetLook = $derived(
		sheetAnswerer ? answererLook(sheetAnswerer, peopleById, guestAvatarMap) : undefined
	);
	// they left the row (marked absent, their check-in taken back): the sheet closes
	$effect(() => {
		if (sheetKey && !sheetAnswerer) {
			sheetKey = undefined;
			taps.holdAll();
		}
	});

	const openSheet = (k: string) => {
		if (!taps.tap(`pick:${k}`)) return;
		if (!findAnswerer(invited, k)) return;
		sheetKey = k as AnswererKey;
		taps.holdAll();
	};
	const closeSheet = () => {
		if (!sheetKey) return;
		sheetKey = undefined;
		taps.holdAll();
	};
	const tapDone = () => {
		if (!taps.tap('done')) return;
		closeSheet();
	};
	const tapChoice = (id: string) => {
		// (the sheet shows no choices before today's answers are in: a tap then would replace the
		// pick saved on a pad, which this screen doesn't know yet)
		if (!sheetAnswerer || !answers.loaded || !taps.tap(`choice:${id}`)) return;
		answers.toggle({ question: padQ, answerer: sheetAnswerer, choiceId: id, by: 'board' });
	};
	// While every tap waits (just after the sheet opened or closed, or Show or Hide), a tap
	// anywhere on the page is dropped before it reaches its button, as on Feelings. The slide's
	// ← → arrows never wait (they sit above the sheet), nor do the keys.
	const holdStrayTaps = (event: MouseEvent) => {
		if (!taps.held()) return;
		if (event.target instanceof Element && event.target.closest('[data-nav-arrows]')) return;
		event.preventDefault();
		event.stopPropagation();
	};

	/** "Tap your picture first!": a tap on a column with nobody chosen */
	let hinting = $state(false);
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	const tapColumn = () => {
		hinting = true;
		clearTimeout(hintTimer);
		hintTimer = setTimeout(() => (hinting = false), 2500);
	};
	onMount(() => () => clearTimeout(hintTimer));

	const tapEye = () => {
		if (!answers.ready || !taps.tap('eye')) return;
		pad.setRevealed(!revealed);
	};

	// Show or Hide (here or on another presenter): the board changed under a finger. Show also
	// lets the avatars fly in one after another.
	let shownAt = -Infinity;
	let revealedBefore: boolean | undefined;
	$effect.pre(() => {
		const now = revealed;
		untrack(() => {
			if (revealedBefore !== undefined && now !== revealedBefore) {
				taps.holdAll();
				if (now) shownAt = performance.now();
			}
			revealedBefore = now;
		});
	});
	const delayOf = (k: string) =>
		performance.now() - shownAt < 200 ? showDelay(boardIndex.get(k) ?? 0, invited.length) : 0;

	/**
	 * Where an avatar arriving in `pocket` flies from: the same person's avatar leaving the other
	 * column (a switch from Yes to No after Show), or else their picture in the row.
	 */
	const flightSource = (k: string, pocket: string): Box | undefined => {
		if (!root) return undefined;
		const sitsIn = pocketsByKey.get(k) ?? [];
		for (const avatar of root.querySelectorAll<HTMLElement>(`[data-avatar-key="${k}"]`)) {
			const at = avatar.dataset.pocket;
			if (at && at !== pocket && !sitsIn.includes(at)) return avatar.getBoundingClientRect();
		}
		return root.querySelector(`[data-row-key="${k}"]`)?.getBoundingClientRect();
	};

	// --- Not connected (for adults) ---------------------------------------------------------------

	const UNSENT_MS = 10_000;
	let clock = $state(Date.now());
	$effect(() => {
		if (answers.unsentSince === null) return;
		clock = Date.now();
		const timer = setInterval(() => (clock = Date.now()), 1000);
		return () => clearInterval(timer);
	});
	const unsent = $derived(answers.unsentSince !== null && clock - answers.unsentSince >= UNSENT_MS);

	// --- Keys -------------------------------------------------------------------------------------

	const isTextEntry = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

	// → and ← are never held (with the sheet open too: the screen goes, and the sheet with it);
	// typing in Find's search box isn't paging
	const onKeydown = (event: KeyboardEvent) => {
		if (isTextEntry(event.target)) return;
		if (event.key === 'Escape' && sheetKey) {
			event.preventDefault();
			closeSheet();
		} else if (event.key === 'ArrowLeft') pageLeft();
		else if (event.key === 'ArrowRight') pageRight();
	};
</script>

<svelte:window onkeydown={onKeydown} onclickcapture={holdStrayTaps} />

<PadsRail
	what="answers"
	{revealed}
	ready={answers.ready}
	onPads={pad.onPads}
	other={pad.other}
	{unsent}
	ontoggle={tapEye}
	onshowonpads={() => {
		if (taps.tap('showOnPads')) pad.showOnPads();
	}}
/>

<div
	bind:this={root}
	bind:clientHeight={slideHeight}
	class="relative flex h-full w-full flex-col items-center"
	inert={!!sheetLook}
	data-question-board={revealed ? 'shown' : 'hidden'}
	data-question-id={question.id}
>
	<header class="flex min-h-[19%] w-full shrink-0 flex-col items-center justify-end pt-[0.6%]">
		<p class="text-size-1 leading-none font-bold tracking-wide uppercase opacity-60">
			Question of the Day
		</p>
		<h1
			class="{questionTextSize(
				question.text
			)} mt-[0.1em] w-[90%] text-center leading-[1.05] font-black [overflow-wrap:anywhere]"
			data-question-text
		>
			{question.text}
		</h1>
		<p
			class="text-size-1 mt-[0.25em] text-center leading-none {hinting || note
				? 'text-primary-700 font-black'
				: 'font-semibold opacity-70'}"
			aria-live="polite"
			data-question-hint={hinting ? 'first' : note ? 'note' : 'how'}
		>
			{#if hinting}
				Tap your picture first!
			{:else if note}
				{note}
			{:else}
				Tap your picture, then Yes or No.
			{/if}
		</p>
	</header>

	<div class="h-[20%] w-[95%] shrink-0">
		<!-- (an answer's check is blue: a green one would look like the Yes column's) -->
		<PictureRow
			pictures={rowPictures}
			max={rowMax}
			least={names}
			onpick={openSheet}
			checkColor={COLOR_CSS.blue}
		/>
	</div>

	<div
		class="grid min-h-0 w-[95%] flex-1 grid-rows-1 gap-x-[1.6%] pt-[0.8%] {showsMedia
			? 'grid-cols-[1fr_1.15fr_1fr]'
			: 'grid-cols-2'}"
		data-question-columns
	>
		<YesNoColumn
			choice={YES_NO_CHOICES[0]}
			{revealed}
			avatars={avatarsIn(YES_NO_CHOICES[0].id)}
			max={avatarMax}
			onface={tapColumn}
			onpick={openSheet}
			source={flightSource}
			{delayOf}
			{reduced}
			nameFont={avatarNames}
			{namedLeast}
		/>
		{#if showsMedia}
			<QuestionMedia {question} {videoMap} />
		{/if}
		<YesNoColumn
			choice={YES_NO_CHOICES[1]}
			{revealed}
			avatars={avatarsIn(YES_NO_CHOICES[1].id)}
			max={avatarMax}
			onface={tapColumn}
			onpick={openSheet}
			source={flightSource}
			{delayOf}
			{reduced}
			nameFont={avatarNames}
			{namedLeast}
		/>
	</div>
	<!-- Change question in the bottom left corner (the slide's arrows are in the bottom right) -->
	<div class="relative h-[9%] w-full shrink-0">
		<ChangeQuestion {onchange} />
	</div>
</div>

{#if sheetLook && sheetAnswerer}
	<AnswerSheet
		layout="yesno"
		label="Yes or No"
		who={sheetLook}
		prompt={askFor(padQ, sheetLook.name)}
		choices={padQ.choices}
		picked={picksOf(answers.valueOf(key, sheetAnswerer))}
		loading={!answers.loaded}
		ontoggle={tapChoice}
		ondone={tapDone}
		{reduced}
	/>
{/if}
