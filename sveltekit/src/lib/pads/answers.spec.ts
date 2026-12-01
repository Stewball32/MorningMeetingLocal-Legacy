import { ClientResponseError } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuestDaily, Person } from '#lib/pb/types.ts';
import {
	AnswerQueue,
	findAnswer,
	listAnswers,
	RETRY_MS,
	saveAnswer,
	type SaveAnswer
} from './answers.ts';
import { FEELINGS_QUESTION } from './feelings.ts';
import type { Answerer, AnswerRecord, AnswerValue } from './protocol.ts';
import { YES_NO_CHOICES } from './qotd.ts';

const ann = { id: 'ann', collectionName: 'people', name: 'Ann' } as Person;
const rose = { id: 'ann', collectionName: 'guest_dailies', date: '2026-11-30' } as GuestDaily;
const ANN: Answerer = { person: ann };
const ROSE: Answerer = { guest: rose }; // a check-in with the same id as a person
const DATE = '2026-11-30';
const Q = { ...FEELINGS_QUESTION, round: 0 };
const picks = (...choices: string[]): AnswerValue => ({ choices });

let stamp = 0;
const at = () => `2026-11-30 08:00:${String(++stamp).padStart(2, '0')}.000Z`;
const row = (fields: Partial<AnswerRecord> = {}): AnswerRecord =>
	({
		id: 'r-ann',
		collectionId: 'pbc_1795344911',
		collectionName: 'answers',
		date: DATE,
		question: 'feelings',
		person: 'ann',
		guest: '',
		value: null,
		round: 0,
		by: 'board',
		updated: at(),
		...fields
	}) as AnswerRecord;

// --- the requests, through the real SDK (fetch is faked) ----------------------------------------

interface Sent {
	method: string;
	url: string;
	body: Record<string, unknown> | null;
	answer: (status: number, json: unknown) => void;
}
let sent: Sent[] = [];
const filterOf = (request: Sent) => new URL(request.url).searchParams.get('filter');

