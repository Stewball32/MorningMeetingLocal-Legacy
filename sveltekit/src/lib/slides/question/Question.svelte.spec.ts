// The Question of the Day slide in a page (jsdom), with today's answers and the questions faked:
// Random and Find, the saved pick, the question with the picture row and the Yes and No columns,
// Show, the sheet, Change question and its confirm, the pads, the follow-up (page 1), → and ←, and
// a server without the questions collection. Sizes, real taps and the video are checked in the
// browsers.
import { ClientResponseError, type RecordSubscription } from 'pocketbase';
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	ClassDaily,
	GuestDaily,
	IconRecord,
	Person,
	PersonDaily,
	QuestionRecord
} from '#lib/pb/types.ts';
import { AnswerQueue, type SaveAnswer } from '#lib/pads/answers.ts';
import { LiveAnswers } from '#lib/pads/liveAnswers.svelte.ts';
import { FEELINGS_QUESTION } from '#lib/pads/feelings.ts';
import type { AnswerRecord, PadQuestion, PadsColumn } from '#lib/pads/protocol.ts';
import type { QuestionDay } from '#lib/questions.ts';
import { saveStatus, clearSaveError } from '#lib/present/saveStatus.svelte.ts';
import type { QuestionsSource } from './liveQuestions.svelte.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
// jsdom has no getAnimations (animate:flip asks a leaving avatar for its animations)
if (!Element.prototype.getAnimations) Element.prototype.getAnimations = () => [];
// the math sounds: nothing plays in jsdom
vi.mock('#lib/sounds.ts', () => ({ updateSound: vi.fn() }));

const Question = (await import('./+slide.svelte')).default;
const { updateSound } = await import('#lib/sounds.ts');

const DAY = '2026-11-30';
const person = (id: string, name: string, role: Person['role'], extra: Partial<Person> = {}) =>
	({
		id,
		collectionId: 'pbc_people',
		collectionName: 'people',
		name,
		role,
		title: '',
		pronoun: '',
		avatar: `${id}_pic.png`,
		is_guest: false,
		active: true,
		...extra
	}) as Person;
const ann = person('ann', 'Ann', 'student');
const bob = person('bob', 'Bob', 'student');
const cy = person('cy', 'Cy', 'student');
const kay = person('kay', 'Kay', 'teacher', { title: 'Ms.' });
const everyone = [ann, bob, cy, kay];
const here = (p: Person, value: PersonDaily['here']): [string, PersonDaily] => [
	p.id,
	{ id: `d-${p.id}`, date: DAY, person: p.id, here: value } as PersonDaily
];
const nanaIn = {
	id: 'g-nana',
	collectionId: 'pbc_guest_dailies',
	collectionName: 'guest_dailies',
	date: DAY,
	here: '',
	name: 'Nana',
	avatar: '',
	pronoun: '',
	person: '',
	created: `${DAY} 09:00:01.000Z`,
	updated: `${DAY} 09:00:01.000Z`
} as GuestDaily;

const ID = {
	snow: 'snow00000000001',
	pet: 'pet000000000001',
	turkey: 'turkey000000001',
	video: 'video0000000001'
};
const questionOf = (id: string, text: string, fields: Partial<QuestionRecord> = {}) =>
	({
		id,
		collectionId: 'pbc_questions',
		collectionName: 'questions',
		text,
		random: true,
		media: 'none',
		image: '',
		video: '',
		last_asked: '',
		...fields
	}) as QuestionRecord;
const QUESTIONS = [
	questionOf(ID.turkey, 'Are you excited for Thanksgiving?', { random: false }),
	questionOf(ID.pet, 'Do you have a pet?', { last_asked: '2026-11-20' }),
	questionOf(ID.snow, 'Do you like snow?', { media: 'picture', image: 'snow_x.png' })
];

let stamp = 0;
const nextStamp = () => `${DAY} 09:30:${String(++stamp).padStart(2, '0')}.000Z`;
/** an answers row: `who` is 'p:<id>' or 'g:<check-in id>' */
const answerRow = (who: string, question: string, choice: string | null): AnswerRecord => {
	const [kind, id] = who.split(':');
	return {
		id: `r-${id}-${question.slice(5, 9)}`,
		collectionId: 'pbc_1795344911',
		collectionName: 'answers',
		date: DAY,
		question,
		person: kind === 'p' ? id : '',
		guest: kind === 'g' ? id : '',
		value: choice ? { choices: [choice] } : null,
		round: 0,
		by: 'self',
		updated: nextStamp()
	};
};

