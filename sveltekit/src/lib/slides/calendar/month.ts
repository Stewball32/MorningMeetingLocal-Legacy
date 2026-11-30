// The calendar slide's month page: which month it shows and how that month is laid out. The page
// opens on the presenter's month, and the ‹ / › buttons show the months before and after it (each
// screen on its own: the shown month isn't saved).
import { MONTH_NAMES } from '#lib/birthdays.ts';

/** A month of a year. `month` is 0-11, like Date's. */
export interface YearMonth {
	year: number;
	month: number;
}

/** The month a day is in. */
export const monthOf = (date: Date): YearMonth => ({
	year: date.getFullYear(),
	month: date.getMonth()
});

/** The month `months` months after `from` (before it, for a negative number), across years. */
export function addMonths(from: YearMonth, months: number): YearMonth {
	const index = from.year * 12 + from.month + months;
	return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 };
}

export const sameMonth = (a: YearMonth, b: YearMonth) => a.year === b.year && a.month === b.month;

/** "November 2026". */
export const monthLabel = ({ year, month }: YearMonth) => `${MONTH_NAMES[month]} ${year}`;

export const daysInMonth = ({ year, month }: YearMonth) => new Date(year, month + 1, 0).getDate();

/**
 * How many cells of the grid's first row belong to the month before: the column of the 1st, with
 * the week starting on Sunday or on Monday.
 */
export function startDayOf({ year, month }: YearMonth, startWithSunday: boolean): number {
	const jsDay = new Date(year, month, 1).getDay(); // 0 = Sunday ... 6 = Saturday
	return startWithSunday ? jsDay : (jsDay + 6) % 7;
}

/** Everything the month page needs to draw the grid of a month. */
export interface MonthLayout {
	shown: YearMonth;
	previous: YearMonth;
	next: YearMonth;
	daysInMonth: number;
	daysInPrevious: number;
	/** How many cells of the month before come first (the 1st's column). */
	startDay: number;
	/** How many cells of the month after fill the last row. */
	endDays: number;
	/** The rows of days (4 to 6), without the weekday header. */
	rows: number;
}

export function monthLayout(shown: YearMonth, startWithSunday: boolean): MonthLayout {
	const previous = addMonths(shown, -1);
	const days = daysInMonth(shown);
	const startDay = startDayOf(shown, startWithSunday);
	return {
		shown,
		previous,
		next: addMonths(shown, 1),
		daysInMonth: days,
		daysInPrevious: daysInMonth(previous),
		startDay,
		endDays: (7 - ((startDay + days) % 7)) % 7,
		rows: Math.ceil((startDay + days) / 7)
	};
}

/**
 * Whether a day of the shown month is drawn in full colour: days from yesterday on, as the month
 * page always did for the current month (earlier days are faded). A month before today's is all
 * faded, a later one all in colour. `today` is the presenter's day (its time doesn't count).
 */
export const notFaded = ({ year, month }: YearMonth, day: number, today: Date) =>
	new Date(year, month, day + 1).getTime() >=
	new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

/**
 * Hands `apply` the answer of the newest call of the returned function only: an answer that comes
 * back after a newer call started (a slow request overtaken by a faster one) is dropped, and so
 * is its error. Each call starts `load` again.
 */
export function latestOnly<T>(
	load: () => Promise<T>,
	apply: (value: T) => void,
	onError: (error: unknown) => void = () => {}
): () => Promise<void> {
	let calls = 0;
	return async () => {
		const call = ++calls;
		try {
			const value = await load();
			if (call === calls) apply(value);
		} catch (error) {
			if (call === calls) onError(error);
		}
	};
}
