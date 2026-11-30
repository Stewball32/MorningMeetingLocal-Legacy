import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FEELINGS_QUESTION } from './feelings.ts';
import {
	padQuestion,
	PadPublisher,
	RECLAIM_JITTER_MS,
	RECLAIM_MS,
	REPUBLISH_MS,
	SCREEN_KEY,
	screenId,
	type PublisherInput
} from './padQuestion.svelte.ts';
import type { PadQuestionSpec, PadsColumn } from './protocol.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const FEELINGS = FEELINGS_QUESTION as PadQuestionSpec;
const FIND_THE_DATE: PadQuestionSpec = {
	...FEELINGS_QUESTION,
	key: 'calendar.weekday',
	prompt: 'What day is it?',
	kind: 'one',
	layout: 'pills',
	lots: undefined
};
const RECLAIM_MAX = RECLAIM_MS + RECLAIM_JITTER_MS;

/**
 * Presenter screens sharing one class_dailies.pads (their realtime sync is instant here): each
 * write lands in `pads`, and every screen sees it.
 */
const classroom = () => {
	let pads: PadsColumn = {};
	const writes: { screen: string; partial: Partial<PadsColumn> }[] = [];
	const screens: { publisher: PadPublisher; input: Omit<PublisherInput, 'pads'> }[] = [];
	const sync = () => {
		for (const s of screens) s.publisher.update({ ...s.input, pads });
	};
	const screen = (
		id: string,
		input: Partial<Omit<PublisherInput, 'pads'>> = {},
		random = () => 0.5
	) => {
		const entry = {
			publisher: new PadPublisher({
				screen: id,
				random,
				write: (partial) => {
					writes.push({ screen: id, partial });
					pads = { ...pads, ...partial };
					queueMicrotask(sync);
				}
			}),
			input: { spec: FEELINGS, ready: true, arrived: false, visible: true, ...input }
		};
		screens.push(entry);
		entry.publisher.update({ ...entry.input, pads });
		return {
			publisher: entry.publisher,
			showOnPads: () => entry.publisher.showOnPads(),
			setRevealed: (on: boolean) => entry.publisher.setRevealed(on),
			set: (changes: Partial<Omit<PublisherInput, 'pads'>>) => {
				Object.assign(entry.input, changes);
				entry.publisher.update({ ...entry.input, pads });
			},
			leave: () => {
				screens.splice(screens.indexOf(entry), 1);
				entry.publisher.destroy();
			}
		};
	};
	return {
		screen,
		get pads() {
			return pads;
		},
		setPads: (next: PadsColumn) => {
			pads = next;
			sync();
		},
		writes,
		owner: () => pads.now?.screen ?? null,
		key: () => pads.now?.key ?? null
	};
};

