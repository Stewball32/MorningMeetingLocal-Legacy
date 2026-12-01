// Saving answers: the requests (listAnswers, findAnswer, saveAnswer) and the save queue every
// tap goes through (answerQueue), on the board and on the pads.
//
// - A tap shows at once: the queue keeps this device's newest set for each answerer (pending,
//   then the last save's result until its realtime echo arrives) on top of the live rows.
// - One save in flight per answerer and question. A save sends the latest local set, so rapid
//   taps collapse into one save. The whole set is saved (null once the last pick is off); the
//   last set saved wins.
// - The queue lives at module level: the board's saves keep going after Feelings is left (→
//   never waits for them).
// - A save that can't reach PocketBase is tried again every 5 s while the page is visible, when
//   it becomes visible, and when the live connection comes back (retryNow). Pending sets live in
//   memory only: a reload drops an unsent set.
// - A newer row from elsewhere (a teacher's correction) drops a set waiting for a retry, and so
//   does a retry that finds one (a retry always looks the row up first: the live rows may be as
//   stale as the set, right after the connection came back; the row found is then shown until
//   they have it). A tap on a set that is waiting for a retry is sent as a retry, and works from
//   that set, so it keeps the set's base. So a pad that was offline never overwrites a later
//   correction. This device's own saves never count as newer. A tap made while the live rows
//   may be behind (`check`: LiveAnswers' live connection is down) is sent the same way.
// - A 400 (the server check, pb_hooks/answers.pb.js) or a 404 on create (no answers collection,
//   or a guest whose check-in was just taken back) is never retried: the set is dropped, the
//   live row shows again, and the console says why.

import { ClientResponseError } from 'pocketbase';
import { isISOString } from '#lib';
import { sameContent } from '#lib/present/classDaily.ts';
import { isNotFound, isNotUnique, pb, writeOptions } from '#lib/pb/index.ts';
import {
	answererKey,
	identityOf,
	togglePick,
	type AnswerBy,
	type Answerer,
	type AnswererKey,
	type AnswerRecord,
	type AnswerValue,
	type PadQuestion
} from './protocol.ts';

/** The collection (migration 1795344911_answer_pads.js). */
export const ANSWERS = 'answers';
/** The fields the board and the pads load and follow (realtime `fields` too). */
export const ANSWER_FIELDS = 'id,date,question,person,guest,value,round,by,created,updated';
/** How often saves that couldn't reach PocketBase are tried again, while the page is visible. */
export const RETRY_MS = 5000;

/** PocketBase answered 404 to a request on the collection itself: it doesn't exist (yet). */
export const isNoCollection = (error: unknown) => isNotFound(error);

/** Why PocketBase refused a save (the server check's words), for the console. */
const refusal = (error: unknown) =>
	(error as { response?: { message?: string } } | null)?.response?.message ?? String(error);

/**
 * PocketBase refused a save because its question doesn't exist: a Question of the Day deleted
 * while a pad still showed it (the server check's words, pocketbase/pb_hooks/answers_check.js).
 */
export const isNoQuestion = (error: unknown) =>
	error instanceof ClientResponseError &&
	error.status === 400 &&
	/\bthere is no question\b/i.test(refusal(error));

/**
 * Today's answers (every question). Throws if PocketBase can't be reached; a 404 means there is
 * no answers collection (isNoCollection: the migration isn't applied).
 */
export const listAnswers = async (date: string): Promise<AnswerRecord[]> => {
	if (!isISOString(date)) throw new Error(`Invalid date string: ${date}`);
	return await pb.collection(ANSWERS).getFullList<AnswerRecord>({
		filter: pb.filter('date = {:date}', { date }),
		fields: ANSWER_FIELDS,
		requestKey: null
	});
};

/** Which answer a save is for: one answerer's answer to one question on one day. */
export interface AnswerSlot {
	date: string;
	question: string;
	answerer: Answerer;
}

