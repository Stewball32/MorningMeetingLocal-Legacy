// The Question of the Day slide's decisions that draw nothing (pure, so they can be tested): what
// Random picks from the slide, what "Change question" asks first, how big the question is drawn,
// and the follow-up's boxes. The question data is #lib/questions.ts; the pads' side
// #lib/pads/qotd.ts.
import type { QuestionRecord } from '#lib/pb/types.ts';
import { pickRandom, type CompareSign, type QuestionDay } from '#lib/questions.ts';
import { POCKET_AVATAR, ROW_NAME, ROW_PICTURE } from '#lib/pads/board/layout.ts';

/** What "Random question" (or "Random again") does. */
export type RandomResult =
	| { kind: 'pick'; id: string }
	/** no question is in random picks (or there are none) */
	| { kind: 'none' }
	/** the only question in random picks is the one on the slide */
	| { kind: 'same' };

/**
 * Random from the slide: pickRandom over the questions in random picks, leaving out (if there is
 * another) the questions already picked today and the one on the slide, so "Random again" never
 * gives the same one back. `today`: YYYY-MM-DD.
 */
export function randomFor(
	questions: readonly Pick<QuestionRecord, 'id' | 'random' | 'last_asked'>[],
	day: QuestionDay,
	today: string,
	rand: () => number = Math.random
): RandomResult {
	const avoid = [...(day.asked ?? []), ...(day.id ? [day.id] : [])];
	const picked = pickRandom(questions, today, rand, avoid);
	if (!picked) return { kind: 'none' };
	if (picked.id === day.id) return { kind: 'same' };
	return { kind: 'pick', id: picked.id };
}

/**
 * The confirm before changing a question that has answers ("Bluey and 5 others answered this one.
 * Change it?"), from the names of those who answered, in the board's order; '' when nobody did
 * (no confirm then).
 */
export function changeLine(names: readonly string[]): string {
	if (names.length === 0) return '';
	const who =
		names.length === 1
			? names[0]
			: names.length === 2
				? `${names[0]} and ${names[1]}`
				: `${names[0]} and ${names.length - 1} others`;
	return `${who} answered this one. Change it?`;
}

/**
 * How big the question is drawn on the board (the stage's text sizes): one line as big as it fits
 * for a short question, two lines for most, three at most for the longest (200 characters). A
 * line across the board holds about 29 characters at text-size-6, 38 at 5, 46 at 4, 58 at 3 and
 * 77 at 2 (ABeeZee, about 0.53 em a character).
 */
export function questionTextSize(text: string): string {
	const length = [...text.trim()].length;
	if (length <= 26) return 'text-size-6';
	if (length <= 34) return 'text-size-5';
	if (length <= 80) return 'text-size-4';
	if (length <= 150) return 'text-size-3';
	return 'text-size-2';
}

// --- Sizes on the board (fractions of the slide's height, as in #lib/pads/board/layout.ts) ------
// A Yes or No column is about four of the Feelings screen's tiles, so its avatars are drawn much
// bigger than Feelings' (and the picture row keeps its size after Show): the children look for
// themselves there from the carpet.

/** After Show, an avatar in a Yes or No column, at most: 108 px on the TV (Feelings: 52). */
export const YES_NO_AVATAR = 0.11;
/** Their names: as big as the picture row's (16.8 px on the TV). */
export const YES_NO_NAME = ROW_PICTURE * ROW_NAME;
/**
 * A crowded column keeps the names while its avatars can be at least as big as Feelings' biggest
 * (52 px on the TV); a fuller one leaves them out and draws the avatars bigger.
 */
export const YES_NO_NAMED_LEAST = POCKET_AVATAR;

/** The follow-up's boxes, left to right: Yes's count, the sign, No's count. */
export interface FollowUpAnswers {
	yes: number;
	no: number;
	sign: CompareSign;
}

/** The follow-up is solved: all three boxes show the right answer. */
export const followUpSolved = (
	shown: { yes: number | undefined; no: number | undefined; sign: CompareSign | undefined },
	right: FollowUpAnswers
) => shown.yes === right.yes && shown.no === right.no && shown.sign === right.sign;