describe('publishing to the pads (two presenters)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('claims the pads when a person navigated onto the screen', async () => {
		const room = classroom();
		room.screen('laptop', { spec: FIND_THE_DATE, arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(room.key()).toBe('calendar.weekday');
		room.screen('tv', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('tv');
		expect(room.key()).toBe('feelings');
		expect(room.pads.now).toMatchObject({ ...FEELINGS, round: 0, screen: 'tv' });
		expect(typeof room.pads.now?.at).toBe('string');
	});

	it('adopts on a load only when the pads have no question, or this one', async () => {
		const room = classroom();
		room.screen('tv'); // a reload, nothing on the pads: publish
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('tv');
		room.screen('laptop'); // a reload on Feelings while the TV has it: the same key, adopt
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('laptop');
	});

	it('never steals another question on a load', async () => {
		const room = classroom();
		room.screen('laptop', { spec: FIND_THE_DATE, arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		const tv = room.screen('tv'); // a reload lands on Feelings
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 3);
		expect(room.key()).toBe('calendar.weekday');
		expect(room.writes.filter((w) => w.screen === 'tv')).toEqual([]);
		tv.showOnPads(); // "Show on pads"
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('tv');
		expect(room.key()).toBe('feelings');
	});

	it('publishes nothing before ready (the answers loaded, the collection exists)', async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true, ready: false });
		tv.showOnPads();
		tv.setRevealed(true);
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 3);
		expect(room.writes).toEqual([]);
		tv.set({ ready: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('tv');
	});

	it('releases only its own question when it goes', async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		const laptop = room.screen('laptop', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('laptop');
		tv.leave(); // not its own any more: leaves it
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('laptop');
		laptop.leave();
		await vi.advanceTimersByTimeAsync(0);
		expect(room.pads.now).toBeNull();
		expect(room.writes.at(-1)).toEqual({ screen: 'laptop', partial: { now: null } });
	});

	it('another screen of the same tab with another question is not released', async () => {
		const room = classroom();
		room.screen('tv', { spec: FIND_THE_DATE, arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		const feelings = room.screen('tv', { spec: FEELINGS });
		await vi.advanceTimersByTimeAsync(0);
		feelings.leave();
		await vi.advanceTimersByTimeAsync(0);
		expect(room.key()).toBe('calendar.weekday');
	});

	it('re-claims "no question" after 0.8-1.5 s, while it is visible', async () => {
		const room = classroom();
		room.screen('tv', { arrived: true }, () => 0);
		await vi.advanceTimersByTimeAsync(0);
		const laptop = room.screen('laptop', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		laptop.leave(); // the laptop opened Feelings, then left it
		await vi.advanceTimersByTimeAsync(0);
		expect(room.pads.now).toBeNull();
		await vi.advanceTimersByTimeAsync(RECLAIM_MS - 1);
		expect(room.pads.now).toBeNull();
		await vi.advanceTimersByTimeAsync(1);
		expect(room.owner()).toBe('tv');
	});

	it("doesn't re-claim while hidden, and does once visible again", async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		const laptop = room.screen('laptop', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		tv.set({ visible: false });
		laptop.leave();
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 4);
		expect(room.pads.now).toBeNull();
		tv.set({ visible: true });
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX);
		expect(room.owner()).toBe('tv');
	});

	it('hidden before its re-claim fires: it holds back', async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		room.setPads({ ...room.pads, now: null }); // e.g. a crashed laptop's release
		await vi.advanceTimersByTimeAsync(RECLAIM_MS / 2);
		tv.set({ visible: false });
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 2);
		expect(room.pads.now).toBeNull();
	});

	it("never takes another screen's question back and forth (no ping-pong)", async () => {
		const room = classroom();
		room.screen('tv', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		room.screen('laptop', { spec: FIND_THE_DATE, arrived: true });
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 5);
		expect(room.key()).toBe('calendar.weekday');
		expect(room.writes).toHaveLength(2);
	});

	it('two screens seeing "no question" at once: one publishes, the other leaves it', async () => {
		const room = classroom();
		room.screen('tv', { arrived: true }, () => 0);
		room.screen('laptop', {}, () => 1);
		await vi.advanceTimersByTimeAsync(0);
		const before = room.writes.length;
		room.setPads({ ...room.pads, now: null });
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 3);
		expect(room.writes.length).toBe(before + 1);
		expect(room.owner()).toBe('tv');
	});

	it('republishes derived state (the round) only as the owner, 300 ms later, when it changed', async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true });
		const laptop = room.screen('laptop', { spec: FEELINGS });
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('laptop'); // adopted on load (same key)
		const before = room.writes.length;
		room.setPads({ ...room.pads, rounds: { feelings: 1 } });
		await vi.advanceTimersByTimeAsync(REPUBLISH_MS - 1);
		expect(room.writes.length).toBe(before);
		await vi.advanceTimersByTimeAsync(1);
		expect(room.writes.length).toBe(before + 1);
		expect(room.writes.at(-1)?.screen).toBe('laptop');
		expect(room.pads.now?.round).toBe(1);
		await vi.advanceTimersByTimeAsync(REPUBLISH_MS * 5);
		expect(room.writes.length).toBe(before + 1); // unchanged since: no more
		void tv;
		void laptop;
	});

	it('a screen that goes before it is ready writes nothing, even with its key on the pads', async () => {
		const room = classroom();
		room.screen('tv', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		const laptop = room.screen('laptop', { arrived: true, ready: false });
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX);
		laptop.leave();
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX);
		expect(room.writes.map((w) => w.screen)).toEqual(['tv']);
		expect(room.owner()).toBe('tv');
	});

	it('a screen that goes while its re-claim waits never publishes', async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true });
		await vi.advanceTimersByTimeAsync(0);
		room.setPads({ ...room.pads, now: null });
		await vi.advanceTimersByTimeAsync(RECLAIM_MS / 2);
		tv.leave();
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 2);
		expect(room.pads.now).toBeNull();
		expect(room.writes).toHaveLength(1);
	});

	it('a morning with the TV and the laptop: every move settles, and nothing goes back and forth', async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true }, () => 0.2);
		await vi.advanceTimersByTimeAsync(0);
		let laptop = room.screen('laptop', { arrived: true }, () => 0.9); // the laptop walks on too
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('laptop');
		laptop.leave(); // → to the Calendar on the laptop
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX);
		expect(room.owner()).toBe('tv'); // the TV, still on Feelings, takes it back
		laptop = room.screen('laptop', {}, () => 0.9); // ← from the Calendar: a fresh mount
		await vi.advanceTimersByTimeAsync(0);
		expect(room.owner()).toBe('laptop'); // adopts its own key
		const settled = room.writes.length;
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 20);
		expect(room.writes.length).toBe(settled);
		tv.leave(); // the TV moves on: not its question any more, so it stays
		laptop.leave();
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 5);
		expect(room.pads.now).toBeNull();
		expect(room.writes.length).toBe(settled + 1);
	});

	it('writes Show / Hide from whichever screen is tapped, keeping the other questions', async () => {
		const room = classroom();
		const tv = room.screen('tv', { arrived: true });
		const laptop = room.screen('laptop', { spec: FEELINGS });
		await vi.advanceTimersByTimeAsync(0);
		room.setPads({ ...room.pads, revealed: { 'calendar.weekday': true } });
		tv.setRevealed(true);
		expect(room.pads.revealed).toEqual({ 'calendar.weekday': true, feelings: true });
		await vi.advanceTimersByTimeAsync(0);
		laptop.setRevealed(false);
		expect(room.pads.revealed).toEqual({ 'calendar.weekday': true, feelings: false });
		expect(room.writes.at(-1)).toEqual({
			screen: 'laptop',
			partial: { revealed: { 'calendar.weekday': true, feelings: false } }
		});
	});
});