/** The slot's row, or null if there is none. Throws on other errors. */
export const findAnswer = async ({
	date,
	question,
	answerer
}: AnswerSlot): Promise<AnswerRecord | null> => {
	const { person, guest } = identityOf(answerer);
	// a check-in is one day already: a guest's row is found by question and check-in
	const filter = guest
		? pb.filter('question = {:question} && guest = {:guest}', { question, guest })
		: pb.filter("date = {:date} && question = {:question} && person = {:person} && guest = ''", {
				date,
				question,
				person
			});
	try {
		return await pb
			.collection(ANSWERS)
			.getFirstListItem<AnswerRecord>(filter, { fields: ANSWER_FIELDS, ...writeOptions() });
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
};

export interface SaveAnswer extends AnswerSlot {
	value: AnswerValue | null;
	round: number;
	by: AnswerBy;
	/** the slot's row this device has (live); only used when it is that slot's row */
	known?: AnswerRecord;
}

const isSlotRow = (row: AnswerRecord | undefined, { date, question, answerer }: AnswerSlot) => {
	if (!row || row.question !== question) return false;
	const { person, guest } = identityOf(answerer);
	return guest ? row.guest === guest : !row.guest && row.person === person && row.date === date;
};

/**
 * Saves one answerer's whole set for a question (null: no answer): updates the known row (or
 * the one found), or creates it; when another save created it first, updates that one. An
 * update sends only value, round and by (a row's identity never changes); a create sends
 * exactly one of person and guest. Throws if the save fails.
 */
export const saveAnswer = async (save: SaveAnswer): Promise<AnswerRecord> => {
	const { date, question, answerer, value, round, by, known } = save;
	if (!isISOString(date)) throw new Error(`Invalid date string: ${date}`);
	const collection = pb.collection(ANSWERS);
	const update = async (row: AnswerRecord) => {
		try {
			return await collection.update<AnswerRecord>(
				row.id,
				{ value, round, by },
				{ fields: ANSWER_FIELDS, ...writeOptions() }
			);
		} catch (error) {
			if (isNotFound(error)) return null; // gone in the meantime (a cascade): create it again
			throw error;
		}
	};
	const existing = isSlotRow(known, save) ? known : await findAnswer(save);
	if (existing) {
		const updated = await update(existing);
		if (updated) return updated;
	}
	try {
		return await collection.create<AnswerRecord>(
			{ date, question, ...identityOf(answerer), value, round, by },
			{ fields: ANSWER_FIELDS, ...writeOptions() }
		);
	} catch (error) {
		// another save (from this device or another one) created it first: update that one
		if (!isNotUnique(error)) throw error;
		const created = await findAnswer(save);
		const updated = created && (await update(created));
		if (!updated) throw error;
		return updated;
	}
};

// --- The queue -----------------------------------------------------------------------------------

/** A slot by the answerer's key, as the queue and LiveAnswers look it up. */
export interface SlotRef {
	date: string;
	question: string;
	key: AnswererKey;
}

const refOf = (slot: AnswerSlot | SlotRef): SlotRef =>
	'key' in slot
		? { date: slot.date, question: slot.question, key: slot.key }
		: { date: slot.date, question: slot.question, key: answererKey(slot.answerer) };

/** A slot as the queue's maps key it. */
const slotId = ({ date, question, key }: SlotRef) => `${date}|${question}|${key}`;

interface Entry extends SlotRef {
	answerer: Answerer;
	/** the latest local set: what the next save sends */
	value: AnswerValue | null;
	round: number;
	by: AnswerBy;
	/**
	 * The `updated` of the row the set was worked out from ('' for none): the newest this device
	 * knew when the first tap of this entry came (its own saves included), and then each save of
	 * the entry. Later taps work from the entry's own set, not from the live row, so they don't
	 * move it: a row newer than this was changed elsewhere since the set's base.
	 */
	knownUpdated: string;
	/** the row as the last save of this entry left it, or as this device had it */
	row?: AnswerRecord;
	inFlight: boolean;
	/** the local set changed while a save was on its way: send again once it is back */
	dirty: boolean;
	/**
	 * The set the last save of this entry sent, once one was sent. A save can reach PocketBase
	 * and still fail here (its answer lost, a timeout): a row holding exactly this set is then
	 * this device's own save, not a change made elsewhere.
	 */
	sent?: { value: AnswerValue | null };
	/** clock() of the first failure since the last good save; undefined while not failing */
	failingSince?: number;
}

interface Saved extends SlotRef {
	row: AnswerRecord;
}

interface CheckFirst {
	/**
	 * The live rows may be missing a change made elsewhere (the live connection is down): the
	 * first save looks the row up first, as a retry does, and a row changed elsewhere since the
	 * set's base wins (the set is dropped, the row is shown).
	 */
	check?: boolean;
}

/** Where the queue finds the live row of a slot (a LiveAnswers instance attaches one). */
export type RowSource = (slot: SlotRef) => AnswerRecord | undefined;

export interface QueueOptions {
	/** saves one set (saveAnswer); a test passes a fake */
	save?: (save: SaveAnswer) => Promise<AnswerRecord>;
	/** looks a slot's row up when no live rows are attached (findAnswer) */
	find?: (slot: AnswerSlot) => Promise<AnswerRecord | null>;
	retryMs?: number;
	/** true while the page is visible (retries only run then) */
	visible?: () => boolean;
	clock?: () => number;
}

/** The later of two `updated` times ('' for none). */
const later = (a: string, b: string | undefined) => ((b ?? '') > a ? (b ?? '') : a);
/** The newer of two rows, either of which may be missing. */
const newerRow = (a: AnswerRecord | undefined, b: AnswerRecord | undefined) =>
	a && b ? (b.updated > a.updated ? b : a) : (a ?? b);

const pageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

type RowIdentity = Pick<AnswerRecord, 'id' | 'date' | 'question' | 'person' | 'guest'>;

/** Whether `row` holds the set this entry last sent: its own save, which got through after all. */
const isOwnTry = (entry: Entry, row: AnswerRecord) =>
	entry.sent !== undefined && sameContent(row.value ?? null, entry.sent.value);

/** Whether `row` is the entry's row: by id when known, else by its identity. */
const isRowOf = (entry: Entry, row: RowIdentity) => {
	if (entry.row?.id === row.id) return true;
	if (row.question !== entry.question) return false;
	const { person, guest } = identityOf(entry.answerer);
	return guest
		? row.guest === guest
		: !row.guest && row.person === person && row.date === entry.date;
};

/**
 * The save queue. Use the module's `answerQueue` (LiveAnswers does); a test makes its own.
 * Slots are given as an AnswerSlot (with the answerer) or a SlotRef (with their key).
 */
export class AnswerQueue {
	readonly #entries = new Map<string, Entry>();
	/**
	 * A row per slot that is newer than the live rows have: this device's last saved one, until
	 * its echo arrives, or one a retry found (see #send). Forgotten once the live rows have it.
	 */
	readonly #lastSaved = new Map<string, Saved>();
	readonly #listeners = new Set<() => void>();
	readonly #sources = new Set<RowSource>();
	/** The questions (`date|question`) a save was refused for because they don't exist. */
	readonly #gone = new Set<string>();
	readonly #save: (save: SaveAnswer) => Promise<AnswerRecord>;
	readonly #find: (slot: AnswerSlot) => Promise<AnswerRecord | null>;
	readonly #retryMs: number;
	readonly #visible: () => boolean;
	readonly #clock: () => number;
	#retryTimer: ReturnType<typeof setTimeout> | undefined;
	#listeningForVisible = false;

	constructor(options: QueueOptions = {}) {
		this.#save = options.save ?? saveAnswer;
		this.#find = options.find ?? findAnswer;
		this.#retryMs = options.retryMs ?? RETRY_MS;
		this.#visible = options.visible ?? pageVisible;
		this.#clock = options.clock ?? Date.now;
	}

	/** Calls `listener` after every change of what valueOf, isPending or ownSets give. */
	subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => void this.#listeners.delete(listener);
	}

	/** Lets the queue read the live rows (for the stale check before a retry). Returns a detach. */
	attach(source: RowSource): () => void {
		this.#sources.add(source);
		return () => void this.#sources.delete(source);
	}

	#notify() {
		for (const listener of [...this.#listeners]) listener();
	}

	#liveRow(slot: SlotRef) {
		let row: AnswerRecord | undefined;
		for (const source of this.#sources) row = newerRow(row, source(slot));
		return row;
	}

	/**
	 * This device's newest set for a slot: the pending one if there is one, else the last save's
	 * result while its echo is on the way, else the live row's (`live`: the row this device has).
	 */
	valueOf(slot: AnswerSlot | SlotRef, live?: AnswerRecord): AnswerValue | null {
		const id = slotId(refOf(slot));
		const entry = this.#entries.get(id);
		if (entry) return entry.value;
		const saved = this.#lastSaved.get(id)?.row;
		if (saved && (!live || saved.updated > live.updated)) return saved.value ?? null;
		return live?.value ?? null;
	}

	/** True while a set for the slot isn't saved yet (a pad draws a small dot meanwhile). */
	isPending(slot: AnswerSlot | SlotRef): boolean {
		return this.#entries.has(slotId(refOf(slot)));
	}

	/**
	 * The slots of a day's question this device has its own set for (pending, or saved and not
	 * echoed yet), with that set's round: LiveAnswers lays them over the live rows (valueOf).
	 */
	ownSets(date: string, question: string): { key: AnswererKey; round: number }[] {
		const own = new Map<AnswererKey, number>();
		for (const saved of this.#lastSaved.values())
			if (saved.date === date && saved.question === question)
				own.set(saved.key, saved.row.round ?? 0);
		for (const entry of this.#entries.values())
			if (entry.date === date && entry.question === question) own.set(entry.key, entry.round);
		return [...own].map(([key, round]) => ({ key, round }));
	}

	/**
	 * True once a save to the day's question was refused because the question doesn't exist (a
	 * Question of the Day deleted while the pads showed it): a pad then shows "Look at the board!".
	 */
	isGone(date: string, question: string): boolean {
		return this.#gone.has(`${date}|${question}`);
	}

	/**
	 * Since when (clock(), Date.now() by default) a set hasn't reached PocketBase, or null while
	 * every save goes through. A pad tells adults "Not connected" once this is 10 s ago.
	 */
	unsentSince(): number | null {
		let since: number | null = null;
		for (const entry of this.#entries.values())
			if (entry.failingSince !== undefined && (since === null || entry.failingSince < since))
				since = entry.failingSince;
		return since;
	}

	/**
	 * A tap on choice `choiceId`: the new set is worked out from this device's newest one
	 * (valueOf) with togglePick, shown at once and saved. Returns the new set (null: no answer).
	 */
	toggle({
		choiceId,
		q,
		...save
	}: Omit<SaveAnswer, 'value'> &
		CheckFirst & {
			choiceId: string;
			q: Pick<PadQuestion, 'kind' | 'choices'>;
		}): AnswerValue | null {
		const value = togglePick(this.valueOf(save, save.known), choiceId, q);
		this.set({ ...save, value });
		return value;
	}

	/**
	 * Shows `value` as the slot's set at once and saves it (once the save on its way, if any, is
	 * back). `known`: the live row this device has for the slot.
	 */
	set({
		date,
		question,
		answerer,
		value,
		round,
		by,
		known,
		check = false
	}: SaveAnswer & CheckFirst): void {
		const ref = refOf({ date, question, answerer });
		const id = slotId(ref);
		const entry: Entry = this.#entries.get(id) ?? {
			...ref,
			answerer,
			value,
			round,
			by,
			// the set's base: the newest `updated` this device knows for the row now, its own
			// saves included (a tap on an entry that is still there works from the entry's set)
			knownUpdated: later(later('', known?.updated), this.#lastSaved.get(id)?.row.updated),
			inFlight: false,
			dirty: false
		};
		entry.row = newerRow(entry.row, known);
		Object.assign(entry, { value, round, by, answerer, dirty: true });
		this.#entries.set(id, entry);
		this.#notify();
		// a set waiting for a retry is sent as one, and so is one tapped while the live rows may
		// be behind (`check`): the row is looked up first, so a correction made meanwhile (which
		// this device may not have heard of yet) still wins
		if (!entry.inFlight) void this.#send(id, entry, entry.failingSince !== undefined || check);
	}

	/**
	 * A row from PocketBase (a live event or a load). Forgets this device's saved set once the
	 * row has it (its echo), and drops a set waiting for a retry when the row is newer than the
	 * set's base: a change made elsewhere meanwhile wins. A row holding exactly the set this
	 * device last sent is its own save, which got through after all: the set waits on top of it.
	 */
	receive(row: AnswerRecord) {
		let changed = false;
		for (const [id, saved] of this.#lastSaved) {
			if (saved.row.id !== row.id || row.updated < saved.row.updated) continue;
			this.#lastSaved.delete(id);
			changed = true;
		}
		for (const [id, entry] of this.#entries) {
			if (entry.inFlight || !isRowOf(entry, row) || !(row.updated > entry.knownUpdated)) continue;
			if (isOwnTry(entry, row) && !sameContent(row.value, entry.value)) {
				// its own earlier save got through after all: the taps since go on top of it
				entry.knownUpdated = row.updated;
				entry.row = row;
				continue;
			}
			if (!isOwnTry(entry, row))
				console.warn(
					`answer pads: ${entry.key}'s ${entry.question} answer changed elsewhere; this device's unsent one is dropped`
				);
			this.#entries.delete(id);
			changed = true;
		}
		if (changed) {
			this.#notify();
			this.#updateRetries();
		}
	}

	/**
	 * A row was deleted (with its person or guest check-in): forgets this device's saved set for
	 * it, and drops a set waiting for a retry (there is nobody to save it for any more).
	 */
	removed(row: RowIdentity) {
		let changed = false;
		for (const [id, saved] of this.#lastSaved) {
			if (saved.row.id !== row.id) continue;
			this.#lastSaved.delete(id);
			changed = true;
		}
		for (const [id, entry] of this.#entries) {
			if (entry.inFlight || !isRowOf(entry, row)) continue;
			this.#entries.delete(id);
			changed = true;
		}
		if (changed) {
			this.#notify();
			this.#updateRetries();
		}
	}

	/** Tries every waiting save again now (the live connection is back, the page is visible). */
	retryNow() {
		for (const [id, entry] of this.#entries)
			if (!entry.inFlight && entry.failingSince !== undefined) void this.#send(id, entry, true);
	}

	/** Sends the entry's latest set. A retry first checks that the row didn't change meanwhile. */
	async #send(id: string, entry: Entry, retry: boolean) {
		entry.inFlight = true;
		const slot = { date: entry.date, question: entry.question, answerer: entry.answerer };
		try {
			let live = this.#liveRow(entry);
			// a retry: what PocketBase has now (the live rows may have missed changes, or be gone
			// with the screen), and drop the set if the row changed elsewhere since it was tapped
			const shown = live;
			if (retry) live = newerRow(live, (await this.#find(slot)) ?? undefined);
			if (retry && live && live.updated > entry.knownUpdated) {
				const ownTry = isOwnTry(entry, live);
				if (ownTry && !sameContent(live.value, entry.value)) {
					// an earlier try did get through (its answer was lost), and taps came after
					// it: they go on top of it
					entry.knownUpdated = live.updated;
					entry.row = live;
				} else {
					// (the same set: an earlier try got through, or another device made it too)
					if (!ownTry && !sameContent(live.value, entry.value))
						console.warn(
							`answer pads: ${entry.key}'s ${entry.question} answer changed elsewhere meanwhile; this device's unsent one is dropped`
						);
					this.#entries.delete(id);
					// show the row found until the live rows have it too (they may be as stale as
					// the set was), so the next tap works from it
					if (live !== shown && live.updated > (this.#lastSaved.get(id)?.row.updated ?? ''))
						this.#lastSaved.set(id, { ...refOf(slot), row: live });
					return;
				}
			}
			entry.dirty = false;
			entry.sent = { value: entry.value };
			const saved = await this.#save({
				...slot,
				value: entry.value,
				round: entry.round,
				by: entry.by,
				known: newerRow(entry.row, live)
			});
			entry.row = saved;
			entry.knownUpdated = later(entry.knownUpdated, saved.updated);
			entry.failingSince = undefined;
			const before = this.#lastSaved.get(id)?.row;
			if (!before || saved.updated >= before.updated)
				this.#lastSaved.set(id, { ...refOf(slot), row: saved });
			// the echo may have come before the answer
			const echo = this.#liveRow(entry);
			if (echo && echo.id === saved.id && echo.updated >= saved.updated) this.#lastSaved.delete(id);
			if (!entry.dirty) this.#entries.delete(id);
		} catch (error) {
			const status = error instanceof ClientResponseError ? error.status : undefined;
			if (status === undefined || status === 400 || status === 404) {
				// the server check refused it, there is nothing to save it into (no collection, a
				// check-in just taken back), or it can't be sent at all: never tried again
				console.error(
					`answer pads: ${entry.key}'s ${entry.question} answer wasn't saved, and won't be tried again: ${refusal(error)}`
				);
				if (isNoQuestion(error)) this.#gone.add(`${entry.date}|${entry.question}`);
				this.#entries.delete(id);
			} else {
				console.error(
					`answer pads: couldn't save ${entry.key}'s ${entry.question} answer yet; trying again`,
					error
				);
				entry.failingSince ??= this.#clock();
			}
		} finally {
			entry.inFlight = false;
			// a newer set came while that save was on its way: send it now (not a retry)
			if (this.#entries.get(id) === entry && entry.dirty && entry.failingSince === undefined)
				void this.#send(id, entry, false);
			this.#notify();
			this.#updateRetries();
		}
	}

	#updateRetries() {
		const failing = [...this.#entries.values()].some((entry) => entry.failingSince !== undefined);
		this.#listenForVisible(failing);
		if (!failing) {
			clearTimeout(this.#retryTimer);
			this.#retryTimer = undefined;
			return;
		}
		if (this.#retryTimer !== undefined) return;
		this.#retryTimer = setTimeout(() => {
			this.#retryTimer = undefined;
			if (this.#visible()) this.retryNow();
			this.#updateRetries();
		}, this.#retryMs);
	}

	#onVisibility = () => {
		if (this.#visible()) this.retryNow();
	};

	#listenForVisible(on: boolean) {
		if (typeof document === 'undefined' || on === this.#listeningForVisible) return;
		this.#listeningForVisible = on;
		if (on) document.addEventListener('visibilitychange', this.#onVisibility);
		else document.removeEventListener('visibilitychange', this.#onVisibility);
	}

	/** Forgets every set and stops retrying (tests). */
	clear() {
		this.#entries.clear();
		this.#lastSaved.clear();
		this.#gone.clear();
		clearTimeout(this.#retryTimer);
		this.#retryTimer = undefined;
		this.#listenForVisible(false);
		this.#notify();
	}
}

/** The one queue of the page: the board's and the pad's saves all go through it. */
export const answerQueue = new AnswerQueue();