const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve();
	await tick();
	for (let i = 0; i < 10; i++) await Promise.resolve();
	await tick();
};
/** longer than a double tap (0.4 s) */
const afterHold = () => new Promise((done) => setTimeout(done, 450));

interface Options {
	day?: QuestionDay | null;
	rows?: AnswerRecord[];
	pads?: PadsColumn | null;
	questions?: QuestionRecord[];
	arrived?: boolean;
	/** no questions collection (migration 9 isn't applied) */
	missing?: boolean;
	/** no answers collection either */
	noAnswers?: boolean;
	/** saving a last_asked (default: saved, and the questions follow, as LiveList does) */
	saveAsked?: (id: string, date: string) => Promise<unknown>;
}

function setup(options: Options = {}) {
	const server = new Map((options.rows ?? []).map((row) => [row.id, row]));
	let onChange: ((event: RecordSubscription<AnswerRecord>) => void) | undefined;
	const load = vi.fn(async () => {
		if (options.noAnswers) throw new ClientResponseError({ status: 404 });
		return [...server.values()];
	});
	const watch = vi.fn(async (_c: string, w: { onChange: typeof onChange & object }) => {
		onChange = w.onChange;
		return async () => {};
	});
	const saves: SaveAnswer[] = [];
	const save = vi.fn(async (request: SaveAnswer) => {
		saves.push(request);
		const who = request.answerer.guest
			? `g:${request.answerer.guest.id}`
			: `p:${request.answerer.person.id}`;
		const row = {
			...answerRow(who, request.question, null),
			value: request.value,
			by: request.by
		};
		server.set(row.id, row);
		queueMicrotask(() => onChange?.({ action: 'update', record: row }));
		return row;
	});
	const answers = new LiveAnswers({
		date: DAY,
		queue: new AnswerQueue({ save, visible: () => true }),
		load,
		watch: watch as unknown as typeof import('#lib/pb/live.ts').watchCollection,
		today: () => DAY,
		onDayChanged: vi.fn()
	});
	const questions: { -readonly [K in keyof QuestionsSource]: QuestionsSource[K] } = $state({
		items: options.missing ? [] : (options.questions ?? QUESTIONS),
		ready: !options.missing,
		missing: !!options.missing,
		start: vi.fn(),
		stop: vi.fn()
	});

	let classDaily = {
		id: 'cd1',
		collectionId: 'pbc_class_dailies',
		collectionName: 'class_dailies',
		date: DAY,
		slide: 2,
		attendance: {},
		calendar: {},
		pads: options.pads ?? null,
		question: options.day ?? null
	} as ClassDaily;
	const writes: { column: string; partial: Record<string, unknown> }[] = [];
	const saveAsked = vi.fn(
		options.saveAsked ??
			(async (id: string, date: string) => {
				// (the live list follows the save)
				questions.items = questions.items.map((question) =>
					question.id === id ? { ...question, last_asked: date } : question
				);
				return {};
			})
	);
	const props = {
		peopleById: new Map(everyone.map((p) => [p.id, p])),
		personDailyMap: new Map([
			here(ann, 'present'),
			here(bob, 'present'),
			here(cy, 'absent'),
			here(kay, 'present')
		]),
		guestDailies: [nanaIn],
		guestAvatarMap: new Map<string, IconRecord>(),
		videoMap: new Map(),
		classDaily,
		arrived: options.arrived ?? true,
		slideLeft: vi.fn(),
		slideRight: vi.fn(),
		// the presenter's ClassDailySync: the change shows at once (keys merged into the column)
		updateClassDailySlide: vi.fn(async (column: string, partial: Partial<ClassDaily>) => {
			writes.push({ column, partial: partial as Record<string, unknown> });
			const record = classDaily as unknown as Record<string, unknown>;
			const before = (record[column] ?? {}) as Record<string, unknown>;
			classDaily = { ...classDaily, [column]: { ...before, ...partial } } as ClassDaily;
			queueMicrotask(() => view.rerender({ classDaily }));
		}),
		answers,
		questions,
		saveAsked,
		reload: vi.fn()
	};
	const view = render(Question, { props });
	return {
		view,
		props,
		writes,
		saves,
		questions,
		saveAsked,
		/** a change from elsewhere (a pad), as realtime brings it */
		live: (record: AnswerRecord) => {
			server.set(record.id, record);
			onChange?.({ action: 'update', record });
		},
		/** another presenter changed the day's record */
		setDay: async (fields: Partial<ClassDaily>) => {
			classDaily = { ...classDaily, ...fields };
			await view.rerender({ classDaily });
			await settle();
		},
		get classDaily() {
			return classDaily;
		},
		dayWritten: () =>
			writes.filter((w) => w.column === 'question').reduce((a, w) => ({ ...a, ...w.partial }), {})
	};
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector);
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const click = async (selector: string) => {
	const element = q(selector);
	if (!element) throw new Error(`nothing to tap: ${selector}`);
	await fireEvent.click(element);
	await settle();
};
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const pocket = (id: string) =>
	all(`div[data-pocket="${id}"] > [data-avatar-key]`).map((e) => e.dataset.avatarKey);
