<!--
	@component
	The guest screen, after the teachers: "Any guests today?" Yes / No (saved in
	`attendance.hasGuests`, so every screen shows the same answer). On Yes, and whenever a guest is
	checked in, the board: up to eight guests (two rows of four), the most recent first. One tap
	checks a guest in, another takes it back. Under it, the search finds every other guest, and
	"Add New Guest" adds someone new (a regular guest on the People page) and checks them in.
-->
<script module lang="ts">
	import type { GuestDaily } from '#lib/pb/types.ts';

	// Kept while the presenter is open (it reloads itself on a new day), so the board shows its
	// guests right away when it comes back, and keeps them if PocketBase is down by then.
	/** every earlier check-in (all-time), for the presenter's date */
	let earlierCache: { date: string; guests: GuestDaily[] } | undefined;
	/** today's check-ins seen so far (rememberGuests) */
	let seenCache: { date: string; guests: readonly GuestDaily[] } | undefined;
</script>

<script lang="ts">
	import { getCurrentISOString } from '#lib';
	import type { IconRecord, Person } from '#lib/pb/types.ts';
	import {
		createGuestDaily,
		deleteGuestDaily,
		isNotFound,
		listGuestDailies,
		pb
	} from '#lib/pb/index.ts';
	import { iconPictureUrl } from '#lib/pb/icons.ts';
	import { createPersonWithPicture } from '#lib/pb/people.ts';
	import { displayName } from '#lib/people/people.ts';
	import { dayChanged } from '#lib/present/dayWatch.ts';
	import { clearSaveError, saveStatus } from '#lib/present/saveStatus.svelte.ts';
	import {
		answerProblem,
		boardLayout,
		cleanGuestName,
		guestAnswer,
		guestBoard,
		guestBoardError,
		guestBoardTiles,
		guestOrder,
		inOrderOf,
		newGuestCheckInProblem,
		newGuestError,
		newGuestPersonFields,
		newGuestShownName,
		newPersonTile,
		olderTwin,
		rememberArrivals,
		rememberGuests,
		searchGuests,
		searchKey,
		tappedAnswer,
		type GuestCheckInFields,
		type GuestTile as Tile,
		type NewGuest as NewGuestInput,
		type NewGuestOutcome
	} from '#lib/slides/people.ts';
	import { onMount, tick } from 'svelte';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Search from '@lucide/svelte/icons/search';
	import UserRoundPlus from '@lucide/svelte/icons/user-round-plus';
	import X from '@lucide/svelte/icons/x';
	import GuestTile from './GuestTile.svelte';
	import NewGuest from './NewGuest.svelte';

	interface Props {
		/** the presenter's day (YYYY-MM-DD): check-ins are saved for it */
		date: string;
		/** the regular guests (active is_guest people) */
		guestPeople: Person[];
		/** everyone, active or not */
		peopleById: Map<string, Person>;
		/** today's check-ins (live) */
		guestDailies: GuestDaily[];
		/** every icon by id (live) */
		guestAvatarMap: Map<string, IconRecord>;
		/** the saved answer to "Any guests today?" (`attendance.hasGuests`; live) */
		hasGuests?: unknown;
		/** saves the answer (undefined: no answer) */
		answer?: (value: boolean | undefined) => void;
		/** true while Add New Guest is open (the slide hides its arrows meanwhile) */
		addingGuest?: boolean;
		pageLeft: () => void;
		pageRight: () => void;
	}

	let {
		date,
		guestPeople,
		peopleById,
		guestDailies,
		guestAvatarMap,
		hasGuests = undefined,
		answer = () => {},
		addingGuest = $bindable(false),
		pageLeft,
		pageRight
	}: Props = $props();

	// svelte-ignore state_referenced_locally
	const day = date;
	let earlier: GuestDaily[] = $state(earlierCache?.date === day ? earlierCache.guests : []);
	// (not state: it only grows, with every new list of today's check-ins; see `tiles`)
	let seen: readonly GuestDaily[] = seenCache?.date === day ? seenCache.guests : [];
	let earlierFailed = false;
	let loadingEarlier = false;
	/**
	 * The board waits for the earlier guests (the first time on this day), so it doesn't show
	 * other guests first and then swap them; for a moment at most (see onMount), and not if they
	 * can't be loaded (PocketBase is down: the regular guests and today's then).
	 */
	let historyReady = $state(earlierCache?.date === day);
	const HISTORY_WAIT_MS = 2000;

	let tiles: Tile[] = $derived.by(() => {
		// guests seen here today stay on the board when they are taken back (a tap by mistake)
		seen = rememberGuests(seen, guestDailies);
		seenCache = { date: day, guests: seen };
		return guestBoardTiles({
			guestPeople,
			history: earlier,
			seenToday: seen,
			today: guestDailies,
			peopleById,
			icons: guestAvatarMap
		});
	});

	// The board's order (the most recent appearance first) is worked out when the screen loads and
	// when the earlier guests are (re)loaded, and kept meanwhile: a realtime update (another
	// screen's check-in, an edit on the People or Icons page) never reshuffles it.
	let order: string[] = $state.raw([]);
	const reorder = () => (order = guestOrder(tiles));

	/** the screen is gone (← or → to another one): what it was waiting for only goes to the cache */
	let gone = false;
	const loadEarlier = async () => {
		if (loadingEarlier) return;
		loadingEarlier = true;
		let guests: GuestDaily[] | undefined;
		try {
			guests = await listGuestDailies(pb.filter('date < {:day}', { day }), '-date,-created');
			earlierCache = { date: day, guests };
		} catch (error) {
			// the board still shows the regular guests and today's; tried again below
			console.error("Couldn't load the earlier guests:", error);
		} finally {
			loadingEarlier = false;
		}
		// (the board of a screen that is gone has nothing to show them on: the next one gets them
		// from the cache)
		if (gone) return;
		earlierFailed = !guests;
		if (guests) {
			earlier = guests;
			reorder();
		}
		historyReady = true;
	};
	onMount(() => {
		reorder();
		loadEarlier();
		// (a slow PocketBase: the board then shows what it has, and the earlier guests once they come)
		const waited = setTimeout(() => (historyReady = true), HISTORY_WAIT_MS);
		return () => {
			gone = true;
			clearTimeout(waited);
		};
	});
	// PocketBase couldn't be reached: try again when today's check-ins are reloaded (the presenter
	// does that when the connection comes back)
	$effect(() => {
		void guestDailies;
		// (earlierFailed isn't state: only a new list of today's check-ins tries again)
		if (earlierFailed) loadEarlier();
	});

	// --- Any guests today? -------------------------------------------------------------------------

	/** Yes (also whenever a guest is checked in), No, or not answered yet */
	const shownAnswer = $derived(guestAnswer(hasGuests, guestDailies.length));
	/** why the answer can't change (while guests are checked in); shown for a while */
	let answerNote = $state('');
	// (nobody checked in any more: the answer can change now)
	const shownNote = $derived(guestDailies.length > 0 ? answerNote : '');
	let noteTimer: ReturnType<typeof setTimeout> | undefined;
	const showNote = (note: string) => {
		answerNote = note;
		clearTimeout(noteTimer);
		if (note) noteTimer = setTimeout(() => (answerNote = ''), 8000);
	};
	onMount(() => () => clearTimeout(noteTimer));

	const setAnswer = (to: boolean | undefined) => {
		if (tapsHeld()) return;
		// a Yes / No tap never takes a guest back: while one is checked in it stays Yes
		const problem = answerProblem(to, guestDailies.length);
		if (problem) return showNote(problem);
		showNote('');
		answer(to);
		// the button tapped is gone: what came instead is under the finger (and the focus)
		lockTaps();
		tick().then(focusAnswer);
	};
	/** Yes or No on the question (tapping the chosen answer again clears it) */
	const tapAnswer = (tapped: boolean) => setAnswer(tappedAnswer(hasGuests, tapped));
	/** "Guests: Yes ✎": back to the question */
	const changeAnswer = () => setAnswer(undefined);

	let root: HTMLElement | undefined = $state();
	/**
	 * The focus was on a button that is gone (or nowhere): it goes to what stands for the answer
	 * now (the question's Yes, or "Guests: Yes ✎").
	 */
	const focusAnswer = () => {
		const at = document.activeElement;
		if (at && at !== document.body && at.isConnected) return;
		root
			?.querySelector<HTMLElement>(
				shownAnswer === undefined ? '[data-answer="yes"]' : '[data-answer-change]'
			)
			?.focus();
	};
	/** a guest tapped or added here: that answers Yes (so taking the last one back keeps the board) */
	const confirmYes = () => {
		if (hasGuests !== true) answer(true);
	};

	// --- Tapping ---------------------------------------------------------------------------------

	/**
	 * Taps on their way, by tile: what the tile will show once it is saved (`here`). More taps on
	 * that tile are ignored until the board shows it, and for 0.4 seconds at least: a double tap
	 * (or a child's quick taps) checks a guest in once and never takes it straight back. A few
	 * seconds at most, if the board never shows it; a save that gets no answer gives up after 15
	 * seconds (see #lib/pb/index.ts), and the tile then shows what it was, with the problem said.
	 */
	let pending: Record<string, { here: boolean; saved: boolean; held: boolean }> = $state({});
	const DOUBLE_TAP_MS = 400;
	const SETTLE_MS = 4000;

	/**
	 * The screen just changed under a finger: the board came up after Yes (or the question after
	 * "Guests: Yes ✎"), the search was cleared after a check-in, or Add New Guest closed after one
	 * (its Add, or "Check in Officer Dan"; Cancel has no guest under it). For 0.4
	 * seconds taps on the guests and on the answer are ignored, so the second tap of a double tap
	 * (or a second Enter) doesn't land on whatever came up under the finger, and check in, or take
	 * back, a guest nobody tapped. (Enter in the search, and Add New Guest, aren't held up.)
	 *
	 * A time to tap again from, not a timer: a browser can run a timer late (by a second or more
	 * in a tab it counts as hidden, or while it is busy), and the hold would then swallow the
	 * next real tap too.
	 */
	let tapsHeldUntil = 0;
	const lockTaps = () => (tapsHeldUntil = performance.now() + DOUBLE_TAP_MS);
	const tapsHeld = () => performance.now() < tapsHeldUntil;
	// The same when the answer changed on another screen (or a check-in there made it Yes): the
	// board, the question or "No guests today!" came up here at once, under a finger that was on
	// its way to Yes, No or a guest.
	let answerBefore: { shown: boolean | undefined } | undefined;
	$effect(() => {
		if (answerBefore && answerBefore.shown !== shownAnswer) lockTaps();
		answerBefore = { shown: shownAnswer };
	});

	const isHere = (tile: Tile) => pending[tile.key]?.here ?? !!tile.checkIn;
	/** the tile's save is on its way */
	const isSaving = (tile: Tile) => !!pending[tile.key] && !pending[tile.key].saved;

	// A tap whose save went through is done once the board shows it (the realtime update can come
	// before or after the save's answer) and the double-tap time is over. Forgotten right then, so
	// a change made on another screen a moment later shows as it is. A check-in of a guest the
	// board doesn't have yet (Add New Guest's new person, whose record and check-in come back one
	// after the other) waits for them: they come in as here, at the front. (A few seconds at most:
	// see settle.)
	$effect(() => {
		for (const [key, tap] of Object.entries(pending)) {
			if (!tap.saved || tap.held) continue;
			const tile = tiles.find((t) => t.key === key);
			if (tile ? tap.here === !!tile.checkIn : !tap.here) delete pending[key];
		}
	});

	const settle = (key: string) => {
		const tap = pending[key];
		if (!tap) return;
		tap.saved = true;
		// the update may never come (realtime is down): don't hold the tile for longer than this
		setTimeout(() => {
			if (pending[key] === tap) delete pending[key];
		}, SETTLE_MS);
	};

	const showProblem = (message: string) => {
		saveStatus.message = message;
		saveStatus.source = 'guests';
	};

	/**
	 * The day Add New Guest saves for: the presenter's, or the real one once it has changed (a
	 * popup left open overnight; the presenter reloads for the new day as soon as it is closed).
	 */
	const dialogDay = () => (dayChanged(day) ? getCurrentISOString() : day);

	/**
	 * Saves a check-in (for the presenter's day, unless told another one); resolves to the record
	 * that stands for it.
	 */
	const save = async (fields: GuestCheckInFields, date = day) => {
		const record = await createGuestDaily({
			...fields,
			// a regular guest's check-in links to them; a one-off guest's has no person
			person: fields.person || undefined,
			date
		});
		if (record.avatar || record.person) return record; // the database allows one of those a day
		// A one-off guest without an icon: another screen may have tapped them at the same moment.
		// Both screens keep the older check-in (see olderTwin), so they are checked in once.
		try {
			const same = await listGuestDailies(
				pb.filter("date = {:date} && name = {:name} && avatar = '' && person = ''", {
					date: record.date,
					name: record.name
				})
			);
			const older = olderTwin(record, same);
			if (!older) return record;
			await deleteGuestDaily(record);
			return older;
		} catch (error) {
			// (then they are checked in twice, which a tap on one of them undoes)
			console.error("Couldn't check for a second check-in:", error);
			return record;
		}
	};

	/** taps whose save failed so far (see settled) */
	let failures = 0;

	/** What a tap did: checked in or took back, nothing (still on its way), or a problem. */
	type Tapped = { checkedIn?: boolean; problem?: string; error?: unknown };

	/**
	 * Checks a guest in, or takes it back (a check-in is saved for `date`, the presenter's day
	 * unless told otherwise). The screen's own taps also say a problem in the presenter's banner
	 * (`report`).
	 */
	const tap = async (tile: Tile, report = true, date = day): Promise<Tapped> => {
		if (pending[tile.key]) return {}; // still on its way: a double tap counts once
		const checkIn = tile.checkIn;
		pending[tile.key] = { here: !checkIn, saved: false, held: true };
		const started = pending[tile.key];
		setTimeout(() => {
			if (pending[tile.key] === started) started.held = false;
		}, DOUBLE_TAP_MS);
		showNote('');
		confirmYes();
		try {
			if (checkIn) {
				try {
					await deleteGuestDaily(checkIn);
				} catch (error) {
					// already taken back (on another screen): that's what was wanted
					if (!isNotFound((error as { cause?: unknown }).cause)) throw error;
				}
			} else {
				await save(tile.fields, date);
			}
			clearSaveError('guests');
			settle(tile.key);
			return { checkedIn: !checkIn };
		} catch (error) {
			console.error(error);
			failures++;
			delete pending[tile.key];
			// (not here after all: if they come later, they come then)
			if (!checkIn && tiles.find((t) => t.key === tile.key)?.hereSince === undefined)
				arrivals = arrivals.filter((key) => key !== tile.key);
			const message = guestBoardError(tile.label, error, checkIn ? 'remove' : 'checkIn');
			if (report) showProblem(message);
			return { problem: message, error };
		}
	};

	/** A tap is on its way: the board doesn't show what it did yet (its save, or its echo). */
	const onItsWay = () =>
		Object.entries(pending).some(([key, tap]) => {
			const tile = tiles.find((t) => t.key === key);
			return !!tile && tap.here !== !!tile.checkIn;
		});
	const SETTLED_MS = 3000;

	/** times Add New Guest was opened (see settled) */
	let opened = 0;

	/**
	 * Resolves once every tap on its way shows on the board (saved, and back from PocketBase), or
	 * after a few seconds: → right after a tap then knows that a guest is here, and goes to
	 * Welcome. Resolves to false if one of them failed meanwhile (the board then stays, with the
	 * problem shown), or if Add New Guest was opened meanwhile (→ would lose what is typed in it).
	 */
	export const settled = async () => {
		const failed = failures;
		const opens = opened;
		const until = Date.now() + SETTLED_MS;
		while (onItsWay() && Date.now() < until) await new Promise((done) => setTimeout(done, 30));
		return failures === failed && opened === opens;
	};

	// --- The board and the search ------------------------------------------------------------------

	/** guests tapped in whose check-in is on its way, in tap order (they join the board at once) */
	const tappedIn = $derived(
		Object.entries(pending)
			.filter(([, tap]) => tap.here)
			.map(([key]) => key)
	);
	// Today's guests in the order they came to this screen (see GuestsToday): a guest tapped here
	// keeps their place when their check-in comes back, even if another screen's check-in reached
	// PocketBase first. (Not state: it only grows, as `tiles` and the taps change; see `screen`.)
	let arrivals: readonly string[] = [];
	const screen = $derived.by(() => {
		arrivals = rememberArrivals(arrivals, tiles, tappedIn);
		return guestBoard(tiles, order, { pending: tappedIn, arrivals });
	});

	let search = $state('');
	let searchBox: HTMLInputElement | undefined = $state();
	const searching = $derived(searchKey(search) !== '');
	/**
	 * The guests' order (their keys) when the search text last changed: the results keep it, so a
	 * guest tapped there (on their way in they are first in `screen.all`), or checked in on
	 * another screen, doesn't move under the finger before the search is cleared (not state: see
	 * `found`).
	 */
	let resultsOrder: { text: string; keys: readonly string[] } = { text: '', keys: [] };
	const found = $derived.by(() => {
		const text = searchKey(search);
		if (text !== resultsOrder.text) resultsOrder = { text, keys: screen.all.map((t) => t.key) };
		return searchGuests(inOrderOf(screen.all, resultsOrder.keys), search);
	});
	const typedName = $derived(cleanGuestName(search));
	/** the board, or the guests found */
	const shown = $derived.by(() => {
		// (`found` follows the search when it is empty too: the same text typed again later gets
		// the guests' order of then)
		const results = found;
		return searching ? results.tiles : screen.board;
	});
	// Two rows of four. More than eight guests here today (rare) get more columns, or rows, as
	// big as they fit: the grid's size is measured for that.
	let gridWidth = $state(0);
	let gridHeight = $state(0);
	const layout = $derived(boardLayout(shown.length, gridHeight ? gridWidth / gridHeight : 0));
	const GAP_X = 2.5; // cqh
	const GAP_Y = 3; // cqh
	const tileSize = $derived(
		`min(calc((100cqh - ${layout.rows - 1} * ${GAP_Y}cqh) / ${layout.rows}), calc((100cqw - ${layout.columns - 1} * ${GAP_X}cqh) / ${layout.columns}))`
	);

	const clearSearch = () => (search = '');

	/** A tap on a guest (or Enter in the search, `typed`, which nothing can have come up under). */
	const tapTile = async (tile: Tile, typed = false) => {
		if (tapsHeld() && !typed) return;
		const fromSearch = searching;
		const tapped = await tap(tile);
		// checked in from the search: back to the board, which shows them as here (and the board
		// comes up under the finger)
		if (fromSearch && tapped.checkedIn) {
			clearSearch();
			lockTaps();
		}
	};

	const onSearchKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			if (search) clearSearch();
			else searchBox?.blur();
		} else if (event.key === 'Enter') {
			event.preventDefault();
			// exactly one guest found: Enter checks them in
			const [only] = found.tiles;
			if (found.found === 1 && !isHere(only)) tapTile(only, true);
		}
	};

	// --- Add New Guest -----------------------------------------------------------------------------

	let addButton: HTMLButtonElement | undefined = $state();
	/** the name Add New Guest starts with: what the search has */
	let newGuestName = $state('');
	/** pictures in use: today's check-ins' and those the board shows (Add New Guest offers others first) */
	const picturesInUse = $derived(
		new Set(
			[
				...guestDailies.map((guest) => guest.avatar),
				...screen.board.flatMap((tile) => [tile.fields.avatar, tile.checkIn?.avatar ?? ''])
			].filter(Boolean)
		)
	);

	/**
	 * Add New Guest's Add: makes the guest a regular guest on the People page, with a copy of the
	 * icon's picture (without it if PocketBase refuses it), then checks them in like a tap on a
	 * regular guest. `made`: the person an earlier Add made, whose check-in didn't go through:
	 * only the check-in is tried again (so nobody is added twice).
	 */
	const addGuest = async (guest: NewGuestInput, made?: Person): Promise<NewGuestOutcome> => {
		let person = made;
		if (!person) {
			const icon = guestAvatarMap.get(guest.icon);
			try {
				person = await createPersonWithPicture(
					newGuestPersonFields(guest),
					icon?.image ? iconPictureUrl(icon) : ''
				);
			} catch (error) {
				console.error(error);
				return { problem: newGuestError(newGuestShownName(guest), error) };
			}
		}
		const tapped = await tap(newPersonTile(person, guest.icon, guestAvatarMap), false, dialogDay());
		if (tapped.problem) {
			const next = newGuestCheckInProblem(displayName(person), tapped.error);
			if (!next.done) return { problem: next.problem, made: next.gone ? undefined : person };
		}
		clearSearch();
		return {};
	};

	/** Add New Guest found them (a regular guest, or the same earlier visitor): check them in. */
	const checkInInstead = async (tile: Tile) => {
		if (tile.checkIn) return undefined; // here already
		const tapped = await tap(tile, false, dialogDay());
		if (tapped.problem) return tapped.problem;
		clearSearch();
		return undefined;
	};

	const openNewGuest = () => {
		newGuestName = typedName;
		opened++;
		addingGuest = true;
	};

	const closeNewGuest = (checkedIn = false) => {
		addingGuest = false;
		// a guest checked in with a tap on the popup: the board is under the finger now
		if (checkedIn) lockTaps();
		// back to the button that opened it (once the screen is no longer inert)
		setTimeout(() => addButton?.focus());
	};

	// --- Keys --------------------------------------------------------------------------------------

	const isTextEntry = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

	const onKeydown = (event: KeyboardEvent) => {
		// while Add New Guest is open (or a field has the focus, like the search) the arrow keys
		// move the caret and the focus: flipping the slide would lose what is typed. (The empty
		// search box doesn't hold them: e.g. after Enter checked a guest in, → goes on.)
		if (addingGuest) return;
		if (isTextEntry(event.target) && !(event.target === searchBox && !search)) return;
		if (event.key === 'ArrowLeft') pageLeft();
		else if (event.key === 'ArrowRight') pageRight();
	};
