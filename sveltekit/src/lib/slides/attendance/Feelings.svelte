<!--
	@component
	Feelings, the last Attendance screen (after How Many People?): "How do you feel today?"

	- The picture row: everyone invited (present students, present teachers, then every guest
	  checked in today, in check-in order). A small, soft check on each picture that has answered;
	  nothing else changes when someone answers (no count, no banner).
	- The nine faces and the "A lot of Feelings!" tile, in 2 rows of 5, each with its pocket. The
	  pockets stay empty until the eye in the rail (Show); then each person's avatar sits on every
	  face they picked (1 to 3 picks), or once in "A lot of Feelings!" (4 or more), and each tile
	  says how many sit on it.
	- Answering on the board: tap a picture (or, after Show, an avatar), then the feelings, then
	  Done (AnswerSheet). The pads (/pad) answer too: this screen publishes the question for them
	  while it is shown (padQuestion).
	- → and ← are never held: nobody has to answer, and nothing waits for an answer.
	- Without the answers collection (the migration isn't applied) it says Feelings isn't set up,
	  publishes nothing, and → works as everywhere.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import type { ClassDaily, GuestDaily, IconRecord, Person, PersonDaily } from '#lib/pb/types.ts';
	import { dayChanged } from '#lib/present/dayWatch.ts';
	import { SMALL_PICTURE } from '#lib/slides/people.ts';
	import {
		FEELINGS,
		FEELINGS_KEY,
		FEELINGS_QUESTION,
		LOTS_OF_FEELINGS_LABEL,
		LOTS_OF_FEELINGS_PICTURE
	} from '#lib/pads/feelings.ts';
	import { LiveAnswers } from '#lib/pads/liveAnswers.svelte.ts';
	import { padQuestion } from '#lib/pads/padQuestion.svelte.ts';
	import {
		answererKey,
		answererLook,
		askFor,
		findAnswerer,
		invitedAnswerers,
		LOTS_POCKET,
		picksOf,
		pocketsOf,
		roundOf,
		tally,
		type AnswererKey,
		type AnswererLook
	} from '#lib/pads/protocol.ts';
	import { TapGuard } from '#lib/pads/ui/tapGuard.ts';
	import AnswerSheet from '#lib/pads/board/AnswerSheet.svelte';
	import type { PocketAvatar } from '#lib/pads/board/AvatarPocket.svelte';
	import FaceTile from '#lib/pads/board/FaceTile.svelte';
	import type { Box } from '#lib/pads/board/flight.ts';
	import {
		nameLeast,
		POCKET_AVATAR,
		ROW_PICTURE,
		ROW_PICTURE_SHOWN,
		showDelay
	} from '#lib/pads/board/layout.ts';
	import LotsTile from '#lib/pads/board/LotsTile.svelte';
	import PadsRail from '#lib/pads/board/PadsRail.svelte';
	import PictureRow, { type RowPicture } from '#lib/pads/board/PictureRow.svelte';

	interface Props {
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
		/** a person navigated onto this screen (the slide's arrows), rather than a load */
		arrived: boolean;
		/** the attendance toggle ("isn't here today": isHere false marks them absent) */
		updateAttendance: (person: Person | undefined, isHere: boolean) => Promise<void>;
		updateClassDailySlide: (column: string, partial: Partial<ClassDaily>) => Promise<void>;
		pageLeft: () => void;
		pageRight: () => void;
		/** today's answers (a test passes its own; by default the screen makes and starts one) */
		answers?: LiveAnswers;
		/** reloads the page (a tap after midnight); a test passes its own */
		reload?: () => void;
	}

	let {
		peopleById,
		personDailyMap,
		guestDailies,
		guestAvatarMap,
		classDaily,
		arrived,
		updateAttendance,
		updateClassDailySlide,
		pageLeft,
		pageRight,
		answers: given,
		reload = () => location.reload()
	}: Props = $props();

	// The presenter's day: it never changes while the page is open (it reloads at midnight).
	// svelte-ignore state_referenced_locally
	const day = classDaily.date;
	// svelte-ignore state_referenced_locally
	const answers = given ?? new LiveAnswers({ date: day });
	onMount(() => answers.start());

	const pad = padQuestion({
		spec: () => FEELINGS_QUESTION,
		classDaily: () => classDaily,
		// (one key of the pads column: ClassDailySync.updateColumn merges it)
		write: (pads) => updateClassDailySlide('pads', pads),
		arrived: () => arrived,
		ready: () => answers.ready
	});

	const missing = $derived(answers.status === 'noCollection');
	const round = $derived(roundOf(classDaily.pads, FEELINGS_KEY));
	const question = $derived({ ...FEELINGS_QUESTION, round });
	const revealed = $derived(!missing && pad.revealed);

	// who is invited, and how they are drawn (the small pictures)
	const invited = $derived(
		invitedAnswerers(question.who, [...peopleById.values()], personDailyMap, guestDailies)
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
	const current = $derived(answers.current(FEELINGS_KEY, round));
	const pockets = $derived(tally(current, invited, question));
	/** by answerer: the pockets they sit in (for the flights between pockets) */
	const pocketsByKey = $derived(
		new Map<string, string[]>(
			invited.map((answerer) => {
				const key = answererKey(answerer);
				return [key, pocketsOf(current.get(key), question)];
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
	const rowMax = $derived(height * (revealed ? ROW_PICTURE_SHOWN : ROW_PICTURE));
	const avatarMax = $derived(height * POCKET_AVATAR);
	/** the smallest a name is drawn (in the row, and under the avatars in the pockets) */
	const names = $derived(nameLeast(height));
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

	const openSheet = (key: string) => {
		if (missing || !taps.tap(`pick:${key}`)) return;
		if (!findAnswerer(invited, key)) return;
		sheetKey = key as AnswererKey;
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
	const tapFeeling = (id: string) => {
		// (the sheet shows no faces before today's answers are in: a tap then would replace the
		// picks saved on a pad, which this screen doesn't know yet)
		if (!sheetAnswerer || !answers.loaded || !taps.tap(`face:${id}`)) return;
		answers.toggle({ question, answerer: sheetAnswerer, choiceId: id, by: 'board' });
	};
	// While every tap waits (just after the sheet opened or closed, or Show or Hide), a tap
	// anywhere on the page is dropped before it reaches its button: the second tap of a double
	// tap on a picture, on Done or just outside the sheet can't land on what is there now. (A
	// time, like `taps`, not a timer.) The slide's ← → arrows never wait: they sit above the
	// sheet (NavArrows `raised`), so a tap on them pages at once, with the sheet open too, and
	// it can't be the second tap of one that closed the sheet. The keys never wait either.
	const holdStrayTaps = (event: MouseEvent) => {
		if (!taps.held()) return;
		if (event.target instanceof Element && event.target.closest('[data-nav-arrows]')) return;
		event.preventDefault();
		event.stopPropagation();
	};

	const tapAway = () => {
		const person = sheetAnswerer?.person;
		if (!person || !taps.tap('away')) return;
		// after midnight: the page reloads for the new day, rather than mark yesterday
		if (dayChanged(day)) {
			reload();
			return;
		}
		closeSheet();
		updateAttendance(person, false);
	};

	/** "Tap your picture first!": a tap on a face with nobody chosen */
	let hinting = $state(false);
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	const tapFace = () => {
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
	const delayOf = (key: string) =>
		performance.now() - shownAt < 200 ? showDelay(boardIndex.get(key) ?? 0, invited.length) : 0;

	/**
	 * Where an avatar arriving in `pocket` flies from: the same person's avatar leaving another
	 * pocket (3 → 4 picks into "A lot of Feelings!", and back), or else their picture in the row.
	 */
	const flightSource = (key: string, pocket: string): Box | undefined => {
		if (!root) return undefined;
		const sitsIn = pocketsByKey.get(key) ?? [];
		for (const avatar of root.querySelectorAll<HTMLElement>(`[data-avatar-key="${key}"]`)) {
			const at = avatar.dataset.pocket;
			if (at && at !== pocket && !sitsIn.includes(at)) return avatar.getBoundingClientRect();
		}
		return root.querySelector(`[data-row-key="${key}"]`)?.getBoundingClientRect();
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

	// → and ← are never held (with the sheet open too: the screen goes, and the sheet with it)
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape' && sheetKey) {
			event.preventDefault();
			closeSheet();
		} else if (event.key === 'ArrowLeft') pageLeft();
		else if (event.key === 'ArrowRight') pageRight();
	};
</script>

<svelte:window onkeydown={onKeydown} onclickcapture={holdStrayTaps} />

{#if !missing}
	<PadsRail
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
{/if}

<div
	bind:this={root}
	bind:clientHeight={slideHeight}
	class="relative flex h-full w-full flex-col items-center"
	inert={!!sheetLook}
	data-feelings={missing ? 'missing' : revealed ? 'shown' : 'hidden'}
>
	<header class="flex h-[13.5%] w-full shrink-0 flex-col items-center justify-end">
		<h1 class="text-size-5 text-center leading-none font-black">{FEELINGS_QUESTION.prompt}</h1>
		<p
			class="text-size-1 mt-[0.3em] text-center leading-none {hinting
				? 'text-primary-700 font-black'
				: 'font-semibold opacity-70'}"
			aria-live="polite"
			data-feelings-hint={hinting ? 'first' : 'how'}
		>
			{#if missing}
				&nbsp;
			{:else if hinting}
				Tap your picture first!
			{:else}
				Tap your picture, then your feelings.
			{/if}
		</p>
	</header>

	<div class="w-[95%] shrink-0" style:height={revealed ? '15%' : '22.5%'}>
		{#if missing}
			<div class="flex h-full items-center justify-center" data-feelings-missing>
				<p class="text-size-3 text-center font-bold">
					Feelings answers aren't set up on this server yet.
				</p>
			</div>
		{:else}
			<PictureRow pictures={rowPictures} max={rowMax} least={names} onpick={openSheet} />
		{/if}
	</div>

	<div
		class="grid min-h-0 w-[95%] flex-1 grid-cols-5 grid-rows-2 gap-x-[1.6%] gap-y-[2.8%] pt-[0.8%]"
		data-feelings-board
	>
		{#each FEELINGS as choice (choice.id)}
			<FaceTile
				{choice}
				{revealed}
				avatars={avatarsIn(choice.id)}
				max={avatarMax}
				onface={missing ? undefined : tapFace}
				onpick={openSheet}
				source={flightSource}
				{delayOf}
				{reduced}
				nameFont={names}
			/>
		{/each}
		<LotsTile
			label={LOTS_OF_FEELINGS_LABEL}
			picture={LOTS_OF_FEELINGS_PICTURE}
			{revealed}
			avatars={avatarsIn(LOTS_POCKET)}
			max={avatarMax}
			onpick={openSheet}
			source={flightSource}
			{delayOf}
			{reduced}
			nameFont={names}
		/>
	</div>
	<!-- (the slide's arrows are in the bottom right corner) -->
	<div class="h-[9%] w-full shrink-0"></div>
</div>

{#if sheetLook && sheetAnswerer}
	<AnswerSheet
		who={sheetLook}
		prompt={askFor(question, sheetLook.name)}
		choices={question.choices}
		picked={picksOf(answers.valueOf(FEELINGS_KEY, sheetAnswerer))}
		loading={!answers.loaded}
		ontoggle={tapFeeling}
		ondone={tapDone}
		onaway={sheetAnswerer.person ? tapAway : undefined}
		{reduced}
	/>
{/if}
