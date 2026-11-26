// The guest screen's requests, through the real SDK (fetch is faked): a check-in, a take-back or a
// lookup that never gets an answer (the Pi is overloaded, a half-open connection) gives up after
// WRITE_TIMEOUT_MS like the students' saves, so a tile can't stay "Here!" and busy forever. The
// board then says PocketBase can't be reached.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guestBoardError } from '#lib/slides/people.ts';
import type { GuestDaily } from './types.ts';
import { createGuestDaily, deleteGuestDaily, listGuestDailies } from './index.ts';

interface Sent {
	method: string;
	url: string;
	body: unknown;
	answer: (status: number, json: unknown) => void;
}
let sent: Sent[] = [];
/** the timeouts asked for, in order: abort one to make it run out */
let timeouts: { ms: number; controller: AbortController }[] = [];

beforeEach(() => {
	// fetch that answers when told to, and gives up (like the real one) when its signal is aborted
	vi.stubGlobal(
		'fetch',
		(url: string, init: RequestInit) =>
			new Promise((resolve, reject) => {
				sent.push({
					method: init.method ?? 'GET',
					url,
					body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
					answer: (status, json) =>
						resolve(
							new Response(json === null ? null : JSON.stringify(json), {
								status,
								headers: { 'content-type': 'application/json' }
							})
						)
				});
				init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
			})
	);
	vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
		const controller = new AbortController();
		timeouts.push({ ms, controller });
		return controller.signal;
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	sent = [];
	timeouts = [];
});

/** what the real timeout does once it runs out */
const runOut = (index = 0) =>
	timeouts[index].controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));

const dan = { name: 'Officer Dan', pronoun: 'he', avatar: 'mh7f9dlc7939t2o', person: '' } as const;
const checkIn = { id: 'g1', collectionName: 'guest_dailies', date: '2026-11-24' } as GuestDaily;

describe('createGuestDaily', () => {
	it('saves the check-in for the date given', async () => {
		const saving = createGuestDaily({ ...dan, date: '2026-11-24' });
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0].method).toBe('POST');
		expect(sent[0].url).toMatch(/\/api\/collections\/guest_dailies\/records$/);
		expect(sent[0].body).toEqual({ ...dan, date: '2026-11-24' });
		sent[0].answer(200, { id: 'g1', ...dan, date: '2026-11-24' });
		expect(await saving).toMatchObject({ id: 'g1', name: 'Officer Dan' });
	});

	it("gives up after 15 s without an answer: the board says it wasn't checked in", async () => {
		const saving = createGuestDaily({ ...dan, date: '2026-11-24' });
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(timeouts.map((timeout) => timeout.ms)).toEqual([15_000]);
		runOut();
		const error = await saving.catch((error: unknown) => error);
		expect(guestBoardError('Officer Dan', error, 'checkIn')).toBe(
			"Can't reach PocketBase, so Officer Dan wasn't checked in. Please try again in a moment."
		);
	});

	it('times each save on its own (a second tap later gets the full time again)', async () => {
		void createGuestDaily({ ...dan, date: '2026-11-24' }).catch(() => {});
		void createGuestDaily({ ...dan, name: 'Grandma Rose', date: '2026-11-24' }).catch(() => {});
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(timeouts).toHaveLength(2);
		expect(timeouts[0].controller.signal).not.toBe(timeouts[1].controller.signal);
		runOut(0);
		runOut(1);
	});
});

describe('deleteGuestDaily', () => {
	it('deletes the check-in', async () => {
		const deleting = deleteGuestDaily(checkIn);
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0].method).toBe('DELETE');
		expect(sent[0].url).toMatch(/\/api\/collections\/guest_dailies\/records\/g1$/);
		sent[0].answer(204, null);
		expect(await deleting).toBe(true);
	});

	it('gives up after 15 s without an answer: the board says they are still checked in', async () => {
		const deleting = deleteGuestDaily(checkIn);
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(timeouts.map((timeout) => timeout.ms)).toEqual([15_000]);
		runOut();
		const error = await deleting.catch((error: unknown) => error);
		expect(guestBoardError('Officer Dan', error, 'remove')).toBe(
			"Can't reach PocketBase, so Officer Dan is still checked in. Please try again in a moment."
		);
	});

	it('keeps PocketBase’s answer as the cause (a 404: taken back on another screen)', async () => {
		const deleting = deleteGuestDaily(checkIn);
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		sent[0].answer(404, { status: 404, message: 'Not found.', data: {} });
		const error = (await deleting.catch((error: unknown) => error)) as {
			cause?: { status?: number };
		};
		expect(error.cause?.status).toBe(404);
	});
});

describe('listGuestDailies', () => {
	it('asks for the check-ins that match, sorted as asked', async () => {
		const listing = listGuestDailies('date = "2026-11-24"', '-date,-created');
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		const url = new URL(sent[0].url);
		expect(url.pathname).toBe('/api/collections/guest_dailies/records');
		expect(url.searchParams.get('filter')).toBe('date = "2026-11-24"');
		expect(url.searchParams.get('sort')).toBe('-date,-created');
		sent[0].answer(200, { page: 1, perPage: 1000, totalItems: 1, totalPages: 1, items: [checkIn] });
		expect(await listing).toEqual([checkIn]);
	});

	it('leaves the order to PocketBase when no sort is given', async () => {
		const listing = listGuestDailies('date = "2026-11-24"');
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(new URL(sent[0].url).searchParams.has('sort')).toBe(false);
		sent[0].answer(200, { page: 1, perPage: 1000, totalItems: 0, totalPages: 0, items: [] });
		expect(await listing).toEqual([]);
	});

	it('gives up after 15 s without an answer (the board tries again later)', async () => {
		const listing = listGuestDailies('date = "2026-11-24"');
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(timeouts.map((timeout) => timeout.ms)).toEqual([15_000]);
		runOut();
		await expect(listing).rejects.toMatchObject({ status: 0 });
	});
});
