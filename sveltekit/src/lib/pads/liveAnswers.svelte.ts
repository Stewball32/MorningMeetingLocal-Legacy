// Today's answers, loaded and followed live: the board's Feelings screen and the pads both read
// them through a LiveAnswers, and tap through it (its toggle goes through the save queue).
//
// - Loads today's rows, then follows `answers/*` live (all of it: the date is checked here, a
//   server filter would cost a query per client per event). If the live updates can't be set up,
//   it tries again every 5 s. When the connection comes back (PB_CONNECT) or the page becomes
//   visible again, it loads again: changes made meanwhile were missed.
// - Every event goes through `newest`, and replaces that answerer's whole set (never merged). A
//   `delete` (a guest's check-in taken back, a person deleted: the cascade) removes the row.
// - Without an answers collection (the migration isn't applied), `status` is 'noCollection' and
//   `ready` stays false: the board says Feelings isn't set up and never publishes a question.
//   Nothing else on the page depends on it.
// - Nothing waits on it: while it is offline the rows just stay as they were.

// The Maps here are replaced whole (rows is $state.raw, the index a $derived), never changed in
// place once shown, so they don't need SvelteMap.
/* eslint-disable svelte/prefer-svelte-reactivity */

import { onMount } from 'svelte';
import type { RecordSubscription } from 'pocketbase';
import { getCurrentISOString } from '#lib';
import { watchCollection } from '#lib/pb/live.ts';
import {
	answerQueue,
	ANSWER_FIELDS,
	ANSWERS,
	isNoCollection,
	listAnswers,
	type AnswerQueue,
	type SlotRef
} from './answers.ts';
import {
	answererKey,
	currentAnswers,
	hasPicks,
	newest,
	picksOf,
	rowKey,
	type AnswerBy,
	type Answerer,
	type AnswererKey,
	type AnswerRecord,
	type AnswerValue,
	type PadQuestion
} from './protocol.ts';

/** How often a failed first load, or failed live updates, are tried again. */
export const LIVE_RETRY_MS = 5000;
/** Without an answers collection, how often it looks again (the migration may be applied later). */
export const MISSING_RETRY_MS = 60_000;

/**
 * 'loading' until the first load is in; 'live' while loaded and following; 'offline' while the
 * live connection is down or nothing could be loaded yet; 'noCollection' when PocketBase has no
 * answers collection.
 */
export type LiveAnswersStatus = 'loading' | 'live' | 'offline' | 'noCollection';

export interface LiveAnswersOptions {
	/** the day (YYYY-MM-DD): the presenter's classDaily.date, or the pad's today */
	date: string;
	/** the save queue (the module's answerQueue; a test passes its own) */
	queue?: AnswerQueue;
	/** loads the day's rows (listAnswers; a test passes a fake) */
	load?: (date: string) => Promise<AnswerRecord[]>;
	/** follows the collection (watchCollection; a test passes a fake) */
	watch?: typeof watchCollection;
	retryMs?: number;
	/** today's date (getCurrentISOString; a test passes a fake clock) */
	today?: () => string;
	/**
	 * Called instead of saving when a tap comes after midnight (the page is on yesterday): reloads
	 * the page by default, as the presenter and the pads do at midnight.
	 */
	onDayChanged?: () => void;
}

type Change = RecordSubscription<AnswerRecord>;

/** The rows with one live change applied (a new Map). */
const applyChange = (rows: ReadonlyMap<string, AnswerRecord>, change: Change) => {
	const next = new Map(rows);
	if (change.action === 'delete') next.delete(change.record.id);
	else next.set(change.record.id, newest(next.get(change.record.id), change.record));
	return next;
};

/**
 * Today's answers, live. Create it in a component (or use `liveAnswers()`, which starts and stops
 * it with the component), then read it in `$derived`s:
 *
 * ```ts
 * const answers = liveAnswers({ date: classDaily.date });
 * const current = $derived(answers.current(question.key, question.round));
 * // tap: answers.toggle({ question, answerer, choiceId, by: 'board' })
 * ```
 */