describe('screenId', () => {
	it('is 12 [a-z0-9] characters, kept in sessionStorage, so a reload keeps it', () => {
		sessionStorage.removeItem(SCREEN_KEY);
		const id = screenId();
		expect(id).toMatch(/^[a-z0-9]{12}$/);
		expect(sessionStorage.getItem(SCREEN_KEY)).toBe(id);
		expect(screenId()).toBe(id);
	});

	it('replaces a broken one, and copes without sessionStorage', () => {
		sessionStorage.setItem(SCREEN_KEY, 'not one');
		expect(screenId()).toMatch(/^[a-z0-9]{12}$/);
		const broken = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {}
		};
		const fallback = screenId(broken);
		expect(fallback).toMatch(/^[a-z0-9]{12}$/);
		expect(screenId(broken)).toBe(fallback);
	});
});

describe('padQuestion() in a component', () => {
	it('publishes once ready, follows the record, and releases when the component goes', async () => {
		sessionStorage.setItem(SCREEN_KEY, 'tvscreen0001');
		const written: Partial<PadsColumn>[] = [];
		const page = $state<{ classDaily: { pads?: PadsColumn }; ready: boolean }>({
			classDaily: { pads: {} },
			ready: false
		});
		let control: ReturnType<typeof padQuestion> | undefined;
		const cleanup = $effect.root(() => {
			control = padQuestion({
				spec: () => FEELINGS,
				classDaily: () => page.classDaily,
				write: (pads) => {
					written.push(pads);
					page.classDaily = { pads: { ...page.classDaily.pads, ...pads } };
				},
				arrived: () => true,
				ready: () => page.ready
			});
		});
		flushSync();
		expect(written).toEqual([]);
		expect(control!.ready).toBe(false);
		expect(control!.owner).toBe('none');
		page.ready = true;
		flushSync();
		expect(written).toHaveLength(1);
		expect(control!.owner).toBe('me');
		expect(control!.onPads).toBe(true);
		expect(control!.screen).toBe('tvscreen0001');
		expect(control!.revealed).toBe(false);
		control!.setRevealed(true);
		flushSync();
		expect(control!.revealed).toBe(true);
		// another screen takes the pads for another question
		page.classDaily = {
			pads: {
				...page.classDaily.pads,
				now: { ...FIND_THE_DATE, round: 0, screen: 'laptop000001', at: '' }
			}
		};
		flushSync();
		expect(control!.owner).toBe('other');
		expect(control!.otherKey).toBe('calendar.weekday');
		expect(control!.other?.prompt).toBe('What day is it?');
		expect(control!.onPads).toBe(false);
		control!.showOnPads();
		flushSync();
		expect(control!.owner).toBe('me');
		const before = written.length;
		cleanup();
		expect(written.length).toBe(before + 1);
		expect(written.at(-1)).toEqual({ now: null });
	});
});

describe('padQuestion() and the tab', () => {
	afterEach(() => {
		vi.useRealTimers();
		Reflect.deleteProperty(document, 'visibilityState');
	});

	it('re-claims "no question" only once the tab is visible again', async () => {
		vi.useFakeTimers();
		let state: DocumentVisibilityState = 'hidden';
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
		const page = $state<{ classDaily: { pads?: PadsColumn } }>({ classDaily: { pads: {} } });
		const written: Partial<PadsColumn>[] = [];
		const cleanup = $effect.root(() => {
			padQuestion({
				spec: () => FEELINGS,
				classDaily: () => page.classDaily,
				write: (pads) => {
					written.push(pads);
					page.classDaily = { pads: { ...page.classDaily.pads, ...pads } };
				},
				arrived: () => true,
				ready: () => true
			});
		});
		flushSync();
		expect(written).toHaveLength(1); // claimed on arrival, hidden or not
		page.classDaily = { pads: { ...page.classDaily.pads, now: null } }; // the laptop left
		flushSync();
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX * 3);
		expect(written).toHaveLength(1);
		state = 'visible';
		document.dispatchEvent(new Event('visibilitychange'));
		flushSync();
		await vi.advanceTimersByTimeAsync(RECLAIM_MAX);
		expect(written).toHaveLength(2);
		expect(written[1].now?.key).toBe('feelings');
		cleanup();
	});
});
