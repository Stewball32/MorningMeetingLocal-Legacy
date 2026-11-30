import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	FEELING_IDS,
	FEELINGS,
	FEELINGS_KEY,
	FEELINGS_QUESTION,
	LOTS_OF_FEELINGS_FROM,
	LOTS_OF_FEELINGS_LABEL,
	LOTS_OF_FEELINGS_PICTURE
} from './feelings.ts';
import { CHOICE_ID, LOTS_POCKET, MAX_PICKS, validQuestion } from './protocol.ts';

const STATIC = fileURLToPath(new URL('../../../static', import.meta.url));
const CHECK = fileURLToPath(
	new URL('../../../../pocketbase/pb_hooks/answers_check.js', import.meta.url)
);
const serverCheck = createRequire(import.meta.url)(CHECK) as {
	FEELING_IDS: string[];
	MAX_PICKS: number;
	CHOICE_ID: RegExp;
};

describe('the nine feelings', () => {
	it('are the nine of the design, in its order, by zone', () => {
		expect(FEELINGS.map((f) => [f.id, f.label, f.color])).toEqual([
			['happy', 'Happy', 'green'],
			['calm', 'Calm', 'green'],
			['excited', 'Excited', 'yellow'],
			['silly', 'Silly', 'yellow'],
			['scared', 'Scared', 'yellow'],
			['tired', 'Tired', 'blue'],
			['sick', 'Sick', 'blue'],
			['sad', 'Sad', 'blue'],
			['mad', 'Mad', 'red']
		]);
		expect(FEELING_IDS).toEqual(FEELINGS.map((f) => f.id));
	});

	it('each have their picture under static/feelings/, and an id an answer can hold', () => {
		for (const feeling of FEELINGS) {
			expect(feeling.picture).toBe(`/feelings/${feeling.id}.svg`);
			expect(feeling.id).toMatch(CHOICE_ID);
			expect(feeling.id).not.toBe(LOTS_POCKET);
		}
		expect(LOTS_OF_FEELINGS_PICTURE).toBe('/feelings/lots.svg');
		// the pictures themselves are drawn by the faces stream: once they are in, every id has one
		if (existsSync(`${STATIC}/feelings`))
			for (const picture of [...FEELINGS.map((f) => f.picture), LOTS_OF_FEELINGS_PICTURE])
				expect(existsSync(`${STATIC}${picture}`), picture).toBe(true);
	});

	it('are the same nine ids the server check allows', () => {
		expect(serverCheck.FEELING_IDS).toEqual([...FEELING_IDS]);
		expect(serverCheck.MAX_PICKS).toBe(MAX_PICKS);
		expect(MAX_PICKS).toBe(FEELINGS.length);
		expect(serverCheck.CHOICE_ID.source).toBe(CHOICE_ID.source);
	});
});

describe('the Feelings question', () => {
	it('asks for any number of the nine, with "A lot of Feelings!" from 4', () => {
		expect(FEELINGS_QUESTION).toMatchObject({
			v: 1,
			key: FEELINGS_KEY,
			prompt: 'How do you feel today?',
			promptFor: 'How does {name} feel today?',
			kind: 'many',
			layout: 'faces',
			who: 'present',
			lots: { from: LOTS_OF_FEELINGS_FROM, label: LOTS_OF_FEELINGS_LABEL }
		});
		expect(FEELINGS_KEY).toBe('feelings');
		expect(LOTS_OF_FEELINGS_LABEL).toBe('A lot of Feelings!');
		expect(FEELINGS_QUESTION.choices).toBe(FEELINGS);
	});

	it('never mentions a number to the children or the adults', () => {
		const words = [FEELINGS_QUESTION.prompt, FEELINGS_QUESTION.promptFor, FEELINGS_QUESTION.hint];
		for (const text of words) expect(text).not.toMatch(/\d|one|two|three/i);
	});

	it('is valid once published', () => {
		const published = { ...FEELINGS_QUESTION, round: 0, screen: 'abcdefghijkl', at: '' };
		expect(validQuestion(JSON.parse(JSON.stringify(published)))).toBe(true);
	});
});
