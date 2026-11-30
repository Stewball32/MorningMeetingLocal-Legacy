import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	isQotdKey,
	NO,
	qotdKey,
	qotdQuestion,
	questionIdOfKey,
	YES,
	YES_NO_CHOICES,
	YES_NO_IDS,
	yesNoOf
} from './qotd.ts';
import {
	askFor,
	checkQuestion,
	CHOICE_ID,
	QUESTION_KEY,
	QUESTION_KEY_MAX,
	tally,
	togglePick,
	validQuestion,
	type Answerer,
	type AnswererKey,
	type AnswerValue,
	type PadQuestion
} from './protocol.ts';
import type { Person } from '#lib/pb/types.ts';

const ID = 'abcdefghij12345';
const serverCheck = createRequire(import.meta.url)(
	fileURLToPath(new URL('../../../../pocketbase/pb_hooks/answers_check.js', import.meta.url))
) as { YES_NO_IDS: string[]; QOTD_KEY: RegExp; qotdQuestionId: (key: string) => string };
const MIGRATION = readFileSync(
	fileURLToPath(
		new URL('../../../../pocketbase/pb_migrations/1795344913_questions.js', import.meta.url)
	),
	'utf8'
);

/** As padQuestion publishes it. */
const published = (picture?: string): PadQuestion => ({
	...qotdQuestion({ id: ID, text: ' Do you like snow? ' }, picture),
	round: 0,
	screen: 'tv',
	at: '2026-11-30T09:00:00Z'
});

describe('the keys', () => {
	it("are 'qotd:<question id>'", () => {
		expect(qotdKey(ID)).toBe(`qotd:${ID}`);
		expect(questionIdOfKey(`qotd:${ID}`)).toBe(ID);
		expect(isQotdKey(`qotd:${ID}`)).toBe(true);
		for (const key of ['feelings', 'qotd:short', `qotd:${ID}x`, `QOTD:${ID}`, '', null, undefined])
			expect(isQotdKey(key), String(key)).toBe(false);
	});

	it('are question keys the pads take, within the limit', () => {
		expect(QUESTION_KEY.test(qotdKey(ID))).toBe(true);
		expect(qotdKey(ID).length).toBeLessThanOrEqual(QUESTION_KEY_MAX);
		// the old names still work, and nothing else with a colon does
		expect(QUESTION_KEY.test('feelings')).toBe(true);
		expect(QUESTION_KEY.test('outfit.head')).toBe(true);
		expect(QUESTION_KEY.test('quiz:abcdefghij12345')).toBe(false);
		expect(QUESTION_KEY.test('qotd:ABCDEFGHIJ12345')).toBe(false);
	});

	it('are the same rule as the server check and the migration', () => {
		expect(serverCheck.QOTD_KEY.source).toBe('^qotd:([a-z0-9]{15})$');
		expect(serverCheck.qotdQuestionId(qotdKey(ID))).toBe(ID);
		expect(serverCheck.qotdQuestionId('feelings')).toBe('');
		// answers.question's pattern after the questions migration is QUESTION_KEY
		const pattern = /const NEW_PATTERN = '([^']+)';/.exec(MIGRATION)?.[1].replace(/\\\\/g, '\\');
		expect(pattern).toBe(QUESTION_KEY.source);
	});
});

describe('Yes and No', () => {
	it('are two choices with ids that never change, the same as the server check', () => {
		expect(YES_NO_IDS).toEqual([YES, NO]);
		expect(YES_NO_IDS).toEqual(['yes', 'no']);
		expect(serverCheck.YES_NO_IDS).toEqual([...YES_NO_IDS]);
		expect(YES_NO_CHOICES.map((c) => [c.id, c.label, c.color])).toEqual([
			['yes', 'Yes', 'green'],
			['no', 'No', 'red']
		]);
		for (const choice of YES_NO_CHOICES) expect(CHOICE_ID.test(choice.id)).toBe(true);
	});

	it('read an answer as yes, no or none', () => {
		expect(yesNoOf({ choices: ['yes'] })).toBe('yes');
		expect(yesNoOf({ choices: ['no'] })).toBe('no');
		expect(yesNoOf({ choices: ['maybe'] })).toBeNull();
		expect(yesNoOf(null)).toBeNull();
		expect(yesNoOf(undefined)).toBeNull();
	});
});

describe('the question the slide publishes', () => {
	it('is a valid pad question: one pick, Yes or No, everyone invited', () => {
		const q = published();
		expect(validQuestion(q)).toBe(true);
		expect(JSON.parse(JSON.stringify(q))).toEqual(q);
		expect(q).toMatchObject({
			v: 1,
			key: `qotd:${ID}`,
			prompt: 'Do you like snow?',
			kind: 'one',
			layout: 'yesno',
			who: 'present'
		});
		expect(q.choices).toEqual(YES_NO_CHOICES);
		expect(askFor(q, 'Arthur')).toBe('Arthur: Do you like snow?');
		expect('picture' in q).toBe(false);
	});

	it('carries the picture when there is one (a string, or the pads refuse it)', () => {
		const url = 'http://pb/api/files/pbc_1795344913/q/snow.png?thumb=100x100';
		expect(published(url).picture).toBe(url);
		expect(validQuestion(published(url))).toBe(true);
		expect(checkQuestion({ ...published(), picture: 3 })).toMatchObject({
			ok: false,
			problem: 'bad picture'
		});
	});

	it('switches with a second tap, and takes the pick off with a tap on it', () => {
		const q = published();
		let value: AnswerValue | null = togglePick(null, YES, q);
		expect(value).toEqual({ choices: ['yes'] });
		value = togglePick(value, NO, q);
		expect(value).toEqual({ choices: ['no'] });
		expect(togglePick(value, NO, q)).toBeNull();
		expect(togglePick(null, 'maybe', q)).toBeNull();
	});

	it('counts Yes and No with tally, only the invited', () => {
		const q = published();
		const person = (id: string) => ({ person: { id } as Person }) as Answerer;
		const invited = [person('a'), person('b'), person('c')];
		const answers = new Map<AnswererKey, AnswerValue>([
			['p:a', { choices: ['yes'] }],
			['p:b', { choices: ['no'] }],
			['p:c', { choices: ['yes'] }],
			['p:gone', { choices: ['no'] }]
		]);
		const pockets = tally(answers, invited, q);
		expect(pockets.get(YES)?.length).toBe(2);
		expect(pockets.get(NO)?.length).toBe(1);
		expect([...pockets.keys()]).toEqual(['yes', 'no']);
	});
});
