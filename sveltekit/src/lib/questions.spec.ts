import { describe, expect, it } from 'vitest';
import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
import {
	COMPARE_SIGNS,
	compareSign,
	daysSinceAsked,
	followUpLine,
	lastAskedText,
	lastAskedWanted,
	MAX_QUESTION_TEXT,
	pickQuestion,
	pickRandom,
	questionDayOf,
	questionMedia,
	questionTextProblem,
	questionVideo,
	RANDOM_FILTERS,
	RANDOM_GAP_DAYS,
	searchQuestions
} from './questions.ts';

const TODAY = '2026-11-30';

let next = 0;
const question = (fields: Partial<QuestionRecord> = {}): QuestionRecord =>
	({
		id: `q${String(++next).padStart(14, '0')}`,
		collectionId: 'pbc_1795344913',
		collectionName: 'questions',
		text: 'Do you like snow?',
		random: true,
		media: 'none',
		image: '',
		video: '',
		last_asked: '',
		...fields
	}) as QuestionRecord;

/** Math.random's stand-in: always this number. */
const always = (value: number) => () => value;

describe('daysSinceAsked and lastAskedText', () => {
	it('counts days, never asked as Infinity, a day after today as today', () => {
		expect(daysSinceAsked('2026-11-30', TODAY)).toBe(0);
		expect(daysSinceAsked('2026-11-29', TODAY)).toBe(1);
		expect(daysSinceAsked('2025-11-30', TODAY)).toBe(365);
		expect(daysSinceAsked('2026-03-01', '2026-03-01')).toBe(0);
		expect(daysSinceAsked('2024-02-28', '2024-03-01')).toBe(2); // a leap year
		expect(daysSinceAsked('', TODAY)).toBe(Infinity);
		expect(daysSinceAsked('2026-02-30', TODAY)).toBe(Infinity); // not a day
		expect(daysSinceAsked('soon', TODAY)).toBe(Infinity);
		expect(daysSinceAsked('2026-12-25', TODAY)).toBe(0); // a clock that was wrong
	});

	it('says when it was last asked', () => {
		expect(lastAskedText('', TODAY)).toBe('Never asked');
		expect(lastAskedText('2026-11-30', TODAY)).toBe('Asked today');
		expect(lastAskedText('2026-11-29', TODAY)).toBe('Asked yesterday');
		expect(lastAskedText('2026-11-03', TODAY)).toBe('Asked Nov 3');
		expect(lastAskedText('2025-12-24', TODAY)).toBe('Asked Dec 24, 2025');
	});
});

describe('pickRandom', () => {
	it('picks only questions in random picks, and none when there are none', () => {
		const seasonal = question({ random: false });
		expect(pickRandom([seasonal], TODAY)).toBeNull();
		expect(pickRandom([], TODAY)).toBeNull();
		const plain = question();
		expect(pickRandom([seasonal, plain], TODAY, always(0))).toBe(plain);
		expect(pickRandom([seasonal, plain], TODAY, always(0.999))).toBe(plain);
	});

	it('picks those never asked first, at random among them', () => {
		const asked = question({ last_asked: '2020-01-01' });
		const a = question();
		const b = question();
		const c = question();
		const all = [asked, a, b, c];
		expect(pickRandom(all, TODAY, always(0))).toBe(a);
		expect(pickRandom(all, TODAY, always(0.4))).toBe(b);
		expect(pickRandom(all, TODAY, always(0.99))).toBe(c);
		// every one of them comes up
		const seen = new Set(
			Array.from({ length: 30 }, (_, i) => pickRandom(all, TODAY, always(i / 30))?.id)
		);
		expect(seen).toEqual(new Set([a.id, b.id, c.id]));
	});

	it('else picks the one asked longest ago, ties at random', () => {
		const recent = question({ last_asked: '2026-11-20' });
		const old1 = question({ last_asked: '2026-09-01' });
		const old2 = question({ last_asked: '2026-09-01' });
		const middle = question({ last_asked: '2026-10-01' });
		const all = [recent, old1, middle, old2];
		expect(pickRandom(all, TODAY, always(0))).toBe(old1);
		expect(pickRandom(all, TODAY, always(0.7))).toBe(old2);
	});

	it(`never picks one asked in the last ${RANDOM_GAP_DAYS} days when there is another`, () => {
		const lastWeek = question({ last_asked: '2026-11-23' });
		const today = question({ last_asked: TODAY });
		const twoMonths = question({ last_asked: '2026-09-30' });
		for (let i = 0; i < 10; i++)
			expect(pickRandom([lastWeek, today, twoMonths], TODAY, always(i / 10))).toBe(twoMonths);
		// all asked lately: still a pick (the longest ago)
		expect(pickRandom([lastWeek, today], TODAY, always(0.9))).toBe(lastWeek);
		// only one, asked today: that one
		expect(pickRandom([today], TODAY, always(0.5))).toBe(today);
	});

	it('avoids the question on the slide ("Random again"), unless it is the only one', () => {
		const current = question();
		const other = question({ last_asked: '2026-11-29' });
		expect(pickRandom([current, other], TODAY, always(0), [current.id])).toBe(other);
		expect(pickRandom([current], TODAY, always(0), [current.id])).toBe(current);
	});

	it('takes a date after today (a wrong clock) as asked today, an odd one as never', () => {
		const future = question({ last_asked: '2027-01-01' });
		const odd = question({ last_asked: '2026-13-45' });
		const old = question({ last_asked: '2026-01-01' });
		expect(pickRandom([future, old], TODAY, always(0))).toBe(old);
		expect(pickRandom([future, old, odd], TODAY, always(0))).toBe(odd);
	});

	it('stays in range with a rand that gives 1 or less than 0', () => {
		const a = question();
		const b = question();
		expect(pickRandom([a, b], TODAY, always(1))).toBe(b);
		expect(pickRandom([a, b], TODAY, always(-0.5))).toBe(a);
	});
});

