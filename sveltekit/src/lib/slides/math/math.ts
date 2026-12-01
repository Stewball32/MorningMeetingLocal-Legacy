// The counting screens' parts that don't draw anything (pure, so they can be tested): the four
// choices a "?" box offers, which guesses can still be tried, how a box and its choices look, and
// what the ← → keys do. Shared by How Many People? (PeopleAddition) and the Question of the Day's
// follow-up, "Do more people say Yes or No?" (#lib/slides/question/FollowUp.svelte); the boxes
// themselves are MathBox.svelte.

/** How many choices a number box offers. */
export const OPTIONS_PER_QUESTION = 4;

/**
 * The choices a number box offers: `count` numbers in a row with the answer among them, never
 * below 0. Where the answer sits among them is `optDist` (0 to 1: 0 is the first choice, 1 the
 * last), saved with the day so every screen offers the same ones.
 */
export function numberOptions(
	answer: number,
	optDist: number,
	count: number = OPTIONS_PER_QUESTION
): number[] {
	const index = Math.round(optDist * (count - 1));
	const start = answer - index > 0 ? answer - index : 0;
	return Array.from({ length: count }, (_, i) => start + i);
}

/** A new place for the answer among a box's choices (0.00 to 0.99), for a day that has none. */
export const newOptDist = (random: () => number = Math.random) => Math.floor(random() * 100) / 100;

/**
 * Whether a choice can't be tapped: once the box is right, every other choice; before that, the
 * wrong ones already tried. The right answer can always be tapped.
 */
export function guessDisabled<T>(
	option: T,
	answer: T,
	selected: T | undefined,
	guesses: readonly T[]
): boolean {
	if (answer === option) return false;
	if (answer === selected) return option !== answer;
	return guesses.includes(option);
}

/** How a box (or a choice) looks: not tried, right (green) or wrong (red). */
export type GuessLook = 'none' | 'right' | 'wrong';

/** The box: what was picked last (`selected`), right or wrong. */
export const boxLook = <T>(selected: T | undefined, answer: T): GuessLook =>
	selected === undefined ? 'none' : selected === answer ? 'right' : 'wrong';

/** A choice in the popover: right or wrong once it was tried, else plain. */
export const optionLook = <T>(option: T, answer: T, guesses: readonly T[]): GuessLook =>
	guesses.includes(option) ? (option === answer ? 'right' : 'wrong') : 'none';

const BASE_ANSWER_CLASS = `btn text-size-8 font-black border-3 md:border-6 rounded-2xl aspect-square`;
const ANSWER_CLASS: Record<GuessLook, string> = {
	none: `preset-filled-surface-300-700 ${BASE_ANSWER_CLASS}`,
	right: `preset-filled-success-300-700 ${BASE_ANSWER_CLASS}`,
	wrong: `preset-filled-error-300-700 ${BASE_ANSWER_CLASS}`
};

/** The classes of a box (or a choice in its popover) that looks `look`. */
export const answerClass = (look: GuessLook) => ANSWER_CLASS[look];

/**
 * A box of pictures: as many columns as pictures, up to 5, and as wide as they need (a fifth of
 * the cell each).
 */
export function peopleGridClass(count: number): string {
	const cols: string = 1 <= count && count <= 5 ? count.toString() : '5';
	const gridColClasses = {
		1: 'grid-cols-1 w-1/5',
		2: 'grid-cols-2 w-2/5',
		3: 'grid-cols-3 w-3/5',
		4: 'grid-cols-4 w-4/5',
		5: 'grid-cols-5 w-full'
	};
	const colClass =
		gridColClasses[cols as unknown as keyof typeof gridColClasses] || gridColClasses[4];
	return `grid ${colClass}`;
}

/** The most pictures across a box of pictures has as How Many People? draws it (peopleGridClass). */
export const GROUP_COLUMNS = 5;

/**
 * The columns of a box of pictures that has to stay inside its cell (the follow-up's groups,
 * where most of a big class can say Yes): as peopleGridClass draws it (up to five across, each a
 * fifth of `width`) while its rows fit `height`, and more across, with smaller pictures, once they
 * don't. `width`: the pictures' width (px); `height`: the cell's (px; a px over still fits, as the
 * sizes are measured in whole px). 0 x 0 (not laid out yet): as peopleGridClass.
 *
 * (On the stage, four rows of five exactly fill the cell, as on How Many People?: 16 to 20
 * pictures look the same there; from 21, more go across.)
 */
export function fittedColumns(count: number, width: number, height: number): number {
	const least = Math.min(Math.max(count, 1), GROUP_COLUMNS);
	if (!(width > 0) || !(height > 0)) return least;
	for (let columns = least; columns < count; columns++) {
		const size = width / Math.max(columns, GROUP_COLUMNS);
		if (Math.ceil(count / columns) * size <= height + 1) return columns;
	}
	return Math.max(least, count);
}

/** What one press of ← or → does on a counting screen. */
export type KeyStep =
	| { kind: 'page' }
	/** show the right answer in box `box` (only on this screen: nothing is saved) */
	| { kind: 'fill'; box: number }
	/** stop showing box `box`'s answer (only on this screen) */
	| { kind: 'clear'; box: number };

/**
 * The teacher's keys on a counting screen: → fills in the right answers first to last, then goes
 * on; ← takes the shown answers away last to first (right or wrong, so a wrong one can't block
 * the way back), then goes back. `selected`: what each box shows; `answers`: their right answers.
 */
export function keyStep<T>(
	key: 'ArrowLeft' | 'ArrowRight',
	selected: readonly (T | undefined)[],
	answers: readonly T[]
): KeyStep {
	if (key === 'ArrowLeft') {
		for (let box = selected.length - 1; box >= 0; box--)
			if (selected[box] !== undefined) return { kind: 'clear', box };
		return { kind: 'page' };
	}
	for (let box = 0; box < answers.length; box++)
		if (selected[box] !== answers[box]) return { kind: 'fill', box };
	return { kind: 'page' };
}