export class LiveAnswers {
	/** the day it follows */
	readonly date: string;
	/** Today's rows by record id. Replaced on every change, never changed in place. */
	rows: ReadonlyMap<string, AnswerRecord> = $state.raw(new Map());
	/** True once the first load is in (it stays true). */
	loaded = $state(false);

	#connected = $state(false);
	/** the live connection dropped since it was last connected: changes may have been missed */
	#dropped = false;
	#missing = $state(false);
	#loadFailed = $state(false);
	/** bumped whenever the save queue changes (this device's own sets) */
	#queueVersion = $state(0);

	readonly #queue: AnswerQueue;
	readonly #load: (date: string) => Promise<AnswerRecord[]>;
	readonly #watch: typeof watchCollection;
	readonly #retryMs: number;
	readonly #today: () => string;
	readonly #onDayChanged: () => void;
	#started = false;
	#stopped = false;
	#stopWatching: (() => Promise<void>) | undefined;
	#watching = false;
	/** counts the live updates set up: one set up before a restart is stopped when it comes */
	#watchGeneration = 0;
	#loadTimer: ReturnType<typeof setTimeout> | undefined;
	/** counts the loads started, and the newest one whose answer was used */
	#loadsStarted = 0;
	#loadUsed = 0;
	#watchTimer: ReturnType<typeof setTimeout> | undefined;
	/** live changes that came in while a load was on its way, one list per load */
	readonly #changesDuringLoads: Change[][] = [];
	readonly #cleanups: (() => void)[] = [];