describe('searchQuestions', () => {
	const snow = question({ text: 'Do you like snow?' });
	const pumpkins = question({ text: 'Have you carved a pumpkin?', random: false });
	const sleds = question({ text: 'Have you been on a sled in the snow?' });
	const all = [snow, pumpkins, sleds];

	it('finds by text, a word that starts with it first', () => {
		expect(searchQuestions(all, 'snow')).toEqual([snow, sleds]);
		expect(searchQuestions(all, 'ump')).toEqual([pumpkins]);
		expect(searchQuestions(all, '')).toEqual(all);
		expect(searchQuestions(all, 'SLED')).toEqual([sleds]);
	});

	it('filters by random picks', () => {
		expect(RANDOM_FILTERS.map((f) => f.label)).toEqual([
			'All',
			'In random picks',
			'Not in random picks'
		]);
		expect(searchQuestions(all, '', 'random')).toEqual([snow, sleds]);
		expect(searchQuestions(all, '', 'notRandom')).toEqual([pumpkins]);
		expect(searchQuestions(all, 'have', 'notRandom')).toEqual([pumpkins]);
	});
});

describe('questionMedia and questionVideo', () => {
	const clip = { id: 'vid000000000001', youtube_id: 'dQw4w9WgXcQ' } as VideoRecord;
	const videos = new Map([[clip.id, clip]]);

	it('shows the picture or the video chosen, when it is there', () => {
		expect(questionMedia(question({ media: 'picture', image: 'snow.png' }))).toBe('picture');
		expect(questionMedia(question({ media: 'picture', image: '' }))).toBe('none');
		expect(questionMedia(question({ media: 'video', video: clip.id }), videos)).toBe('video');
		expect(questionMedia(question({ media: 'video', video: 'vidgone00000001' }), videos)).toBe(
			'none'
		);
		expect(questionMedia(question({ media: 'video', video: '' }), videos)).toBe('none');
		expect(questionMedia(question({ media: 'none', image: 'x.png', video: clip.id }))).toBe('none');
		expect(questionMedia(question({ media: '' }))).toBe('none');
	});

	it("finds the video in a map, or in the record's expand", () => {
		expect(questionVideo(question({ video: clip.id }), videos)).toBe(clip);
		expect(questionVideo(question({ video: clip.id, expand: { video: clip } }))).toBe(clip);
		expect(questionVideo(question({ video: clip.id }))).toBeUndefined();
		expect(
			questionMedia(question({ media: 'video', video: clip.id, expand: { video: clip } }))
		).toBe('video');
	});

	it('checks the text', () => {
		expect(questionTextProblem('  ')).toMatch(/type the question/);
		expect(questionTextProblem('Do you like snow?')).toBe('');
		expect(questionTextProblem('a'.repeat(MAX_QUESTION_TEXT))).toBe('');
		expect(questionTextProblem('a'.repeat(MAX_QUESTION_TEXT + 1))).toMatch(/200/);
	});
});

