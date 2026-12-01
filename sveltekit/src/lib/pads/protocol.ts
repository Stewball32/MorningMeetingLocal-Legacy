// The answer pads' protocol: what a presenter screen publishes for the pads (a PadQuestion in
// class_dailies.pads.now), what an answer looks like (an `answers` record), and the pure helpers
// the board and the pads share, so they always agree on who is invited, what a tap does and
// where an answer is drawn. No PocketBase access here (see answers.ts and liveAnswers.svelte.ts).
//
// An answerer is a student or teacher (a Person), or a guest as their check-in for the day (a
// GuestDaily, with or without a People record). Every map, queue and animation keys them by
// answererKey: 'p:<person id>' or 'g:<check-in id>'.

import type { RecordModel } from 'pocketbase';
import { recordFileUrl } from '#lib/pb/requests.ts';
import type { GuestDaily, IconRecord, Person, PersonDaily } from '#lib/pb/types.ts';
import { displayName } from '#lib/people/people.ts';
import {
	DEFAULT_AVATAR,
	guestDisplayName,
	guestPerson,
	guestPictureUrl,
	inCheckInOrder,
	SMALL_PICTURE,
	studentsOf,
	teachersOf,
	visibleGuestDailies
} from '#lib/slides/people.ts';

/** The protocol version a PadQuestion carries (`v`). A pad shown a newer one reloads once. */
export const PADS_VERSION = 1;