const countOf = (id: string) => text(`[data-yesno="${id}"] [data-tile-count]`);
const checked = () =>
	all('[data-row-key][data-answered="true"]').map((e) => e.getAttribute('data-row-key'));

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${DAY}T09:00:00`));
	sessionStorage.clear();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	document.body.innerHTML = '';
});

describe('Question of the Day: picking today’s question', () => {
	it('with none picked: the title, Random question and Find a question', async () => {
		const t = setup();
		await settle();
		expect(text('[data-question-start] h1')).toBe('Question of the Day');
		expect(q('[data-random-question]')?.textContent).toContain('Random question');
		expect(q('[data-find-a-question]')?.textContent).toContain('Find a question');
		expect(t.writes).toHaveLength(0);
	});

	it('Random picks a question in random picks, never asked first; saved for every screen, asked today', async () => {
		const t = setup();
		await settle();
		await click('[data-random-question]');
		expect(t.dayWritten()).toEqual({
			id: ID.snow,
			asked: [ID.snow],
			followUp: null,
			askedBefore: { [ID.snow]: '' }
		});
		await settle();
		expect(t.saveAsked).toHaveBeenCalledWith(ID.snow, DAY);
		await settle();
		expect(text('[data-question-text]')).toBe('Do you like snow?');
		expect(q('[data-question-picture]')?.getAttribute('src')).toContain('snow_x.png');
	});

	it('Find lists every question (seasonal too) with when it was asked; the search narrows; a tap picks', async () => {
		const t = setup();
		await settle();
		await click('[data-find-a-question]');
		expect(q('[data-find-question]')?.getAttribute('role')).toBe('dialog');
		expect(all('[data-find-question-id]').map((e) => e.dataset.findQuestionId)).toEqual([
			ID.turkey,
			ID.pet,
			ID.snow
		]);
		expect(text(`[data-find-question-id="${ID.turkey}"]`)).toContain('Not in random picks');
		expect(text(`[data-find-question-id="${ID.pet}"] [data-find-asked]`)).toBe('Asked Nov 20');
		expect(text(`[data-find-question-id="${ID.snow}"] [data-find-asked]`)).toBe('Never asked');
		const search = q('[data-find-search]') as HTMLInputElement;
		await fireEvent.input(search, { target: { value: 'thanks' } });
		await settle();
		expect(all('[data-find-question-id]').map((e) => e.dataset.findQuestionId)).toEqual([
			ID.turkey
		]);
		// typing ← → in the search moves the caret: the slide doesn't page
		await fireEvent.keyDown(search, { key: 'ArrowLeft' });
		expect(t.props.slideLeft).not.toHaveBeenCalled();
		await click(`[data-find-question-id="${ID.turkey}"]`);
		expect(q('[data-find-question]')).toBeNull();
		expect(t.dayWritten()).toMatchObject({ id: ID.turkey });
		await settle();
		expect(t.saveAsked).toHaveBeenCalledWith(ID.turkey, DAY);
	});

	it('Find closes with its button, a tap outside or Escape, without a change', async () => {
		const t = setup();
		await settle();
		await click('[data-find-a-question]');
		await click('[data-find-close]');
		expect(q('[data-find-question]')).toBeNull();
		await click('[data-find-a-question]');
		await click('[data-find-backdrop]');
		expect(q('[data-find-question]')).toBeNull();
		await click('[data-find-a-question]');
		await fireEvent.keyDown(q('[data-find-question]')!, { key: 'Escape' });
		await settle();
		expect(q('[data-find-question]')).toBeNull();
		expect(t.writes).toHaveLength(0);
	});

	it('says so when nothing is in random picks (Find still works), or there are no questions', async () => {
		setup({ questions: [QUESTIONS[0]] });
		await settle();
		expect((q('[data-random-question]') as HTMLButtonElement).disabled).toBe(true);
		expect(text('[data-question-note]')).toBe('No question is in random picks. Use Find.');
		document.body.innerHTML = '';
		setup({ questions: [] });
		await settle();
		expect(text('[data-question-note]')).toBe('No questions yet. Add some on the Questions page.');
	});

	it('follows a pick made on another presenter, live', async () => {
		const t = setup();
		await settle();
		await t.setDay({ question: { id: ID.pet, asked: [ID.pet] } });
		expect(text('[data-question-text]')).toBe('Do you have a pet?');
	});

	it("today's question deleted: says so, with Random and Find", async () => {
		setup({ day: { id: 'gone00000000001', asked: ['gone00000000001'] } });
		await settle();
		expect(text('[data-question-start] p')).toBe("Today's question was deleted. Pick another one.");
		expect(q('[data-random-question]')).not.toBeNull();
	});

	it('a question changed before anyone answered gets its date back (it stays in today’s picks)', async () => {
		const t = setup();
		await settle();
		await click('[data-random-question]');
		await settle();
		expect(t.saveAsked.mock.calls).toEqual([[ID.snow, DAY]]);
		// nobody answered the snow: Random again, at once (no confirm)
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		await settle();
		expect(t.dayWritten()).toEqual({
			id: ID.pet,
			asked: [ID.snow, ID.pet],
			followUp: null,
			askedBefore: { [ID.snow]: '', [ID.pet]: '2026-11-20' }
		});
		expect(t.saveAsked.mock.calls).toEqual([
			[ID.snow, DAY],
			[ID.snow, ''],
			[ID.pet, DAY]
		]);
		expect(t.questions.items.map((q) => [q.id, q.last_asked])).toEqual([
			[ID.turkey, ''],
			[ID.pet, DAY],
			[ID.snow, '']
		]);
		// picked again with Find: today again, and its date from before is kept
		await click('[data-change-question-button]');
		await click('[data-change="find"]');
		await click(`[data-find-question-id="${ID.snow}"]`);
		await settle();
		expect(t.dayWritten()).toMatchObject({
			id: ID.snow,
			askedBefore: { [ID.snow]: '', [ID.pet]: '2026-11-20' }
		});
		expect(t.saveAsked.mock.calls.slice(3)).toEqual([
			[ID.pet, '2026-11-20'],
			[ID.snow, DAY]
		]);
	});

	it('a question someone answered keeps today as its date when it is changed', async () => {
		const t = setup({
			day: { id: ID.snow, asked: [ID.snow], askedBefore: { [ID.snow]: '' } },
			rows: [answerRow('p:ann', `qotd:${ID.snow}`, 'yes')],
			questions: QUESTIONS.map((q) => (q.id === ID.snow ? { ...q, last_asked: DAY } : q))
		});
		await settle();
		expect(t.saveAsked).not.toHaveBeenCalled();
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		await click('[data-confirm-yes]');
		await settle();
		expect(t.saveAsked.mock.calls).toEqual([[ID.pet, DAY]]);
	});

	it("a date that couldn't be saved says so, and is saved once PocketBase is back", async () => {
		let down = true;
		const t = setup({
			saveAsked: async () => {
				if (down) throw new ClientResponseError({ status: 0 });
				return {};
			}
		});
		await settle();
		clearSaveError();
		await click('[data-random-question]');
		await settle();
		expect(saveStatus.message).toBe(
			"The date this question was asked wasn't saved: can't reach PocketBase. It will be saved as soon as PocketBase is back."
		);
		expect(t.saveAsked).toHaveBeenCalledTimes(1);
		// back: the questions load again (LiveList after a reconnect), and it is sent again
		down = false;
		t.questions.items = [...t.questions.items];
		await settle();
		expect(t.saveAsked).toHaveBeenCalledTimes(2);
		expect(t.saveAsked).toHaveBeenLastCalledWith(ID.snow, DAY);
		expect(saveStatus.message).toBe('');
	});

	it('a load puts right a date a pick on another presenter left unsaved', async () => {
		const t = setup({
			day: { id: ID.pet, asked: [ID.pet], askedBefore: { [ID.pet]: '2026-11-20' } }
		});
		await settle();
		expect(t.saveAsked.mock.calls).toEqual([[ID.pet, DAY]]);
	});

	it('a pick after midnight reloads the page instead of saving it for yesterday', async () => {
		const t = setup();
		await settle();
		vi.setSystemTime(new Date('2026-12-01T00:00:05'));
		await click('[data-random-question]');
		expect(t.props.reload).toHaveBeenCalled();
		expect(t.writes).toHaveLength(0);
	});
});

describe('Question of the Day: the question on the board', () => {
	const snowDay = { id: ID.snow, asked: [ID.snow] };
	const key = `qotd:${ID.snow}`;

	it('the picture row (present students, teachers, then guests), Yes and No columns empty and hidden', async () => {
		setup({ day: snowDay });
		await settle();
		expect(all('[data-row-key]').map((e) => e.dataset.rowKey)).toEqual([
			'p:ann',
			'p:bob',
			'p:kay',
			'g:g-nana'
		]);
		expect(q('[data-question-board]')?.dataset.questionBoard).toBe('hidden');
		expect(all('[data-yesno]').map((e) => e.dataset.yesno)).toEqual(['yes', 'no']);
		expect(q('[data-yesno="yes"] [data-mark="yes"]')).not.toBeNull();
		expect(q('[data-yesno="no"] [data-mark="no"]')).not.toBeNull();
		expect(q('[data-tile-count]')).toBeNull();
		expect(q('[data-eye]')?.getAttribute('aria-label')).toBe('Show the answers');
	});

	it('before Show only the silent checks; after it each picture in its column, with a count', async () => {
		const t = setup({
			day: snowDay,
			rows: [
				answerRow('p:ann', key, 'yes'),
				answerRow('p:kay', key, 'no'),
				answerRow('g:g-nana', key, 'yes'),
				// another question's answer, and an absent student's: never drawn
				answerRow('p:bob', 'qotd:pet000000000001', 'yes'),
				answerRow('p:cy', key, 'no')
			]
		});
		await settle();
		expect(checked()).toEqual(['p:ann', 'p:kay', 'g:g-nana']);
		// the checks are blue: a green one would look like Yes's
		expect(all('[data-row-key] [data-check]').map((e) => e.style.backgroundColor)).toEqual([
			'rgb(59, 127, 212)',
			'rgb(59, 127, 212)',
			'rgb(59, 127, 212)'
		]);
		expect(pocket('yes')).toEqual([]);
		await afterHold();
		await click('[data-eye]');
		expect(t.writes.at(-1)).toEqual({ column: 'pads', partial: { revealed: { [key]: true } } });
		await settle();
		expect(pocket('yes')).toEqual(['p:ann', 'g:g-nana']);
		expect(pocket('no')).toEqual(['p:kay']);
		expect(countOf('yes')).toBe('2');
		expect(countOf('no')).toBe('1');
	});

	it('the sheet: a big Yes and No; one pick, the other switches, the same again takes it off', async () => {
		const t = setup({ day: snowDay });
		await settle();
		await click('[data-row-key="p:bob"]');
		expect(text('#feelings-sheet-prompt')).toBe('Bob: Do you like snow?');
		expect(all('[data-sheet-face]').map((e) => e.dataset.sheetFace)).toEqual(['yes', 'no']);
		expect(q('[data-sheet-away]')).toBeNull();
		await afterHold();
		await click('[data-sheet-face="yes"]');
		expect(all('[data-sheet-face][aria-pressed="true"]').map((e) => e.dataset.sheetFace)).toEqual([
			'yes'
		]);
		await afterHold();
		await click('[data-sheet-face="no"]');
		await afterHold();
		await click('[data-sheet-face="no"]');
		await settle();
		expect(t.saves.map((s) => s.value)).toEqual([{ choices: ['yes'] }, { choices: ['no'] }, null]);
		expect(t.saves[0]).toMatchObject({ question: key, by: 'board', date: DAY });
		await afterHold();
		await click('[data-sheet-done]');
		expect(q('[data-sheet]')).toBeNull();
	});

	it('a tap on a column picks nothing: "Tap your picture first!"', async () => {
		setup({ day: snowDay });
		await settle();
		await click('[data-yesno-heading="yes"]');
		expect(text('[data-question-hint]')).toBe('Tap your picture first!');
		expect(q('[data-sheet]')).toBeNull();
	});

	it('publishes the question for the pads (yes/no, its small picture), and takes it off when it goes', async () => {
		const t = setup({ day: snowDay, pads: { now: null } });
		await settle();
		const now = t.writes.find((w) => w.column === 'pads' && 'now' in w.partial)?.partial
			.now as PadQuestion;
		expect(now).toMatchObject({
			key,
			kind: 'one',
			layout: 'yesno',
			prompt: 'Do you like snow?',
			promptFor: '{name}: Do you like snow?'
		});
		expect(now.choices.map((c) => c.id)).toEqual(['yes', 'no']);
		expect(now.picture).toContain('snow_x.png?thumb=100x100');
		t.view.unmount();
		expect(t.writes.at(-1)).toEqual({ column: 'pads', partial: { now: null } });
	});

	it('a question picked on another presenter is shown, but only a pick or an arrow here takes the pads', async () => {
		// this presenter arrived by an arrow on the snow: it takes the pads
		const feelings = {
			...FEELINGS_QUESTION,
			round: 0,
			screen: 'otherscreen01',
			at: `${DAY}T09:00:00.000Z`
		} as PadQuestion;
		const t = setup({ day: snowDay, pads: { now: null }, arrived: true });
		await settle();
		const nowWrites = () =>
			t.writes
				.filter((w) => w.column === 'pads' && 'now' in w.partial)
				.map((w) => (w.partial.now as PadQuestion | null)?.key ?? null);
		expect(nowWrites()).toEqual([key]);
		// another presenter puts Feelings back on the pads, then picks the pet: shown here, and
		// the pads are left alone
		await t.setDay({ pads: { now: feelings } });
		await t.setDay({ question: { id: ID.pet, asked: [ID.snow, ID.pet] } });
		expect(text('[data-question-text]')).toBe('Do you have a pet?');
		expect(nowWrites()).toEqual([key]);
		// a pick here takes them
		await click('[data-change-question-button]');
		await click('[data-change="find"]');
		await click(`[data-find-question-id="${ID.turkey}"]`);
		await settle();
		expect(nowWrites()).toEqual([key, `qotd:${ID.turkey}`]);
	});

	it('Change question with answers asks first ("Ann and 1 other…"); Keep it changes nothing', async () => {
		const t = setup({
			day: snowDay,
			rows: [
				answerRow('p:ann', key, 'yes'),
				answerRow('p:kay', key, 'no'),
				answerRow('p:bob', key, 'no')
			]
		});
		await settle();
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		expect(text('[data-confirm-change] p')).toBe('Ann and 2 others answered this one. Change it?');
		await click('[data-confirm-no]');
		expect(q('[data-confirm-change]')).toBeNull();
		expect(t.writes.filter((w) => w.column === 'question')).toHaveLength(0);
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		await click('[data-confirm-yes]');
		// Random again: another one (the pet), the old one still listed as asked today
		expect(t.dayWritten()).toEqual({
			id: ID.pet,
			asked: [ID.snow, ID.pet],
			followUp: null,
			askedBefore: { [ID.pet]: '2026-11-20' }
		});
		await settle();
		expect(text('[data-question-text]')).toBe('Do you have a pet?');
		// the new question starts empty and hidden
		expect(checked()).toEqual([]);
		expect(q('[data-question-board]')?.dataset.questionBoard).toBe('hidden');
	});

	it('Change question → Find: the confirm comes when another question is tapped', async () => {
		const t = setup({ day: snowDay, rows: [answerRow('p:ann', key, 'yes')] });
		await settle();
		await click('[data-change-question-button]');
		await click('[data-change="find"]');
		expect(q('[data-confirm-change]')).toBeNull();
		expect(text(`[data-find-question-id="${ID.snow}"]`)).toContain("Today's question");
		// the same question: nothing changes
		await click(`[data-find-question-id="${ID.snow}"]`);
		expect(q('[data-find-question]')).toBeNull();
		await click('[data-change-question-button]');
		await click('[data-change="find"]');
		await click(`[data-find-question-id="${ID.turkey}"]`);
		expect(text('[data-confirm-change] p')).toBe('Ann answered this one. Change it?');
		await click('[data-confirm-yes]');
		expect(t.dayWritten()).toMatchObject({ id: ID.turkey });
	});

	it('no answers yet: changes without asking', async () => {
		const t = setup({ day: snowDay });
		await settle();
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		expect(q('[data-confirm-change]')).toBeNull();
		expect(t.dayWritten()).toMatchObject({ id: ID.pet });
	});

	it('Random again with no other question in random picks says so and keeps the question', async () => {
		const t = setup({ day: snowDay, questions: [QUESTIONS[0], QUESTIONS[2]] });
		await settle();
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		expect(text('[data-question-hint]')).toBe('No other question is in random picks.');
		expect(t.writes.filter((w) => w.column === 'question')).toHaveLength(0);
	});

	it("Random again's line goes with its question: changed on another presenter, or deleted", async () => {
		const t = setup({ day: snowDay, questions: [QUESTIONS[0], QUESTIONS[2]] });
		await settle();
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		expect(text('[data-question-hint]')).toBe('No other question is in random picks.');
		// another presenter picks the turkey: its board has the usual line
		await t.setDay({ question: { id: ID.turkey, asked: [ID.snow, ID.turkey] } });
		expect(text('[data-question-text]')).toBe('Are you excited for Thanksgiving?');
		expect(text('[data-question-hint]')).toBe('Tap your picture, then Yes or No.');
		// back to the snow, Random again says it again; then the snow is deleted
		await t.setDay({ question: { id: ID.snow, asked: [ID.snow, ID.turkey] } });
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		expect(text('[data-question-hint]')).toBe('No other question is in random picks.');
		t.questions.items = [QUESTIONS[0]];
		await settle();
		expect(text('[data-question-start] p')).toBe("Today's question was deleted. Pick another one.");
		// the start page's own line, not the old one (no question is left in random picks)
		expect(text('[data-question-note]')).toBe('No question is in random picks. Use Find.');
	});

	it('a tap on → while "Change it?" is open pages at once; the question stays', async () => {
		const t = setup({ day: snowDay, rows: [answerRow('p:ann', key, 'yes')] });
		await settle();
		await click('[data-change-question-button]');
		await click('[data-change="random"]');
		expect(q('[data-confirm-change]')).not.toBeNull();
		await click('[data-nav-arrows] button:last-child');
		expect(q('[data-confirm-change]')).toBeNull();
		expect(q('[data-follow-up]')).not.toBeNull();
		expect(t.dayWritten()).toMatchObject({ page: 1 });
		expect(t.dayWritten()).not.toHaveProperty('id');
	});
});

describe('Question of the Day: → and ←, and the follow-up (page 1)', () => {
	const snowDay = { id: ID.snow, asked: [ID.snow] };
	const key = `qotd:${ID.snow}`;

	it('→ and ← never wait: page 0 → page 1 → the end; ← back, then the Calendar', async () => {
		const t = setup({ day: snowDay });
		await settle();
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		await settle();
		expect(t.dayWritten()).toMatchObject({ page: 1 });
		expect(q('[data-follow-up]')).not.toBeNull();
		expect(q('[data-question-board]')).toBeNull();
		await click('[data-nav-arrows] button:first-child');
		expect(q('[data-question-board]')).not.toBeNull();
		await click('[data-nav-arrows] button:first-child');
		expect(t.props.slideLeft).toHaveBeenCalledTimes(1);
	});

	it('with no question picked: "Pick a question first!", and → still goes on', async () => {
		const t = setup();
		await settle();
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		await settle();
		expect(text('[data-follow-up-none]')).toContain('Pick a question first!');
		await fireEvent.keyDown(window, { key: 'ArrowLeft' });
		await settle();
		expect(q('[data-question-start]')).not.toBeNull();
		expect(t.props.slideLeft).not.toHaveBeenCalled();
	});

	it('today\'s question deleted: "Pick a question first!" too, nothing written for it, → goes on', async () => {
		const gone = 'gone00000000001';
		const t = setup({
			day: { id: gone, asked: [gone], page: 1 },
			rows: [answerRow('p:ann', `qotd:${gone}`, 'yes')]
		});
		await settle();
		expect(text('[data-follow-up-none]')).toContain('Pick a question first!');
		expect(q('[data-follow-up]')).toBeNull();
		expect(t.writes).toEqual([]);
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		await settle();
		expect(t.props.slideRight).toHaveBeenCalledTimes(1);
		await fireEvent.keyDown(window, { key: 'ArrowLeft' });
		await settle();
		expect(text('[data-question-start] p')).toBe("Today's question was deleted. Pick another one.");
	});

	it('opening it shows the answers (Show, once), the Yes people left and the No people right', async () => {
		const t = setup({
			day: { ...snowDay, page: 1 },
			rows: [
				answerRow('p:ann', key, 'yes'),
				answerRow('p:bob', key, 'yes'),
				answerRow('p:kay', key, 'no')
			]
		});
		await settle();
		const reveal = t.writes.filter((w) => w.column === 'pads' && 'revealed' in w.partial);
		expect(reveal).toEqual([{ column: 'pads', partial: { revealed: { [key]: true } } }]);
		expect(text('[data-follow-up] h1')).toBe('Do more people say Yes or No?');
		expect(text('[data-follow-up-question]')).toBe('Do you like snow?');
		// (the pads show "Look at the board!": nothing is published on page 1)
		expect(t.writes.some((w) => w.column === 'pads' && w.partial.now)).toBe(false);
		// the boxes' places for the answers are saved for every screen
		const followUp = t.dayWritten() as { followUp?: Record<string, number> };
		expect(followUp.followUp?.oneOptDist).toBeTypeOf('number');
		expect(followUp.followUp?.twoOptDist).toBeTypeOf('number');
	});

	it('the boxes: the counts and the sign, checked with the math sounds; all three right: the line', async () => {
		const t = setup({
			day: { ...snowDay, page: 1, followUp: { oneOptDist: 0.01, twoOptDist: 0.01 } },
			rows: [
				answerRow('p:ann', key, 'yes'),
				answerRow('p:bob', key, 'yes'),
				answerRow('p:kay', key, 'no')
			]
		});
		await settle();
		const box = (name: string) =>
			q(`[data-follow-up-box="${name}"] [data-scope="popover"][data-part="trigger"]`)!;
		const pickIn = async (name: string, label: string) => {
			await fireEvent.click(box(name));
			await settle();
			const option = all('[data-scope="popover"][data-part="content"] button').find((b) =>
				b.textContent?.replace(/\s+/g, ' ').trim().startsWith(label)
			);
			if (!option) throw new Error(`no option ${label} in ${name}`);
			await fireEvent.click(option);
			await settle();
		};
		await pickIn('yes', '3');
		expect(updateSound).toHaveBeenLastCalledWith('yes-guess', 'incorrect');
		await pickIn('yes', '2');
		expect(updateSound).toHaveBeenLastCalledWith('yes-guess', 'correct');
		await pickIn('no', '1');
		await fireEvent.click(box('sign'));
		await settle();
		expect(
			all('[data-sign-option]').map((e) => e.textContent?.replace(/\s+/g, ' ').trim())
		).toEqual(['> more than', '< fewer than', '= the same as']);
		await fireEvent.click(q('[data-sign-option="<"]')!.closest('button')!);
		await settle();
		expect(updateSound).toHaveBeenLastCalledWith('sign-guess', 'incorrect');
		expect(q('[data-follow-up-line]')).toBeNull();
		await fireEvent.click(box('sign'));
		await settle();
		await fireEvent.click(q('[data-sign-option=">"]')!.closest('button')!);
		await settle();
		expect(text('[data-follow-up-line]')).toBe('More people said Yes!');
		expect(t.dayWritten()).toMatchObject({
			followUp: { oneGuesses: [2, 3], twoGuesses: [1], signGuesses: ['>', '<'] }
		});
	});

	it('0 and 0 is the same: → fills in the answers (Yes, No, the sign), then the line', async () => {
		setup({ day: { ...snowDay, page: 1, followUp: { oneOptDist: 0.5, twoOptDist: 0.5 } } });
		await settle();
		for (let i = 0; i < 3; i++) {
			await fireEvent.keyDown(window, { key: 'ArrowRight' });
			await settle();
		}
		expect(q('[data-follow-up-sign]')?.dataset.followUpSign).toBe('=');
		expect(text('[data-follow-up-line]')).toBe('The same number said Yes and No!');
	});
});

describe('Question of the Day: a server without it', () => {
	it("without the questions collection: says it isn't set up, writes nothing, → and ← work", async () => {
		const t = setup({ missing: true, day: null });
		await settle();
		expect(text('[data-question-missing]')).toContain(
			"The Question of the Day isn't set up on this server yet."
		);
		expect(q('[data-pads-rail]')).toBeNull();
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		await settle();
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		await fireEvent.keyDown(window, { key: 'ArrowLeft' });
		await fireEvent.keyDown(window, { key: 'ArrowLeft' });
		await settle();
		expect(t.props.slideRight).toHaveBeenCalledTimes(1);
		expect(t.props.slideLeft).toHaveBeenCalledTimes(1);
		expect(t.writes).toHaveLength(0);
	});
});
