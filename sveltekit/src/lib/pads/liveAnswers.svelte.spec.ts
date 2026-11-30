import { ClientResponseError, type RecordSubscription } from 'pocketbase';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CollectionWatch } from '#lib/pb/live.ts';
import type { Person } from '#lib/pb/types.ts';
import { AnswerQueue, type SaveAnswer } from './answers.ts';
import { FEELINGS_QUESTION } from './feelings.ts';
import { LIVE_RETRY_MS, LiveAnswers, MISSING_RETRY_MS } from './liveAnswers.svelte.ts';
import type { Answerer, AnswerRecord, AnswerValue } from './protocol.ts';

// (in jsdom, SvelteKit's env module needs the dev server's globals)
vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const DATE = '2026-11-30';
const Q = { ...FEELINGS_QUESTION, round: 0 };
const ann: Answerer = { person: { id: 'ann', collectionName: 'people' } as Person };
const picks = (...choices: string[]): AnswerValue => ({ choices });
let stamp = 0;
const row = (fields: Partial<AnswerRecord> = {}): AnswerRecord =>
	({
		id: `r-${fields.person ?? fields.guest ?? 'ann'}`,
		date: DATE,
		question: 'feelings',
		person: 'ann',
		guest: '',
		value: null,
		round: 0,
		by: 'board',
		updated: `2026-11-30 08:00:${String(++stamp).padStart(2, '0')}.000Z`,
		...fields
	}) as AnswerRecord;
const change = (action: string, record: AnswerRecord): RecordSubscription<AnswerRecord> => ({
	action,
	record
});

