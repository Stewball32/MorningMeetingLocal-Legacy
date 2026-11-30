import { describe, expect, it, vi } from 'vitest';
import { FEELINGS_QUESTION, LOTS_OF_FEELINGS_FROM, LOTS_OF_FEELINGS_LABEL } from './feelings.ts';
import {
	barMark,
	gridFit,
	mayReloadForNewer,
	meLine,
	NEWER_RELOAD_EVERY_MS,
	nextToAsk,
	padDateLabel,
	startAt
} from './padView.ts';
import { answererKey, type Answerer, type AnswererKey } from './protocol.ts';
import { ann, bo, cy, danIn, kay, picks, roseIn } from './testFixtures.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const Q = { ...FEELINGS_QUESTION, round: 0 };

describe('gridFit', () => {
	it('fits 3 x 3 on a phone held upright, at least 100 px', () => {
		const fit = gridFit(351, 420, { gap: 10 });
		expect(fit.cols).toBe(3);
		expect(fit.size).toBeGreaterThanOrEqual(100);
		expect(3 * fit.size + 2 * 10).toBeLessThanOrEqual(351);
		expect(3 * fit.height + 2 * 10).toBeLessThanOrEqual(420);
	});

	it('makes the tiles a little taller than wide when a tall phone has the room', () => {
		const fit = gridFit(366, 540, { gap: 10 });
		expect(fit.cols).toBe(3);
		expect(fit.height).toBeGreaterThan(fit.size);
		expect(fit.height).toBeLessThanOrEqual(Math.floor(fit.size * 1.3));
		expect(3 * fit.height + 2 * 10).toBeLessThanOrEqual(540);
	});

	it('goes 5 + 4 on a phone on its side, where 3 x 3 would be small', () => {
		const fit = gridFit(620, 240, { gap: 10 });
		expect(fit).toEqual({ cols: 5, rows: 2, size: 115, height: 115 });
		expect(5 * fit.size + 4 * 10).toBeLessThanOrEqual(620);
		expect(2 * fit.size + 10).toBeLessThanOrEqual(240);
	});

	it('keeps 3 x 3 on an iPad either way, about 200 px', () => {
		expect(gridFit(780, 900)).toMatchObject({ cols: 3, size: 220 });
		const landscape = gridFit(760, 600);
		expect(landscape.cols).toBe(3);
		expect(landscape.size).toBeGreaterThanOrEqual(180);
	});

	it('never overflows the box, and gives 0 for a box with no room', () => {
		for (const [w, h] of [
			[300, 300],
			[1000, 200],
			[200, 1000],
			[90, 90]
		]) {
			const fit = gridFit(w, h, { gap: 8 });
			expect(fit.cols * fit.size + (fit.cols - 1) * 8).toBeLessThanOrEqual(w);
			expect(fit.rows * fit.height + (fit.rows - 1) * 8).toBeLessThanOrEqual(h);
			expect(fit.height).toBeGreaterThanOrEqual(fit.size);
		}
		expect(gridFit(0, 0).size).toBe(0);
	});
});

describe('meLine', () => {
	it('says nothing without picks (the last one taken off says nothing either)', () => {
		expect(meLine(null, Q, false)).toEqual({ kind: 'none' });
		expect(meLine({ choices: [] }, Q, true)).toEqual({ kind: 'none' });
	});

	it('says "Saved!" at 3 picks once saved, a dot while sending', () => {
		expect(LOTS_OF_FEELINGS_FROM).toBe(4);
		expect(meLine(picks('happy', 'calm', 'sad'), Q, false)).toEqual({ kind: 'saved' });
		expect(meLine(picks('happy'), Q, true)).toEqual({ kind: 'sending' });
	});

	it('says "A lot of Feelings!" from 4 picks, all nine too', () => {
		expect(meLine(picks('happy', 'calm', 'sad', 'mad'), Q, false)).toEqual({
			kind: 'lots',
			text: LOTS_OF_FEELINGS_LABEL
		});
		expect(meLine(picks(...Q.choices.map((c) => c.id)), Q, true)).toEqual({
			kind: 'lots',
			text: 'A lot of Feelings!'
		});
	});

	it("doesn't count ids that aren't choices, nor a question without lots", () => {
		expect(meLine(picks('happy', 'calm', 'sad', 'grumpy'), Q, false)).toEqual({ kind: 'saved' });
		const noLots = { ...Q, lots: undefined };
		expect(meLine(picks('happy', 'calm', 'sad', 'mad'), noLots, false)).toEqual({
			kind: 'saved'
		});
	});
});