	/** by question, then answerer: today's row (the newest, if there were ever two) */
	#byAnswerer = $derived.by(() => {
		const index = new Map<string, Map<AnswererKey, AnswerRecord>>();
		for (const row of this.rows.values()) {
			const rows = index.get(row.question) ?? new Map<AnswererKey, AnswerRecord>();
			rows.set(rowKey(row), newest(rows.get(rowKey(row)), row));
			index.set(row.question, rows);
		}
		return index;
	});

	constructor({ date, queue, load, watch, retryMs, today, onDayChanged }: LiveAnswersOptions) {
		this.date = date;
		this.#queue = queue ?? answerQueue;
		this.#load = load ?? listAnswers;
		this.#watch = watch ?? watchCollection;
		this.#retryMs = retryMs ?? LIVE_RETRY_MS;
		this.#today = today ?? getCurrentISOString;
		this.#onDayChanged = onDayChanged ?? (() => location.reload());
	}

	get status(): LiveAnswersStatus {
		if (this.#missing) return 'noCollection';
		if (!this.loaded) return this.#loadFailed ? 'offline' : 'loading';
		return this.#connected ? 'live' : 'offline';
	}

	/**
	 * True once the answers have loaded and the collection exists: only then may a screen
	 * publish its question (padQuestion's `ready`).
	 */
	get ready(): boolean {
		return this.loaded && !this.#missing;
	}

	/** Starts loading and following (once). Returns `stop`. */
	start(): () => void {
		if (this.#started) return () => this.stop();
		this.#started = true;
		this.#cleanups.push(
			this.#queue.attach((slot) => (slot.date === this.date ? this.#rowOf(slot) : undefined)),
			this.#queue.subscribe(() => this.#queueVersion++)
		);
		if (typeof document !== 'undefined') {
			const onVisibility = () => {
				if (document.visibilityState !== 'visible') return;
				void this.refetch();
				this.#queue.retryNow();
			};
			document.addEventListener('visibilitychange', onVisibility);
			this.#cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
		}
		void this.refetch();
		return () => this.stop();
	}

	/** Stops following and any retries. Saves already queued still go out (the queue outlives it). */
	stop() {
		this.#stopped = true;
		clearTimeout(this.#loadTimer);
		clearTimeout(this.#watchTimer);
		for (const cleanup of this.#cleanups.splice(0)) cleanup();
		void this.#stopWatching?.();
		this.#stopWatching = undefined;
	}

	/** Loads today's rows again (a pad's checkLive, PB_CONNECT, the page visible again). */
	refetch = async (): Promise<void> => {
		if (this.#stopped) return;
		clearTimeout(this.#loadTimer);
		const load = ++this.#loadsStarted;
		const changes: Change[] = [];
		this.#changesDuringLoads.push(changes);
		try {
			const list = await this.#load(this.date);
			// a load that started later already answered: this one is older (it may have missed
			// changes the later one has, e.g. while the live connection was down)
			if (this.#stopped || load < this.#loadUsed) return;
			this.#loadUsed = load;
			// the answer may have been put together before those changes: apply them again on top
			let rows: ReadonlyMap<string, AnswerRecord> = new Map(
				list.filter((row) => row.date === this.date).map((row) => [row.id, row])
			);
			for (const change of changes) rows = applyChange(rows, change);
			this.rows = rows;
			for (const row of rows.values()) this.#queue.receive(row);
			this.#missing = false;
			this.#loadFailed = false;
			this.loaded = true;
			this.#startWatching();
		} catch (error) {
			// (an older load failing after a later one answered changes nothing)
			if (this.#stopped || load < this.#loadUsed) return;
			if (isNoCollection(error)) {
				if (!this.#missing)
					console.warn(
						"answer pads: PocketBase has no answers collection (the migration isn't applied)"
					);
				this.#missing = true;
				// it may be set up later (DEPLOY.md, "Answer pads"): look again now and then
				this.#loadTimer = setTimeout(this.refetch, MISSING_RETRY_MS);
				return;
			}
			console.error("answer pads: couldn't load today's answers", error);
			this.#loadFailed = true;
			this.#loadTimer = setTimeout(this.refetch, this.#retryMs);
		} finally {
			this.#changesDuringLoads.splice(this.#changesDuringLoads.indexOf(changes), 1);
		}
	};

	/** Stops and starts the live updates again (a pad's checkLive, after a long sleep), and loads. */
	async restart(): Promise<void> {
		if (this.#stopped) return;
		const stop = this.#stopWatching;
		this.#stopWatching = undefined;
		this.#watching = false;
		this.#watchGeneration++;
		this.#connected = false;
		this.#dropped = false;
		clearTimeout(this.#watchTimer);
		await stop?.();
		await this.refetch();
	}

	#onChange = (change: Change) => {
		if (this.#stopped || change.record.date !== this.date) return;
		for (const changes of this.#changesDuringLoads) changes.push(change);
		this.rows = applyChange(this.rows, change);
		if (change.action === 'delete') this.#queue.removed(change.record);
		else this.#queue.receive(change.record);
	};

	#startWatching() {
		if (this.#watching || this.#stopped) return;
		this.#watching = true;
		const generation = ++this.#watchGeneration;
		this.#watch<AnswerRecord>(
			ANSWERS,
			{
				onChange: this.#onChange,
				onConnect: () => {
					this.#connected = true;
					if (this.#dropped) {
						this.#dropped = false;
						void this.refetch();
					}
					this.#queue.retryNow();
				},
				onDisconnect: () => {
					this.#connected = false;
					this.#dropped = true;
				}
			},
			{ fields: ANSWER_FIELDS }
		).then(
			(stop) => {
				if (this.#stopped || generation !== this.#watchGeneration) {
					void stop();
					return;
				}
				this.#stopWatching = stop;
				this.#connected = true;
				// catch anything that changed between the load and the subscription
				void this.refetch();
			},
			(error) => {
				if (this.#stopped || generation !== this.#watchGeneration) return;
				console.error("answer pads: couldn't follow the answers live; trying again", error);
				this.#watching = false;
				this.#connected = false;
				this.#watchTimer = setTimeout(() => this.#startWatching(), this.#retryMs);
			}
		);
	}

	#rowOf({ question, key }: Pick<SlotRef, 'question' | 'key'>) {
		return this.#byAnswerer.get(question)?.get(key);
	}

	/** The answerer's row for a question today, if there is one. */
	row(question: string, answerer: Answerer | AnswererKey): AnswerRecord | undefined {
		const key = typeof answerer === 'string' ? answerer : answererKey(answerer);
		return this.#rowOf({ question, key });
	}

	/**
	 * The current answers to a question by answerer, as this device shows them: the live rows of
	 * that round (currentAnswers) with this device's own newer sets on top, so a tap shows at
	 * once. Answerers with no picks are left out. Use it with `tally` and `notAnswered`.
	 */
	current(question: string, round = 0): Map<AnswererKey, AnswerValue> {
		void this.#queueVersion; // follow the queue too
		const answers = currentAnswers(this.#byAnswerer.get(question)?.values() ?? [], question, round);
		for (const own of this.#queue.ownSets(this.date, question)) {
			if (own.round !== round) continue;
			const value = this.#queue.valueOf(
				{ date: this.date, question, key: own.key },
				this.#rowOf({ question, key: own.key })
			);
			if (hasPicks(value)) answers.set(own.key, { ...value, choices: picksOf(value) });
			else answers.delete(own.key);
		}
		return answers;
	}

	/** One answerer's current set for a question, as this device shows it (null: no answer). */
	valueOf(question: string, answerer: Answerer | AnswererKey): AnswerValue | null {
		void this.#queueVersion;
		const key = typeof answerer === 'string' ? answerer : answererKey(answerer);
		const value = this.#queue.valueOf(
			{ date: this.date, question, key },
			this.#rowOf({ question, key })
		);
		return hasPicks(value) ? value : null;
	}

	/** True while this device has a set for the answerer that isn't saved yet. */
	isPending(question: string, answerer: Answerer | AnswererKey): boolean {
		void this.#queueVersion;
		const key = typeof answerer === 'string' ? answerer : answererKey(answerer);
		return this.#queue.isPending({ date: this.date, question, key });
	}

	/**
	 * True once a save to `question` was refused because it doesn't exist any more (a Question of
	 * the Day deleted while the pads showed it; see AnswerQueue.isGone).
	 */
	isGone(question: string): boolean {
		void this.#queueVersion;
		return this.#queue.isGone(this.date, question);
	}

	/** Since when (Date.now()) a set hasn't reached PocketBase, or null (see AnswerQueue). */
	get unsentSince(): number | null {
		void this.#queueVersion;
		return this.#queue.unsentSince();
	}

	/**
	 * A tap on a choice for an answerer: picks it, or takes it off when it was picked (any number
	 * of picks for 'many'; 'one' replaces). Shown at once, saved through the queue. Returns the
	 * answerer's new set (null: no answer). Apply the 0.4 s tap rule (TapGuard) before calling it.
	 *
	 * After midnight (today is no longer `date`) nothing is saved: a tap can't answer yesterday's
	 * question. onDayChanged runs instead (the page reloads), and the set stays as it was. This
	 * covers the board's sheet too, which the presenter's midnight watch lets taps through to.
	 *
	 * Before today's answers have loaded nothing is saved either: this device doesn't know the
	 * answerer's picks yet, so a set worked out from nothing would replace the ones already saved
	 * (on their pad, or by a Helper). The screens show no faces to tap until then. And while the
	 * live connection is down (the rows may be missing a change made elsewhere), the save looks
	 * the row up first, as a retry does: a row changed elsewhere wins over the tap.
	 */
	toggle({
		question,
		answerer,
		choiceId,
		by
	}: {
		question: Pick<PadQuestion, 'key' | 'kind' | 'choices' | 'round'>;
		answerer: Answerer;
		choiceId: string;
		by: AnswerBy;
	}): AnswerValue | null {
		if (this.#today() !== this.date) {
			console.warn('answer pads: a tap after midnight: reloading instead of saving it');
			this.#onDayChanged();
			return this.valueOf(question.key, answerer);
		}
		if (!this.loaded) {
			console.warn("answer pads: a tap before today's answers have loaded: not saved");
			return this.valueOf(question.key, answerer);
		}
		return this.#queue.toggle({
			date: this.date,
			question: question.key,
			answerer,
			choiceId,
			q: question,
			round: question.round ?? 0,
			by,
			known: this.row(question.key, answerer),
			check: !this.#connected
		});
	}
}

/**
 * A LiveAnswers that starts when the component mounts and stops when it goes. Call it while the
 * component is set up (in its <script>).
 */
export function liveAnswers(options: LiveAnswersOptions): LiveAnswers {
	const answers = new LiveAnswers(options);
	onMount(() => answers.start());
	return answers;
}
