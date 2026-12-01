// The server check (pocketbase/pb_hooks/answers_check.js), run in Node: what pb_hooks/answers.pb.js
// refuses. The same cases run against a real PocketBase in the core builder's server-check suite.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ClientResponseError } from 'pocketbase';
import { describe, expect, it } from 'vitest';
import { isNoQuestion } from './answers.ts';
import { FEELING_IDS } from './feelings.ts';

interface Answer {
	date: string;
	question: string;
	person: string;
	guest: string;
	value: unknown;
}
const check = createRequire(import.meta.url)(
	fileURLToPath(new URL('../../../../pocketbase/pb_hooks/answers_check.js', import.meta.url))
) as {
	answerProblem: (
		answer: Answer,
		original: Answer | null,
		guestDate: (id: string) => string | null,
		questionExists?: (id: string) => boolean
	) => string;
	recordProblem: (
		app: {
			findRecordById: (collection: string, id: string) => { getString: (f: string) => string };
		},
		record: { getString: (field: string) => string },
		original: { getString: (field: string) => string } | null
	) => string;
};

const checkIns: Record<string, string> = { today: '2026-11-30', yesterday: '2026-11-29' };
const guestDate = (id: string) => checkIns[id] ?? null;
const answer = (fields: Partial<Answer>): Answer => ({
	date: '2026-11-30',
	question: 'feelings',
	person: 'ann',
	guest: '',
	value: { choices: ['happy'] },
	...fields
});
/** The questions (of the Question of the Day) that exist. */
const questions = new Set(['abcdefghij12345']);
const questionExists = (id: string) => questions.has(id);
const problem = (fields: Partial<Answer>, original: Partial<Answer> | null = null) =>
	check.answerProblem(answer(fields), original && answer(original), guestDate, questionExists);