/** A LiveAnswers with a fake load, a fake live connection and its own queue. */
const setup = (options: { find?: () => Promise<AnswerRecord | null> } = {}) => {
	const loads: { resolve: (rows: AnswerRecord[]) => void; reject: (e: unknown) => void }[] = [];
	const load = vi.fn(
		() => new Promise<AnswerRecord[]>((resolve, reject) => loads.push({ resolve, reject }))
	);
	const watches: {
		watch: CollectionWatch<AnswerRecord>;
		options: unknown;
		stop: () => Promise<void>;
	}[] = [];
	let watchFails = false;
	const watch = vi.fn(async (_: string, w: CollectionWatch<AnswerRecord>, options?: unknown) => {
		if (watchFails) throw new ClientResponseError({ status: 0 });
		const stop = vi.fn(async () => {});
		watches.push({ watch: w as CollectionWatch<AnswerRecord>, options, stop });
		return stop;
	});
	const saves: {
		save: SaveAnswer;
		resolve: (r: AnswerRecord) => void;
		reject: (e: unknown) => void;
	}[] = [];
	const queue = new AnswerQueue({
		save: (save) => new Promise((resolve, reject) => saves.push({ save, resolve, reject })),
		find: options.find,
		visible: () => true
	});
	const clock = { today: DATE };
	const onDayChanged = vi.fn();
	const answers = new LiveAnswers({
		date: DATE,
		queue,
		load,
		watch: watch as unknown as typeof import('#lib/pb/live.ts').watchCollection,
		today: () => clock.today,
		onDayChanged
	});
	return {
		clock,
		onDayChanged,
		answers,
		loads,
		load,
		watches,
		watch,
		saves,
		queue,
		failWatch: (on: boolean) => (watchFails = on)
	};
};
const flush = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('LiveAnswers', () => {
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

	it("loads today's rows, then follows them live (and loads once more, for the gap)", async () => {
		const { answers, loads, watches } = setup();
		expect(answers.status).toBe('loading');
		expect(answers.ready).toBe(false);
		answers.start();
		loads[0].resolve([row({ value: picks('happy') }), row({ person: 'bo', date: '2026-11-29' })]);
		await flush();
		expect(answers.loaded).toBe(true);
		expect(answers.ready).toBe(true);
		expect([...answers.rows.keys()]).toEqual(['r-ann']);
		expect(watches).toHaveLength(1);
		expect(watches[0].options).toEqual({
			fields: 'id,date,question,person,guest,value,round,by,created,updated'
		});
		expect(answers.status).toBe('live');
		expect(loads).toHaveLength(2); // the gap between the load and the subscription
		answers.stop();
	});

	it("applies every live change, newest first, and ignores other days'", async () => {
		const { answers, loads, watches } = setup();
		answers.start();
		loads[0].resolve([]);
		await flush();
		const { onChange } = watches[0].watch;
		const first = row({ value: picks('happy') });
		onChange(change('create', first));
		expect(answers.valueOf('feelings', ann)).toEqual(picks('happy'));
		const second = row({ value: picks('happy', 'sad') });
		onChange(change('update', second));
		onChange(change('update', first)); // out of order: older, ignored
		expect(answers.row('feelings', ann)).toBe(second);
		onChange(change('create', row({ person: 'bo', date: '2026-11-29', value: picks('mad') })));
		expect(answers.row('feelings', 'p:bo')).toBeUndefined();
		onChange(change('delete', second)); // the cascade: their person or check-in was deleted
		expect(answers.row('feelings', ann)).toBeUndefined();
		expect(answers.rows.size).toBe(0);
		answers.stop();
	});

	it('applies changes that came while a load was on its way on top of its answer', async () => {
		const { answers, loads, watches } = setup();
		answers.start();
		loads[0].resolve([]);
		await flush();
		void answers.refetch(); // loads[2] (loads[1] is the gap's)
		loads[1].resolve([]);
		await flush();
		const { onChange } = watches[0].watch;
		const created = row({ value: picks('calm') });
		const gone = row({ person: 'bo', value: picks('sad') });
		onChange(change('create', created));
		onChange(change('delete', gone));
		loads[2].resolve([gone]); // put together before those changes
		await flush();
		expect([...answers.rows.keys()]).toEqual(['r-ann']);
		answers.stop();
	});

	it('ignores a load that answers after a later one (it may be older)', async () => {
		const { answers, loads } = setup();
		answers.start();
		loads[0].resolve([]);
		await flush();
		loads[1].resolve([]);
		await flush();
		void answers.refetch(); // loads[2]: started first...
		void answers.refetch(); // loads[3]
		loads[3].resolve([row({ value: picks('sad') })]); // ...the later one answers first
		await flush();
		loads[2].resolve([row({ value: picks('happy') })]);
		await flush();
		expect(answers.valueOf('feelings', ann)).toEqual(picks('sad'));
		answers.stop();
	});

	it("says there is no answers collection on a 404, isn't ready, and looks again later", async () => {
		vi.useFakeTimers();
		const { answers, loads, watches } = setup();
		answers.start();
		loads[0].reject(new ClientResponseError({ status: 404 }));
		await vi.advanceTimersByTimeAsync(0);
		expect(answers.status).toBe('noCollection');
		expect(answers.ready).toBe(false);
		expect(watches).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(MISSING_RETRY_MS);
		expect(loads).toHaveLength(2);
		loads[1].resolve([]); // the migration was applied meanwhile
		await vi.advanceTimersByTimeAsync(0);
		expect(answers.ready).toBe(true);
		expect(answers.status).toBe('live');
		answers.stop();
	});

	it('tries a failed first load again every 5 s, offline meanwhile', async () => {
		vi.useFakeTimers();
		const { answers, loads } = setup();
		answers.start();
		loads[0].reject(new ClientResponseError({ status: 0 }));
		await vi.advanceTimersByTimeAsync(0);
		expect(answers.status).toBe('offline');
		expect(answers.ready).toBe(false);
		await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS);
		expect(loads).toHaveLength(2);
		loads[1].resolve([]);
		await vi.advanceTimersByTimeAsync(0);
		expect(answers.ready).toBe(true);
		answers.stop();
	});

	it('tries the live updates again every 5 s when they fail to start', async () => {
		vi.useFakeTimers();
		const { answers, loads, watch, watches, failWatch } = setup();
		failWatch(true);
		answers.start();
		loads[0].resolve([]);
		await vi.advanceTimersByTimeAsync(0);
		expect(answers.status).toBe('offline');
		expect(answers.ready).toBe(true); // loaded: a screen may publish, nothing waits on live
		failWatch(false);
		await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS);
		expect(watch).toHaveBeenCalledTimes(2);
		expect(watches).toHaveLength(1);
		expect(answers.status).toBe('live');
		answers.stop();
	});

	it('loads again when the connection comes back after a drop, and retries the saves', async () => {
		const { answers, loads, watches, queue } = setup();
		const retry = vi.spyOn(queue, 'retryNow');
		answers.start();
		loads[0].resolve([]);
		await flush();
		loads[1].resolve([]);
		await flush();
		const { onConnect, onDisconnect } = watches[0].watch;
		onConnect(); // the first connect: nothing missed
		expect(loads).toHaveLength(2);
		onDisconnect();
		expect(answers.status).toBe('offline');
		onConnect();
		expect(answers.status).toBe('live');
		expect(loads).toHaveLength(3);
		expect(retry).toHaveBeenCalled();
		answers.stop();
	});

	it("shows this device's taps at once, on top of the live rows, until they are saved and echoed", async () => {
		const { answers, loads, watches, saves } = setup();
		answers.start();
		loads[0].resolve([row({ person: 'bo', value: picks('sad') })]);
		await flush();
		expect(answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' })).toEqual(
			picks('happy')
		);
		expect(answers.current('feelings', 0)).toEqual(
			new Map([
				['p:bo', picks('sad')],
				['p:ann', picks('happy')]
			])
		);
		expect(answers.isPending('feelings', ann)).toBe(true);
		const saved = row({ value: picks('happy') });
		saves[0].resolve(saved);
		await flush();
		expect(answers.isPending('feelings', ann)).toBe(false);
		expect(answers.current('feelings', 0).get('p:ann')).toEqual(picks('happy'));
		watches[0].watch.onChange(change('create', saved));
		expect(answers.current('feelings', 0).get('p:ann')).toEqual(picks('happy'));
		// taking the last pick off: no answer, at once
		answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' });
		expect(answers.current('feelings', 0).has('p:ann')).toBe(false);
		expect(answers.valueOf('feelings', ann)).toBeNull();
		answers.stop();
	});

	it("an offline pad's tap after a correction it didn't hear shows the correction, and saves nothing", async () => {
		const correction = row({ value: picks('sad'), updated: '2026-11-30 09:00:00.000Z' });
		let server: AnswerRecord | null = null;
		const { answers, loads, saves } = setup({ find: async () => server });
		answers.start();
		loads[0].resolve([row({ value: picks('calm') })]);
		await flush();
		answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'self' });
		saves[0].reject(new ClientResponseError({ status: 0 }));
		await flush();
		expect(answers.current('feelings', 0).get('p:ann')).toEqual(picks('calm', 'happy'));
		server = correction; // made on the board while the pad was offline; its live rows missed it
		answers.toggle({ question: Q, answerer: ann, choiceId: 'tired', by: 'self' });
		await flush();
		expect(saves).toHaveLength(1);
		expect(answers.current('feelings', 0).get('p:ann')).toEqual(picks('sad'));
		expect(answers.valueOf('feelings', ann)).toEqual(picks('sad'));
		expect(answers.isPending('feelings', ann)).toBe(false);
		expect(answers.unsentSince).toBeNull();
		answers.stop();
	});

	it('lets $derived values follow the rows and the taps', async () => {
		const { answers, loads, watches } = setup();
		answers.start();
		loads[0].resolve([]);
		await flush();
		const seen: number[] = [];
		const cleanup = $effect.root(() => {
			const count = $derived(answers.current('feelings', 0).size);
			$effect(() => {
				seen.push(count);
			});
		});
		flushSync();
		watches[0].watch.onChange(change('create', row({ person: 'bo', value: picks('sad') })));
		flushSync();
		answers.toggle({ question: Q, answerer: ann, choiceId: 'calm', by: 'board' });
		flushSync();
		expect(seen).toEqual([0, 1, 2]);
		cleanup();
		answers.stop();
	});

	it('stops following on stop; saves already queued still go out', async () => {
		const { answers, loads, watches, saves, queue } = setup();
		answers.start();
		loads[0].resolve([]);
		await flush();
		answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' });
		answers.stop();
		expect(watches[0].stop).toHaveBeenCalled();
		saves[0].resolve(row({ value: picks('happy') }));
		await flush();
		expect(queue.isPending({ date: DATE, question: 'feelings', answerer: ann })).toBe(false);
	});

	it('restarts the live updates (a pad waking from a long sleep)', async () => {
		const { answers, loads, watches } = setup();
		answers.start();
		loads[0].resolve([]);
		await flush();
		loads[1].resolve([]);
		await flush();
		const restarting = answers.restart();
		await flush();
		expect(watches[0].stop).toHaveBeenCalled();
		loads[2].resolve([row({ value: picks('tired') })]);
		await restarting;
		await flush();
		expect(watches).toHaveLength(2);
		expect(answers.valueOf('feelings', ann)).toEqual(picks('tired'));
		answers.stop();
	});

	it("saves nothing before today's answers have loaded: it would replace picks saved elsewhere", async () => {
		const { answers, loads, saves } = setup();
		answers.start();
		// Ann's pad saved sad + tired; this device's load of today's answers is still on its way
		expect(
			answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' })
		).toBeNull();
		expect(saves).toHaveLength(0);
		expect(answers.isPending('feelings', ann)).toBe(false);
		expect(answers.current('feelings', 0).size).toBe(0);
		loads[0].resolve([row({ value: picks('sad', 'tired'), by: 'self' })]);
		await flush();
		// once they're in, a tap adds to her picks
		expect(answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' })).toEqual(
			picks('sad', 'tired', 'happy')
		);
		expect(saves).toHaveLength(1);
		expect(saves[0].save.value).toEqual(picks('sad', 'tired', 'happy'));
		answers.stop();
	});

	it('while the live connection is down, a tap looks the row up before saving: a change made elsewhere wins', async () => {
		vi.useFakeTimers();
		let server: AnswerRecord | null = null;
		const find = vi.fn(async () => server);
		const { answers, loads, saves, failWatch } = setup({ find });
		failWatch(true); // the live updates can't be set up (or dropped): changes elsewhere go unheard
		answers.start();
		const calm = row({ value: picks('calm') });
		loads[0].resolve([calm]);
		await vi.advanceTimersByTimeAsync(0);
		expect(answers.status).toBe('offline');
		// meanwhile Ann's pad saved sad + tired
		server = row({ value: picks('sad', 'tired'), by: 'self' });
		answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' });
		await vi.advanceTimersByTimeAsync(0);
		expect(find).toHaveBeenCalledOnce();
		expect(saves).toHaveLength(0);
		expect(answers.valueOf('feelings', ann)).toEqual(picks('sad', 'tired'));
		// a tap then works from her pad's set (the look-up finds nothing newer: it's saved)
		answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' });
		await vi.advanceTimersByTimeAsync(0);
		expect(find).toHaveBeenCalledTimes(2);
		expect(saves).toHaveLength(1);
		expect(saves[0].save.value).toEqual(picks('sad', 'tired', 'happy'));
		// with the live updates working again, a tap is saved straight away (no look-up)
		const saved = row({ value: picks('sad', 'tired', 'happy') });
		saves[0].resolve(saved);
		failWatch(false);
		await vi.advanceTimersByTimeAsync(LIVE_RETRY_MS);
		loads.at(-1)?.resolve([saved]);
		await vi.advanceTimersByTimeAsync(0);
		expect(answers.status).toBe('live');
		find.mockClear();
		answers.toggle({ question: Q, answerer: ann, choiceId: 'mad', by: 'board' });
		await vi.advanceTimersByTimeAsync(0);
		expect(find).not.toHaveBeenCalled();
		expect(saves).toHaveLength(2);
		answers.stop();
	});

	it("never saves a tap after midnight: the page reloads instead (yesterday's question)", async () => {
		const { answers, loads, saves, clock, onDayChanged } = setup();
		answers.start();
		loads[0].resolve([row({ value: picks('calm') })]);
		await flush();
		clock.today = '2026-12-01';
		expect(answers.toggle({ question: Q, answerer: ann, choiceId: 'happy', by: 'board' })).toEqual(
			picks('calm')
		);
		expect(onDayChanged).toHaveBeenCalledOnce();
		expect(saves).toHaveLength(0);
		expect(answers.valueOf('feelings', ann)).toEqual(picks('calm'));
		answers.stop();
	});

	it('loads again when the page becomes visible', async () => {
		const { answers, loads } = setup();
		answers.start();
		loads[0].resolve([]);
		await flush();
		const before = loads.length;
		document.dispatchEvent(new Event('visibilitychange'));
		expect(loads.length).toBe(before + 1);
		answers.stop();
		document.dispatchEvent(new Event('visibilitychange'));
		expect(loads.length).toBe(before + 1);
	});
});
