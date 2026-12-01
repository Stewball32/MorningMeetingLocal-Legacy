// The Questions page's Add / Edit form (pure, so it can be tested): the text, "Use for random
// picks", and "Picture or video?" (a picture, uploaded or copied from an icon; a video of the
// Videos list; or neither). The questions themselves: #lib/questions.ts; PocketBase:
// #lib/pb/questions.ts.
import { sameValues, type FieldErrors } from '#lib/editor/form.ts';
import { plural } from '#lib/editor/list.ts';
import type { FileChange } from '#lib/pb/requests.ts';
import type { QuestionRecord } from '#lib/pb/types.ts';
import {
	MAX_QUESTION_TEXT,
	daysSinceAsked,
	questionTextProblem,
	type QuestionFields,
	type QuestionMedia
} from '#lib/questions.ts';

/** What the form holds while the teacher types. */
export interface QuestionFormValues {
	text: string;
	/** "Use for random picks" */
	random: boolean;
	/** "Picture or video?": '' until a new question's teacher chooses. */
	media: QuestionMedia | '';
	/** The video (of the Videos list) when `media` is 'video'; kept while another choice is shown. */
	video: string;
}

export type QuestionFormField = keyof QuestionFormValues | 'image';
export type QuestionFormErrors = FieldErrors<QuestionFormField>;

/** A new question: in random picks, and "Picture or video?" not answered yet. */
export function emptyQuestionForm(preset: Partial<QuestionFormValues> = {}): QuestionFormValues {
	return { text: '', random: true, media: '', video: '', ...preset };
}

/** The form for a saved question ('' media, from the dashboard, reads as Neither). */
export function questionFormFrom(question: QuestionRecord): QuestionFormValues {
	const media =
		question.media === 'picture' || question.media === 'video' ? question.media : 'none';
	return {
		text: question.text ?? '',
		random: question.random === true,
		media,
		video: question.video ?? ''
	};
}

/** The text as it is saved: one line, one space between words. */
export const cleanQuestionText = (text: string) => text.replace(/\s+/g, ' ').trim();

/** How long the text is, as PocketBase counts it (once cleaned). */
export const questionTextLength = (text: string) => Array.from(cleanQuestionText(text)).length;

/** "12/200" for the counter under the text. */
export const textCounter = (text: string) => `${questionTextLength(text)}/${MAX_QUESTION_TEXT}`;

export const CHOOSE_MEDIA = 'Please choose Picture, Video or Neither.';
export const PICTURE_NEEDED =
	'Upload a picture or choose one from Icons, or choose Neither (no picture).';
export const VIDEO_NEEDED = 'Choose a video, or choose Neither (no video).';

/**
 * Checks the form. `hasPicture`: a picture is chosen or saved (and not removed). `newVideo`: a
 * "New video" is typed in the VideoPicker, not saved yet (Save saves it first and uses it).
 */
export function validateQuestionForm(
	values: QuestionFormValues,
	{ hasPicture, newVideo = false }: { hasPicture: boolean; newVideo?: boolean }
): QuestionFormErrors {
	const errors: QuestionFormErrors = {};
	const text = questionTextProblem(cleanQuestionText(values.text));
	if (text) errors.text = text;
	if (values.media === '') errors.media = CHOOSE_MEDIA;
	else if (values.media === 'picture' && !hasPicture) errors.image = PICTURE_NEEDED;
	else if (values.media === 'video' && !values.video && !newVideo) errors.video = VIDEO_NEEDED;
	return errors;
}

/**
 * The record fields for valid values (run validateQuestionForm first). A question shows only
 * what is chosen: its video is cleared unless Video is (the picture: see pictureToSend).
 */
export function questionFieldsFromForm(values: QuestionFormValues): QuestionFields {
	const media: QuestionMedia = values.media || 'none';
	return {
		text: cleanQuestionText(values.text),
		random: values.random,
		media,
		video: media === 'video' ? values.video : ''
	};
}

/**
 * The picture to send when saving: the one chosen (a File), the saved one kept (undefined), or
 * removed (null). Unless Picture is chosen, a saved picture is removed: the question shows only
 * what its teacher chose.
 */
export function pictureToSend(
	media: QuestionFormValues['media'],
	picture: FileChange,
	hasSavedPicture: boolean
): FileChange {
	if (media === 'picture') return picture;
	return hasSavedPicture ? null : undefined;
}

/** Whether two forms are the same (nothing to save or discard). */
export const sameQuestionForm = (a: QuestionFormValues, b: QuestionFormValues) =>
	sameValues({ ...a, text: cleanQuestionText(a.text) }, { ...b, text: cleanQuestionText(b.text) });

/** PocketBase field names -> form fields, for its validation errors. */
export const QUESTION_FIELD_OF: Record<string, QuestionFormField> = {
	text: 'text',
	random: 'random',
	media: 'media',
	image: 'image',
	video: 'video'
};

/** What a question's row says it shows. */
export const MEDIA_LABEL: Record<QuestionMedia, string> = {
	picture: 'Picture',
	video: 'Video',
	none: 'No picture or video'
};

/**
 * What its delete confirm says it was: "It was asked on 3 days." / "It has never been asked."
 * `days`: askedDays (null while counting, or if that failed).
 */
export function askedLine(days: number | null): string {
	if (days === null) return '';
	if (days === 0) return 'It has never been asked.';
	return `It was asked on ${plural(days, 'day')}.`;
}

/**
 * Whether the question was picked today (by its last_asked; its delete warns that the slide loses
 * it when today's record can't be looked up: see isTodaysQuestion).
 */
export const askedToday = (question: Pick<QuestionRecord, 'last_asked'>, today: string) =>
	daysSinceAsked(question.last_asked ?? '', today) === 0;

/**
 * The questions in the lists' order: by text as PocketBase sorts it (listQuestions: the stored text
 * as is), then by id.
 */
export const sortQuestions = <T extends Pick<QuestionRecord, 'id' | 'text'>>(
	questions: readonly T[]
): T[] =>
	[...questions].sort((a, b) =>
		a.text !== b.text ? (a.text < b.text ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
	);

/** The words of the notice after "Random picks" is switched in the list. */
export function randomMessage(question: Pick<QuestionRecord, 'text' | 'random'>): string {
	return question.random
		? `“${question.text}” is in random picks again.`
		: `“${question.text}” is out of random picks: Find on the slide still finds it.`;
}