describe('the answer requests', () => {
	beforeEach(() => {
		vi.stubGlobal(
			'fetch',
			(url: string, init: RequestInit) =>
				new Promise((resolve) => {
					sent.push({
						method: init.method ?? 'GET',
						url,
						body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
						answer: (status, json) =>
							resolve(
								new Response(JSON.stringify(json), {
									status,
									headers: { 'content-type': 'application/json' }
								})
							)
					});
				})
		);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		sent = [];
	});

	/** Answers the requests in order, as they come. */
	const answer = async (...answers: [number, unknown][]) => {
		for (const [index, [status, json]] of answers.entries()) {
			await vi.waitFor(() => expect(sent.length).toBeGreaterThan(index));
			sent[index].answer(status, json);
		}
	};
	const notFound = [
		404,
		{ status: 404, message: "The requested resource wasn't found.", data: {} }
	] as [number, unknown];
	const notUnique = [
		400,
		{
			status: 400,
			message: 'Failed to create record.',
			data: { question: { code: 'validation_not_unique', message: 'Value must be unique.' } }
		}
	] as [number, unknown];
	const save = (fields: Partial<SaveAnswer> = {}) =>
		saveAnswer({
			date: DATE,
			question: 'feelings',
			answerer: ANN,
			value: picks('happy'),
			round: 0,
			by: 'board',
			...fields
		});

	it("lists the day's answers, with the fields the board and pads use", async () => {
		const listing = listAnswers(DATE);
		await answer([200, { items: [row()], page: 1, perPage: 1000, totalItems: 1, totalPages: 1 }]);
		expect(await listing).toHaveLength(1);
		expect(sent[0].url).toMatch(/\/api\/collections\/answers\/records\?/);
		expect(filterOf(sent[0])).toBe('date = "2026-11-30"');
		expect(new URL(sent[0].url).searchParams.get('fields')).toBe(
			'id,date,question,person,guest,value,round,by,created,updated'
		);
	});

	it('updates the known row, sending only value, round and by', async () => {
		const known = row({ id: 'r1' });
		const saving = save({ known, value: picks('happy', 'tired'), by: 'helper' });
		await answer([200, row({ id: 'r1', value: picks('happy', 'tired') })]);
		expect(await saving).toMatchObject({ id: 'r1' });
		expect(sent).toHaveLength(1);
		expect(sent[0].method).toBe('PATCH');
		expect(sent[0].url).toMatch(/\/records\/r1\?/);
		expect(sent[0].body).toEqual({ value: picks('happy', 'tired'), round: 0, by: 'helper' });
	});

	it("looks the row up when the known one isn't this slot's, then updates it", async () => {
		const saving = save({ known: row({ id: 'other', person: 'bo' }) });
		await answer([200, { items: [row({ id: 'r1' })] }], [200, row({ id: 'r1' })]);
		await saving;
		expect(sent[0].method).toBe('GET');
		expect(filterOf(sent[0])).toBe(
			'date = "2026-11-30" && question = "feelings" && person = "ann" && guest = \'\''
		);
		expect(sent[1].method).toBe('PATCH');
		expect(sent[1].url).toMatch(/\/records\/r1\?/);
	});

	it("looks a guest's row up by question and check-in (a check-in is one day)", async () => {
		const finding = findAnswer({ date: DATE, question: 'feelings', answerer: ROSE });
		await answer([200, { items: [] }]);
		expect(await finding).toBeNull();
		expect(filterOf(sent[0])).toBe('question = "feelings" && guest = "ann"');
	});

	it('creates the row when there is none, with exactly one of person and guest', async () => {
		const forAnn = save();
		await answer(notFound, [200, row()]);
		await forAnn;
		expect(sent[1].method).toBe('POST');
		expect(sent[1].body).toEqual({
			date: DATE,
			question: 'feelings',
			person: 'ann',
			guest: '',
			value: picks('happy'),
			round: 0,
			by: 'board'
		});
		sent = [];
		const forRose = save({ answerer: ROSE });
		await answer(notFound, [200, row({ person: '', guest: 'ann' })]);
		await forRose;
		expect(sent[1].body).toMatchObject({ person: '', guest: 'ann' });
	});

	it('creates it again when the known row was deleted meanwhile (404 on update)', async () => {
		const saving = save({ known: row({ id: 'r1' }) });
		await answer(notFound, [200, row({ id: 'r2' })]);
		expect(await saving).toMatchObject({ id: 'r2' });
		expect(sent.map((s) => s.method)).toEqual(['PATCH', 'POST']);
	});

	it('updates the row another save created first (not unique on create)', async () => {
		for (const answerer of [ANN, ROSE]) {
			sent = [];
			const saving = save({ answerer });
			await answer(
				notFound,
				notUnique,
				[200, { items: [row({ id: 'theirs' })] }],
				[200, row({ id: 'theirs' })]
			);
			expect(await saving).toMatchObject({ id: 'theirs' });
			expect(sent.map((s) => s.method)).toEqual(['GET', 'POST', 'GET', 'PATCH']);
			expect(sent[3].url).toMatch(/\/records\/theirs\?/);
		}
	});

	it("passes the server check's refusal on (a 400 is not retried by the queue)", async () => {
		const saving = save({ value: picks('grumpy') });
		await answer(notFound, [
			400,
			{ status: 400, message: 'Answer pads: "grumpy" isn\'t one of the feelings.', data: {} }
		]);
		const error = await saving.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ClientResponseError);
		expect((error as ClientResponseError).status).toBe(400);
	});

	it("drops a guest's set after their check-in was taken back (404, then 400 on create)", async () => {
		const queue = new AnswerQueue({ visible: () => true });
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		queue.set({
			date: DATE,
			question: 'feelings',
			answerer: ROSE,
			value: picks('happy'),
			round: 0,
			by: 'helper',
			known: row({ id: 'r1', person: '', guest: 'ann' })
		});
		await answer(notFound, [
			400,
			{ status: 400, message: 'Answer pads: there is no guest check-in ann.', data: {} }
		]);
		await vi.waitFor(() =>
			expect(queue.isPending({ date: DATE, question: 'feelings', answerer: ROSE })).toBe(false)
		);
		expect(queue.unsentSince()).toBeNull();
		expect(errors.mock.calls.join(' ')).toMatch(
			/won't be tried again: Answer pads: there is no guest check-in/
		);
		expect(sent).toHaveLength(2);
		errors.mockRestore();
		queue.clear();
	});
});

// --- the queue ------------------------------------------------------------------------------------

interface Call {
	save: SaveAnswer;
	resolve: (row: AnswerRecord) => void;
	reject: (error: unknown) => void;
}

