import { describe, expect, it } from 'vitest';
import type { QuestionRecord } from '#lib/pb/types.ts';
import {
	CHOOSE_MEDIA,
	PICTURE_NEEDED,
	VIDEO_NEEDED,
	askedLine,
	askedToday,
	cleanQuestionText,
	emptyQuestionForm,
	pictureToSend,
	questionFieldsFromForm,
	questionFormFrom,
	questionTextLength,
	randomMessage,
	sameQuestionForm,
	sortQuestions,
	textCounter,
	validateQuestionForm,
	type QuestionFormValues
} from './form.ts';

const record = (over: Partial<QuestionRecord> = {}) =>
	({
		id: 'q00000000000001',
		collectionId: 'pbc_q',
		collectionName: 'questions',
		text: 'Do you like snow?',
		random: true,
		media: 'picture',
		image: 'snow.png',
		video: '',
		last_asked: '',
		...over
	}) as QuestionRecord;

const values = (over: Partial<QuestionFormValues> = {}): QuestionFormValues => ({
	text: 'Do you like snow?',
	random: true,
	media: 'none',
	video: '',
	...over
});

describe('a new question', () => {
	it('is in random picks, and "Picture or video?" is not answered yet', () => {
		expect(emptyQuestionForm()).toEqual({ text: '', random: true, media: '', video: '' });
		expect(emptyQuestionForm({ random: false }).random).toBe(false);
	});
});

describe('questionFormFrom', () => {
	it('reads a saved question', () => {
		expect(questionFormFrom(record())).toEqual({
			text: 'Do you like snow?',
			random: true,
			media: 'picture',
			video: ''
		});
		expect(questionFormFrom(record({ media: 'video', video: 'v1', random: false }))).toEqual({
			text: 'Do you like snow?',
			random: false,
			media: 'video',
			video: 'v1'
		});
	});

	it("reads '' (from the dashboard) as Neither, and a missing random as off", () => {
		const read = questionFormFrom(record({ media: '', random: undefined as unknown as boolean }));
		expect(read.media).toBe('none');
		expect(read.random).toBe(false);
	});
});

describe('the text', () => {
	it('is saved on one line with one space between words', () => {
		expect(cleanQuestionText('  Do you\nlike   snow?  ')).toBe('Do you like snow?');
	});

	it('is counted as PocketBase counts it, once cleaned', () => {
		expect(questionTextLength('  a  b ')).toBe(3);
		expect(questionTextLength('🎃 fun')).toBe(5);
		expect(textCounter('Do you like snow?')).toBe('17/200');
	});
});

describe('validateQuestionForm', () => {
	const none = { hasPicture: false };

	it('takes a question with Neither', () => {
		expect(validateQuestionForm(values(), none)).toEqual({});
	});

	it('asks for the text, and at most 200 characters', () => {
		expect(validateQuestionForm(values({ text: '  \n ' }), none).text).toBe(
			'Please type the question.'
		);
		expect(validateQuestionForm(values({ text: 'a'.repeat(201) }), none).text).toBe(
			'A question can be at most 200 characters.'
		);
		// spaces that cleaning takes out don't count
		expect(validateQuestionForm(values({ text: `${'a'.repeat(200)}   ` }), none).text).toBe(
			undefined
		);
	});

	it('asks to choose Picture, Video or Neither', () => {
		expect(validateQuestionForm(values({ media: '' }), none).media).toBe(CHOOSE_MEDIA);
	});

	it('asks for a picture with Picture, and a video with Video', () => {
		expect(validateQuestionForm(values({ media: 'picture' }), none).image).toBe(PICTURE_NEEDED);
		expect(validateQuestionForm(values({ media: 'picture' }), { hasPicture: true })).toEqual({});
		expect(validateQuestionForm(values({ media: 'video' }), none).video).toBe(VIDEO_NEEDED);
		expect(validateQuestionForm(values({ media: 'video', video: 'v1' }), none)).toEqual({});
	});

	it('takes Video with a "New video" typed and not saved yet (Save adds it first)', () => {
		const typed = { hasPicture: false, newVideo: true };
		expect(validateQuestionForm(values({ media: 'video' }), typed)).toEqual({});
		// it doesn't stand in for a picture, or for the text
		expect(validateQuestionForm(values({ media: 'picture' }), typed).image).toBe(PICTURE_NEEDED);
		expect(validateQuestionForm(values({ media: 'video', text: '' }), typed).text).toBeTruthy();
	});
});