describe('the day: class_dailies.question', () => {
	const ID = 'abcdefghij12345';

	it('reads it safely', () => {
		expect(questionDayOf(null)).toEqual({});
		expect(questionDayOf('x')).toEqual({});
		expect(questionDayOf([])).toEqual({});
		expect(
			questionDayOf({ id: ID, page: 1, asked: [ID, 3, 'nope'], followUp: { oneGuesses: [2] } })
		).toEqual({ id: ID, page: 1, asked: [ID], followUp: { oneGuesses: [2] } });
		expect(questionDayOf({ id: 'short', page: 7, followUp: 'x' })).toEqual({
			page: 0,
			followUp: null
		});
		// what a newer version adds is kept
		expect(questionDayOf({ id: ID, extra: true })).toMatchObject({ id: ID, extra: true });
	});

	it('picks a question: it is listed last, and the follow-up starts over', () => {
		expect(pickQuestion({}, ID)).toEqual({ id: ID, asked: [ID], followUp: null });
		const other = 'zyxwvutsrq54321';
		expect(
			pickQuestion({ id: ID, asked: [ID], page: 1, followUp: { signGuesses: ['>'] } }, other)
		).toEqual({ id: other, asked: [ID, other], followUp: null });
		// picked again later in the day: once in the list, last
		expect(pickQuestion({ id: other, asked: [ID, other] }, ID).asked).toEqual([other, ID]);
	});

	it('reads askedBefore safely: record ids with a date or nothing', () => {
		expect(
			questionDayOf({ askedBefore: { [ID]: '2026-11-20', zyxwvutsrq54321: '', bad: '', x: 3 } })
				.askedBefore
		).toEqual({ [ID]: '2026-11-20', zyxwvutsrq54321: '' });
		expect(questionDayOf({ askedBefore: { [ID]: 'monday' } }).askedBefore).toEqual({});
		expect(questionDayOf({ askedBefore: [ID] })).not.toHaveProperty('askedBefore');
		expect(questionDayOf({})).not.toHaveProperty('askedBefore');
	});

	it("keeps a question's date from before its first pick today", () => {
		const other = 'zyxwvutsrq54321';
		const today = '2026-11-30';
		expect(pickQuestion({}, ID, { lastAsked: '', today })).toEqual({
			id: ID,
			asked: [ID],
			followUp: null,
			askedBefore: { [ID]: '' }
		});
		const day = { id: ID, asked: [ID], askedBefore: { [ID]: '' } };
		expect(pickQuestion(day, other, { lastAsked: '2026-10-02', today }).askedBefore).toEqual({
			[ID]: '',
			[other]: '2026-10-02'
		});
		// picked again: the date from before today is kept, not today's
		const later = {
			id: other,
			asked: [ID, other],
			askedBefore: { [ID]: '', [other]: '2026-10-02' }
		};
		expect(pickQuestion(later, ID, { lastAsked: today, today })).not.toHaveProperty('askedBefore');
		// already today (saved by another presenter, its date from before unknown), or no date given
		expect(pickQuestion({}, ID, { lastAsked: today, today })).not.toHaveProperty('askedBefore');
		expect(pickQuestion({}, ID)).not.toHaveProperty('askedBefore');
		expect(pickQuestion({}, ID, { lastAsked: 'soon', today })).not.toHaveProperty('askedBefore');
	});

	it('says what each question picked today should have as its last_asked', () => {
		const other = 'zyxwvutsrq54321';
		const third = 'third0000000001';
		const today = '2026-11-30';
		const day = {
			id: other,
			asked: [ID, third, other],
			askedBefore: { [ID]: '', [other]: '2026-10-02' }
		};
		// today's question: today
		expect(lastAskedWanted(day, other, today, false)).toBe(today);
		// changed for another before anyone answered: its date from before
		expect(lastAskedWanted(day, ID, today, false)).toBe('');
		// someone answered it: it was asked today
		expect(lastAskedWanted(day, ID, today, true)).toBe(today);
		// its date from before isn't known: left alone
		expect(lastAskedWanted(day, third, today, false)).toBeUndefined();
		expect(lastAskedWanted(day, third, today, true)).toBe(today);
		// not picked today: left alone
		expect(lastAskedWanted(day, 'notpicked000001', today, true)).toBeUndefined();
		expect(lastAskedWanted({}, ID, today, false)).toBeUndefined();
	});

	it('compares the Yes and No counts ("0 and 0" is the same)', () => {
		expect(compareSign(5, 3)).toBe('>');
		expect(compareSign(2, 3)).toBe('<');
		expect(compareSign(4, 4)).toBe('=');
		expect(compareSign(0, 0)).toBe('=');
		expect(followUpLine('>')).toBe('More people said Yes!');
		expect(followUpLine('<')).toBe('More people said No!');
		expect(followUpLine('=')).toBe('The same number said Yes and No!');
		expect(COMPARE_SIGNS).toEqual([
			{ sign: '>', words: 'more than' },
			{ sign: '<', words: 'fewer than' },
			{ sign: '=', words: 'the same as' }
		]);
	});
});
