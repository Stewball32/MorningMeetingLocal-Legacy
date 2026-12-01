import { describe, expect, it } from 'vitest';
import { changeLine, followUpSolved, questionTextSize, randomFor } from './questionSlide.ts';

const TODAY = '2026-11-30';
const q = (id: string, random = true, last_asked = '') => ({ id, random, last_asked });

describe('randomFor (Random question, Random again)', () => {
	const questions = [
		q('aaaaaaaaaaaaaaa', true, '2026-11-02'),
		q('bbbbbbbbbbbbbbb', true, ''),
		q('ccccccccccccccc', false, ''),
		q('ddddddddddddddd', true, '2026-10-01')
	];

	it('picks a question in random picks, never asked first', () => {
		expect(randomFor(questions, {}, TODAY)).toEqual({ kind: 'pick', id: 'bbbbbbbbbbbbbbb' });
	});

	it('Random again never gives back the one on the slide, nor one picked earlier today', () => {
		const day = { id: 'bbbbbbbbbbbbbbb', asked: ['bbbbbbbbbbbbbbb'] };
		expect(randomFor(questions, day, TODAY)).toEqual({ kind: 'pick', id: 'ddddddddddddddd' });
		const later = { id: 'ddddddddddddddd', asked: ['bbbbbbbbbbbbbbb', 'ddddddddddddddd'] };
		expect(randomFor(questions, later, TODAY)).toEqual({ kind: 'pick', id: 'aaaaaaaaaaaaaaa' });
	});

	it('"same" when the only question in random picks is on the slide', () => {
		const one = [q('aaaaaaaaaaaaaaa'), q('ccccccccccccccc', false)];
		expect(randomFor(one, { id: 'aaaaaaaaaaaaaaa' }, TODAY)).toEqual({ kind: 'same' });
	});

	it('when every one was asked today, it may pick one asked earlier today (not the current)', () => {
		const day = {
			id: 'aaaaaaaaaaaaaaa',
			asked: ['bbbbbbbbbbbbbbb', 'ddddddddddddddd', 'aaaaaaaaaaaaaaa']
		};
		const result = randomFor(questions, day, TODAY, () => 0);
		expect(result.kind).toBe('pick');
		expect(result).not.toEqual({ kind: 'pick', id: 'aaaaaaaaaaaaaaa' });
	});

	it('"none" with no question in random picks, or no questions', () => {
		expect(randomFor([q('ccccccccccccccc', false)], {}, TODAY)).toEqual({ kind: 'none' });
		expect(randomFor([], {}, TODAY)).toEqual({ kind: 'none' });
	});

	it('breaks ties with rand', () => {
		const tied = [q('aaaaaaaaaaaaaaa'), q('bbbbbbbbbbbbbbb')];
		expect(randomFor(tied, {}, TODAY, () => 0)).toEqual({ kind: 'pick', id: 'aaaaaaaaaaaaaaa' });
		expect(randomFor(tied, {}, TODAY, () => 0.99)).toEqual({
			kind: 'pick',
			id: 'bbbbbbbbbbbbbbb'
		});
	});
});

describe('changeLine (the confirm before changing a question with answers)', () => {
	it('names the first, then counts the others', () => {
		expect(changeLine([])).toBe('');
		expect(changeLine(['Bluey'])).toBe('Bluey answered this one. Change it?');
		expect(changeLine(['Bluey', 'Arthur'])).toBe('Bluey and Arthur answered this one. Change it?');
		expect(changeLine(['Bluey', 'Arthur', 'Ann', 'Bo', 'Cy', 'Ms. Kay'])).toBe(
			'Bluey and 5 others answered this one. Change it?'
		);
	});
});

describe('questionTextSize', () => {
	it('a short question is big; a longer one smaller, down to three lines for 200 characters', () => {
		expect(questionTextSize('Do you like snow?')).toBe('text-size-6');
		expect(questionTextSize('Have you ever seen a rainbow?')).toBe('text-size-5');
		expect(questionTextSize('Did you eat something green for your breakfast today?')).toBe(
			'text-size-4'
		);
		expect(questionTextSize('x'.repeat(120))).toBe('text-size-3');
		expect(questionTextSize('x'.repeat(200))).toBe('text-size-2');
		// (spaces around it don't count)
		expect(questionTextSize(`   ${'x'.repeat(26)}   `)).toBe('text-size-6');
	});
});

describe('followUpSolved', () => {
	const right = { yes: 5, no: 3, sign: '>' as const };
	it('only when all three boxes are right', () => {
		expect(followUpSolved({ yes: 5, no: 3, sign: '>' }, right)).toBe(true);
		expect(followUpSolved({ yes: 5, no: 3, sign: undefined }, right)).toBe(false);
		expect(followUpSolved({ yes: 5, no: 4, sign: '>' }, right)).toBe(false);
		expect(followUpSolved({ yes: undefined, no: 3, sign: '>' }, right)).toBe(false);
	});
	it('0 and 0 is "the same"', () => {
		expect(followUpSolved({ yes: 0, no: 0, sign: '=' }, { yes: 0, no: 0, sign: '=' })).toBe(true);
	});
});
