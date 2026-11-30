// The pad's screen decisions, kept pure so they can be tested: how big the faces can be in the
// room Safari leaves, who the Helper's Next → goes to, what Me mode says under the faces, and the
// Helper bar's marks. No PocketBase, no Svelte.

import {
	answererKey,
	hasPicks,
	LOTS_POCKET,
	pocketsOf,
	type Answerer,
	type AnswererKey,
	type AnswerValue,
	type PadQuestion
} from './protocol.ts';

// --- The faces' grid ------------------------------------------------------------------------------

/**
 * How the choices are laid out in a box: `cols` per row (3: 3 x 3; 5: 5 + 4), each tile `size` px
 * wide and `height` px tall (a little taller than wide when the box has the room: a tall phone).
 */
export interface GridFit {
	cols: number;
	rows: number;
	size: number;
	height: number;
}

export interface GridOptions {
	count?: number;
	/** space between tiles, px */
	gap?: number;
	/** the largest tile (an iPad: about 200 px) */
	max?: number;
	/** 3 x 3 is kept while its tiles are at least this big, even if 5 + 4 would be bigger */
	keepSquareFrom?: number;
	/** the tallest a tile gets, as a share of its width */
	tallest?: number;
}

/** The tile size `cols` columns give in a `width` x `height` box. */
const sizeFor = (cols: number, count: number, width: number, height: number, gap: number) => {
	const rows = Math.ceil(count / cols);
	return {
		cols,
		rows,
		size: Math.floor(
			Math.min((width - (cols - 1) * gap) / cols, (height - (rows - 1) * gap) / rows)
		)
	};
};

/**
 * The biggest tiles that fit the box without scrolling: 3 x 3 (D1: the pad's layout), or 5 + 4
 * when 3 x 3 would make them small and 5 + 4 bigger (a phone on its side, design 3.5). Never
 * bigger than `max`; 0 for a box with no room (not laid out yet).
 */
export const gridFit = (width: number, height: number, options: GridOptions = {}): GridFit => {
	const { count = 9, gap = 8, max = 220, keepSquareFrom = 130, tallest = 1.3 } = options;
	const square = sizeFor(3, count, width, height, gap);
	const wide = sizeFor(5, count, width, height, gap);
	const best = square.size >= keepSquareFrom || square.size >= wide.size ? square : wide;
	const size = Math.max(0, Math.min(best.size, max));
	const rowHeight = Math.floor((height - (best.rows - 1) * gap) / best.rows);
	return { ...best, size, height: Math.max(size, Math.min(Math.floor(size * tallest), rowHeight)) };
};

// --- Me mode ---------------------------------------------------------------------------------------

/**
 * The line under the faces in Me mode: nothing with no picks (nothing reminds a child who hasn't
 * picked), "A lot of Feelings!" (the question's `lots` label) from `lots.from` picks, else
 * "Saved!" once the picks reached PocketBase. `pending`: a tap of this pad isn't saved yet.
 */
export const meLine = (
	value: AnswerValue | null | undefined,
	question: Pick<PadQuestion, 'choices' | 'lots'>,
	pending: boolean
): { kind: 'none' } | { kind: 'lots'; text: string } | { kind: 'saved' } | { kind: 'sending' } => {
	if (!hasPicks(value)) return { kind: 'none' };
	if (question.lots && pocketsOf(value, question)[0] === LOTS_POCKET)
		return { kind: 'lots', text: question.lots.label };
	return pending ? { kind: 'sending' } : { kind: 'saved' };
};

// --- Helper mode ---------------------------------------------------------------------------------

/**
 * Who Next → goes to: the next invited answerer after `current`, in the bar's order, who has no
 * answer yet, wrapping round; never `current` itself. Undefined when nobody else is left ("No one
 * left to ask").
 */
export const nextToAsk = (
	invited: readonly Answerer[],
	answered: ReadonlyMap<AnswererKey, unknown> | ReadonlySet<AnswererKey>,
	current: AnswererKey | undefined
): Answerer | undefined => {
	const start = invited.findIndex((answerer) => answererKey(answerer) === current);
	for (let step = 1; step <= invited.length; step++) {
		const answerer = invited[(start + step + invited.length) % invited.length];
		const key = answererKey(answerer);
		if (key !== current && !answered.has(key)) return answerer;
	}
	return undefined;
};

/**
 * The Helper's person when it opens, or when its person left the bar (marked absent, a check-in
 * taken back): the first without an answer from where they were (`from`, an index in the old
 * bar), wrapping round; or, when everyone has answered, whoever is at that place now.
 */
export const startAt = (
	invited: readonly Answerer[],
	answered: ReadonlyMap<AnswererKey, unknown> | ReadonlySet<AnswererKey>,
	from = 0
): Answerer | undefined => {
	if (!invited.length) return undefined;
	const start = Math.min(Math.max(from, 0), invited.length - 1);
	for (let step = 0; step < invited.length; step++) {
		const answerer = invited[(start + step) % invited.length];
		if (!answered.has(answererKey(answerer))) return answerer;
	}
	return invited[start];
};

/** A face in the Helper bar: nothing, a check (before Show), their picks, or "A lot of Feelings!". */
export type BarMark =
	| { kind: 'none' }
	| { kind: 'check' }
	| { kind: 'picks'; ids: string[] }
	| { kind: 'lots'; label: string };

/**
 * What the bar shows on a face. Before Show only a check, so the bar doesn't give answers away
 * early; after Show the tiny faces of their picks, or one "A lot of Feelings!" badge for 4 or more.
 */
export const barMark = (
	value: AnswerValue | null | undefined,
	question: Pick<PadQuestion, 'choices' | 'lots'> | null,
	revealed: boolean
): BarMark => {
	if (!hasPicks(value)) return { kind: 'none' };
	if (!revealed || !question) return { kind: 'check' };
	const pockets = pocketsOf(value, question);
	if (pockets[0] === LOTS_POCKET && question.lots)
		return { kind: 'lots', label: question.lots.label };
	return pockets.length ? { kind: 'picks', ids: pockets } : { kind: 'check' };
};

/** A person in the Helper bar. */
export interface BarItem {
	key: AnswererKey;
	name: string;
	/** a small picture URL */
	picture: string;
	mark: BarMark;
}

// --- Small things ------------------------------------------------------------------------------------

/** The pad's own date, small in a corner, so a wrong clock can be spotted: "Mon, Nov 30". */
export const padDateLabel = (today: string): string => {
	const [year, month, day] = today.split('-').map(Number);
	const date = new Date(year, (month || 1) - 1, day || 1);
	return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};

/** A newer version's question reloads the pad at most this often (sessionStorage stamp). */
export const NEWER_RELOAD_EVERY_MS = 5 * 60_000;
export const NEWER_RELOAD_KEY = 'mm-pad-newer-reload-at';

/**
 * True when the pad may reload for a newer version now: it never did, or did 5 minutes ago or
 * more (`stamp`). A stamp far in the future (a clock that was wrong) doesn't block it for ever; one
 * a moment ahead (a clock set back a little) still counts.
 */
export const mayReloadForNewer = (stamp: string | null, now: number): boolean => {
	const last = Number(stamp ?? '');
	return !Number.isFinite(last) || last <= 0 || Math.abs(now - last) >= NEWER_RELOAD_EVERY_MS;
};
