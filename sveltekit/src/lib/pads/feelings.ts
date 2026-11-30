// The Feelings question: nine faces, any number of picks per person, and "A lot of Feelings!"
// on the board for a person with 4 or more (a student's words). The faces are drawn in
// static/feelings/<id>.svg (and the "A lot of Feelings!" tile in static/feelings/lots.svg).
//
// The ids are saved in answers: never rename or reuse one. The server check keeps its own copy of
// them (pocketbase/pb_hooks/answers_check.js, FEELING_IDS); a unit test checks the two agree.

import type { PadChoice, PadQuestionSpec } from './protocol.ts';

/** The Zones of Regulation colour of a feeling. */
export type FeelingZone = 'green' | 'yellow' | 'blue' | 'red';

/** One of the nine feelings: a choice with its picture and zone colour. */
export interface Feeling extends PadChoice {
	picture: string;
	color: FeelingZone;
}

// Readonly by type only, not frozen: Svelte's $state can't proxy a frozen object.
const feeling = (id: string, label: string, color: FeelingZone): Feeling => ({
	id,
	label,
	color,
	picture: `/feelings/${id}.svg`
});

/** The nine feelings, in this order everywhere (the board, the pads, the sheet), by zone. */
export const FEELINGS: readonly Readonly<Feeling>[] = [
	feeling('happy', 'Happy', 'green'),
	feeling('calm', 'Calm', 'green'),
	feeling('excited', 'Excited', 'yellow'),
	feeling('silly', 'Silly', 'yellow'),
	feeling('scared', 'Scared', 'yellow'),
	feeling('tired', 'Tired', 'blue'),
	feeling('sick', 'Sick', 'blue'),
	feeling('sad', 'Sad', 'blue'),
	feeling('mad', 'Mad', 'red')
];

/** The nine ids, in order. */
export const FEELING_IDS: readonly string[] = FEELINGS.map((f) => f.id);

/** The question key: answers.question of every Feelings answer. */
export const FEELINGS_KEY = 'feelings';

/**
 * "More than 3": a person with this many picks or more is drawn once, in the "A lot of
 * Feelings!" pocket on the board, instead of on each face. The one threshold (pocketsOf reads it
 * from the published question's `lots.from`).
 */
export const LOTS_OF_FEELINGS_FROM = 4;
export const LOTS_OF_FEELINGS_LABEL = 'A lot of Feelings!';
/** The "A lot of Feelings!" tile's picture on the board. It is not a choice. */
export const LOTS_OF_FEELINGS_PICTURE = '/feelings/lots.svg';

/** The Feelings question, as the Feelings screen publishes it (padQuestion adds round, screen, at). */
export const FEELINGS_QUESTION: Readonly<PadQuestionSpec> = {
	v: 1,
	key: FEELINGS_KEY,
	prompt: 'How do you feel today?',
	promptFor: 'How does {name} feel today?',
	hint: 'Tap every feeling you feel.',
	kind: 'many',
	layout: 'faces',
	choices: FEELINGS,
	lots: { from: LOTS_OF_FEELINGS_FROM, label: LOTS_OF_FEELINGS_LABEL },
	who: 'present'
};