</script>

<svelte:window onkeydown={onKeydown} />

<!-- the answer, and a way to change it (like the old corner Undo) -->
{#snippet answerControl(where: string)}
	<button
		type="button"
		class="btn preset-tonal-surface text-size-1 absolute left-[2%] z-10 flex items-center gap-[0.4em] rounded-full border-2 px-[0.9em] py-[0.25em] font-bold {where}"
		aria-label={`Guests: ${shownAnswer ? 'Yes' : 'No'}. Change the answer`}
		data-answer-change
		onclick={changeAnswer}
	>
		Guests: {shownAnswer ? 'Yes' : 'No'}
		<Pencil class="size-[0.9em]" aria-hidden="true" strokeWidth={2.5} />
	</button>
{/snippet}

<div
	bind:this={root}
	class="relative flex h-full w-full flex-col items-center"
	inert={addingGuest}
	data-guest-screen={shownAnswer === undefined ? 'question' : shownAnswer ? 'board' : 'no'}
>
	{#if shownAnswer === undefined}
		<div class="flex h-full w-full flex-col items-center justify-center gap-[5%] pb-[4%]">
			<h1 class="text-size-8 text-center font-black">Any guests today?</h1>
			<p class="text-size-4 text-center font-semibold">Look around the room!</p>
			<div class="flex w-full justify-center gap-[12%] pt-[2%]">
				<button
					type="button"
					class="btn preset-filled-success-500 text-size-6 aspect-square w-[17%] rounded-full border-4 font-black"
					data-answer="yes"
					onclick={() => tapAnswer(true)}
				>
					Yes
				</button>
				<button
					type="button"
					class="btn preset-filled-error-500 text-size-6 aspect-square w-[17%] rounded-full border-4 font-black"
					data-answer="no"
					onclick={() => tapAnswer(false)}
				>
					No
				</button>
			</div>
		</div>
	{:else if !shownAnswer}
		{@render answerControl('top-[3%]')}
		<div class="flex h-full w-full flex-col items-center justify-center gap-[5%] pb-[4%]">
			<h1 class="text-size-8 text-center font-black">No guests today!</h1>
			<p class="text-size-4 text-center">That's OK. Tap → to count everyone.</p>
		</div>
	{:else}
		<!-- the heading's line has the answer beside it; the note's line is the whole width under it -->
		<header class="flex h-[19%] w-full flex-col items-center pt-[1%]">
			<div class="relative flex w-full shrink-0 items-center justify-center">
				{@render answerControl('top-1/2 -translate-y-1/2')}
				<h1 class="text-size-6 text-center font-black">Who is here?</h1>
			</div>
			<!-- (what the search found, or why the answer can't change) -->
			<p
				class="{shownNote
					? 'text-size-1 text-error-700'
					: 'text-size-2'} line-clamp-2 px-[3%] text-center leading-tight font-semibold"
				aria-live="polite"
				data-guest-note
			>
				{#if shownNote}
					{shownNote}
				{:else if !searching}
					Tap each guest who is here.
				{:else if found.found === 0}
					<!-- (said below, in big) -->
					&nbsp;<span class="sr-only">No guest called “{typedName}” yet.</span>
				{:else if found.found > found.tiles.length}
					Tap the guest who is here. Keep typing to see more.
				{:else}
					Tap the guest who is here.
				{/if}
			</p>
		</header>

		<div
			bind:clientWidth={gridWidth}
			bind:clientHeight={gridHeight}
			class="[container-type:size] flex h-[62%] w-[94%] items-center justify-center"
			role="group"
			aria-label={searching ? 'Guests found' : 'Guests'}
			data-guest-grid={searching ? 'search' : 'board'}
		>
			{#if !historyReady && !searching}
				<p class="text-size-2 opacity-60" data-guest-loading>Getting the guests…</p>
			{:else if shown.length > 0}
				<!-- (a grid: the columns are exactly as many as asked for, whatever the rounding) -->
				<div
					class="grid content-center justify-center gap-x-[2.5cqh] gap-y-[3cqh]"
					style:grid-template-columns="repeat({layout.columns}, {tileSize})"
					style:grid-auto-rows={tileSize}
					data-columns={layout.columns}
				>
					{#each shown as tile (tile.key)}
						<GuestTile
							label={tile.label}
							picture={tile.picture}
							here={isHere(tile)}
							busy={isSaving(tile)}
							onclick={() => tapTile(tile)}
						/>
					{/each}
				</div>
			{:else if searching}
				<div class="flex flex-col items-center gap-[0.5em] text-center">
					<p class="text-size-4 font-bold [overflow-wrap:anywhere]">
						No guest called “{typedName}” yet.
					</p>
					<p class="text-size-2">Is it someone new? Tap “Add New Guest” to add them.</p>
				</div>
			{:else}
				<div class="flex flex-col items-center gap-[0.5em] text-center">
					<p class="text-size-4 font-bold">No guests yet.</p>
					<p class="text-size-2">Is someone visiting? Tap “Add New Guest” to add them.</p>
				</div>
			{/if}
		</div>

		<!-- (the slide's arrows are in the bottom right corner) -->
		<div class="flex h-[19%] w-full items-center gap-[2.5%] pr-[10%] pl-[3%]">
			<label class="relative flex h-[60%] min-w-0 flex-1 items-center">
				<span class="sr-only">Search for a guest</span>
				<Search
					class="text-size-3 pointer-events-none absolute left-[0.7em] size-[1em] opacity-60"
					aria-hidden="true"
				/>
				<input
					bind:this={searchBox}
					bind:value={search}
					class="input text-size-3 h-full w-full rounded-full border-2 pr-[2.4em] pl-[2.2em]"
					type="text"
					inputmode="search"
					enterkeyhint="search"
					autocomplete="off"
					autocapitalize="words"
					spellcheck="false"
					placeholder="Search for a guest…"
					data-guest-search
					onkeydown={onSearchKeydown}
				/>
				{#if search}
					<button
						type="button"
						class="btn-icon text-size-3 absolute right-[0.35em] aspect-square h-[80%] rounded-full hover:bg-black/10"
						aria-label="Clear the search"
						onclick={() => {
							clearSearch();
							searchBox?.focus();
						}}
					>
						<X class="size-[1em]" aria-hidden="true" strokeWidth={3} />
					</button>
				{/if}
			</label>
			<button
				bind:this={addButton}
				type="button"
				class="btn {searching && found.found === 0
					? 'preset-filled-success-500 ring-success-300 ring-[0.3em]'
					: 'preset-filled-primary-500'} text-size-3 flex h-[60%] shrink-0 items-center gap-[0.4em] rounded-full border-2 px-[1em] font-bold"
				data-add-new-guest
				onclick={openNewGuest}
			>
				<UserRoundPlus class="size-[1.1em]" aria-hidden="true" strokeWidth={2.5} />
				Add New Guest
			</button>
		</div>
	{/if}
</div>

{#if addingGuest}
	<NewGuest
		icons={guestAvatarMap}
		{tiles}
		inUse={picturesInUse}
		name={newGuestName}
		people={[...peopleById.values()]}
		add={addGuest}
		checkIn={checkInInstead}
		close={closeNewGuest}
	/>
{/if}