/** A queue whose saves the test answers. */
const setup = (
	options: { visible?: () => boolean; find?: () => Promise<AnswerRecord | null> } = {}
) => {
	const calls: Call[] = [];
	let now = 0;
	const queue = new AnswerQueue({
		save: (save) =>
			new Promise<AnswerRecord>((resolve, reject) => calls.push({ save, resolve, reject })),
		find: options.find ?? (async () => null),
		visible: options.visible ?? (() => true),
		clock: () => now
	});
	const live = new Map<string, AnswerRecord>(); // by slot key, as LiveAnswers would have them
	const detach = queue.attach((slot) => live.get(`${slot.question}|${slot.key}`));
	const tap = (
		choiceId: string,
		answerer: Answerer = ANN,
		by: 'self' | 'helper' | 'board' = 'board'
	) =>
		queue.toggle({
			date: DATE,
			question: 'feelings',
			answerer,
			choiceId,
			q: Q,
			round: 0,
			by,
			known: live.get(
				`feelings|${answerer.guest ? 'g' : 'p'}:${answerer.guest?.id ?? answerer.person?.id}`
			)
		});
	const slot = (answerer: Answerer = ANN) => ({ date: DATE, question: 'feelings', answerer });
	const show = (answerer: Answerer = ANN) => {
		const key = `feelings|${answerer.guest ? 'g' : 'p'}:${answerer.guest?.id ?? answerer.person?.id}`;
		return queue.valueOf(slot(answerer), live.get(key));
	};
	const offline = () => new ClientResponseError({ status: 0, response: {} });
	return {
		queue,
		calls,
		live,
		detach,
		tap,
		slot,
		show,
		offline,
		setNow: (ms: number) => (now = ms)
	};
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the save queue', () => {
	let errors: ReturnType<typeof vi.spyOn>;
	let warnings: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
	});
	afterEach(() => {
		errors.mockRestore();
		warnings.mockRestore();
		vi.useRealTimers();
	});

	it('shows a tap at once and saves it', async () => {
		const { queue, calls, tap, slot, show } = setup();
		expect(tap('happy')).toEqual(picks('happy'));
		expect(show()).toEqual(picks('happy'));
		expect(queue.isPending(slot())).toBe(true);
		expect(calls).toHaveLength(1);
		expect(calls[0].save).toMatchObject({ value: picks('happy'), by: 'board', answerer: ANN });
		calls[0].resolve(row({ value: picks('happy') }));
		await flush();
		expect(queue.isPending(slot())).toBe(false);
		expect(show()).toEqual(picks('happy')); // the saved set, until its echo arrives
	});

	it('collapses rapid taps into one save of the latest set', async () => {
		const { calls, tap, show } = setup();
		tap('happy');
		tap('tired');
		tap('sad');
		tap('tired');
		expect(show()).toEqual(picks('happy', 'sad'));
		expect(calls).toHaveLength(1); // one in flight
		calls[0].resolve(row({ value: picks('happy') }));
		await flush();
		expect(calls).toHaveLength(2);
		expect(calls[1].save.value).toEqual(picks('happy', 'sad'));
		expect(calls[1].save.known).toMatchObject({ id: 'r-ann' }); // updates the row just made
		calls[1].resolve(row({ value: picks('happy', 'sad') }));
		await flush();
		expect(calls).toHaveLength(2);
	});

	it('works the toggle out from the newest set: pending, then saved, then live', async () => {
		const { calls, live, tap, show } = setup();
		live.set('feelings|p:ann', row({ value: picks('calm') }));
		expect(show()).toEqual(picks('calm'));
		tap('happy');
		expect(show()).toEqual(picks('calm', 'happy'));
		const saved = row({ value: picks('calm', 'happy') });
		calls[0].resolve(saved);
		await flush();
		// the echo hasn't come yet: the live row is the old one, the saved set is shown
		expect(show()).toEqual(picks('calm', 'happy'));
		tap('calm');
		expect(calls[1].save.value).toEqual(picks('happy'));
	});

	it('takes the last pick off as null (no answer)', async () => {
		const { calls, tap, show } = setup();
		tap('happy');
		calls[0].resolve(row({ value: picks('happy') }));
		await flush();
		expect(tap('happy')).toBeNull();
		expect(calls[1].save.value).toBeNull();
		expect(show()).toBeNull();
	});

	it('forgets a saved set once its echo is in the live rows', async () => {
		const { queue, calls, live, tap, show } = setup();
		tap('happy');
		const saved = row({ value: picks('happy') });
		calls[0].resolve(saved);
		await flush();
		live.set('feelings|p:ann', saved);
		queue.receive(saved);
		// deleted later (the person deleted): the old save doesn't come back as the shown set
		live.delete('feelings|p:ann');
		expect(show()).toBeNull();
	});

	it('keeps a person and a guest (the same id) apart', async () => {
		const { queue, calls, tap, show, slot } = setup();
		tap('happy', ANN);
		tap('sad', ROSE, 'helper');
		expect(calls).toHaveLength(2); // one in flight each
		expect(calls[1].save).toMatchObject({ answerer: ROSE, value: picks('sad'), by: 'helper' });
		expect(show(ANN)).toEqual(picks('happy'));
		expect(show(ROSE)).toEqual(picks('sad'));
		expect(
			queue
				.ownSets(DATE, 'feelings')
				.map((own) => own.key)
				.sort()
		).toEqual(['g:ann', 'p:ann']);
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		expect(queue.isPending(slot(ROSE))).toBe(true);
	});

	it('finishes a queued save after its screen is gone (no live rows)', async () => {
		const { queue, calls, detach, tap, slot } = setup();
		tap('happy');
		tap('calm');
		detach(); // Feelings was left: → never waits for the saves
		calls[0].resolve(row({ value: picks('happy') }));
		await flush();
		expect(calls[1].save.value).toEqual(picks('happy', 'calm'));
		calls[1].resolve(row({ value: picks('happy', 'calm') }));
		await flush();
		expect(queue.isPending(slot())).toBe(false);
	});

	it("drops a 400 from the server check, and doesn't retry it", async () => {
		vi.useFakeTimers();
		const { queue, calls, live, tap, slot, show } = setup();
		live.set('feelings|p:ann', row({ value: picks('calm') }));
		tap('happy');
		calls[0].reject(
			new ClientResponseError({ status: 400, response: { message: 'Answer pads: no.' } })
		);
		await vi.advanceTimersByTimeAsync(0);
		expect(queue.isPending(slot())).toBe(false);
		expect(show()).toEqual(picks('calm')); // the live row shows again
		expect(errors.mock.calls.join(' ')).toMatch(/won't be tried again: Answer pads: no\./);
		await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
		expect(calls).toHaveLength(1);
	});

	it('remembers a question refused because it no longer exists (a deleted Question of the Day)', async () => {
		vi.useFakeTimers();
		const { queue, calls } = setup();
		const gone = 'qotd:gone00000000001';
		const yesNo = { ...Q, key: gone, kind: 'one' as const, choices: YES_NO_CHOICES };
		const tapYes = () =>
			queue.toggle({
				date: DATE,
				question: gone,
				answerer: ANN,
				choiceId: 'yes',
				q: yesNo,
				round: 0,
				by: 'self'
			});
		tapYes();
		expect(queue.isGone(DATE, gone)).toBe(false);
		calls[0].reject(
			new ClientResponseError({
				status: 400,
				response: { message: 'Answer pads: there is no question gone00000000001.' }
			})
		);
		await vi.advanceTimersByTimeAsync(0);
		expect(queue.isGone(DATE, gone)).toBe(true);
		expect(queue.isGone('2026-12-01', gone)).toBe(false);
		expect(queue.isGone(DATE, 'feelings')).toBe(false);
		expect(queue.isPending({ date: DATE, question: gone, answerer: ANN })).toBe(false);
		// any other refusal isn't taken for it
		const other = setup();
		other.tap('happy');
		other.calls[0].reject(
			new ClientResponseError({ status: 400, response: { message: 'Answer pads: no.' } })
		);
		await vi.advanceTimersByTimeAsync(0);
		expect(other.queue.isGone(DATE, 'feelings')).toBe(false);
	});

	it('retries every 5 s while visible, keeping the set on screen meanwhile', async () => {
		vi.useFakeTimers();
		let visible = true;
		const { queue, calls, tap, slot, show, setNow } = setup({ visible: () => visible });
		setNow(1000);
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await vi.advanceTimersByTimeAsync(0);
		expect(show()).toEqual(picks('happy'));
		expect(queue.unsentSince()).toBe(1000);
		await vi.advanceTimersByTimeAsync(RETRY_MS);
		expect(calls).toHaveLength(2);
		calls[1].reject(new ClientResponseError({ status: 503 }));
		await vi.advanceTimersByTimeAsync(0);
		visible = false;
		await vi.advanceTimersByTimeAsync(RETRY_MS * 4);
		expect(calls).toHaveLength(2); // not while hidden
		visible = true;
		await vi.advanceTimersByTimeAsync(RETRY_MS);
		expect(calls).toHaveLength(3);
		calls[2].resolve(row({ value: picks('happy') }));
		await vi.advanceTimersByTimeAsync(0);
		expect(queue.isPending(slot())).toBe(false);
		expect(queue.unsentSince()).toBeNull();
		await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
		expect(calls).toHaveLength(3);
	});

	it('retries at once when the connection comes back (retryNow)', async () => {
		const { queue, calls, tap } = setup();
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		queue.retryNow();
		queue.retryNow(); // already on its way
		await flush();
		expect(calls).toHaveLength(2);
	});

	it('a tap while offline tries at once (as a retry: the row looked up first), with the newest set', async () => {
		const find = vi.fn(async () => null);
		const { calls, tap } = setup({ find });
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		tap('calm');
		await flush();
		expect(find).toHaveBeenCalledOnce();
		expect(calls).toHaveLength(2);
		expect(calls[1].save.value).toEqual(picks('happy', 'calm'));
	});

	it('a tap on a set waiting for its retry loses to a correction made meanwhile, unheard of', async () => {
		const correction = row({ value: picks('sad'), updated: '2026-11-30 09:00:00.000Z' });
		let server: AnswerRecord | null = null;
		const { queue, calls, live, tap, slot, show } = setup({ find: async () => server });
		live.set('feelings|p:ann', row({ value: picks('calm') }));
		tap('happy'); // the pad, offline
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		server = correction; // the teacher corrects Ann on the board; the pad doesn't hear it
		tap('tired'); // the Wi-Fi is back: the child taps before any retry or reconnect
		await flush();
		expect(calls).toHaveLength(1); // nothing overwrites the correction
		expect(queue.isPending(slot())).toBe(false);
		expect(show()).toEqual(picks('sad'));
	});

	it("a tap on a waiting set keeps the set's base: a correction heard during its failed save wins", async () => {
		const correction = row({ value: picks('sad'), updated: '2026-11-30 09:00:00.000Z' });
		const { queue, calls, live, tap, slot } = setup({ find: async () => correction });
		live.set('feelings|p:ann', row({ value: picks('calm') }));
		tap('happy'); // in flight
		live.set('feelings|p:ann', correction); // the correction arrives meanwhile
		queue.receive(correction); // (a save in flight is never dropped)
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		// the pad still shows its own set (calm, happy), and adds to it: that is the set's base,
		// not the correction it has in its live rows
		tap('tired');
		await flush();
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(false);
	});

	it('shows the newer row a retry found, until the live rows have it, and taps work from it', async () => {
		const correction = row({ value: picks('sad'), updated: '2026-11-30 09:00:00.000Z' });
		const { queue, calls, live, tap, show } = setup({ find: async () => correction });
		live.set('feelings|p:ann', row({ value: picks('calm') })); // stale: realtime is down too
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		queue.retryNow();
		await flush();
		expect(calls).toHaveLength(1);
		expect(show()).toEqual(picks('sad'));
		expect(queue.ownSets(DATE, 'feelings')).toEqual([{ key: 'p:ann', round: 0 }]);
		tap('tired');
		expect(calls[1].save.value).toEqual(picks('sad', 'tired'));
		// once the live rows catch up (here with this device's own save), it is the live row again
		const saved = row({ value: picks('sad', 'tired'), updated: '2026-11-30 09:00:05.000Z' });
		calls[1].resolve(saved);
		await flush();
		live.set('feelings|p:ann', saved);
		queue.receive(saved);
		expect(queue.ownSets(DATE, 'feelings')).toEqual([]);
		expect(show()).toEqual(picks('sad', 'tired'));
	});

	it('a save that got through but failed here (its answer lost), then a tap: the tap goes on top', async () => {
		const landed = row({ value: picks('happy'), updated: '2026-11-30 09:00:00.000Z' });
		const { queue, calls, tap, slot } = setup({ find: async () => landed });
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 })); // a timeout: it did reach PocketBase
		await flush();
		tap('calm');
		await flush();
		expect(calls).toHaveLength(2);
		expect(calls[1].save.value).toEqual(picks('happy', 'calm'));
		expect(calls[1].save.known).toMatchObject({ updated: landed.updated });
		expect(warnings).not.toHaveBeenCalled();
		calls[1].resolve(row({ value: picks('happy', 'calm'), updated: '2026-11-30 09:00:01.000Z' }));
		await flush();
		expect(queue.isPending(slot())).toBe(false);
	});

	it('the same with a tap during that request: the retry saves it on top', async () => {
		const landed = row({ value: picks('happy'), updated: '2026-11-30 09:00:00.000Z' });
		const { queue, calls, tap } = setup({ find: async () => landed });
		tap('happy');
		tap('calm'); // while the first save is on its way
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		queue.retryNow();
		await flush();
		expect(calls).toHaveLength(2);
		expect(calls[1].save.value).toEqual(picks('happy', 'calm'));
		expect(warnings).not.toHaveBeenCalled();
	});

	it("the same when that save's echo comes first: the set waits on top of it, then is saved", async () => {
		const landed = row({ value: picks('happy'), updated: '2026-11-30 09:00:00.000Z' });
		const { queue, calls, live, tap, slot, show } = setup({ find: async () => landed });
		tap('happy');
		tap('calm');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		live.set('feelings|p:ann', landed);
		queue.receive(landed); // its own save, not a change made elsewhere
		expect(queue.isPending(slot())).toBe(true);
		expect(show()).toEqual(picks('happy', 'calm'));
		queue.retryNow();
		await flush();
		expect(calls[1].save.value).toEqual(picks('happy', 'calm'));
		expect(warnings).not.toHaveBeenCalled();
	});

	it('still drops the set when the row found holds something else than this device sent', async () => {
		const correction = row({ value: picks('happy', 'sad'), updated: '2026-11-30 09:00:00.000Z' });
		const { queue, calls, tap, slot } = setup({ find: async () => correction });
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		tap('calm');
		await flush();
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(false);
		expect(warnings).toHaveBeenCalledOnce();
	});

	it("doesn't keep the row a retry found when the live rows already have it", async () => {
		const correction = row({ value: picks('sad'), updated: '2026-11-30 09:00:00.000Z' });
		const { queue, calls, live, tap } = setup({ find: async () => correction });
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		live.set('feelings|p:ann', correction); // heard while the retry was being set off
		queue.retryNow();
		await flush();
		expect(queue.ownSets(DATE, 'feelings')).toEqual([]);
	});

	it("drops an unsent set when a newer row comes from elsewhere: the teacher's correction wins", async () => {
		const { queue, calls, live, tap, slot, show } = setup();
		live.set('feelings|p:ann', row({ value: picks('calm') }));
		tap('happy'); // the pad, offline
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		const correction = row({ value: picks('sad'), by: 'board' });
		live.set('feelings|p:ann', correction);
		queue.receive(correction);
		expect(queue.isPending(slot())).toBe(false);
		expect(show()).toEqual(picks('sad'));
	});

	it('drops it on the retry too, when the retry finds a newer row', async () => {
		const { queue, calls, live, tap, slot } = setup();
		live.set('feelings|p:ann', row({ value: picks('calm') }));
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		live.set('feelings|p:ann', row({ value: picks('sad') })); // missed while offline
		queue.retryNow();
		await flush();
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(false);
	});

	it('always looks the row up for that check: the live rows may have missed it', async () => {
		const newer = row({ value: picks('sad'), updated: '2026-11-30 09:00:00.000Z' });
		const find = vi.fn(async () => newer);
		const { queue, calls, live, tap, slot } = setup({ find });
		live.set('feelings|p:ann', row({ value: picks('calm') })); // stale: realtime was down too
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		queue.retryNow();
		await flush();
		expect(find).toHaveBeenCalledOnce();
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(false);
	});

	it('a tap while the live rows may be behind (check) looks the row up first: a change made elsewhere wins', async () => {
		let server: AnswerRecord | null = null;
		const find = vi.fn(async () => server);
		const { queue, calls, live, slot, show } = setup({ find });
		const tapChecked = (choiceId: string) =>
			queue.toggle({
				...slot(),
				choiceId,
				q: Q,
				round: 0,
				by: 'board',
				known: live.get('feelings|p:ann'),
				check: true
			});
		// the live connection is down, but nothing changed elsewhere: saved as usual
		const calm = row({ value: picks('calm') });
		live.set('feelings|p:ann', calm);
		server = calm;
		tapChecked('happy');
		await flush();
		expect(find).toHaveBeenCalledOnce();
		expect(calls).toHaveLength(1);
		expect(calls[0].save.value).toEqual(picks('calm', 'happy'));
		const saved = row({ value: picks('calm', 'happy') });
		calls[0].resolve(saved);
		await flush();
		// still down: Ann's pad changed her picks meanwhile, unheard of here. Her pad's set wins
		// over the tap, and is shown (so the next tap works from it)
		server = row({ value: picks('sad', 'tired'), by: 'self' });
		tapChecked('mad');
		await flush();
		expect(find).toHaveBeenCalledTimes(2);
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(false);
		expect(show()).toEqual(picks('sad', 'tired'));
		// a person with no row anywhere yet: the look-up finds none, and the tap is saved
		server = null;
		live.clear();
		queue.clear();
		tapChecked('happy');
		await flush();
		expect(calls).toHaveLength(2);
		expect(calls[1].save.value).toEqual(picks('happy'));
	});

	it('a retry that finds its own set saved (an earlier try got through) just stops', async () => {
		const find = vi.fn(async () =>
			row({ value: picks('happy'), updated: '2026-11-30 09:00:00.000Z' })
		);
		const { queue, calls, tap, slot } = setup({ find });
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 })); // its answer was lost
		await flush();
		queue.retryNow();
		await flush();
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(false);
		expect(warnings).not.toHaveBeenCalled();
	});

	it("a retry that still can't reach PocketBase keeps the set", async () => {
		const find = vi.fn(async () => {
			throw new ClientResponseError({ status: 0 });
		});
		const { queue, calls, tap, slot, show } = setup({ find });
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		queue.retryNow();
		await flush();
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(true);
		expect(show()).toEqual(picks('happy'));
	});

	it('looks the row up for that check when the screen is gone', async () => {
		const newer = row({ value: picks('sad'), updated: '2026-11-30 09:00:00.000Z' });
		const find = vi.fn(async () => newer);
		const { queue, calls, detach, tap, slot } = setup({ find });
		tap('happy');
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		detach();
		queue.retryNow();
		await flush();
		expect(find).toHaveBeenCalledOnce();
		expect(calls).toHaveLength(1);
		expect(queue.isPending(slot())).toBe(false);
	});

	it("never drops a set against this device's own earlier save", async () => {
		const { queue, calls, live, tap, slot } = setup();
		tap('happy');
		const first = row({ value: picks('happy') });
		calls[0].resolve(first);
		await flush();
		tap('calm'); // the echo of the first save isn't in yet
		calls[1].reject(new ClientResponseError({ status: 0 }));
		await flush();
		live.set('feelings|p:ann', first); // its echo comes late
		queue.receive(first);
		expect(queue.isPending(slot())).toBe(true);
		queue.retryNow();
		await flush();
		expect(calls).toHaveLength(3);
		expect(calls[2].save.value).toEqual(picks('happy', 'calm'));
	});

	it('a save in flight is never dropped by a row that comes meanwhile', async () => {
		const { queue, calls, tap, slot } = setup();
		tap('happy');
		queue.receive(row({ value: picks('sad') }));
		expect(queue.isPending(slot())).toBe(true);
		calls[0].resolve(row({ value: picks('happy') }));
		await flush();
		expect(queue.isPending(slot())).toBe(false);
	});

	it('drops a waiting set when its row is deleted (the person or check-in is gone)', async () => {
		const { queue, calls, tap, slot } = setup();
		tap('happy', ROSE);
		calls[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		queue.removed(row({ id: 'gone', person: '', guest: 'ann' }));
		expect(queue.isPending(slot(ROSE))).toBe(false);
		expect(queue.unsentSince()).toBeNull();
	});

	it('tells listeners about every change', async () => {
		const { queue, calls, tap } = setup();
		const heard = vi.fn();
		const stop = queue.subscribe(heard);
		tap('happy');
		expect(heard).toHaveBeenCalled();
		heard.mockClear();
		calls[0].resolve(row({ value: picks('happy') }));
		await flush();
		expect(heard).toHaveBeenCalled();
		stop();
		heard.mockClear();
		tap('calm');
		expect(heard).not.toHaveBeenCalled();
	});
});
