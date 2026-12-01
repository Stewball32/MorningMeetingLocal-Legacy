// A pad's state, loaded and followed live (design F1): the open question (today's class_dailies
// pointer), everyone, today's attendance and guest check-ins, the icons, and today's answers
// (LiveAnswers, shared with the board).
//
// - Everything is followed with wildcard subscriptions, the date checked here (a server filter
//   would cost a query per client per event). Every map is keyed by record id and each change
//   goes through `newest`; a `delete` removes the record.
// - If any subscription can't be set up, all of them are stopped, the pad says it is offline, and
//   they are tried again every 5 s. When the connection comes back (PB_CONNECT, also about every 5
//   minutes on a quiet pad: PocketBase's idle timeout), the pad loads today's records again; people
//   and icons only when they were loaded more than 10 minutes ago. A load answered after a live
//   change it may have missed is done again (change counters, as on the presenter).
// - checkLive, every 20 s while the pad is visible and when it becomes visible again: a small GET
//   of the pointer. If it differs from what realtime delivered, or the pad was hidden for 60 s or
//   more, it loads again and restarts the live updates: a pad never trusts a connection that may
//   have died in its sleep.
// - When the board's question goes away (`now` becomes null), the pad keeps showing it for 1.5 s:
//   if the same question comes back (a second presenter re-claiming it), nothing flickers.
// - Nothing here writes, apart from the answers a tap saves (LiveAnswers.toggle).

// The Maps are $state.raw, replaced whole on every change, so they don't need SvelteMap.
/* eslint-disable svelte/prefer-svelte-reactivity */

import type { RecordModel, RecordSubscription } from 'pocketbase';
import { sameContent } from '#lib/present/classDaily.ts';
import { watchCollection } from '#lib/pb/live.ts';
import type { GuestDaily, IconRecord, Person, PersonDaily } from '#lib/pb/types.ts';
import { LiveAnswers } from './liveAnswers.svelte.ts';
import {
	applyChange,
	byId,
	dailyMapOf,
	GUEST_DAILY_FIELDS,
	missingIcon,
	padRequests,
	PEOPLE_FIELDS,
	peopleByName,
	PERSON_DAILY_FIELDS,
	POINTER_FIELDS,
	type PadRequests,
	type Pointer
} from './padData.ts';
import { checkQuestion, isRevealed, openQuestion, type PadQuestion } from './protocol.ts';

/** A subscription that couldn't be set up is tried again this often. */
export const PAD_RETRY_MS = 5000;
/** How often a visible pad checks its live connection (checkLive). */
export const CHECK_LIVE_MS = 20_000;
/** checkLive runs at most this often when the pad becomes visible. */
export const CHECK_ON_VISIBLE_MS = 2000;
/** Hidden for this long or more: the pad loads again and restarts its live updates. */
export const HIDDEN_RESTART_MS = 60_000;
/** After the question goes away, the pad keeps showing it this long before it goes idle. */
export const IDLE_AFTER_MS = 1500;
/** People and icons are loaded again on a reconnect only when older than this. */
export const PEOPLE_STALE_MS = 10 * 60_000;
/** A check-in naming an icon the pad doesn't have loads the icons again, at most this often. */
export const ICONS_AGAIN_MS = 30_000;

/** What the page loaded (routes/pad/+page.ts). */
export interface PadInitial {
	pointer: Pointer | null;
	people: Person[];
	personDailies: PersonDaily[];
	guestDailies: GuestDaily[];
	icons: Map<string, IconRecord>;
}

export interface PadLiveOptions {
	/** the pad's day (YYYY-MM-DD): the page reloads at midnight */
	today: string;
	initial: PadInitial;
	/** today's answers (a test passes its own) */
	answers?: LiveAnswers;
	requests?: Partial<PadRequests>;
	watch?: typeof watchCollection;
	retryMs?: number;
	checkEveryMs?: number;
	idleMs?: number;
	/** a clock in ms (Date.now) */
	now?: () => number;
	/** true while the page is visible */
	visible?: () => boolean;
}

