// PadLive with PocketBase faked: the loads, the live updates and the pad's checks.
import { ClientResponseError, type RecordModel, type RecordSubscription } from 'pocketbase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CollectionWatch } from '#lib/pb/live.ts';
import type { GuestDaily, IconRecord, Person, PersonDaily } from '#lib/pb/types.ts';
import { AnswerQueue, type SaveAnswer } from './answers.ts';
import { FEELINGS_QUESTION } from './feelings.ts';
import { LiveAnswers } from './liveAnswers.svelte.ts';
import type { PadRequests, Pointer } from './padData.ts';
import {
	CHECK_LIVE_MS,
	HIDDEN_RESTART_MS,
	IDLE_AFTER_MS,
	PAD_RETRY_MS,
	PadLive,
	PEOPLE_STALE_MS
} from './padLive.svelte.ts';
import type { AnswerRecord, PadQuestion } from './protocol.ts';
import { qotdQuestion } from './qotd.ts';
import {
	ann,
	bo,
	daily,
	DAILIES,
	danIn,
	ICONS,
	kay,
	PEOPLE,
	person,
	roseIn,
	TODAY,
	yesterdaysIn
} from './testFixtures.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const question = (fields: Partial<PadQuestion> = {}): PadQuestion => ({
	...FEELINGS_QUESTION,
	round: 0,
	screen: 'screen000001',
	at: '2026-11-30T09:00:00.000Z',
	...fields
});
let stamp = 0;
const pointer = (pads: Pointer['pads'], fields: Partial<Pointer> = {}): Pointer =>
	({
		id: 'class1',
		collectionId: 'pbc_class',
		collectionName: 'class_dailies',
		date: TODAY,
		updated: `2026-11-30 09:10:${String(++stamp).padStart(2, '0')}.000Z`,
		pads,
		...fields
	}) as Pointer;

type Watched = { watch: CollectionWatch<RecordModel>; options: unknown; stop: () => Promise<void> };

const setup = (
	initialPointer: Pointer | null = null,
	/** how the answer queue saves (by default: the row it was given) */
	save: (save: SaveAnswer) => Promise<AnswerRecord> = async (s) => s.known!
) => {
	/** live updates by collection (the latest one set up) */
	const watched = new Map<string, Watched>();
	const watchCalls: string[] = [];
	let failing: string | undefined;
	const watch = vi.fn(async (collection: string, w: CollectionWatch<RecordModel>, options) => {
		watchCalls.push(collection);
		if (failing === collection) throw new ClientResponseError({ status: 0 });
		const stop = vi.fn(async () => {});
		watched.set(collection, { watch: w, options, stop });
		return stop;
	});
	const server = {
		pointer: initialPointer as Pointer | null,
		people: PEOPLE as Person[],
		dailies: DAILIES as PersonDaily[],
		guests: [danIn, roseIn] as GuestDaily[],
		icons: ICONS as Map<string, IconRecord>,
		answers: [] as AnswerRecord[]
	};
	const requests: PadRequests = {
		findPointer: vi.fn(async () => server.pointer),
		listPeople: vi.fn(async () => server.people),
		listPersonDailies: vi.fn(async () => server.dailies),
		listGuests: vi.fn(async () => server.guests),
		loadIcons: vi.fn(async () => server.icons)
	};
	const queue = new AnswerQueue({ save, visible: () => true });
	const watchAll = watch as unknown as typeof import('#lib/pb/live.ts').watchCollection;
	const answers = new LiveAnswers({
		date: TODAY,
		queue,
		load: vi.fn(async () => server.answers),
		watch: watchAll,
		today: () => TODAY
	});
	const clock = { now: 1_000_000, visible: true };
	const live = new PadLive({
		today: TODAY,
		initial: {
			pointer: initialPointer,
			people: PEOPLE,
			personDailies: [...DAILIES, daily('bo', 'absent', { id: 'old', date: '2026-11-29' })],
			guestDailies: [danIn, roseIn, yesterdaysIn],
			icons: ICONS
		},
		answers,
		requests,
		watch: watchAll,
		now: () => clock.now,
		visible: () => clock.visible
	});
	const event = <T extends RecordModel>(collection: string, action: string, record: T) =>
		watched.get(collection)!.watch.onChange({ action, record } as RecordSubscription<RecordModel>);
	return {
		live,
		answers,
		watched,
		watchCalls,
		watch,
		server,
		requests,
		clock,
		event,
		fail: (collection: string | undefined) => (failing = collection)
	};
};

