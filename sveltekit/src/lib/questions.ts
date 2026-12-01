// The Question of the Day (pure, so it can be tested): the teachers' yes-or-no questions, which
// one the slide picks at random, the search, and the day's state in class_dailies.question. See
// the migration 1795344913_questions.js and QuestionRecord in #lib/pb/types.ts; PocketBase access
// is in #lib/pb/questions.ts, the pads' side in #lib/pads/qotd.ts, and the overview in
// #lib/videos-and-questions.md.
import type { MathClassProps } from '#lib/slides/attendance/_types.ts';
import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
import { searchByText } from '#lib/search.ts';

/** The collection. */
export const QUESTIONS = 'questions';

/** The longest question (the migration's limit). */
export const MAX_QUESTION_TEXT = 200;

/** A random pick never takes a question asked this many days ago or less, if there's another. */
export const RANDOM_GAP_DAYS = 30;

/** What the slide shows with a question. */
export type QuestionMedia = 'none' | 'picture' | 'video';

/** The record fields the Questions page saves (the picture is sent as a file of its own). */
export type QuestionFields = Pick<QuestionRecord, 'text' | 'random' | 'media' | 'video'>;

/** A PocketBase record id. */
const RECORD_ID = /^[a-z0-9]{15}$/;
/** YYYY-MM-DD */
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

// --- Days ----------------------------------------------------------------------------------

/** Days since 1970 of a YYYY-MM-DD date, or null when it isn't a real day. */
const dayNumber = (date: string): number | null => {
	const match = DAY.exec(date ?? '');
	if (!match) return null;
	const [year, month, day] = match.slice(1).map(Number);
	const time = Date.UTC(year, month - 1, day);
	const back = new Date(time);
	if (back.getUTCMonth() !== month - 1 || back.getUTCDate() !== day) return null;
	return time / 86_400_000;
};

/**
 * How many days ago a question was last asked, as of `today` (both YYYY-MM-DD): 0 for today (or a
 * day after it: a clock that was wrong), Infinity for never (or a date that isn't one).
 */