describe('the server check on answers', () => {
	it('lets a good answer through, and null (no answer)', () => {
		expect(problem({})).toBe('');
		expect(problem({ value: null })).toBe('');
		expect(problem({ value: { choices: [...FEELING_IDS] } })).toBe('');
	});

	it('refuses ten ids, a repeat, an unknown feeling and an empty list', () => {
		expect(problem({ value: { choices: [...FEELING_IDS, 'happy'] } })).toMatch(/more than 9/);
		expect(problem({ value: { choices: ['happy', 'sad', 'happy'] } })).toMatch(/twice/);
		expect(problem({ value: { choices: ['grumpy'] } })).toMatch(/isn't one of the feelings/);
		expect(problem({ value: { choices: [] } })).toMatch(/at least one/);
	});

	it('refuses values of the wrong shape', () => {
		for (const value of [
			['happy'],
			'happy',
			3,
			true,
			{},
			{ choices: 'happy' },
			{ choices: ['a b'] }
		])
			expect(problem({ value }), JSON.stringify(value)).not.toBe('');
		expect(problem({ value: { choices: ['happy'], extra: 1 } })).toMatch(/unknown key/);
	});

	it('takes any well-formed ids for another question, and colours only for ids picked', () => {
		expect(
			problem({ question: 'outfit.head', value: { choices: ['cap'], colors: { cap: 'red' } } })
		).toBe('');
		expect(
			problem({ question: 'outfit.head', value: { choices: ['cap'], colors: { hat: 'red' } } })
		).toMatch(/isn't picked/);
		expect(problem({ question: 'outfit.head', value: { choices: ['cap'], colors: [] } })).toMatch(
			/must be an object/
		);
	});

	it('treats ids named like what every object has (constructor, __proto__) as plain ids', () => {
		for (const id of ['constructor', 'toString', 'hasOwnProperty', 'valueOf', '__proto__']) {
			expect(problem({ question: 'quiz', value: { choices: [id] } }), id).toBe('');
			expect(problem({ question: 'quiz', value: { choices: [id, id] } }), id).toMatch(/twice/);
			expect(problem({ value: { choices: [id] } }), id).toMatch(/isn't one of the feelings/);
			expect(
				problem({ question: 'outfit.head', value: { choices: ['cap'], colors: { [id]: 'red' } } }),
				id
			).toMatch(/isn't picked/);
		}
		// as JSON.parse gives it: a "__proto__" key of its own
		const colors = JSON.parse('{"__proto__":"red"}');
		expect(problem({ question: 'outfit.head', value: { choices: ['cap'], colors } })).toMatch(
			/isn't picked/
		);
	});

	it('wants exactly one of person and guest', () => {
		expect(problem({ person: '', guest: '' })).toMatch(/needs a person or a guest/);
		expect(problem({ person: 'ann', guest: 'today' })).toMatch(/never both/);
		expect(problem({ person: '', guest: 'today' })).toBe('');
	});

	it("wants a guest's answer on the date of their check-in, which must exist", () => {
		expect(problem({ person: '', guest: 'yesterday' })).toMatch(/date of their check-in/);
		expect(problem({ person: '', guest: 'yesterday', date: '2026-11-29' })).toBe('');
		expect(problem({ person: '', guest: 'nosuch' })).toMatch(/no guest check-in/);
	});

	it("never lets an update change an answer's date, question, person or guest", () => {
		const original = answer({});
		expect(problem({ value: null }, original)).toBe('');
		expect(problem({ date: '2026-11-29' }, original)).toMatch(/date can't change/);
		expect(problem({ question: 'calendar.month' }, original)).toMatch(/question can't change/);
		expect(problem({ person: 'bo' }, original)).toMatch(/person can't change/);
		expect(problem({ person: '', guest: 'today' }, original)).toMatch(/can't change/);
	});

	it('takes a Question of the Day answer: null, or exactly one of yes and no', () => {
		const qotd = 'qotd:abcdefghij12345';
		expect(problem({ question: qotd, value: { choices: ['yes'] } })).toBe('');
		expect(problem({ question: qotd, value: { choices: ['no'] } })).toBe('');
		expect(problem({ question: qotd, value: null })).toBe('');
		expect(problem({ question: qotd, value: { choices: ['maybe'] } })).toMatch(/isn't yes or no/);
		expect(problem({ question: qotd, value: { choices: ['happy'] } })).toMatch(/isn't yes or no/);
		expect(problem({ question: qotd, value: { choices: ['yes', 'no'] } })).toMatch(
			/exactly one of yes and no/
		);
		expect(problem({ question: qotd, value: { choices: [] } })).toMatch(/at least one/);
		expect(
			problem({ question: qotd, value: { choices: ['yes'], colors: { yes: 'red' } } })
		).toMatch(/no colours/);
		// a guest answers as their check-in, like for Feelings
		expect(
			problem({ question: qotd, person: '', guest: 'today', value: { choices: ['no'] } })
		).toBe('');
	});

	it('wants a Question of the Day key to name a question that exists', () => {
		const gone = 'qotd:zzzzzzzzzz00000';
		expect(problem({ question: gone, value: { choices: ['yes'] } })).toMatch(
			/no question zzzzzzzzzz00000/
		);
		// the pads know this refusal (a deleted question: "Look at the board!"), in PocketBase's
		// words for the hook's error (answers.pb.js: `answer pads: ${problem}`), and no other one
		const refused = (why: string) =>
			new ClientResponseError({
				status: 400,
				response: { status: 400, message: `Answer pads: ${why}.`, data: {} }
			});
		expect(isNoQuestion(refused(problem({ question: gone, value: null })))).toBe(true);
		expect(
			isNoQuestion(refused(problem({ question: 'feelings', value: { choices: ['grumpy'] } })))
		).toBe(false);
		expect(
			isNoQuestion(refused(problem({ question: gone, person: '', guest: 'nobody', value: null })))
		).toBe(false);
		expect(problem({ question: gone, value: null })).toMatch(/no question/);
		// without a way to look questions up (no questions collection), none can be saved
		expect(
			check.answerProblem(
				answer({ question: 'qotd:abcdefghij12345', value: { choices: ['yes'] } }),
				null,
				guestDate
			)
		).toMatch(/no question/);
		// the key's question can't change on an update either
		expect(
			problem(
				{ question: 'qotd:abcdefghij12345', value: { choices: ['no'] } },
				{ question: 'feelings' }
			)
		).toMatch(/question can't change/);
		// other keys are not looked up
		expect(problem({ question: 'quiz', value: { choices: ['yes', 'no'] } })).toBe('');
	});

	it("reads a PocketBase record's fields (value as JSON text)", () => {
		const record = (fields: Record<string, string>) => ({
			getString: (field: string) => fields[field] ?? ''
		});
		const app = {
			findRecordById: (collection: string, id: string) => {
				if (collection === 'questions') {
					if (!questions.has(id)) throw new Error('not found');
					return record({ text: 'Do you like snow?' });
				}
				if (!checkIns[id]) throw new Error('not found');
				return record({ date: checkIns[id] });
			}
		};
		const base = { date: '2026-11-30', question: 'feelings', person: 'ann', guest: '' };
		expect(check.recordProblem(app, record({ ...base, value: '{"choices":["sad"]}' }), null)).toBe(
			''
		);
		expect(check.recordProblem(app, record({ ...base, value: 'null' }), null)).toBe('');
		expect(check.recordProblem(app, record({ ...base, value: '' }), null)).toBe('');
		expect(check.recordProblem(app, record({ ...base, value: '{oops' }), null)).toMatch(/not JSON/);
		const qotd = { ...base, question: 'qotd:abcdefghij12345' };
		expect(check.recordProblem(app, record({ ...qotd, value: '{"choices":["yes"]}' }), null)).toBe(
			''
		);
		expect(
			check.recordProblem(
				app,
				record({ ...qotd, question: 'qotd:zzzzzzzzzz00000', value: 'null' }),
				null
			)
		).toMatch(/no question/);
		const guest = { ...base, person: '', guest: 'nosuch', value: 'null' };
		expect(check.recordProblem(app, record(guest), null)).toMatch(/no guest check-in/);
		expect(
			check.recordProblem(
				app,
				record({ ...base, value: 'null' }),
				record({ ...base, person: 'bo' })
			)
		).toMatch(/person can't change/);
	});
});
