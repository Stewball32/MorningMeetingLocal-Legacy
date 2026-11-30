import { describe, expect, it, vi } from 'vitest';
import { weekLabels } from './dates.ts';
import {
	addMonths,
	daysInMonth,
	latestOnly,
	monthLabel,
	monthLayout,
	monthOf,
	notFaded,
	sameMonth,
	startDayOf
} from './month.ts';

const nov2026 = { year: 2026, month: 10 };

describe('addMonths', () => {
	it('goes to the next and the previous month', () => {
		expect(addMonths(nov2026, 1)).toEqual({ year: 2026, month: 11 });
		expect(addMonths(nov2026, -1)).toEqual({ year: 2026, month: 9 });
		expect(addMonths(nov2026, 0)).toEqual(nov2026);
	});

	it('crosses into the next year and back (Dec 2026 › Jan 2027 ‹ Dec 2026)', () => {
		const dec = { year: 2026, month: 11 };
		expect(addMonths(dec, 1)).toEqual({ year: 2027, month: 0 });
		expect(addMonths({ year: 2027, month: 0 }, -1)).toEqual(dec);
		expect(addMonths(nov2026, 2)).toEqual({ year: 2027, month: 0 });
	});

	it('goes many months and years either way', () => {
		expect(addMonths(nov2026, 14)).toEqual({ year: 2028, month: 0 });
		expect(addMonths(nov2026, -11)).toEqual({ year: 2025, month: 11 });
		expect(addMonths(nov2026, -23)).toEqual({ year: 2024, month: 11 });
		expect(addMonths(nov2026, -24)).toEqual({ year: 2024, month: 10 });
		// one step at a time gives the same as one jump
		let month = nov2026;
		for (let i = 0; i < 30; i++) month = addMonths(month, -1);
		expect(month).toEqual(addMonths(nov2026, -30));
		expect(month).toEqual({ year: 2024, month: 4 });
	});

	it('matches Date for every month of several years', () => {
		for (let months = -40; months <= 40; months++) {
			const date = new Date(2026, 10 + months, 1);
			expect(addMonths(nov2026, months)).toEqual(monthOf(date));
		}
	});
});

describe('monthOf, sameMonth, monthLabel', () => {
	it('reads a day', () => {
		expect(monthOf(new Date(2026, 10, 29))).toEqual(nov2026);
		expect(sameMonth(monthOf(new Date(2026, 10, 1)), nov2026)).toBe(true);
		expect(sameMonth({ year: 2025, month: 10 }, nov2026)).toBe(false);
		expect(sameMonth({ year: 2026, month: 9 }, nov2026)).toBe(false);
	});

	it('names a month as the page shows it', () => {
		expect(monthLabel(nov2026)).toBe('November 2026');
		expect(monthLabel(addMonths(nov2026, 2))).toBe('January 2027');
	});
});

describe('the days grid of a shown month', () => {
	it('starts on the right column with Sunday and with Monday first', () => {
		// 2026-11-01 is a Sunday, 2027-01-01 a Friday, 2026-12-01 a Tuesday, 2026-06-01 a Monday
		expect(startDayOf(nov2026, true)).toBe(0);
		expect(startDayOf(nov2026, false)).toBe(6);
		expect(startDayOf({ year: 2027, month: 0 }, true)).toBe(5);
		expect(startDayOf({ year: 2027, month: 0 }, false)).toBe(4);
		expect(startDayOf({ year: 2026, month: 11 }, true)).toBe(2);
		expect(startDayOf({ year: 2026, month: 11 }, false)).toBe(1);
		expect(startDayOf({ year: 2026, month: 5 }, false)).toBe(0);
	});

	it('knows the month lengths, leap years too', () => {
		expect(daysInMonth({ year: 2028, month: 1 })).toBe(29);
		expect(daysInMonth({ year: 2027, month: 1 })).toBe(28);
		expect(daysInMonth({ year: 2026, month: 11 })).toBe(31);
		expect(daysInMonth(nov2026)).toBe(30);
	});

	it('lays out December 2026 with its neighbours across the year', () => {
		const sunday = monthLayout({ year: 2026, month: 11 }, true);
		expect(sunday).toMatchObject({
			previous: nov2026,
			next: { year: 2027, month: 0 },
			daysInMonth: 31,
			daysInPrevious: 30,
			startDay: 2,
			endDays: 2,
			rows: 5
		});
		// the cells before the 1st are Nov 29 and 30, the ones after Jan 1 and 2
		const before = Array.from(
			{ length: sunday.startDay },
			(_, i) => sunday.daysInPrevious - sunday.startDay + i + 1
		);
		expect(before).toEqual([29, 30]);
		const monday = monthLayout({ year: 2026, month: 11 }, false);
		expect(monday).toMatchObject({ startDay: 1, endDays: 3, rows: 5 });
	});

	it('lays out January 2027 with December 2026 before it', () => {
		const january = monthLayout({ year: 2027, month: 0 }, true);
		expect(january).toMatchObject({
			previous: { year: 2026, month: 11 },
			next: { year: 2027, month: 1 },
			daysInPrevious: 31,
			startDay: 5,
			rows: 6
		});
	});

	it('fills whole weeks only, for every month and week start', () => {
		for (let months = -24; months <= 24; months++) {
			for (const startWithSunday of [true, false]) {
				const l = monthLayout(addMonths(nov2026, months), startWithSunday);
				expect((l.startDay + l.daysInMonth + l.endDays) % 7).toBe(0);
				expect(l.startDay + l.daysInMonth + l.endDays).toBe(l.rows * 7);
				expect(l.endDays).toBeLessThan(7);
				expect(l.rows).toBeGreaterThanOrEqual(4);
				expect(l.rows).toBeLessThanOrEqual(6);
				// the week labels have a row for each week, plus the weekday header
				expect(weekLabels(l.startDay, l.daysInMonth)).toHaveLength(l.rows + 1);
			}
		}
	});

	it('gives February 2027 four rows from Monday (it starts on a Monday)', () => {
		expect(monthLayout({ year: 2027, month: 1 }, false)).toMatchObject({
			startDay: 0,
			endDays: 0,
			rows: 4
		});
	});
});