describe('the Helper', () => {
	const bar: Answerer[] = [
		{ person: ann },
		{ person: bo },
		{ person: cy },
		{ person: kay },
		{ guest: roseIn },
		{ guest: danIn }
	];
	const keys = (...answerers: Answerer[]) => new Set<AnswererKey>(answerers.map(answererKey));
	const key = (a: Answerer | undefined) => a && answererKey(a);

	it('Next goes to the next person without an answer, guests too, wrapping round', () => {
		const answered = keys(bar[1], bar[3]);
		expect(key(nextToAsk(bar, answered, 'p:ann'))).toBe('p:cy');
		expect(key(nextToAsk(bar, answered, 'p:cy'))).toBe(`g:${roseIn.id}`);
		expect(key(nextToAsk(bar, answered, `g:${roseIn.id}`))).toBe(`g:${danIn.id}`);
		expect(key(nextToAsk(bar, answered, `g:${danIn.id}`))).toBe('p:ann');
	});

	it('Next skips the person it is on, and there is no Next when nobody else is left', () => {
		const allButAnn = keys(...bar.slice(1));
		expect(nextToAsk(bar, allButAnn, 'p:ann')).toBeUndefined();
		expect(key(nextToAsk(bar, allButAnn, 'p:bo'))).toBe('p:ann');
		expect(nextToAsk(bar, keys(...bar), 'p:ann')).toBeUndefined();
		expect(nextToAsk([], new Set(), undefined)).toBeUndefined();
	});

	it('Next from someone no longer in the bar starts at the top', () => {
		expect(key(nextToAsk(bar, keys(bar[0]), 'p:gone'))).toBe('p:bo');
	});

	it('starts at the first without an answer, from where it was, wrapping round', () => {
		expect(key(startAt(bar, keys()))).toBe('p:ann');
		expect(key(startAt(bar, keys(bar[0], bar[1])))).toBe('p:cy');
		expect(key(startAt(bar, keys(bar[0], bar[4], bar[5]), 4))).toBe('p:bo');
		expect(key(startAt(bar, keys(...bar), 2))).toBe('p:cy');
		expect(key(startAt(bar, keys(...bar), 99))).toBe(`g:${danIn.id}`);
		expect(startAt([], keys())).toBeUndefined();
	});

	it('the bar shows only a check before Show, the picks after it', () => {
		expect(barMark(null, Q, false)).toEqual({ kind: 'none' });
		expect(barMark(null, Q, true)).toEqual({ kind: 'none' });
		expect(barMark(picks('sad', 'happy'), Q, false)).toEqual({ kind: 'check' });
		expect(barMark(picks('sad', 'happy'), Q, true)).toEqual({
			kind: 'picks',
			ids: ['happy', 'sad']
		});
		expect(barMark(picks('happy'), null, true)).toEqual({ kind: 'check' });
	});

	it('after Show, 4 or more picks are one "A lot of Feelings!" badge', () => {
		expect(barMark(picks('happy', 'calm', 'sad'), Q, true)).toEqual({
			kind: 'picks',
			ids: ['happy', 'calm', 'sad']
		});
		expect(barMark(picks('happy', 'calm', 'sad', 'mad'), Q, true)).toEqual({
			kind: 'lots',
			label: 'A lot of Feelings!'
		});
		expect(barMark(picks('happy', 'calm', 'sad', 'mad'), Q, false)).toEqual({ kind: 'check' });
	});
});

describe('small things', () => {
	it("writes the pad's date small: weekday, month, day", () => {
		expect(padDateLabel('2026-11-30')).toBe('Mon, Nov 30');
		expect(padDateLabel('2027-01-01')).toBe('Fri, Jan 1');
	});

	it('reloads for a newer version at most once every 5 minutes', () => {
		const now = 1_800_000_000_000;
		expect(mayReloadForNewer(null, now)).toBe(true);
		expect(mayReloadForNewer('junk', now)).toBe(true);
		expect(mayReloadForNewer(String(now - 1000), now)).toBe(false);
		expect(mayReloadForNewer(String(now - NEWER_RELOAD_EVERY_MS), now)).toBe(true);
		// a stamp from the future: a moment ahead still counts; far ahead (a wrong clock) doesn't block it
		expect(mayReloadForNewer(String(now + 60_000), now)).toBe(false);
		expect(mayReloadForNewer(String(now + 60 * 60_000), now)).toBe(true);
	});
});