/** 'loading' until connected once; 'live'; 'offline' while the live connection is down. */
export type PadStatus = 'loading' | 'live' | 'offline';

type Counted = 'pointer' | 'people' | 'dailies' | 'guests' | 'icons';

const pageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

export class PadLive {
	readonly today: string;
	readonly answers: LiveAnswers;

	/** today's class_dailies record (its pointer fields), or null when there is none */
	pointer: Pointer | null = $state.raw(null);
	#people: ReadonlyMap<string, Person> = $state.raw(new Map());
	#dailies: ReadonlyMap<string, PersonDaily> = $state.raw(new Map());
	#guests: ReadonlyMap<string, GuestDaily> = $state.raw(new Map());
	/** every icon by id */
	icons: ReadonlyMap<string, IconRecord> = $state.raw(new Map());
	/**
	 * The question the pad shows: the open one (openQuestion), kept for 1.5 s after it goes away
	 * (null: "Look at the board!").
	 */
	shown: PadQuestion | null = $state.raw(null);
	/**
	 * What the pad draws: `shown`, unless PocketBase refused an answer to it because the question
	 * doesn't exist any more (a Question of the Day deleted while the pads still showed it, with
	 * no board open to take it off): then "Look at the board!", rather than taps that do nothing.
	 */
	drawn: PadQuestion | null = $derived.by(() =>
		this.shown && !this.answers.isGone(this.shown.key) ? this.shown : null
	);