describe('questionFieldsFromForm', () => {
	it('saves the cleaned text, random and what is chosen', () => {
		expect(questionFieldsFromForm(values({ text: ' Snow? ', random: false }))).toEqual({
			text: 'Snow?',
			random: false,
			media: 'none',
			video: ''
		});
	});

	it('keeps the video only with Video', () => {
		expect(questionFieldsFromForm(values({ media: 'video', video: 'v1' })).video).toBe('v1');
		expect(questionFieldsFromForm(values({ media: 'picture', video: 'v1' })).video).toBe('');
		expect(questionFieldsFromForm(values({ media: 'none', video: 'v1' })).video).toBe('');
	});
});

describe('pictureToSend', () => {
	const file = new File(['x'], 'x.png', { type: 'image/png' });

	it('sends what PicturePicker says with Picture', () => {
		expect(pictureToSend('picture', file, true)).toBe(file);
		expect(pictureToSend('picture', undefined, true)).toBe(undefined);
		expect(pictureToSend('picture', null, true)).toBe(null);
	});

	it('removes a saved picture with Video or Neither (a chosen one is not sent)', () => {
		expect(pictureToSend('video', file, true)).toBe(null);
		expect(pictureToSend('none', undefined, true)).toBe(null);
		expect(pictureToSend('none', file, false)).toBe(undefined);
		expect(pictureToSend('video', undefined, false)).toBe(undefined);
	});
});

describe('sameQuestionForm', () => {
	it('ignores spaces the save takes out', () => {
		expect(sameQuestionForm(values({ text: 'Snow?' }), values({ text: ' Snow?\n' }))).toBe(true);
		expect(
			sameQuestionForm(values({ text: 'Do you  like' }), values({ text: 'Do you like' }))
		).toBe(true);
	});

	it('sees every other change', () => {
		expect(sameQuestionForm(values(), values({ random: false }))).toBe(false);
		expect(sameQuestionForm(values(), values({ media: 'video' }))).toBe(false);
		expect(sameQuestionForm(values(), values({ video: 'v1' }))).toBe(false);
		expect(sameQuestionForm(values(), values({ text: 'Rain?' }))).toBe(false);
	});
});

describe('the delete confirm', () => {
	it('says on how many days it was asked', () => {
		expect(askedLine(null)).toBe('');
		expect(askedLine(0)).toBe('It has never been asked.');
		expect(askedLine(1)).toBe('It was asked on 1 day.');
		expect(askedLine(3)).toBe('It was asked on 3 days.');
	});

	it('knows a question picked today', () => {
		expect(askedToday({ last_asked: '2026-11-30' }, '2026-11-30')).toBe(true);
		expect(askedToday({ last_asked: '2026-11-29' }, '2026-11-30')).toBe(false);
		expect(askedToday({ last_asked: '' }, '2026-11-30')).toBe(false);
	});
});

describe('sortQuestions', () => {
	it('sorts by the stored text (as PocketBase does), then by id', () => {
		const list = [
			{ id: 'b', text: 'do you?' },
			{ id: 'c', text: 'Are you?' },
			{ id: 'a', text: 'Are you?' }
		];
		expect(sortQuestions(list).map((question) => question.id)).toEqual(['a', 'c', 'b']);
	});
});

describe('randomMessage', () => {
	it('says where the question is now', () => {
		expect(randomMessage({ text: 'Snow?', random: true })).toBe(
			'“Snow?” is in random picks again.'
		);
		expect(randomMessage({ text: 'Snow?', random: false })).toBe(
			'“Snow?” is out of random picks: Find on the slide still finds it.'
		);
	});
});
