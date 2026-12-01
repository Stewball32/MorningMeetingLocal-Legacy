// The Question of the Day on the answer pads: a yes-or-no question, one pick (Yes or No) per
// answerer, saved under the key 'qotd:<question id>'. The Question slide publishes it with
// padQuestion (#lib/pads/padQuestion.svelte.ts) like Feelings publishes FEELINGS_QUESTION.
//
// The ids are saved in answers: never rename or reuse one. The server check keeps its own copy of
// them (pocketbase/pb_hooks/answers_check.js, YES_NO_IDS) and refuses anything but one of them, or
// null, for a key that doesn't name an existing question; a unit test checks the two agree.

import type { QuestionRecord } from '#lib/pb/types.ts';
import { picksOf, type AnswerValue, type PadChoice, type PadQuestionSpec } from './protocol.ts';

export const YES = 'yes';
export const NO = 'no';
export type YesNo = typeof YES | typeof NO;
/** The two ids, in the board's order (Yes on the left). */
export const YES_NO_IDS: readonly YesNo[] = [YES, NO];

/** The two choices: Yes (green, a check) and No (red, a cross). The board and pads draw the marks. */
export const YES_NO_CHOICES: readonly Readonly<PadChoice>[] = [
	{ id: YES, label: 'Yes', color: 'green' },
	{ id: NO, label: 'No', color: 'red' }
];

/** Every Question of the Day's key starts with this. */
export const QOTD_PREFIX = 'qotd:';
const QOTD_KEY = /^qotd:([a-z0-9]{15})$/;

/** The answers' key for a question: 'qotd:<question id>'. */
export const qotdKey = (questionId: string) => `${QOTD_PREFIX}${questionId}`;

/** The question id of a Question of the Day's key, or null for any other key. */
export function questionIdOfKey(key: string | null | undefined): string | null {
	return QOTD_KEY.exec(key ?? '')?.[1] ?? null;
}

/** Whether a key (answers.question, PadQuestion.key) is a Question of the Day's. */
export const isQotdKey = (key: string | null | undefined) => questionIdOfKey(key) !== null;

/**
 * What the Question slide publishes for a question (padQuestion adds round, screen and at):
 * the question's text as the prompt (the Helper and the board's sheet: "Arthur: Do you like
 * snow?"), one pick of Yes or No, everyone invited as for Feelings. `picture`: the question's
 * picture URL, if it has one (the pads draw it small); a video isn't shown on the pads.
 */
export function qotdQuestion(
	question: Pick<QuestionRecord, 'id' | 'text'>,
	picture?: string
): PadQuestionSpec {
	const text = question.text.trim();
	return {
		v: 1,
		key: qotdKey(question.id),
		prompt: text,
		promptFor: `{name}: ${text}`,
		kind: 'one',
		layout: 'yesno',
		choices: YES_NO_CHOICES,
		who: 'present',
		...(picture ? { picture } : {})
	};
}

/** An answer's pick: 'yes', 'no', or null (no answer, or anything else). */
export function yesNoOf(value: AnswerValue | null | undefined): YesNo | null {
	const pick = picksOf(value)[0];
	return pick === YES || pick === NO ? pick : null;
}