	/** everyone, active or not, by name */
	people: Person[] = $derived(peopleByName(this.#people));
	peopleById: ReadonlyMap<string, Person> = $derived(this.#people);
	/** today's attendance by person id */
	dailyMap: Map<string, PersonDaily> = $derived(dailyMapOf(this.#dailies));
	/** today's check-ins (any order: guestAnswerers sorts them) */
	guestDailies: GuestDaily[] = $derived([...this.#guests.values()]);
	/** the open question right now, without the 1.5 s (null: none) */
	question: PadQuestion | null = $derived.by(() => openQuestion(this.pointer, this.today));
	/**
	 * The board published a question from a newer version of the app: the pad shows "Look at the
	 * board!" and reloads once, to get the new version.
	 */
	newerQuestion: boolean = $derived.by(() => {
		const raw =
			this.pointer?.date === this.today
				? (this.pointer?.pads as { now?: unknown } | null | undefined)?.now
				: undefined;
		if (raw === undefined || raw === null) return false;
		const check = checkQuestion(raw);
		return !check.ok && check.newer;
	});

	#connected = $state(false);
	#everConnected = $state(false);
	#watchFailed = $state(false);

	readonly #requests: PadRequests;
	readonly #watch: typeof watchCollection;
	readonly #retryMs: number;
	readonly #checkEveryMs: number;
	readonly #idleMs: number;
	readonly #now: () => number;
	readonly #visible: () => boolean;
	readonly #changes: Record<Counted, number> = {
		pointer: 0,
		people: 0,
		dailies: 0,
		guests: 0,
		icons: 0
	};
	#peopleLoadedAt: number;
	#iconsLoadedAt: number;
	#started = false;
	#stopped = false;
	#generation = 0;
	#stops: (() => Promise<void>)[] = [];
	#watchTimer: ReturnType<typeof setTimeout> | undefined;
	#idleTimer: ReturnType<typeof setTimeout> | undefined;
	#checkTimer: ReturnType<typeof setInterval> | undefined;
	#lastCheck = Number.NEGATIVE_INFINITY;
	#hiddenAt: number | undefined;
	#hiddenLong = false;
	#refetching: Promise<void> | undefined;
	#refetchAgain = false;
	#refetchSoonTimer: ReturnType<typeof setTimeout> | undefined;
	#restarting = false;
	readonly #cleanups: (() => void)[] = [];

	constructor(options: PadLiveOptions) {
		this.today = options.today;
		this.#requests = { ...padRequests, ...options.requests };
		this.#watch = options.watch ?? watchCollection;
		this.#retryMs = options.retryMs ?? PAD_RETRY_MS;
		this.#checkEveryMs = options.checkEveryMs ?? CHECK_LIVE_MS;
		this.#idleMs = options.idleMs ?? IDLE_AFTER_MS;
		this.#now = options.now ?? Date.now;
		this.#visible = options.visible ?? pageVisible;
		this.answers = options.answers ?? new LiveAnswers({ date: options.today });
		const { initial } = options;
		this.#setPointer(initial.pointer);
		this.#people = byId(initial.people);
		this.#dailies = byId(initial.personDailies.filter((d) => d.date === this.today));
		this.#guests = byId(initial.guestDailies.filter((g) => g.date === this.today));
		this.icons = initial.icons;
		this.#peopleLoadedAt = this.#iconsLoadedAt = this.#now();
	}

	/** 'live' once the pad follows everything (its answers too); 'offline' while it can't. */
	get status(): PadStatus {
		if (this.#watchFailed || (this.#everConnected && !this.#connected)) return 'offline';
		if (!this.#connected) return 'loading';
		const answers = this.answers.status;
		if (answers === 'offline') return 'offline';
		if (answers === 'loading') return 'loading';
		return 'live';
	}

	/** True when the board shows the answers to question `key` (the eye's Show). */
	revealed(key: string): boolean {
		return this.pointer?.date === this.today && isRevealed(this.pointer?.pads, key);
	}

	/** Starts following (once): the answers, the live updates, checkLive. Returns `stop`. */
	start(): () => void {
		if (this.#started) return () => this.stop();
		this.#started = true;
		this.#cleanups.push(this.answers.start());
		this.#startWatching();
		this.#checkTimer = setInterval(() => {
			if (this.#visible()) void this.checkLive();
		}, this.#checkEveryMs);
		if (typeof document !== 'undefined') {
			const onVisibility = () => this.#onVisibility();
			document.addEventListener('visibilitychange', onVisibility);
			this.#cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
		}
		return () => this.stop();
	}

	stop() {
		this.#stopped = true;
		clearTimeout(this.#watchTimer);
		clearTimeout(this.#idleTimer);
		clearTimeout(this.#refetchSoonTimer);
		clearInterval(this.#checkTimer);
		for (const cleanup of this.#cleanups.splice(0)) cleanup();
		for (const stop of this.#stops.splice(0)) void stop();
	}

	// --- Loading again ----------------------------------------------------------------------------

	/** Loads `key` again, unless a live change came in meanwhile (then it tries again, 3 times). */
	async #reload<T>(key: Counted, load: () => Promise<T>, apply: (value: T) => void) {
		for (let attempt = 0; attempt < 3; attempt++) {
			const before = this.#changes[key];
			const value = await load();
			if (this.#stopped) return;
			if (this.#changes[key] === before) return apply(value);
		}
	}

	/**
	 * Loads today's records again (the pointer, attendance, check-ins, answers), and people and
	 * icons when they are older than 10 minutes (or `all`). A load already on its way is followed
	 * by one more, so nothing that changed since it started is missed.
	 */
	refetch = (all = false): Promise<void> => {
		if (this.#refetching) {
			this.#refetchAgain = true;
			return this.#refetching;
		}
		this.#refetching = this.#refetchOnce(all).finally(() => {
			this.#refetching = undefined;
			if (this.#refetchAgain && !this.#stopped) {
				this.#refetchAgain = false;
				void this.refetch();
			}
		});
		return this.#refetching;
	};

	async #refetchOnce(all: boolean) {
		if (this.#stopped) return;
		const r = this.#requests;
		const now = this.#now();
		const tasks: Promise<unknown>[] = [
			this.#reload(
				'pointer',
				() => r.findPointer(this.today),
				(p) => this.#setPointer(p)
			),
			this.#reload(
				'dailies',
				() => r.listPersonDailies(this.today),
				(list) => (this.#dailies = byId(list.filter((d) => d.date === this.today)))
			),
			this.#reload(
				'guests',
				() => r.listGuests(this.today),
				(list) => {
					this.#guests = byId(list.filter((g) => g.date === this.today));
					this.#iconsIfMissing();
				}
			),
			this.answers.refetch()
		];
		if (all || now - this.#peopleLoadedAt >= PEOPLE_STALE_MS) {
			tasks.push(
				this.#reload('people', r.listPeople, (list) => {
					this.#people = byId(list);
					this.#peopleLoadedAt = this.#now();
				}),
				this.#loadIcons()
			);
		}
		const results = await Promise.allSettled(tasks);
		const failed = results.find((result) => result.status === 'rejected');
		if (failed && !this.#stopped)
			console.error("answer pads: couldn't load today's records again", failed.reason);
	}

	#loadIcons() {
		this.#iconsLoadedAt = this.#now();
		return this.#reload('icons', this.#requests.loadIcons, (icons) => (this.icons = icons));
	}

	/** A check-in names an icon the pad doesn't have yet: load the icons (not too often). */
	#iconsIfMissing() {
		if (!missingIcon(this.#guests.values(), this.icons)) return;
		if (this.#now() - this.#iconsLoadedAt < ICONS_AGAIN_MS) return;
		this.#loadIcons().catch((error) =>
			console.error("answer pads: couldn't load the icons", error)
		);
	}

	/** One reload for several reasons at once (each subscription hears the same reconnect). */
	#refetchSoon() {
		if (this.#refetchSoonTimer !== undefined || this.#stopped) return;
		this.#refetchSoonTimer = setTimeout(() => {
			this.#refetchSoonTimer = undefined;
			void this.refetch();
		}, 0);
	}

	// --- The open question --------------------------------------------------------------------------

	#setPointer(pointer: Pointer | null) {
		this.pointer = pointer && pointer.date === this.today ? pointer : null;
		const open = openQuestion(this.pointer, this.today);
		if (open) {
			clearTimeout(this.#idleTimer);
			this.#idleTimer = undefined;
			if (!sameContent(open, this.shown)) this.shown = open;
			return;
		}
		if (!this.shown || this.#idleTimer !== undefined) return;
		if (!this.#started) {
			this.shown = null;
			return;
		}
		this.#idleTimer = setTimeout(() => {
			this.#idleTimer = undefined;
			if (!openQuestion(this.pointer, this.today)) this.shown = null;
		}, this.#idleMs);
	}

	// --- Live updates -------------------------------------------------------------------------------

	#onPointer = (event: RecordSubscription<Pointer>) => {
		if (event.record.date !== this.today) return;
		this.#changes.pointer++;
		if (event.action === 'delete') {
			if (this.pointer?.id === event.record.id) this.#setPointer(null);
			return;
		}
		const current = this.pointer?.id === event.record.id ? this.pointer : undefined;
		if (current && (current.updated ?? '') > (event.record.updated ?? '')) return;
		this.#setPointer(event.record);
	};

	#onDaily = (event: RecordSubscription<PersonDaily>) => {
		if (event.record.date !== this.today) return;
		this.#changes.dailies++;
		this.#dailies = applyChange(this.#dailies, event.action, event.record);
	};

	#onPerson = (event: RecordSubscription<Person>) => {
		this.#changes.people++;
		this.#people = applyChange(this.#people, event.action, event.record);
	};

	#onGuest = (event: RecordSubscription<GuestDaily>) => {
		if (event.record.date !== this.today) return;
		this.#changes.guests++;
		this.#guests = applyChange(this.#guests, event.action, event.record);
		this.#iconsIfMissing();
	};

	#onConnect = () => {
		this.#connected = true;
		this.#everConnected = true;
		// (re)connected: changes made while it was down were missed
		this.#refetchSoon();
	};

	#onDisconnect = () => {
		this.#connected = false;
	};

	/** Starts the four subscriptions, one after the other; any failure stops them all and retries. */
	#startWatching() {
		if (this.#stopped) return;
		const generation = ++this.#generation;
		clearTimeout(this.#watchTimer);
		const watch = <T extends RecordModel>(
			collection: string,
			fields: string,
			onChange: (event: RecordSubscription<T>) => void
		) =>
			this.#watch<T>(
				collection,
				{ onChange, onConnect: this.#onConnect, onDisconnect: this.#onDisconnect },
				{ fields }
			);
		const stops: (() => Promise<void>)[] = [];
		const current = () => !this.#stopped && generation === this.#generation;
		(async () => {
			try {
				stops.push(await watch<Pointer>('class_dailies', POINTER_FIELDS, this.#onPointer));
				if (!current()) throw new Error('stopped');
				stops.push(await watch<PersonDaily>('people_dailies', PERSON_DAILY_FIELDS, this.#onDaily));
				if (!current()) throw new Error('stopped');
				stops.push(await watch<GuestDaily>('guest_dailies', GUEST_DAILY_FIELDS, this.#onGuest));
				if (!current()) throw new Error('stopped');
				stops.push(await watch<Person>('people', PEOPLE_FIELDS, this.#onPerson));
			} catch (error) {
				for (const stop of stops) void stop();
				if (!current()) return;
				console.error("answer pads: couldn't follow today's records live; trying again", error);
				this.#watchFailed = true;
				this.#connected = false;
				this.#watchTimer = setTimeout(() => this.#startWatching(), this.#retryMs);
				return;
			}
			if (!current()) {
				for (const stop of stops) void stop();
				return;
			}
			this.#stops = stops;
			this.#watchFailed = false;
			this.#connected = true;
			this.#everConnected = true;
			// catch anything that changed between the load and the subscriptions
			this.#refetchSoon();
		})();
	}

	async #stopWatching() {
		this.#generation++;
		clearTimeout(this.#watchTimer);
		this.#connected = false;
		await Promise.allSettled(this.#stops.splice(0).map((stop) => stop()));
	}

	/**
	 * Stops and starts every live update again (the answers' too), and loads again. With every
	 * topic gone at once, the SDK opens a fresh connection.
	 */
	async restart(): Promise<void> {
		if (this.#stopped || this.#restarting) return;
		this.#restarting = true;
		try {
			await this.#stopWatching();
			await this.answers.restart();
			this.#startWatching();
		} finally {
			this.#restarting = false;
		}
	}

	// --- checkLive ----------------------------------------------------------------------------------

	#onVisibility() {
		if (!this.#visible()) {
			this.#hiddenAt ??= this.#now();
			return;
		}
		if (this.#hiddenAt !== undefined && this.#now() - this.#hiddenAt >= HIDDEN_RESTART_MS)
			this.#hiddenLong = true;
		this.#hiddenAt = undefined;
		if (this.#hiddenLong || this.#now() - this.#lastCheck >= CHECK_ON_VISIBLE_MS)
			void this.checkLive();
	}

	/**
	 * Asks PocketBase for the pointer. When it differs from what the live updates delivered, or
	 * the pad was hidden for 60 s or more: loads again, then restarts the live updates.
	 */
	checkLive = async (): Promise<void> => {
		if (this.#stopped || !this.#started) return;
		this.#lastCheck = this.#now();
		const hiddenLong = this.#hiddenLong;
		let fetched: Pointer | null;
		try {
			fetched = await this.#requests.findPointer(this.today);
		} catch (error) {
			// can't reach PocketBase: the live updates' own retries take over
			console.warn("answer pads: couldn't check the live connection", error);
			return;
		}
		if (this.#stopped) return;
		const differs =
			(fetched?.id ?? '') !== (this.pointer?.id ?? '') ||
			(fetched?.updated ?? '') !== (this.pointer?.updated ?? '') ||
			!sameContent(fetched?.pads ?? null, this.pointer?.pads ?? null);
		if (!differs && !hiddenLong) return;
		if (differs)
			console.warn(
				'answer pads: the live updates missed a change of the question; restarting them'
			);
		this.#hiddenLong = false;
		await this.refetch();
		await this.restart();
	};
}
