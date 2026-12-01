import { describe, expect, it } from 'vitest';
import {
	answerClass,
	boxLook,
	fittedColumns,
	guessDisabled,
	keyStep,
	newOptDist,
	numberOptions,
	optionLook,
	peopleGridClass
} from './math.ts';

describe('numberOptions', () => {
	it('offers four numbers in a row with the answer where optDist puts it', () => {
		expect(numberOptions(10, 0)).toEqual([10, 11, 12, 13]);
		expect(numberOptions(10, 0.34)).toEqual([9, 10, 11, 12]);
		expect(numberOptions(10, 0.5)).toEqual([8, 9, 10, 11]);
		expect(numberOptions(10, 0.99)).toEqual([7, 8, 9, 10]);
	});

	it('never goes below 0 (the answer then sits further along)', () => {
		expect(numberOptions(1, 0.99)).toEqual([0, 1, 2, 3]);
		expect(numberOptions(0, 0.5)).toEqual([0, 1, 2, 3]);
		expect(numberOptions(2, 0.99)).toEqual([0, 1, 2, 3]);
	});
});

describe('newOptDist', () => {
	it('is 0.00 to 0.99 in hundredths', () => {
		expect(newOptDist(() => 0)).toBe(0);
		expect(newOptDist(() => 0.456)).toBe(0.45);
		expect(newOptDist(() => 0.9999)).toBe(0.99);
	});
});

describe('guessDisabled', () => {
	it('before the box is right: only the wrong guesses already tried', () => {
		expect(guessDisabled(4, 5, 4, [4])).toBe(true);
		expect(guessDisabled(6, 5, 4, [4])).toBe(false);
		expect(guessDisabled(5, 5, 4, [4])).toBe(false);
	});
	it('once right: every other choice; the answer itself never', () => {
		expect(guessDisabled(4, 5, 5, [5])).toBe(true);
		expect(guessDisabled(6, 5, 5, [5, 4])).toBe(true);
		expect(guessDisabled(5, 5, 5, [5])).toBe(false);
	});
	it('works on the signs too', () => {
		expect(guessDisabled('<', '>', '<', ['<'])).toBe(true);
		expect(guessDisabled('=', '>', '<', ['<'])).toBe(false);
		expect(guessDisabled('=', '>', '>', ['>', '<'])).toBe(true);
	});
});

describe('how a box and its choices look', () => {
	it('a box: plain before a guess, then right or wrong', () => {
		expect(boxLook(undefined, 3)).toBe('none');
		expect(boxLook(3, 3)).toBe('right');
		expect(boxLook(4, 3)).toBe('wrong');
		expect(boxLook('=', '=')).toBe('right');
	});
	it('a choice: plain until tried', () => {
		expect(optionLook(4, 3, [])).toBe('none');
		expect(optionLook(4, 3, [4])).toBe('wrong');
		expect(optionLook(3, 3, [3, 4])).toBe('right');
	});
	it("the classes are the math screens' (surface, success, error)", () => {
		expect(answerClass('none')).toBe(
			'preset-filled-surface-300-700 btn text-size-8 font-black border-3 md:border-6 rounded-2xl aspect-square'
		);
		expect(answerClass('right')).toMatch(/^preset-filled-success-300-700 btn /);
		expect(answerClass('wrong')).toMatch(/^preset-filled-error-300-700 btn /);
	});
});

describe('peopleGridClass', () => {
	it('one column per picture up to five, a fifth of the cell each', () => {
		expect(peopleGridClass(0)).toBe('grid grid-cols-5 w-full');
		expect(peopleGridClass(1)).toBe('grid grid-cols-1 w-1/5');
		expect(peopleGridClass(3)).toBe('grid grid-cols-3 w-3/5');
		expect(peopleGridClass(5)).toBe('grid grid-cols-5 w-full');
		expect(peopleGridClass(23)).toBe('grid grid-cols-5 w-full');
	});
});

describe('keyStep (the teacher keys)', () => {
	const answers = [3, 4, 7];
	it('→ fills in the right answers first to last, then pages', () => {
		expect(keyStep('ArrowRight', [undefined, undefined, undefined], answers)).toEqual({
			kind: 'fill',
			box: 0
		});
		expect(keyStep('ArrowRight', [3, 5, undefined], answers)).toEqual({ kind: 'fill', box: 1 });
		expect(keyStep('ArrowRight', [3, 4, 6], answers)).toEqual({ kind: 'fill', box: 2 });
		expect(keyStep('ArrowRight', [3, 4, 7], answers)).toEqual({ kind: 'page' });
	});
	it('← clears the shown answers last to first, right or wrong, then pages', () => {
		expect(keyStep('ArrowLeft', [3, 5, 7], answers)).toEqual({ kind: 'clear', box: 2 });
		expect(keyStep('ArrowLeft', [3, 5, undefined], answers)).toEqual({ kind: 'clear', box: 1 });
		expect(keyStep('ArrowLeft', [3, undefined, undefined], answers)).toEqual({
			kind: 'clear',
			box: 0
		});
		expect(keyStep('ArrowLeft', [undefined, undefined, undefined], answers)).toEqual({
			kind: 'page'
		});
	});
});

describe('fittedColumns (a box of pictures that stays inside its cell)', () => {
	// the follow-up's group on the TV (a 1645 x 987 stage): a third of the width less 5% on each
	// side for the pictures (98.7 px a fifth), 40% of the height for the cell
	const W = 493.5;
	const H = 394.8;
	it('as How Many People? draws it while the rows fit: up to five across', () => {
		for (const count of [0, 1, 3, 5]) expect(fittedColumns(count, W, H)).toBe(Math.max(1, count));
		// four rows of five exactly fill the cell, as on How Many People?
		for (const count of [6, 12, 15, 16, 20]) expect(fittedColumns(count, W, H)).toBe(5);
		// not laid out yet
		expect(fittedColumns(23, 0, 0)).toBe(5);
		expect(fittedColumns(2, 0, 0)).toBe(2);
	});

	it('more across (smaller pictures) once five across would need more rows than fit', () => {
		// 21: five rows of 98.7 px don't fit; six across, four rows of 82 px do
		expect(fittedColumns(21, W, H)).toBe(6);
		expect(fittedColumns(22, W, H)).toBe(6);
		expect(fittedColumns(25, W, H)).toBe(7);
		for (let count = 1; count <= 40; count++) {
			for (const [width, height] of [
				[W, H],
				// a 1366x768 laptop's stage, a wider and a taller cell
				[341.5, 273.2],
				[420, 250],
				[300, 400]
			]) {
				const columns = fittedColumns(count, width, height);
				const size = width / Math.max(columns, 5);
				expect(Math.ceil(count / columns) * size).toBeLessThanOrEqual(height + 1);
				// never more across than needed: one fewer doesn't fit (or is How Many People?'s)
				if (columns > Math.min(count, 5)) {
					const fewer = columns - 1;
					expect(Math.ceil(count / fewer) * (width / Math.max(fewer, 5))).toBeGreaterThan(
						height + 1
					);
				}
			}
		}
	});
});
