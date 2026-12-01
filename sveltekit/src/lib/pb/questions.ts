// PocketBase access for the Question of the Day (migration 1795344913_questions.js): list, create,
// update and delete questions, mark one asked, and count the days it was asked. Pure helpers (the
// random pick, search, what a question shows, the day's state) are in #lib/questions.ts. The
// request options are explained in requests.ts.
import { isNotFound, pb } from '#lib/pb/index.ts';
import type { WatchOptions } from './live.ts';
import { iconPictureUrl } from './icons.ts';
import { fetchPicture } from './people.ts';
import {
	COUNT_TIMEOUT_MS,
	recordFileUrl,
	withFile,
	writeOptions,
	type FileChange
} from './requests.ts';
import type { ClassDaily, IconRecord, QuestionRecord } from './types.ts';
import { hasPicks, type AnswerRecord } from '#lib/pads/protocol.ts';
import { qotdKey } from '#lib/pads/qotd.ts';
import { QUESTIONS, questionDayOf, type QuestionFields } from '#lib/questions.ts';

/** PocketBase has no questions collection: the migration 1795344913_questions.js isn't applied. */
export class QuestionsMissingError extends Error {
	constructor(cause: unknown) {
		super(
			"PocketBase has no questions yet: the migration 1795344913_questions.js isn't applied (see DEPLOY.md)",
			{ cause }
		);
		this.name = 'QuestionsMissingError';
	}
}

/** Each question comes with its video (`expand.video`), for its thumbnail. */
const EXPAND = 'video';

/**
 * For a LiveList of the questions: live events come with the video too.
 * `new LiveList({ collection: QUESTIONS, load: listQuestions, watch: QUESTIONS_WATCH, doing: 'load the questions' })`
 * (A video changed on the Videos page doesn't send a question event: a page that shows video
 * names or thumbnails of questions follows the videos too, or looks them up in its own list.)
 */
export const QUESTIONS_WATCH: WatchOptions = { expand: EXPAND };

/**
 * Every question (random picks or not), by text, each with `expand.video`. Throws
 * QuestionsMissingError without the migration (the Question slide then says it isn't set up),
 * and PocketBase's error when it can't be reached.
 */
export async function listQuestions(): Promise<QuestionRecord[]> {
	try {
		return await pb
			.collection(QUESTIONS)
			.getFullList<QuestionRecord>({ sort: 'text', expand: EXPAND, requestKey: null });
	} catch (error) {
		if (isNotFound(error)) throw new QuestionsMissingError(error);
		throw error;
	}
}

/** One question with `expand.video`, or null when there is none (deleted, or no collection). */
export async function getQuestion(id: string): Promise<QuestionRecord | null> {
	try {
		return await pb
			.collection(QUESTIONS)
			.getOne<QuestionRecord>(id, { expand: EXPAND, requestKey: null });
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
}

/**
 * Adds a question. Send `random: true` for "Use for random picks" (the page's default); a create
 * without `random` gets it on anyway (pocketbase/pb_hooks/questions.pb.js). `image`: its picture
 * (an upload, or a copy of an icon's: iconPicture).
 */
export function createQuestion(
	fields: QuestionFields,
	image?: File | null
): Promise<QuestionRecord> {
	return pb
		.collection(QUESTIONS)
		.create<QuestionRecord>(withFile(fields, 'image', image ?? undefined), {
			...writeOptions(),
			expand: EXPAND
		});
}

/** `image`: a new picture, null to remove it, undefined to leave it alone. */
export function updateQuestion(
	id: string,
	fields: Partial<QuestionFields>,
	image?: FileChange
): Promise<QuestionRecord> {
	return pb.collection(QUESTIONS).update<QuestionRecord>(id, withFile(fields, 'image', image), {
		...writeOptions(),
		expand: EXPAND
	});
}

/**
 * Permanent, picture included. Its answers stay in the database (under its key, with nothing to
 * show them), and so do the days that picked it (class_dailies.question keeps the id: the slide
 * then says the question is gone).
 */
export function deleteQuestion(id: string): Promise<boolean> {
	return pb.collection(QUESTIONS).delete(id, writeOptions());
}

/**
 * Sets the question's last_asked: `date` (YYYY-MM-DD, the presenter's day) when it is picked on
 * the slide, so random picks leave it for a while (pickRandom); or back to what it was ('' for
 * never) when it was changed for another before anyone answered it (lastAskedWanted).
 */
export function markAsked(id: string, date: string): Promise<QuestionRecord> {
	return pb
		.collection(QUESTIONS)
		.update<QuestionRecord>(id, { last_asked: date }, { ...writeOptions(), expand: EXPAND });
}

/**
 * On how many days the question was asked (its delete confirm: "It was asked on 3 days"): the
 * days whose class_dailies.question lists it (`id` or `asked`, see QuestionDay) and on which it
 * was the day's question in the end (today: the one on the slide) or someone answered it. A
 * question changed for another before anyone answered it wasn't asked that day.
 */
export async function askedDays(id: string): Promise<number> {
	const options = { requestKey: null, signal: AbortSignal.timeout(COUNT_TIMEOUT_MS) };
	const [days, answers] = await Promise.all([
		// ~ is "contains" on the column's JSON text: a record id (15 letters and digits) can't be
		// part of anything else in it
		pb.collection('class_dailies').getFullList<Pick<ClassDaily, 'date' | 'question'>>({
			filter: pb.filter('question ~ {:id}', { id }),
			fields: 'date,question',
			...options
		}),
		pb.collection('answers').getFullList<Pick<AnswerRecord, 'date' | 'value'>>({
			filter: pb.filter('question = {:key}', { key: qotdKey(id) }),
			fields: 'date,value',
			...options
		})
	]);
	const answered = new Set(answers.filter((row) => hasPicks(row.value)).map((row) => row.date));
	return days.filter((day) => questionDayOf(day.question).id === id || answered.has(day.date))
		.length;
}

/**
 * Whether the question is on the slide today (`today`: YYYY-MM-DD): today's
 * class_dailies.question has it as the day's question. (Its delete confirm warns then. A question
 * picked earlier today and changed for another isn't.)
 */
export async function isTodaysQuestion(id: string, today: string): Promise<boolean> {
	const page = await pb.collection('class_dailies').getList<Pick<ClassDaily, 'question'>>(1, 1, {
		filter: pb.filter('date = {:today}', { today }),
		sort: 'created,id',
		fields: 'question',
		requestKey: null,
		signal: AbortSignal.timeout(COUNT_TIMEOUT_MS)
	});
	return questionDayOf(page.items[0]?.question).id === id;
}

/**
 * The URL of the question's picture ('' when it has none). `thumb: '100x100'` for PocketBase's
 * small square copy (the lists, the pads).
 */
export function questionPictureUrl(
	question: Pick<QuestionRecord, 'collectionId' | 'id' | 'image'>,
	thumb?: '100x100'
): string {
	return recordFileUrl(question, question.image, thumb);
}

/**
 * An icon's picture as a file to save as a question's `image` ("Choose from Icons" copies it, as
 * Add New Guest copies an icon into a person's avatar), or undefined when it has none or can't be
 * fetched.
 */
export async function iconPicture(
	icon: Pick<IconRecord, 'collectionId' | 'id' | 'image'>
): Promise<File | undefined> {
	const url = iconPictureUrl(icon);
	return url ? await fetchPicture(url) : undefined;
}