/** Lets the fake requests and subscriptions answer. */
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe('PadLive', () => {
	let errors: ReturnType<typeof vi.spyOn>;
	let warnings: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		vi.useFakeTimers();
		errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
	});
	afterEach(() => {
		vi.useRealTimers();
		errors.mockRestore();
		warnings.mockRestore();
	});

	it("starts from the page's load, today's records only", () => {
		const { live } = setup(pointer({ now: question() }));
		// by name ("Grandma Rose" before "Kay")
		expect(live.people.map((p) => p.name)).toEqual(PEOPLE.map((p) => p.name).sort());
		expect(live.dailyMap.get('bo')?.here).toBe('present');
		expect(live.guestDailies.map((g) => g.id).sort()).toEqual([danIn.id, roseIn.id].sort());
		expect(live.question?.key).toBe('feelings');
		expect(live.shown?.key).toBe('feelings');
		expect(live.status).toBe('loading');
	});

	it('shows no question from another day, nor a malformed one', () => {
		expect(setup(pointer({ now: question() }, { date: '2026-11-29' })).live.shown).toBeNull();
		expect(setup(pointer({ now: { v: 1, key: 'feelings' } as never })).live.shown).toBeNull();
		expect(setup(pointer(null)).live.shown).toBeNull();
	});

	it('follows the four collections with their fields, then loads once more (the gap)', async () => {
		const { live, watched, requests } = setup();
		live.start();
		await settle();
		expect([...watched.keys()].sort()).toEqual(
			['answers', 'class_dailies', 'guest_dailies', 'people', 'people_dailies'].sort()
		);
		expect(watched.get('class_dailies')!.options).toEqual({ fields: 'id,date,updated,pads' });
		expect(watched.get('people')!.options).toMatchObject({
			fields: expect.stringContaining('is_guest')
		});
		await vi.advanceTimersByTimeAsync(0);
		expect(requests.findPointer).toHaveBeenCalledTimes(1);
		expect(requests.listGuests).toHaveBeenCalledTimes(1);
		// people and icons were just loaded with the page
		expect(requests.listPeople).not.toHaveBeenCalled();
		expect(live.status).toBe('live');
		live.stop();
	});

	it('draws "Look at the board!" once an answer is refused because the question was deleted', async () => {
		// the pads were left on a Question of the Day (no board open to take it off), then it was
		// deleted on the Questions page
		const snow = { ...qotdQuestion({ id: 'gone00000000001', text: 'Do you like snow?' }) };
		const now = { ...snow, round: 0, screen: 'screen000001', at: '2026-11-30T09:00:00.000Z' };
		const { live, answers, event } = setup(pointer({ now }), async () => {
			throw new ClientResponseError({
				status: 400,
				response: { message: 'Answer pads: there is no question gone00000000001.' }
			});
		});
		live.start();
		await settle();
		expect(live.drawn?.key).toBe(snow.key);
		answers.toggle({
			question: live.drawn!,
			answerer: { person: ann },
			choiceId: 'yes',
			by: 'self'
		});
		await vi.advanceTimersByTimeAsync(0);
		await settle();
		// the board's record still names it; the pad draws "Look at the board!"
		expect(live.shown?.key).toBe(snow.key);
		expect(live.drawn).toBeNull();
		// Feelings, published next, is drawn as usual
		event('class_dailies', 'update', pointer({ now: question() }));
		expect(live.drawn?.key).toBe('feelings');
		live.stop();
	});

	it('applies live changes: the question, attendance, check-ins, people; not other days', async () => {
		const { live, event } = setup();
		live.start();
		await settle();
		event('class_dailies', 'update', pointer({ now: question(), revealed: { feelings: true } }));
		expect(live.shown?.key).toBe('feelings');
		expect(live.revealed('feelings')).toBe(true);
		event('class_dailies', 'update', pointer({ now: null }, { date: '2026-11-29' }));
		expect(live.question?.key).toBe('feelings');
		event(
			'people_dailies',
			'update',
			daily('bo', 'absent', { updated: '2026-11-30 09:30:00.000Z' })
		);
		expect(live.dailyMap.get('bo')?.here).toBe('absent');
		event('people_dailies', 'create', daily('cy', 'absent', { id: 'x', date: '2026-11-29' }));
		expect(live.dailyMap.get('cy')?.here).toBe('present');
		event('guest_dailies', 'delete', danIn);
		expect(live.guestDailies.map((g) => g.id)).toEqual([roseIn.id]);
		event(
			'people',
			'update',
			person('kay', { ...kay, name: 'Kaye', updated: '2026-11-30 09:31:00.000Z' })
		);
		expect(live.peopleById.get('kay')?.name).toBe('Kaye');
		event('people', 'delete', ann);
		expect(live.peopleById.has('ann')).toBe(false);
		live.stop();
	});

	it('ignores an older version of the pointer that arrives late', async () => {
		const { live, event } = setup();
		live.start();
		await settle();
		const newer = pointer({ now: question() });
		const older = { ...pointer({ now: null }), updated: '2026-11-30 08:00:00.000Z' };
		event('class_dailies', 'update', newer);
		event('class_dailies', 'update', older);
		expect(live.pointer).toBe(newer);
		live.stop();
	});

	it('keeps the question 1.5 s after it goes away; nothing flickers if it comes back', async () => {
		const { live, event } = setup(pointer({ now: question() }));
		live.start();
		await settle();
		event('class_dailies', 'update', pointer({ now: null }));
		expect(live.question).toBeNull();
		expect(live.shown?.key).toBe('feelings');
		await vi.advanceTimersByTimeAsync(IDLE_AFTER_MS - 100);
		event('class_dailies', 'update', pointer({ now: question({ screen: 'screen000002' }) }));
		await vi.advanceTimersByTimeAsync(500);
		expect(live.shown?.screen).toBe('screen000002');
		event('class_dailies', 'update', pointer({ now: null }));
		await vi.advanceTimersByTimeAsync(IDLE_AFTER_MS);
		expect(live.shown).toBeNull();
		// another question shows at once
		event('class_dailies', 'update', pointer({ now: question({ key: 'calendar.month' }) }));
		expect(live.shown?.key).toBe('calendar.month');
		live.stop();
	});

	it("stops them all and tries again in 5 s when one can't be set up", async () => {
		const { live, watched, fail, watchCalls } = setup();
		fail('guest_dailies');
		live.start();
		await settle();
		expect(live.status).toBe('offline');
		const pointerStop = watched.get('class_dailies')!.stop;
		expect(pointerStop).toHaveBeenCalled();
		fail(undefined);
		const before = watchCalls.length;
		await vi.advanceTimersByTimeAsync(PAD_RETRY_MS);
		await settle();
		expect(watchCalls.slice(before)).toEqual([
			'class_dailies',
			'people_dailies',
			'guest_dailies',
			'people'
		]);
		expect(live.status).toBe('live');
		live.stop();
	});

	it('loads again when the connection comes back (once for all four), and says offline meanwhile', async () => {
		const { live, watched, requests } = setup();
		live.start();
		await settle();
		await vi.advanceTimersByTimeAsync(0);
		const loads = vi.mocked(requests.findPointer).mock.calls.length;
		watched.get('people')!.watch.onDisconnect();
		expect(live.status).toBe('offline');
		for (const name of ['class_dailies', 'people_dailies', 'guest_dailies', 'people'])
			watched.get(name)!.watch.onConnect();
		await vi.advanceTimersByTimeAsync(0);
		expect(requests.findPointer).toHaveBeenCalledTimes(loads + 1);
		expect(live.status).toBe('live');
		live.stop();
	});

	it("doesn't let a load undo a live change that came in meanwhile", async () => {
		const { live, event, server, requests } = setup();
		live.start();
		await settle();
		await vi.advanceTimersByTimeAsync(0);
		// the load is on its way with the old check-ins when Dan is taken back live
		let answer!: (list: GuestDaily[]) => void;
		vi.mocked(requests.listGuests).mockImplementationOnce(
			() => new Promise((resolve) => (answer = resolve))
		);
		server.guests = [roseIn];
		const loading = live.refetch();
		await settle();
		event('guest_dailies', 'delete', danIn);
		answer([danIn, roseIn]);
		await loading;
		expect(live.guestDailies.map((g) => g.id)).toEqual([roseIn.id]);
		live.stop();
	});

	it('loads people and icons again on a reconnect only after 10 minutes', async () => {
		const { live, watched, requests, clock } = setup();
		live.start();
		await settle();
		await vi.advanceTimersByTimeAsync(0);
		expect(requests.listPeople).not.toHaveBeenCalled();
		clock.now += PEOPLE_STALE_MS;
		watched.get('people')!.watch.onConnect();
		await vi.advanceTimersByTimeAsync(0);
		expect(requests.listPeople).toHaveBeenCalledTimes(1);
		expect(requests.loadIcons).toHaveBeenCalledTimes(1);
		live.stop();
	});

	it('loads the icons when a check-in names one it does not have', async () => {
		const { live, event, requests, clock } = setup();
		live.start();
		await settle();
		clock.now += 60_000;
		event('guest_dailies', 'create', { ...danIn, id: 'gnewxxxxxxxxxx', avatar: 'owl' });
		await settle();
		expect(requests.loadIcons).toHaveBeenCalledTimes(1);
		live.stop();
	});

	it('checkLive: a pointer the live updates missed loads again and restarts them', async () => {
		const { live, server, watched, requests, watchCalls } = setup(pointer({ now: null }));
		live.start();
		await settle();
		await vi.advanceTimersByTimeAsync(0);
		// nothing missed: nothing happens
		server.pointer = live.pointer;
		const calls = watchCalls.length;
		await vi.advanceTimersByTimeAsync(CHECK_LIVE_MS);
		await settle();
		expect(watchCalls.length).toBe(calls);
		// the board opened the question, but the event never came (a dead connection)
		const stop = watched.get('class_dailies')!.stop;
		server.pointer = pointer({ now: question() });
		await vi.advanceTimersByTimeAsync(CHECK_LIVE_MS);
		await settle();
		await vi.advanceTimersByTimeAsync(0);
		expect(live.shown?.key).toBe('feelings');
		expect(stop).toHaveBeenCalled();
		expect(watchCalls.slice(calls)).toEqual(
			expect.arrayContaining(['answers', 'class_dailies', 'people'])
		);
		expect(vi.mocked(requests.findPointer).mock.calls.length).toBeGreaterThanOrEqual(3);
		live.stop();
	});

	it('checkLive runs only while visible, and restarts after 60 s hidden', async () => {
		const { live, server, requests, clock, watchCalls } = setup(pointer({ now: null }));
		live.start();
		await settle();
		await vi.advanceTimersByTimeAsync(0);
		server.pointer = live.pointer;
		clock.visible = false;
		document.dispatchEvent(new Event('visibilitychange'));
		const asked = vi.mocked(requests.findPointer).mock.calls.length;
		await vi.advanceTimersByTimeAsync(CHECK_LIVE_MS * 3);
		expect(requests.findPointer).toHaveBeenCalledTimes(asked);
		clock.now += HIDDEN_RESTART_MS;
		clock.visible = true;
		const calls = watchCalls.length;
		document.dispatchEvent(new Event('visibilitychange'));
		await settle();
		await vi.advanceTimersByTimeAsync(0);
		await settle();
		expect(watchCalls.length).toBeGreaterThan(calls);
		live.stop();
	});

	it("says when the board's question comes from a newer version", () => {
		expect(setup(pointer({ now: question({ v: 2 as 1 }) })).live.newerQuestion).toBe(true);
		expect(setup(pointer({ now: question({ kind: 'later' as 'one' }) })).live.newerQuestion).toBe(
			true
		);
		expect(setup(pointer({ now: question() })).live.newerQuestion).toBe(false);
		expect(setup(pointer({ now: { v: 1 } as never })).live.newerQuestion).toBe(false);
		expect(setup(null).live.newerQuestion).toBe(false);
	});

	it('stops everything it started', async () => {
		const { live, watched } = setup();
		live.start();
		await settle();
		live.stop();
		for (const { stop } of watched.values()) expect(stop).toHaveBeenCalled();
		expect(bo.id).toBe('bo');
	});
});