describe('notFaded', () => {
	const today = new Date(2026, 10, 29);

	it('in this month: days from yesterday on, as before', () => {
		const days = Array.from({ length: 30 }, (_, i) => i + 1).filter((day) =>
			notFaded(nov2026, day, today)
		);
		expect(days).toEqual([28, 29, 30]);
	});

	it('an earlier month is faded, a later one is not', () => {
		expect(notFaded({ year: 2026, month: 9 }, 31, today)).toBe(false);
		expect(notFaded({ year: 2026, month: 11 }, 1, today)).toBe(true);
		expect(notFaded({ year: 2027, month: 0 }, 1, today)).toBe(true);
		expect(notFaded({ year: 2025, month: 10 }, 29, today)).toBe(false);
	});

	it('yesterday in last month counts as yesterday (today the 1st)', () => {
		const first = new Date(2026, 11, 1);
		expect(notFaded(nov2026, 30, first)).toBe(true);
		expect(notFaded(nov2026, 29, first)).toBe(false);
	});

	it("doesn't depend on the time of day of today", () => {
		const morning = new Date(2026, 10, 29, 9, 30);
		expect(notFaded(nov2026, 28, morning)).toBe(true);
		expect(notFaded(nov2026, 27, morning)).toBe(false);
	});
});

/** A promise the test resolves or rejects when it wants. */
function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe('latestOnly', () => {
	it('uses the newest answer when the answers come back out of order', async () => {
		const answers = [deferred<string>(), deferred<string>()];
		let call = 0;
		const applied: string[] = [];
		const load = latestOnly(
			() => answers[call++].promise,
			(value) => applied.push(value)
		);
		const first = load();
		const second = load();
		answers[1].resolve('new');
		await second;
		answers[0].resolve('old');
		await first;
		expect(applied).toEqual(['new']);
	});

	it('uses each answer that comes back in order', async () => {
		const applied: number[] = [];
		let n = 0;
		const load = latestOnly(
			async () => ++n,
			(value) => applied.push(value)
		);
		await load();
		await load();
		expect(applied).toEqual([1, 2]);
	});

	it("keeps what it has when the newest load fails, and ignores an older load's failure", async () => {
		const answers = [deferred<string>(), deferred<string>(), deferred<string>()];
		let call = 0;
		const applied: string[] = [];
		const onError = vi.fn();
		const load = latestOnly(
			() => answers[call++].promise,
			(value) => applied.push(value),
			onError
		);
		const a = load();
		answers[0].resolve('first');
		await a;
		const b = load();
		const c = load();
		answers[1].reject(new Error('old failure'));
		await b;
		expect(onError).not.toHaveBeenCalled();
		answers[2].reject(new Error('newest failure'));
		await c;
		expect(onError).toHaveBeenCalledTimes(1);
		expect(applied).toEqual(['first']);
	});
});