export function daysSinceAsked(lastAsked: string, today: string): number {
	const asked = dayNumber(lastAsked);
	const now = dayNumber(today);
	if (asked === null) return Infinity;
	if (now === null) return 0;
	return Math.max(0, now - asked);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * When it was last asked, as the lists say it: "Never asked", "Asked today", "Asked yesterday",
 * "Asked Nov 3", or "Asked Nov 3, 2025" for another year than `today`'s.
 */
export function lastAskedText(lastAsked: string, today: string): string {
	const days = daysSinceAsked(lastAsked, today);
	if (days === Infinity) return 'Never asked';
	if (days === 0) return 'Asked today';
	if (days === 1) return 'Asked yesterday';
	const [year, month, day] = lastAsked.split('-').map(Number);
	const sameYear = today.slice(0, 4) === lastAsked.slice(0, 4);
	return `Asked ${MONTHS[month - 1]} ${day}${sameYear ? '' : `, ${year}`}`;
}

// --- Random picks --------------------------------------------------------------------------

/**
 * The question "Random question" picks, or null when no question is in random picks:
 * - only questions with `random` on (holiday and seasonal ones are off);
 * - those never asked first; else the one asked longest ago, so one asked in the last
 *   RANDOM_GAP_DAYS days only comes up when every other one was asked as recently;
 * - `avoid` (e.g. the question on the slide, for "Random again") only when there is no other;
 * - ties broken with `rand` (Math.random: a number from 0 up to 1).
 * `today`: YYYY-MM-DD.
 */
export function pickRandom<T extends Pick<QuestionRecord, 'id' | 'random' | 'last_asked'>>(
	questions: readonly T[],
	today: string,
	rand: () => number = Math.random,
	avoid: readonly string[] = []
): T | null {
	const pool = questions.filter((question) => question.random === true);
	const others = pool.filter((question) => !avoid.includes(question.id));
	const candidates = others.length > 0 ? others : pool;
	if (candidates.length === 0) return null;
	const ages = candidates.map((question) => daysSinceAsked(question.last_asked ?? '', today));
	const oldest = Math.max(...ages);
	const ties = candidates.filter((_, index) => ages[index] === oldest);
	const at = Math.floor(rand() * ties.length);
	return ties[Math.min(Math.max(at, 0), ties.length - 1)];
}

// --- The list ------------------------------------------------------------------------------

/** The Questions page's filter. */
export type RandomFilter = 'all' | 'random' | 'notRandom';

export const RANDOM_FILTERS: readonly { value: RandomFilter; label: string }[] = [
	{ value: 'all', label: 'All' },
	{ value: 'random', label: 'In random picks' },
	{ value: 'notRandom', label: 'Not in random picks' }
];

/**
 * The questions whose text has `text` in it (see searchByText: a word starting with it first), and
 * that the filter keeps, in the order given. The slide's Find searches all of them.
 */
export function searchQuestions<T extends Pick<QuestionRecord, 'text' | 'random'>>(
	questions: readonly T[],
	text: string,
	filter: RandomFilter = 'all'
): T[] {
	const kept =
		filter === 'all'
			? questions
			: questions.filter((question) => (filter === 'random') === (question.random === true));
	return searchByText(kept, text, (question) => question.text);
}

/**
 * The question's video, from the Videos list by id (`videos`: e.g. the presenter's live map) or
 * the record's `expand.video`; undefined for none, or a video that was just deleted.
 */
export function questionVideo(
	question: Pick<QuestionRecord, 'video' | 'expand'>,
	videos?: ReadonlyMap<string, VideoRecord>
): VideoRecord | undefined {
	if (!question.video) return undefined;
	return videos ? videos.get(question.video) : question.expand?.video;
}

/**
 * What the slide shows with the question: its picture ('picture' with a file), its video
 * ('video' pointing at a video that exists: see questionVideo), or nothing. Anything else
 * (no media chosen, a picture or video missing) is 'none'.
 */
export function questionMedia(
	question: Pick<QuestionRecord, 'media' | 'image' | 'video' | 'expand'>,
	videos?: ReadonlyMap<string, VideoRecord>
): QuestionMedia {
	if (question.media === 'picture') return question.image ? 'picture' : 'none';
	if (question.media === 'video') return questionVideo(question, videos) ? 'video' : 'none';
	return 'none';
}

/** Why the question's text can't be saved ('' when it can). */
export function questionTextProblem(text: string): string {
	const value = text.trim();
	if (!value) return 'Please type the question.';
	if (Array.from(value).length > MAX_QUESTION_TEXT)
		return `A question can be at most ${MAX_QUESTION_TEXT} characters.`;
	return '';
}

// --- The day: class_dailies.question --------------------------------------------------------

/** The follow-up's middle box: Yes ... No. */
export type CompareSign = '>' | '<' | '=';

/** The middle box's choices, in the popover's order, with the words under each. */
export const COMPARE_SIGNS: readonly { sign: CompareSign; words: string }[] = [
	{ sign: '>', words: 'more than' },
	{ sign: '<', words: 'fewer than' },
	{ sign: '=', words: 'the same as' }
];

/** The right sign between the Yes count and the No count ("0 and 0" is the same). */
export function compareSign(yes: number, no: number): CompareSign {
	return yes > no ? '>' : yes < no ? '<' : '=';
}

/** The big line once the three boxes are right. */
export function followUpLine(sign: CompareSign): string {
	if (sign === '>') return 'More people said Yes!';
	if (sign === '<') return 'More people said No!';
	return 'The same number said Yes and No!';
}

/**
 * The follow-up's boxes, saved like attendance's math screens (MathClassProps: "one" is the Yes
 * count, "two" the No count; the result fields aren't used), with the guesses of the middle box.
 */
export interface FollowUpProps extends MathClassProps {
	signGuesses?: CompareSign[];
}

/**
 * `class_dailies.question`: the day's Question of the Day. Written only by presenters; read it
 * with questionDayOf. The Question slide (Stage 2) may add fields of its own.
 */
export interface QuestionDay {
	/** the question picked today (a QuestionRecord id); missing or '' while none is */
	id?: string;
	/**
	 * every question picked today, oldest first (the current one last): a question changed for
	 * another still counts as asked that day (askedDays in #lib/pb/questions.ts)
	 */
	asked?: string[];
	/** the slide's page: 0 the question and its answers, 1 "Do more people say Yes or No?" */
	page?: number;
	/** the follow-up's boxes, for the question in `id` (null: a new question starts without them) */
	followUp?: FollowUpProps | null;
	/**
	 * each question picked today: its last_asked from before today ('' for never), kept on its
	 * first pick, so a question changed for another before anyone answered it gets its date back
	 * (lastAskedWanted)
	 */
	askedBefore?: Record<string, string>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** A last_asked value: YYYY-MM-DD, or '' for never. */
const LAST_ASKED = /^(\d{4}-\d{2}-\d{2})?$/;

/**
 * class_dailies.question as it can be read safely (also on a server without the questions
 * migration, or a record from a newer version): `id` only when it is a record id, `asked` only
 * the ids in it, `page` 0 or 1 (else 0), `followUp` an object or null, `askedBefore` only record
 * ids with a date or ''. Anything else the value has is kept as it is.
 */
export function questionDayOf(value: unknown): QuestionDay {
	if (!isObject(value)) return {};
	const day: QuestionDay = { ...value };
	if (typeof value.id !== 'string' || !RECORD_ID.test(value.id)) delete day.id;
	if (Array.isArray(value.asked))
		day.asked = value.asked.filter(
			(id): id is string => typeof id === 'string' && RECORD_ID.test(id)
		);
	else delete day.asked;
	day.page = value.page === 1 ? 1 : 0;
	if (!isObject(value.followUp)) day.followUp = null;
	if (isObject(value.askedBefore))
		day.askedBefore = Object.fromEntries(
			Object.entries(value.askedBefore).filter(
				(entry): entry is [string, string] =>
					RECORD_ID.test(entry[0]) && typeof entry[1] === 'string' && LAST_ASKED.test(entry[1])
			)
		);
	else delete day.askedBefore;
	return day;
}

/**
 * What picking question `id` (Random, Find or Change question) changes in the day `day`: it is
 * today's question, listed last in `asked`, and the follow-up starts over (`followUp: null`: its
 * guesses were for the old question). The old question's answers stay under its own key. On its
 * first pick today, its `lastAsked` (the record's last_asked, when it isn't `today` already) is
 * kept in `askedBefore`. The presenter merges these keys into the column
 * (`updateClassDailySlide('question', pickQuestion(day, id, { lastAsked, today }))`); the slide
 * then saves the questions' last_asked as lastAskedWanted says.
 */
export function pickQuestion(
	day: QuestionDay,
	id: string,
	{ lastAsked, today }: { lastAsked?: string; today?: string } = {}
): Required<Pick<QuestionDay, 'id' | 'asked' | 'followUp'>> & Pick<QuestionDay, 'askedBefore'> {
	const asked = (day.asked ?? []).filter((earlier) => earlier !== id);
	const picked = { id, asked: [...asked, id], followUp: null };
	const before = day.askedBefore ?? {};
	if (
		lastAsked === undefined ||
		!LAST_ASKED.test(lastAsked) ||
		lastAsked === today ||
		Object.hasOwn(before, id)
	)
		return picked;
	return { ...picked, askedBefore: { ...before, [id]: lastAsked } };
}

/**
 * What question `id`'s last_asked should be after today's picks (`today`: YYYY-MM-DD), or
 * undefined to leave it as it is:
 * - today's question (`day.id`), or one picked today that someone answered (`answered`): today;
 * - one picked today and changed for another before anyone answered it: its date from before
 *   today (`askedBefore`; Random again still leaves it out today, as it is in `asked`);
 * - anything else (not picked today, or picked before its date was kept): undefined.
 */
export function lastAskedWanted(
	day: QuestionDay,
	id: string,
	today: string,
	answered: boolean
): string | undefined {
	if (id === day.id) return today;
	if (!(day.asked ?? []).includes(id)) return undefined;
	if (answered) return today;
	const before = day.askedBefore ?? {};
	return Object.hasOwn(before, id) ? before[id] : undefined;
}