/** Colour names a choice (or, later, an outfit item) can have. */
export const COLOR_TOKENS = [
	'red',
	'orange',
	'yellow',
	'green',
	'blue',
	'purple',
	'pink',
	'brown',
	'black',
	'white',
	'gray'
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

/** The colour each token is drawn in (tile borders, rings), the same on the board and the pads. */
export const COLOR_CSS: Record<ColorToken, string> = {
	red: '#d64541',
	orange: '#ee8a2c',
	yellow: '#f2c230',
	green: '#3fa55b',
	blue: '#3b7fd4',
	purple: '#8c5cc7',
	pink: '#e26fa7',
	brown: '#8b5e3c',
	black: '#2b2b2b',
	white: '#ffffff',
	gray: '#9a9a9a'
};

/** What a choice id may look like. The server check (pb_hooks/answers_check.js) uses the same. */
export const CHOICE_ID = /^[a-zA-Z0-9_-]{1,40}$/;
/**
 * What a question key (answers.question) may look like, e.g. 'feelings', 'outfit.head', or a
 * Question of the Day's 'qotd:<question id>' (#lib/pads/qotd.ts; the questions migration lets the
 * server take those).
 */
export const QUESTION_KEY = /^([a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*|qotd:[a-z0-9]{15})$/;
export const QUESTION_KEY_MAX = 60;
/** The most picks one answer can hold (the server refuses more): the number of faces. */
export const MAX_PICKS = 9;

/** One choice. `id` is stored in answers: never rename or reuse an id. */
export interface PadChoice {
	/** CHOICE_ID: [a-zA-Z0-9_-], 1 to 40 characters */
	id: string;
	/** always shown */
	label: string;
	/** a same-origin URL ('/feelings/happy.svg') or a PocketBase file URL */
	picture?: string;
	/** the tile's (zone) colour */
	color?: ColorToken;
	/** (later) for teacher summaries; never shown to children */
	tone?: 'up' | 'okay' | 'down';
	/** (later) "Nothing" (no hat): drawn as an empty slot */
	none?: true;
}

/** A drawing hint. A pad that doesn't know a layout draws 'tiles' (see drawnLayout). */
export type PadLayout = 'faces' | 'yesno' | 'pills' | 'tiles' | 'numbers' | 'calendar' | 'outfit';
/**
 * The layouts this version draws; every other one is drawn as 'tiles'. 'yesno': the Question of
 * the Day's two huge buttons (#lib/pads/qotd.ts, ui/YesNoButtons.svelte).
 */
export const BUILT_LAYOUTS: readonly PadLayout[] = ['faces', 'yesno', 'tiles'];

/** The kinds this version knows. A question of another kind is from a newer version. */
export const PAD_KINDS = ['one', 'many'] as const;
export type PadKind = (typeof PAD_KINDS)[number];

/** Who is invited to answer. Nobody is required: nothing ever waits on answers. */
export type PadWho = 'present' | 'presentStudents';

/** What a presenter screen publishes: class_dailies.pads.now. One step = one question. */
export interface PadQuestion {
	v: 1;
	/** = answers.question (QUESTION_KEY) */
	key: string;
	/** (later) the keys of one activity: 'outfit', 'calendar.date' */
	group?: string;
	/** (later) step 2 of 6, drawn as dots */
	progress?: [number, number];
	/** Me mode: "How do you feel today?" */
	prompt: string;
	/** Helper and the board's sheet: "How does {name} feel today?" (see askFor) */
	promptFor: string;
	/** a small line for adults under the prompt; never a number */
	hint?: string;
	/**
	 * a picture that goes with the question (the Question of the Day's), drawn small by the
	 * prompt: a same-origin URL or a PocketBase file URL
	 */
	picture?: string;
	/** 'one': another tap replaces the pick. 'many': any number of picks, no limit. */
	kind: PadKind;
	layout: PadLayout;
	/** a frozen snapshot: pads never derive choices */
	choices: readonly PadChoice[];
	/**
	 * 'many' only. An answerer with `from` or more picks (among the choices) is drawn once, in a
	 * `label` pocket after the choices (LOTS_POCKET), instead of on each choice. Not a choice: it
	 * is never on a pad or in the board's sheet.
	 */
	lots?: { from: number; label: string };
	/** (later) colours offered after a pick (outfits) */
	palette?: ColorToken[];
	/** (later) layout 'calendar' */
	calendar?: { year: number; month: number; firstWeekday: 0 | 1 };
	/**
	 * 'present': present students, then present teachers, then every guest checked in today, in
	 * check-in order. 'presentStudents': the students only (phase 2's "How many students").
	 */
	who: PadWho;
	/** = pads.rounds[key] ?? 0; only answers of this round count */
	round: number;
	/** (later) the board found the right answer; pads show it gently */
	found?: string[];
	/** the presenter tab that published it (padQuestion.svelte.ts's screenId) */
	screen: string;
	/** the presenter's clock when it was published, for logs only */
	at: string;
}

/** A question as a screen defines it: padQuestion() adds `round`, `screen` and `at`. */
export type PadQuestionSpec = Omit<PadQuestion, 'round' | 'screen' | 'at'>;

/** class_dailies.pads: written only by presenters, one key per write. */
export interface PadsColumn {
	/** the question the pads show, or null when no screen has one open */
	now?: PadQuestion | null;
	/** by question key, this day: the board shows the answers (the eye, Show / Hide) */
	revealed?: Record<string, boolean>;
	/** (phase 2) ↺ bumps it */
	rounds?: Record<string, number>;
}

/**
 * The picked ids in the order picked, no repeats: 1 for 'one', 1 or more for 'many' (the server
 * caps it at MAX_PICKS). Never empty: no picks is `value: null`. `colors` only for ids still
 * picked.
 */
export interface AnswerValue {
	choices: string[];
	colors?: Record<string, ColorToken>;
}

/** How the last save of an answer was made: did the child choose themselves? */
export type AnswerBy = 'self' | 'helper' | 'board';

/** A row of `answers`. Exactly one of `person` and `guest` is set; the other is ''. */
export interface AnswerRecord extends RecordModel {
	/** YYYY-MM-DD: the day of the class_dailies record the question was read from */
	date: string;
	/** PadQuestion.key */
	question: string;
	/** Person.id (a student or teacher), or '' */
	person: string;
	/** GuestDaily.id (a guest's check-in for `date`), or '' */
	guest: string;
	/** the picks, or null: no answer */
	value: AnswerValue | null;
	round: number;
	by: AnswerBy | '';
	updated: string;
}

/**
 * Who answers: a student or teacher, or a guest as their check-in for today (any guest, with or
 * without a People record). Draw one with answererLook.
 */
export type Answerer = { person: Person; guest?: never } | { guest: GuestDaily; person?: never };

/** The key every map, queue and animation uses: 'p:<person id>' or 'g:<check-in id>'. */
export type AnswererKey = `p:${string}` | `g:${string}`;

/** An answerer's key. A person and a check-in can never share one (the prefix). */
export const answererKey = (answerer: Answerer): AnswererKey =>
	answerer.guest ? `g:${answerer.guest.id}` : `p:${answerer.person.id}`;

/** The key of the answerer an answers row was saved for (equals answererKey of them). */
export const rowKey = (row: Pick<AnswerRecord, 'person' | 'guest'>): AnswererKey =>
	row.guest ? `g:${row.guest}` : `p:${row.person}`;

/** The identity fields saved on a row: exactly one of them set. */
export const identityOf = (answerer: Answerer): { person: string; guest: string } =>
	answerer.guest
		? { person: '', guest: answerer.guest.id }
		: { person: answerer.person.id, guest: '' };

/** The pocket key for `lots` ("A lot of Feelings!"). No choice id can be it (CHOICE_ID). */
export const LOTS_POCKET = '*lots';

// --- Who is invited ---------------------------------------------------------------------------

type HereMap = ReadonlyMap<string, Pick<PersonDaily, 'here'>>;

/**
 * One attendance group as the board counts it: the present ones if anyone in the group is
 * marked present, else everyone not marked absent (attendance was skipped). The presenter's
 * activeStudents / activeTeachers rule.
 */
const presentOf = (group: Person[], dailyMap: HereMap) => {
	const here = (person: Person) => dailyMap.get(person.id)?.here;
	return group.some((person) => here(person) === 'present')
		? group.filter((person) => here(person) === 'present')
		: group.filter((person) => here(person) !== 'absent');
};

/**
 * Every guest checked in today, each as `{ guest }`, in check-in order (oldest first, whatever
 * the order of `guestDailies`): regular guests and earlier visitors without a People record. The
 * check-ins of people switched off, or no longer guests, are left out, as the guest screen does.
 * Also the "Guests today" group of "Who are you?". `guestDailies` must be today's only.
 */
export const guestAnswerers = (
	guestDailies: readonly GuestDaily[],
	peopleById: ReadonlyMap<string, Person>
): Answerer[] =>
	inCheckInOrder(visibleGuestDailies([...guestDailies], peopleById as Map<string, Person>)).map(
		(guest) => ({ guest })
	);

/**
 * Who is invited to answer, in the board's order (the picture row, the Helper bar, who can save
 * an answer):
 * - the students on the student page (active, not guests), present ones (or, while nobody in
 *   the group is marked present, everyone not marked absent);
 * - then the teachers, the same way;
 * - then (`who: 'present'` only) every guest checked in today (guestAnswerers).
 *
 * `people`: everyone, active or not (the board passes [...peopleById.values()]); students and
 * teachers keep its order. `dailyMap`: today's attendance by person id. `guestDailies`: today's
 * check-ins.
 */
export const invitedAnswerers = (
	who: PadWho,
	people: readonly Person[],
	dailyMap: HereMap,
	guestDailies: readonly GuestDaily[] = []
): Answerer[] => {
	const students = presentOf(studentsOf([...people]), dailyMap).map((person) => ({ person }));
	if (who === 'presentStudents') return students;
	const teachers = presentOf(teachersOf([...people]), dailyMap).map((person) => ({ person }));
	const peopleById = new Map(people.map((person) => [person.id, person]));
	return [...students, ...teachers, ...guestAnswerers(guestDailies, peopleById)];
};

/**
 * "Who are you?"'s students and teachers: every active one (never guests). Those marked absent
 * today are in `away` (students first), for the "Not here today" group at the very end, after
 * "Guests today" (guestAnswerers).
 */
export const listedPeople = (
	people: readonly Person[],
	dailyMap: HereMap
): { students: Person[]; teachers: Person[]; away: Person[] } => {
	const absent = (person: Person) => dailyMap.get(person.id)?.here === 'absent';
	const students = studentsOf([...people]);
	const teachers = teachersOf([...people]);
	return {
		students: students.filter((person) => !absent(person)),
		teachers: teachers.filter((person) => !absent(person)),
		away: [...students.filter(absent), ...teachers.filter(absent)]
	};
};

/** The invited answerer with this key, if they are invited. */
export const findAnswerer = (
	invited: readonly Answerer[],
	key: AnswererKey | string
): Answerer | undefined => invited.find((answerer) => answererKey(answerer) === key);

// --- Drawing an answerer ---------------------------------------------------------------------

export interface AnswererLook {
	key: AnswererKey;
	/** "Ms. Kay", "Arthur", "Grandma Rose" (a guest: as the guest screen shows them) */
	name: string;
	/** a picture URL, never empty (the default avatar when there is none) */
	picture: string;
	kind: 'student' | 'teacher' | 'guest';
}

/**
 * The name and picture of an answerer, as the rest of the presenter draws them: a person's own
 * picture; a guest's like Welcome and How Many People? (a regular guest's own picture, else the
 * icon picked at check-in, else the default avatar; the name typed at check-in for an earlier
 * visitor). `thumb`: SMALL_PICTURE for PocketBase's small copy (rows, bars, pockets).
 */
export const answererLook = (
	answerer: Answerer,
	peopleById: ReadonlyMap<string, Person>,
	icons: ReadonlyMap<string, IconRecord>,
	thumb?: typeof SMALL_PICTURE
): AnswererLook => {
	const key = answererKey(answerer);
	if (answerer.guest) {
		const person = guestPerson(answerer.guest, peopleById as Map<string, Person>);
		return {
			key,
			name: guestDisplayName(answerer.guest, person),
			picture: guestPictureUrl(person, icons.get(answerer.guest.avatar), thumb),
			kind: 'guest'
		};
	}
	const person = answerer.person;
	return {
		key,
		name: displayName(person),
		picture: recordFileUrl(person, person.avatar, thumb) || DEFAULT_AVATAR,
		kind: person.role === 'teacher' ? 'teacher' : 'student'
	};
};

/** The question asked about someone: promptFor with their name ("How does Arthur feel today?"). */
export const askFor = (question: Pick<PadQuestion, 'promptFor'>, name: string) =>
	question.promptFor.split('{name}').join(name);

// --- Answers -----------------------------------------------------------------------------------

/** The newer of two versions of a record: the larger `updated` wins; on a tie, the incoming one. */
export const newest = <T extends { updated?: string }>(known: T | undefined, incoming: T): T =>
	known && (known.updated ?? '') > (incoming.updated ?? '') ? known : incoming;

/** The picked ids of a value, without repeats or anything that isn't an id ([] for none). */
export const picksOf = (value: AnswerValue | null | undefined): string[] => {
	const choices = value && Array.isArray(value.choices) ? value.choices : [];
	return [...new Set(choices.filter((id) => typeof id === 'string' && CHOICE_ID.test(id)))];
};

/** True when the value has at least one pick (null and {choices: []} are no answer). */
export const hasPicks = (value: AnswerValue | null | undefined): value is AnswerValue =>
	picksOf(value).length > 0;

/** `choices` with the colours of the ids among them (no `colors` when none is left). */
const withColors = (choices: string[], colors: AnswerValue['colors'] | undefined): AnswerValue => {
	const kept = Object.entries(colors ?? {}).filter(([id]) => choices.includes(id));
	return kept.length ? { choices, colors: Object.fromEntries(kept) } : { choices };
};

/**
 * The current answers to a question, by answerer: from today's rows (`rows`), the ones of this
 * question and round, newest per answerer; no answer (null, no picks) is left out.
 */
export const currentAnswers = (
	rows: Iterable<AnswerRecord>,
	key: string,
	round: number
): Map<AnswererKey, AnswerValue> => {
	const latest = new Map<AnswererKey, AnswerRecord>();
	for (const row of rows) {
		if (row.question !== key || (row.round ?? 0) !== round) continue;
		const answerer = rowKey(row);
		latest.set(answerer, newest(latest.get(answerer), row));
	}
	const answers = new Map<AnswererKey, AnswerValue>();
	for (const [answerer, row] of latest) {
		const choices = picksOf(row.value);
		if (choices.length) answers.set(answerer, withColors(choices, row.value?.colors));
	}
	return answers;
};

/**
 * The value after a tap on choice `id`, or null when nothing is left picked (no answer). A
 * picked id is taken off. Otherwise it is added at the end: for 'one' it replaces the pick, for
 * 'many' it is added, with no limit. `colors` keeps the picked ids only. An id that isn't one of
 * the question's choices changes nothing.
 */
export const togglePick = (
	value: AnswerValue | null | undefined,
	id: string,
	question: Pick<PadQuestion, 'kind' | 'choices'>
): AnswerValue | null => {
	const choices = picksOf(value);
	let next: string[];
	if (choices.includes(id)) next = choices.filter((choice) => choice !== id);
	else if (question.choices.some((choice) => choice.id === id))
		next = question.kind === 'one' ? [id] : [...choices, id];
	else next = choices;
	return next.length ? withColors(next, value?.colors) : null;
};

/**
 * Where the board draws one answerer: [] for no answer; [LOTS_POCKET] when the question has
 * `lots` and the value has `lots.from` or more picks among its choices; else their picked ids
 * that are among the choices, in the choices' order. Ids that aren't choices never count. The
 * board's pockets, the Helper bar's badge and Me mode's "A lot of Feelings!" line all use it.
 */
export const pocketsOf = (
	value: AnswerValue | null | undefined,
	question: Pick<PadQuestion, 'choices' | 'lots'>
): string[] => {
	const picked = new Set(picksOf(value));
	const known = question.choices.filter((choice) => picked.has(choice.id)).map((c) => c.id);
	if (question.lots && known.length >= question.lots.from) return [LOTS_POCKET];
	return known;
};

/** True when the board draws this answer once, in the `lots` pocket ("A lot of Feelings!"). */
export const inLots = (
	value: AnswerValue | null | undefined,
	question: Pick<PadQuestion, 'choices' | 'lots'>
) => pocketsOf(value, question)[0] === LOTS_POCKET;

/**
 * The board's pockets: for each choice (in order), then LOTS_POCKET when the question has `lots`,
 * the invited answerers drawn there, in the board's order (`invited`). Every pocket is in the map,
 * empty ones too. An answerer with 1 to `lots.from - 1` picks is in every pocket they picked, so
 * the lengths can add up to more than the answerers; one with more is only under LOTS_POCKET.
 * Answers of answerers who aren't invited (absent, a check-in taken back) are left out. A tile's
 * number is `tally(...).get(id)?.length ?? 0`.
 */
export const tally = (
	answers: ReadonlyMap<AnswererKey, AnswerValue>,
	invited: readonly Answerer[],
	question: Pick<PadQuestion, 'choices' | 'lots'>
): Map<string, Answerer[]> => {
	const pockets = new Map<string, Answerer[]>(question.choices.map((choice) => [choice.id, []]));
	if (question.lots) pockets.set(LOTS_POCKET, []);
	for (const answerer of invited) {
		for (const pocket of pocketsOf(answers.get(answererKey(answerer)), question))
			pockets.get(pocket)?.push(answerer);
	}
	return pockets;
};

/**
 * The invited answerers with no current answer, guests included, in the board's order: the
 * pictures without a check, and where the Helper's Next → goes. Nothing ever waits on it.
 */
export const notAnswered = (
	invited: readonly Answerer[],
	answers: ReadonlyMap<AnswererKey, unknown>
): Answerer[] => invited.filter((answerer) => !answers.has(answererKey(answerer)));

// --- The open question -----------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

export type QuestionCheck =
	| { ok: true; question: PadQuestion }
	/** `newer`: from a newer version (a newer `v` or an unknown kind): the pad reloads once */
	| { ok: false; newer: boolean; problem: string };

/** Checks what a presenter published (pads.now): a PadQuestion this version can show, or why not. */
export const checkQuestion = (value: unknown): QuestionCheck => {
	const no = (problem: string, newer = false): QuestionCheck => ({ ok: false, newer, problem });
	if (!isObject(value)) return no('not an object');
	if (typeof value.v !== 'number') return no('no version');
	if (value.v > PADS_VERSION) return no(`version ${value.v} is newer than ${PADS_VERSION}`, true);
	if (value.v !== PADS_VERSION) return no(`unknown version ${value.v}`);
	if (typeof value.kind !== 'string') return no('no kind');
	if (!(PAD_KINDS as readonly string[]).includes(value.kind))
		return no(`unknown kind ${value.kind}`, true);
	if (
		typeof value.key !== 'string' ||
		value.key.length > QUESTION_KEY_MAX ||
		!QUESTION_KEY.test(value.key)
	)
		return no('bad key');
	for (const field of ['prompt', 'promptFor', 'layout', 'screen', 'at'] as const)
		if (typeof value[field] !== 'string') return no(`no ${field}`);
	if (value.hint !== undefined && typeof value.hint !== 'string') return no('bad hint');
	if (value.picture !== undefined && typeof value.picture !== 'string') return no('bad picture');
	if (value.who !== 'present' && value.who !== 'presentStudents') return no('bad who');
	if (!Number.isInteger(value.round) || (value.round as number) < 0) return no('bad round');
	if (!Array.isArray(value.choices) || value.choices.length === 0) return no('no choices');
	const ids = new Set<string>();
	for (const choice of value.choices) {
		if (!isObject(choice) || typeof choice.id !== 'string' || !CHOICE_ID.test(choice.id))
			return no('bad choice id');
		if (typeof choice.label !== 'string') return no(`no label for ${choice.id}`);
		if (choice.picture !== undefined && typeof choice.picture !== 'string')
			return no(`bad picture for ${choice.id}`);
		if (ids.has(choice.id)) return no(`choice ${choice.id} twice`);
		ids.add(choice.id);
	}
	if (value.lots !== undefined) {
		const lots = value.lots;
		if (
			!isObject(lots) ||
			!Number.isInteger(lots.from) ||
			(lots.from as number) < 1 ||
			typeof lots.label !== 'string'
		)
			return no('bad lots');
	}
	return { ok: true, question: value as unknown as PadQuestion };
};

/** True when `value` is a PadQuestion this version can show (see checkQuestion for why not). */
export const validQuestion = (value: unknown): value is PadQuestion => checkQuestion(value).ok;

/** The layout a pad draws: the question's, if this version draws it, else 'tiles'. */
export const drawnLayout = (question: Pick<PadQuestion, 'layout'>): PadLayout =>
	BUILT_LAYOUTS.includes(question.layout) ? question.layout : 'tiles';

/**
 * class_dailies.pads as it can be read safely: `now` only when it is a valid question (else
 * null), `revealed` and `rounds` only with values of the right type. Anything else is dropped.
 */
export const padsColumn = (value: unknown): PadsColumn => {
	if (!isObject(value)) return { now: null, revealed: {}, rounds: {} };
	const entries = (raw: unknown, keep: (v: unknown) => boolean) =>
		isObject(raw) ? Object.fromEntries(Object.entries(raw).filter(([, v]) => keep(v))) : {};
	return {
		now: validQuestion(value.now) ? value.now : null,
		revealed: entries(value.revealed, (v) => typeof v === 'boolean') as Record<string, boolean>,
		rounds: entries(value.rounds, (v) => Number.isInteger(v) && (v as number) >= 0) as Record<
			string,
			number
		>
	};
};

/**
 * The question the pads show: `pads.now` of the class_dailies record, only if that record is
 * today's (a pad never shows yesterday's question) and the question is valid; else null.
 */
export const openQuestion = (
	classDaily: { date?: string; pads?: unknown } | null | undefined,
	today: string
): PadQuestion | null =>
	classDaily && classDaily.date === today ? (padsColumn(classDaily.pads).now ?? null) : null;

/** True when the board shows the answers to question `key` (the eye's Show). */
export const isRevealed = (pads: unknown, key: string) => padsColumn(pads).revealed?.[key] === true;

/** The round of question `key` (0 until phase 2's ↺). */
export const roundOf = (pads: unknown, key: string) => padsColumn(pads).rounds?.[key] ?? 0;
