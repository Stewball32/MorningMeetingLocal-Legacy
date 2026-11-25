<!--
	@component
	The meeting's first screen: "Any guests today?" A picture for each regular guest and each
	recent visitor; one tap checks a guest in, a second tap takes it back. "+ New guest" adds
	someone who isn't on the board yet. Nobody tapped simply means no guests today.
-->
<script module lang="ts">
	import type { GuestDaily } from '#lib/pb/types.ts';

	// Kept while the presenter is open (it reloads itself on a new day), so the board shows its
	// pictures right away when it comes back, and keeps them if PocketBase is down by then.
	/** the earlier check-ins of the school year, for the presenter's date */
	let earlierCache: { date: string; guests: GuestDaily[] } | undefined;
	/** today's one-off check-ins seen so far (rememberGuests) */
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
	import { dayChanged } from '#lib/present/dayWatch.ts';
	import { clearSaveError, saveStatus } from '#lib/present/saveStatus.svelte.ts';
	import {
		BOARD_PAGE_SIZE,
		boardPageCount,
		boardPageOf,
		clampBoardPage,
		guestBoardError,
		guestBoardTiles,
		guestHistoryRange,
		olderTwin,
		rememberGuests,
		type GuestCheckInFields,
		type GuestTile as Tile
	} from '#lib/slides/people.ts';
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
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
		/** true while + New guest is open (the slide hides its arrows meanwhile) */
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

	const loadEarlier = async () => {
		if (loadingEarlier) return;
		loadingEarlier = true;
		const range = guestHistoryRange(day);
		try {
			const guests = await listGuestDailies(
				pb.filter('date >= {:after} && date <= {:before}', range),
				'-date,-created'
			);
			earlier = guests;
			earlierCache = { date: day, guests };
			earlierFailed = false;
		} catch (error) {
			// the board still shows the regular guests and today's; tried again below
			console.error("Couldn't load the earlier guests:", error);
			earlierFailed = true;
		} finally {
			loadingEarlier = false;
		}
	};
	onMount(loadEarlier);
	// PocketBase couldn't be reached: try again when today's check-ins are reloaded (the presenter
	// does that when the connection comes back)
	$effect(() => {
		void guestDailies;
		// (earlierFailed isn't state: only a new list of today's check-ins tries again)
		if (earlierFailed) loadEarlier();
	});

	let tiles: Tile[] = $derived.by(() => {
		// one-off guests seen today stay on the board when they are taken back (a tap by mistake)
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

	const isHere = (tile: Tile) => pending[tile.key]?.here ?? !!tile.checkIn;
	/** the tile's save is on its way */
	const isSaving = (tile: Tile) => !!pending[tile.key] && !pending[tile.key].saved;

	// A tap whose save went through is done once the board shows it (the realtime update can come
	// before or after the save's answer) and the double-tap time is over. Forgotten right then, so
	// a change made on another screen a moment later shows as it is.
	$effect(() => {
		for (const [key, tap] of Object.entries(pending)) {
			if (!tap.saved || tap.held) continue;
			const tile = tiles.find((t) => t.key === key);
			if (!tile || tap.here === !!tile.checkIn) delete pending[key];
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
	 * The day + New guest saves for: the presenter's, or the real one once it has changed (a dialog
	 * left open overnight; the presenter reloads for the new day as soon as it is closed).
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

	/**
	 * Checks a guest in, or takes it back (a check-in is saved for `date`, the presenter's day
	 * unless told otherwise). Resolves to what went wrong, if anything; the board's own taps also
	 * say it in the presenter's banner (`report`).
	 */
	const tap = async (tile: Tile, report = true, date = day): Promise<string | undefined> => {
		if (pending[tile.key]) return undefined; // still on its way: a double tap counts once
		const checkIn = tile.checkIn;
		pending[tile.key] = { here: !checkIn, saved: false, held: true };
		const started = pending[tile.key];
		setTimeout(() => {
			if (pending[tile.key] === started) started.held = false;
		}, DOUBLE_TAP_MS);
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
			return undefined;
		} catch (error) {
			console.error(error);
			failures++;
			delete pending[tile.key];
			const message = guestBoardError(tile.label, error, checkIn ? 'remove' : 'checkIn');
			if (report) showProblem(message);
			return message;
		}
	};

	/** A tap is on its way: the board doesn't show what it did yet (its save, or its echo). */
	const onItsWay = () =>
		Object.entries(pending).some(([key, tap]) => {
			const tile = tiles.find((t) => t.key === key);
			return !!tile && tap.here !== !!tile.checkIn;
		});
	const SETTLED_MS = 3000;

	/** times + New guest was opened (see settled) */
	let opened = 0;

	/**
	 * Resolves once every tap on its way shows on the board (saved, and back from PocketBase), or
	 * after a few seconds: → right after a tap then knows that a guest is here, and goes to
	 * Welcome. Resolves to false if one of them failed meanwhile (the board then stays, with the
	 * problem shown), or if + New guest was opened meanwhile (→ would lose what is typed in it).
	 */
	export const settled = async () => {
		const failed = failures;
		const opens = opened;
		const until = Date.now() + SETTLED_MS;
		while (onItsWay() && Date.now() < until) await new Promise((done) => setTimeout(done, 30));
		return failures === failed && opened === opens;
	};

	// --- + New guest ------------------------------------------------------------------------------

	let newGuestButton: HTMLButtonElement | undefined = $state();
	/** the check-in just added: the board shows its page (until another page is turned to) */
	let showCheckIn = $state<string | undefined>(undefined);

	const addGuest = async (fields: GuestCheckInFields): Promise<string | undefined> => {
		try {
			const record = await save(fields, dialogDay());
			clearSaveError('guests');
			showCheckIn = record.id;
			return undefined;
		} catch (error) {
			console.error(error);
			return guestBoardError(fields.name, error, 'add');
		}
	};

	/** + New guest found them on the board: check them in there, and show their page. */
	const checkInInstead = async (tile: Tile) => {
		if (tile.checkIn) return undefined; // here already
		const error = await tap(tile, false, dialogDay());
		if (!error) turnTo(boardPageOf(tiles, tile.key) ?? page);
		return error;
	};

	const openNewGuest = () => {
		opened++;
		addingGuest = true;
	};

	const closeNewGuest = () => {
		addingGuest = false;
		// back to the button that opened it (once the board is no longer inert)
		setTimeout(() => newGuestButton?.focus());
	};

	// --- Pages of the board ----------------------------------------------------------------------

	let boardPage = $state(0);
	const pageCount = $derived(boardPageCount(tiles.length));
	// the page with the guest just added (once the board shows them), else the one turned to
	const page = $derived.by(() => {
		const added = showCheckIn ? tiles.findIndex((tile) => tile.checkIn?.id === showCheckIn) : -1;
		if (added !== -1) return Math.floor(added / BOARD_PAGE_SIZE);
		return clampBoardPage(boardPage, tiles.length);
	});
	// ... and stays there (e.g. when they are taken back at once, so a tap checks them in again)
	$effect(() => {
		if (showCheckIn && page !== boardPage) boardPage = page;
	});
	const shown = $derived(tiles.slice(page * BOARD_PAGE_SIZE, (page + 1) * BOARD_PAGE_SIZE));
	const turnTo = (to: number) => {
		showCheckIn = undefined;
		boardPage = to;
	};

	// --- Keys --------------------------------------------------------------------------------------

	const isTextEntry = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

	const onKeydown = (event: KeyboardEvent) => {
		// while + New guest is open (or a field has the focus) the arrow keys move the caret and
		// the focus: flipping the slide would lose the guest being entered
		if (addingGuest || isTextEntry(event.target)) return;
		if (event.key === 'ArrowLeft') pageLeft();
		else if (event.key === 'ArrowRight') pageRight();
	};

	const here = $derived(tiles.filter(isHere).length);
</script>

<svelte:window onkeydown={onKeydown} />

<div class="flex h-full w-full flex-col items-center" inert={addingGuest}>
	<header class="flex h-[22%] w-full flex-col items-center justify-center pt-[1%]">
		<h1 class="text-size-7 text-center font-black">Any guests today?</h1>
		<p class="text-size-3 hidden text-center font-semibold sm:block">
			Look around the room! Tap each guest who is here.
		</p>
	</header>

	<div
		class="flex h-[61%] w-[94%] flex-wrap content-center items-center justify-center gap-x-[2%] gap-y-[3%]"
		role="group"
		aria-label="Guests"
	>
		{#each shown as tile (tile.key)}
			<div class="h-[46%] w-[17.5%]">
				<GuestTile
					label={tile.label}
					picture={tile.picture}
					here={isHere(tile)}
					busy={isSaving(tile)}
					onclick={() => tap(tile)}
				/>
			</div>
		{:else}
			<div class="flex flex-col items-center gap-4 text-center">
				<p class="text-size-4 font-bold">No guests yet.</p>
				<p class="text-size-2">Is someone visiting? Tap “+ New guest” to add them.</p>
			</div>
		{/each}
	</div>

	<!-- (the slide's arrows are in the bottom right corner) -->
	<div class="flex h-[17%] w-full items-center gap-[3%] pr-[11%] pl-[3%]">
		<button
			bind:this={newGuestButton}
			type="button"
			class="btn preset-filled-primary-500 text-size-3 flex h-[62%] shrink-0 items-center gap-[0.4em] rounded-full border-2 px-[1em] font-bold"
			onclick={openNewGuest}
		>
			<Plus class="size-[1.1em]" aria-hidden="true" strokeWidth={3} />
			New guest
		</button>

		{#if pageCount > 1}
			<nav
				class="flex h-[55%] flex-1 items-center justify-center gap-[3%]"
				aria-label="More guests"
			>
				<button
					type="button"
					class="btn preset-tonal-surface text-size-2 h-full rounded-full border px-[1em] font-semibold disabled:opacity-40"
					disabled={page === 0}
					onclick={() => turnTo(page - 1)}
				>
					← Back
				</button>
				<span class="text-size-2 shrink-0 font-semibold">{page + 1} of {pageCount}</span>
				<button
					type="button"
					class="btn preset-tonal-primary text-size-2 h-full rounded-full border px-[1em] font-semibold disabled:opacity-40"
					disabled={page === pageCount - 1}
					onclick={() => turnTo(page + 1)}
				>
					More guests →
				</button>
			</nav>
		{:else}
			<!-- (with more pages, the page buttons take its place) -->
			<p class="text-size-1 ml-auto hidden font-semibold sm:block" aria-live="polite">
				{here === 0 ? 'No guests checked in' : here === 1 ? '1 guest here' : `${here} guests here`}
			</p>
		{/if}
	</div>
</div>

{#if addingGuest}
	<NewGuest
		icons={guestAvatarMap}
		{tiles}
		add={addGuest}
		checkIn={checkInInstead}
		close={closeNewGuest}
	/>
{/if}
