// The Feelings screen in a page (jsdom), with today's answers faked (a LiveAnswers with a fake
// load, live connection and save): the picture row, the faces and "A lot of Feelings!" with their
// pockets, Show and Hide, the sheet, the 0.4 s rule, → and ←, publishing the question for the
// pads, and a server without the answers collection. The sizes, the flights and the rail's place
// are checked in the browsers.
import { ClientResponseError, type RecordSubscription } from 'pocketbase';
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuestDaily, IconRecord, Person, PersonDaily, ClassDaily } from '#lib/pb/types.ts';
import { AnswerQueue, type SaveAnswer } from '#lib/pads/answers.ts';
import { FEELINGS_QUESTION } from '#lib/pads/feelings.ts';
import { LiveAnswers } from '#lib/pads/liveAnswers.svelte.ts';
import type { AnswerRecord, PadQuestion, PadsColumn } from '#lib/pads/protocol.ts';

// (jsdom has no dev server to hand out the env: the address is never asked for)
vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
// jsdom has no getAnimations (animate:flip asks a leaving avatar for its animations)
if (!Element.prototype.getAnimations) Element.prototype.getAnimations = () => [];

const Feelings = (await import('./Feelings.svelte')).default;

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
const dee = person('dee', 'Dee', 'student');
const kay = person('kay', 'Kay', 'teacher', { title: 'Ms.' });
const bo = person('bo', 'Bo', 'teacher', { title: 'Mr.' });
const rose = person('rose', 'Rose', 'teacher', { title: 'Grandma', is_guest: true });
const everyone = [ann, bob, cy, dee, kay, bo, rose];

const here = (p: Person, value: PersonDaily['here']): [string, PersonDaily] => [
	p.id,
	{ id: `d-${p.id}`, date: DAY, person: p.id, here: value } as PersonDaily
];
const checkIn = (id: string, fields: Partial<GuestDaily>, second: number) =>
	({
		id,
		collectionId: 'pbc_guest_dailies',
		collectionName: 'guest_dailies',
		date: DAY,
		here: '',
		name: '',
		avatar: '',
		pronoun: '',
		person: '',
		created: `${DAY} 09:00:0${second}.000Z`,
		updated: `${DAY} 09:00:0${second}.000Z`,
		...fields
	}) as GuestDaily;
const roseIn = checkIn('g-rose', { name: 'Grandma Rose', person: 'rose', pronoun: 'she' }, 1);
const nanaIn = checkIn('g-nana', { name: 'Nana', avatar: 'owl' }, 2);
const owl = {
	id: 'owl',
	collectionId: 'pbc_icons',
	collectionName: 'icons',
	name: 'Owl',
	image: 'owl_x.png',
	for_guests: true,
	for_calendar: false
} as IconRecord;

let stamp = 0;
const nextStamp = () => `${DAY} 09:30:${String(++stamp).padStart(2, '0')}.000Z`;
/** an answers row: `who` is 'p:<id>' or 'g:<check-in id>' */
const answerRow = (who: string, choices: string[] | null): AnswerRecord => {
	const [kind, id] = who.split(':');
	return {
		id: `r-${id}`,
		collectionId: 'pbc_1795344911',
		collectionName: 'answers',
		date: DAY,
		question: 'feelings',
		person: kind === 'p' ? id : '',
		guest: kind === 'g' ? id : '',
		value: choices ? { choices } : null,
		round: 0,
		by: 'self',
		updated: nextStamp()
	};
};

/** the presenter's record of the day */
const classDailyOf = (pads: PadsColumn | null = null) =>
	({
		id: 'cd1',
		collectionId: 'pbc_class_dailies',
		collectionName: 'class_dailies',
		date: DAY,
		slide: 0,
		attendance: { screen: 'feelings' },
		calendar: {},
		pads
	}) as ClassDaily;

const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve();
	await tick();
	for (let i = 0; i < 10; i++) await Promise.resolve();
	await tick();
};
/** longer than a double tap (0.4 s): the hold after a tap, or a screen change, is over */
const afterHold = () => new Promise((done) => setTimeout(done, 450));

interface Options {
	rows?: AnswerRecord[];
	pads?: PadsColumn | null;
	arrived?: boolean;
	/** no answers collection (the migration isn't applied) */
	missing?: boolean;
	/** the load never answers (PocketBase out of reach) */
	offline?: boolean;
	/** today's answers come in only when this resolves (a busy Pi, a slow Wi-Fi) */
	loadAfter?: Promise<void>;
	guestDailies?: GuestDaily[];
	/** saves can't reach PocketBase */
	failSaves?: boolean;
}

function setup(options: Options = {}) {
	/** the "server": today's answers rows by id */
	const server = new Map((options.rows ?? []).map((row) => [row.id, row]));
	let onChange: ((event: RecordSubscription<AnswerRecord>) => void) | undefined;
	const load = vi.fn(async () => {
		if (options.missing) throw new ClientResponseError({ status: 404 });
		if (options.offline) return new Promise<AnswerRecord[]>(() => {});
		await options.loadAfter;
		return [...server.values()];
	});
	const watch = vi.fn(async (_collection: string, w: { onChange: typeof onChange & object }) => {
		onChange = w.onChange;
		return async () => {};
	});
	const saves: SaveAnswer[] = [];
	const save = vi.fn(async (request: SaveAnswer) => {
		saves.push(request);
		if (options.failSaves) throw new ClientResponseError({ status: 0 });
		const who = request.answerer.guest
			? `g:${request.answerer.guest.id}`
			: `p:${request.answerer.person.id}`;
		const row = { ...answerRow(who, null), value: request.value, by: request.by };
		server.set(row.id, row);
		// the realtime echo, a moment later
		queueMicrotask(() => onChange?.({ action: 'update', record: row }));
		return row;
	});
	const queue = new AnswerQueue({ save, visible: () => true });
	const clock = { today: DAY };
	const onDayChanged = vi.fn();
	const answers = new LiveAnswers({
		date: DAY,
		queue,
		load,
		watch: watch as unknown as typeof import('#lib/pb/live.ts').watchCollection,
		today: () => clock.today,
		onDayChanged
	});

	let classDaily = classDailyOf(options.pads ?? null);
	const writes: { column: string; partial: Record<string, unknown> }[] = [];
	const props = {
		peopleById: new Map(everyone.map((p) => [p.id, p])),
		personDailyMap: new Map([
			here(ann, 'present'),
			here(bob, 'present'),
			here(cy, 'absent'),
			here(dee, 'present'),
			here(kay, 'present'),
			here(bo, 'present')
		]),
		// (the presenter loads them newest first)
		guestDailies: options.guestDailies ?? [nanaIn, roseIn],
		guestAvatarMap: new Map([[owl.id, owl]]),
		classDaily,
		arrived: options.arrived ?? false,
		updateAttendance: vi.fn(async () => {}),
		// the presenter's ClassDailySync: the change shows at once (one key of the column)
		updateClassDailySlide: vi.fn(async (column: string, partial: Partial<ClassDaily>) => {
			writes.push({ column, partial: partial as Record<string, unknown> });
			const record = classDaily as unknown as Record<string, unknown>;
			const before = (record[column] ?? {}) as Record<string, unknown>;
			classDaily = { ...classDaily, [column]: { ...before, ...partial } } as ClassDaily;
			queueMicrotask(() => view.rerender({ classDaily }));
		}),
		pageLeft: vi.fn(),
		pageRight: vi.fn(),
		answers,
		reload: vi.fn()
	};
	const view = render(Feelings, { props });
	return {
		view,
		props,
		answers,
		server,
		saves,
		save,
		load,
		writes,
		clock,
		onDayChanged,
		/** a change from elsewhere (a pad), as realtime brings it */
		live: (action: string, record: AnswerRecord) => {
			server.set(record.id, record);
			if (action === 'delete') server.delete(record.id);
			onChange?.({ action, record });
		},
		/** another presenter (or this one) changed the day's record */
		setPads: async (pads: PadsColumn) => {
			classDaily = { ...classDaily, pads };
			await view.rerender({ classDaily });
			await settle();
		},
		rerender: async (changed: Record<string, unknown>) => {
			await view.rerender(changed);
			await settle();
		},
		get classDaily() {
			return classDaily;
		}
	};
}

// --- reading the screen -----------------------------------------------------------------------

const rowKeys = () =>
	[...document.querySelectorAll('[data-row-key]')].map((e) => e.getAttribute('data-row-key'));
const rowNames = () =>
	[...document.querySelectorAll('[data-row-name]')].map((e) => e.textContent?.trim());
const checked = () =>
	[...document.querySelectorAll('[data-row-key][data-answered="true"]')].map((e) =>
		e.getAttribute('data-row-key')
	);
const pocket = (id: string) =>
	[...document.querySelectorAll(`div[data-pocket="${id}"] > [data-avatar-key]`)].map((e) =>
		e.getAttribute('data-avatar-key')
	);
const countOf = (id: string) =>
	document
		.querySelector(
			id === 'lots' ? '[data-lots] [data-tile-count]' : `[data-face="${id}"] [data-tile-count]`
		)
		?.textContent?.trim();
const ALL_POCKETS = [
	'happy',
	'calm',
	'excited',
	'silly',
	'scared',
	'tired',
	'sick',
	'sad',
	'mad',
	'*lots'
];
const sheet = () => document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
const ringed = () =>
	[...document.querySelectorAll('[data-sheet-face][aria-pressed="true"]')].map((e) =>
		e.getAttribute('data-sheet-face')
	);
const click = async (selector: string) => {
	const element = document.querySelector<HTMLElement>(selector);
	if (!element) throw new Error(`nothing to tap: ${selector}`);
	await fireEvent.click(element);
	await settle();
};
const eye = () => document.querySelector<HTMLButtonElement>('[data-eye]');
/** "Not here today": held for a second (a ring fills), then let go */
const AWAY = '[data-sheet-away] [data-hold-button]';
const holdAway = async () => {
	const button = document.querySelector<HTMLElement>(AWAY);
	if (!button) throw new Error('no "Not here today"');
	await fireEvent.pointerDown(button);
	await new Promise((done) => setTimeout(done, 1050));
	await fireEvent.pointerUp(button);
	await settle();
};

beforeEach(() => {
	// only the date is faked (the tap rule's clock and the timers are real)
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(`${DAY}T09:00:00`));
	sessionStorage.clear();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	document.body.innerHTML = '';
});

describe('Feelings: the picture row', () => {
	it('shows everyone invited: present students, present teachers, then the guests in check-in order', async () => {
		setup();
		await settle();
		// Cy is absent; the guests were loaded newest first
		expect(rowKeys()).toEqual(['p:ann', 'p:bob', 'p:dee', 'p:kay', 'p:bo', 'g:g-rose', 'g:g-nana']);
		expect(rowNames()).toEqual(['Ann', 'Bob', 'Dee', 'Ms. Kay', 'Mr. Bo', 'Grandma Rose', 'Nana']);
		// an earlier visitor: the icon picked at check-in (the small copy)
		const nana = document.querySelector('[data-row-key="g:g-nana"] img');
		expect(nana?.getAttribute('src')).toContain('owl_x.png?thumb=100x100');
		const roseImg = document.querySelector('[data-row-key="g:g-rose"] img');
		expect(roseImg?.getAttribute('src')).toContain('rose_pic.png');
	});

	it('puts a check on each picture with an answer, and moves nobody when they answer', async () => {
		const t = setup({ rows: [answerRow('p:bob', ['happy']), answerRow('g:g-nana', ['sad'])] });
		await settle();
		expect(checked()).toEqual(['p:bob', 'g:g-nana']);
		const before = rowKeys();
		t.live('create', answerRow('p:ann', ['calm']));
		await settle();
		expect(checked()).toEqual(['p:ann', 'p:bob', 'g:g-nana']);
		expect(rowKeys()).toEqual(before);
		// every pick taken off: no answer, no check
		t.live('update', answerRow('p:bob', null));
		await settle();
		expect(checked()).toEqual(['p:ann', 'g:g-nana']);
	});

	it('when everyone has answered, only the checks change: no banner, no count, nothing hidden shows', async () => {
		const t = setup();
		await settle();
		const text = () => document.body.textContent?.replace(/\s+/g, ' ');
		const before = text();
		for (const who of ['p:ann', 'p:bob', 'p:dee', 'p:kay', 'p:bo', 'g:g-rose', 'g:g-nana'])
			t.live('create', answerRow(who, ['happy']));
		await settle();
		expect(checked()).toHaveLength(7);
		expect(text()).toBe(before);
		expect(document.querySelectorAll('[data-tile-count]')).toHaveLength(0);
		for (const id of ALL_POCKETS) expect(pocket(id)).toEqual([]);
	});

	it('a guest checked in later joins the end; one taken back leaves with their avatars, whichever event comes first', async () => {
		const danIn = checkIn('g-dan', { name: 'Officer Dan' }, 3);
		const t = setup({
			rows: [answerRow('g:g-rose', ['happy']), answerRow('g:g-nana', ['happy'])],
			pads: { revealed: { feelings: true } }
		});
		await settle();
		await t.rerender({ guestDailies: [danIn, nanaIn, roseIn] });
		expect(rowKeys().slice(-3)).toEqual(['g:g-rose', 'g:g-nana', 'g:g-dan']);
		expect(pocket('happy')).toEqual(['g:g-rose', 'g:g-nana']);

		// Rose's check-in goes first, then (the cascade) her answer
		await t.rerender({ guestDailies: [danIn, nanaIn] });
		expect(rowKeys()).not.toContain('g:g-rose');
		expect(pocket('happy')).toEqual(['g:g-nana']);
		t.live('delete', answerRow('g:g-rose', ['happy']));
		await settle();
		expect(pocket('happy')).toEqual(['g:g-nana']);

		// Nana's answer goes first (the cascade), then her check-in
		t.live('delete', answerRow('g:g-nana', ['happy']));
		await settle();
		expect(pocket('happy')).toEqual([]);
		expect(checked()).not.toContain('g:g-nana');
		await t.rerender({ guestDailies: [danIn] });
		expect(rowKeys()).not.toContain('g:g-nana');
	});
});

describe('Feelings: the faces and the pockets', () => {
	it('has the nine faces then "A lot of Feelings!", in two rows of five, every pocket empty while hidden', async () => {
		setup({ rows: [answerRow('p:ann', ['happy']), answerRow('p:bob', ['sad', 'mad'])] });
		await settle();
		const board = document.querySelector('[data-feelings-board]');
		expect(board?.className).toContain('grid-cols-5');
		expect(board?.className).toContain('grid-rows-2');
		const tiles = [...(board?.children ?? [])].map(
			(tile) => tile.getAttribute('data-face') ?? (tile.hasAttribute('data-lots') ? 'lots' : '?')
		);
		expect(tiles).toEqual([
			'happy',
			'calm',
			'excited',
			'silly',
			'scared',
			'tired',
			'sick',
			'sad',
			'mad',
			'lots'
		]);
		expect(document.querySelector('[data-lots-label]')?.textContent?.trim()).toBe(
			'A lot of Feelings!'
		);
		expect(document.querySelector('[data-feelings]')?.getAttribute('data-feelings')).toBe('hidden');
		for (const id of ALL_POCKETS) expect(pocket(id)).toEqual([]);
		expect(document.querySelectorAll('[data-tile-count]')).toHaveLength(0);
	});

	it('Show: each avatar on every face picked, 4 or more picks once in "A lot of Feelings!"; the numbers count the avatars', async () => {
		const t = setup({
			rows: [
				answerRow('p:ann', ['happy', 'calm']),
				answerRow('p:bob', ['happy', 'tired', 'sad']), // 3: on each of them
				answerRow('p:dee', ['happy', 'calm', 'sad', 'mad']), // 4: only in A lot of Feelings!
				answerRow('p:kay', [
					'happy',
					'calm',
					'excited',
					'silly',
					'scared',
					'tired',
					'sick',
					'sad',
					'mad'
				]),
				answerRow('g:g-nana', ['sad']),
				answerRow('p:cy', ['mad']) // absent: hidden
			]
		});
		await settle();
		expect(eye()?.disabled).toBe(false);
		await click('[data-eye]');
		expect(t.writes.at(-1)).toEqual({ column: 'pads', partial: { revealed: { feelings: true } } });
		await settle();
		expect(document.querySelector('[data-feelings]')?.getAttribute('data-feelings')).toBe('shown');
		expect(pocket('happy')).toEqual(['p:ann', 'p:bob']);
		expect(pocket('calm')).toEqual(['p:ann']);
		expect(pocket('tired')).toEqual(['p:bob']);
		expect(pocket('sad')).toEqual(['p:bob', 'g:g-nana']);
		expect(pocket('mad')).toEqual([]);
		expect(pocket('*lots')).toEqual(['p:dee', 'p:kay']);
		expect(countOf('happy')).toBe('2');
		expect(countOf('sad')).toBe('2');
		expect(countOf('mad')).toBe('0');
		expect(countOf('lots')).toBe('2');
		// the numbers add up to more than the five who answered
		const total = ALL_POCKETS.reduce((sum, id) => sum + pocket(id).length, 0);
		expect(total).toBe(8);
		// Hide: the pockets empty again
		await afterHold();
		await click('[data-eye]');
		await settle();
		for (const id of ALL_POCKETS) expect(pocket(id)).toEqual([]);
	});

	it('follows Show and Hide made on another presenter', async () => {
		const t = setup({ rows: [answerRow('p:ann', ['silly'])] });
		await settle();
		await t.setPads({ revealed: { feelings: true } });
		expect(pocket('silly')).toEqual(['p:ann']);
		expect(eye()?.getAttribute('data-eye')).toBe('shown');
		await t.setPads({ revealed: { feelings: false } });
		expect(pocket('silly')).toEqual([]);
	});

	it('3 → 4 picks after Show: off the three faces, into "A lot of Feelings!"; 4 → 3 the reverse', async () => {
		const t = setup({
			rows: [answerRow('p:ann', ['happy', 'calm', 'sad'])],
			pads: { revealed: { feelings: true } }
		});
		await settle();
		expect(pocket('happy')).toEqual(['p:ann']);
		expect(pocket('calm')).toEqual(['p:ann']);
		expect(pocket('sad')).toEqual(['p:ann']);
		expect(pocket('*lots')).toEqual([]);
		t.live('update', answerRow('p:ann', ['happy', 'calm', 'sad', 'mad']));
		await settle();
		for (const id of ['happy', 'calm', 'sad', 'mad']) expect(pocket(id)).toEqual([]);
		expect(pocket('*lots')).toEqual(['p:ann']);
		expect(countOf('lots')).toBe('1');
		expect(countOf('happy')).toBe('0');
		t.live('update', answerRow('p:ann', ['happy', 'calm', 'mad']));
		await settle();
		expect(pocket('*lots')).toEqual([]);
		expect(pocket('happy')).toEqual(['p:ann']);
		expect(pocket('mad')).toEqual(['p:ann']);
	});

	it('a change after Show moves only the avatars whose pockets changed', async () => {
		const t = setup({
			rows: [answerRow('p:ann', ['happy']), answerRow('p:bob', ['happy', 'sad'])],
			pads: { revealed: { feelings: true } }
		});
		await settle();
		const annOnHappy = document.querySelector(
			'div[data-pocket="happy"] > [data-avatar-key="p:ann"]'
		);
		const bobOnHappy = document.querySelector(
			'div[data-pocket="happy"] > [data-avatar-key="p:bob"]'
		);
		t.live('update', answerRow('p:bob', ['happy', 'mad'])); // sad → mad
		await settle();
		expect(pocket('happy')).toEqual(['p:ann', 'p:bob']);
		expect(document.querySelector('div[data-pocket="happy"] > [data-avatar-key="p:ann"]')).toBe(
			annOnHappy
		);
		expect(document.querySelector('div[data-pocket="happy"] > [data-avatar-key="p:bob"]')).toBe(
			bobOnHappy
		);
		expect(pocket('sad')).toEqual([]);
		expect(pocket('mad')).toEqual(['p:bob']);
	});

	it('names always: every avatar in a pocket with room has its name under it', async () => {
		setup({
			rows: [
				answerRow('p:ann', ['happy']),
				answerRow('g:g-nana', ['happy', 'sad']),
				answerRow('p:kay', ['sad'])
			],
			pads: { revealed: { feelings: true } }
		});
		await settle();
		const names = (id: string) =>
			[...document.querySelectorAll(`div[data-pocket="${id}"] [data-avatar-name]`)].map((e) =>
				e.textContent?.trim()
			);
		expect(names('happy')).toEqual(['Ann', 'Nana']);
		expect(names('sad')).toEqual(['Ms. Kay', 'Nana']);
		// (the name is part of the avatar's button: a tap on it opens their sheet)
		await click('div[data-pocket="sad"] [data-avatar-key="g:g-nana"] [data-avatar-name]');
		expect(sheet()?.getAttribute('data-sheet')).toBe('g:g-nana');
	});

	it('a tap on a face picks nothing: "Tap your picture first!"; the "A lot of Feelings!" tile does nothing', async () => {
		const t = setup();
		await settle();
		expect(document.querySelector('[data-feelings-hint]')?.getAttribute('data-feelings-hint')).toBe(
			'how'
		);
		await click('[data-face-button="happy"]');
		expect(document.querySelector('[data-feelings-hint]')?.textContent?.trim()).toBe(
			'Tap your picture first!'
		);
		expect(sheet()).toBeNull();
		await click('[data-lots]');
		await click('[data-lots-label]');
		expect(sheet()).toBeNull();
		expect(t.saves).toHaveLength(0);
		expect(document.querySelector('[data-lots] button')).toBeNull();
	});

	it('an avatar in "A lot of Feelings!" opens their sheet with every pick ringed', async () => {
		setup({
			rows: [answerRow('p:dee', ['mad', 'happy', 'tired', 'calm'])],
			pads: { revealed: { feelings: true } }
		});
		await settle();
		await click('div[data-pocket="*lots"] > [data-avatar-key="p:dee"]');
		expect(sheet()?.getAttribute('data-sheet')).toBe('p:dee');
		expect(ringed()).toEqual(['happy', 'calm', 'tired', 'mad']);
	});
});

describe('Feelings: the sheet', () => {
	it('has the nine faces (no "A lot of Feelings!"), picks and takes off at once, saved for the board', async () => {
		const t = setup({ rows: [answerRow('p:ann', ['happy'])] });
		await settle();
		await click('[data-row-key="p:ann"]');
		const dialog = sheet();
		expect(dialog?.getAttribute('data-sheet')).toBe('p:ann');
		expect(dialog?.textContent).toContain('How does Ann feel today?');
		expect(dialog?.querySelectorAll('[data-sheet-face]')).toHaveLength(9);
		expect(dialog?.textContent).not.toContain('A lot of Feelings!');
		expect(ringed()).toEqual(['happy']);
		await afterHold();
		await click('[data-sheet-face="calm"]');
		expect(ringed()).toEqual(['happy', 'calm']);
		await settle();
		expect(t.saves.at(-1)).toMatchObject({ value: { choices: ['happy', 'calm'] }, by: 'board' });
		await afterHold();
		await click('[data-sheet-face="happy"]');
		expect(ringed()).toEqual(['calm']);
		await afterHold();
		await click('[data-sheet-face="calm"]');
		expect(ringed()).toEqual([]);
		await settle();
		expect(t.saves.at(-1)).toMatchObject({ value: null });
		// all nine: no limit
		await afterHold();
		for (const id of ['happy', 'calm', 'excited', 'silly', 'scared', 'tired', 'sick', 'sad', 'mad'])
			await click(`[data-sheet-face="${id}"]`);
		expect(ringed()).toHaveLength(9);
	});

	it('a double tap picks once; taps wait 0.4 s after the sheet opens and after it closes', async () => {
		const t = setup();
		await settle();
		// a double tap on a picture: the second tap doesn't land on the face under it
		await click('[data-row-key="p:bob"]');
		await click('[data-sheet-face="happy"]');
		expect(ringed()).toEqual([]);
		await afterHold();
		// a double tap on a face picks it once (doesn't take it straight off)
		await click('[data-sheet-face="happy"]');
		await click('[data-sheet-face="happy"]');
		expect(ringed()).toEqual(['happy']);
		await afterHold();
		// a double tap on Done doesn't open the sheet of the picture under it
		await click('[data-sheet-done]');
		expect(sheet()).toBeNull();
		await click('[data-row-key="p:ann"]');
		expect(sheet()).toBeNull();
		await afterHold();
		await click('[data-row-key="p:ann"]');
		expect(sheet()?.getAttribute('data-sheet')).toBe('p:ann');
		expect(t.saves.filter((s) => s.answerer.person?.id === 'bob')).toHaveLength(1);
	});

	it('closes with Done, a tap outside, or Escape; nothing jumps to the next person', async () => {
		setup();
		await settle();
		await click('[data-row-key="p:ann"]');
		await afterHold();
		await click('[data-sheet-backdrop]');
		expect(sheet()).toBeNull();
		await afterHold();
		await click('[data-row-key="p:bob"]');
		await afterHold();
		// a tap inside the sheet (not on a button) doesn't close it
		await click('[role="dialog"] h2');
		expect(sheet()?.getAttribute('data-sheet')).toBe('p:bob');
		await fireEvent.keyDown(window, { key: 'Escape' });
		await settle();
		expect(sheet()).toBeNull();
		await afterHold();
		await click('[data-row-key="p:dee"]');
		await afterHold();
		await click('[data-sheet-done]');
		expect(sheet()).toBeNull();
	});

	it('"Not here today", held for a second, marks a student or teacher absent and closes; a tap does nothing; a guest has none', async () => {
		const t = setup();
		await settle();
		await click('[data-row-key="p:dee"]');
		// small and plain, for adults: not the child's name (nothing on it draws a child to it)
		expect(document.querySelector(AWAY)?.textContent?.trim()).toBe('Not here today');
		expect(document.querySelector('[data-sheet-away]')?.textContent).not.toContain('Dee');
		await afterHold();
		// a child's tap (or a quick press): nothing happens, the sheet stays
		await click(AWAY);
		await fireEvent.pointerDown(document.querySelector(AWAY)!);
		await new Promise((done) => setTimeout(done, 300));
		await fireEvent.pointerUp(document.querySelector(AWAY)!);
		await new Promise((done) => setTimeout(done, 900));
		await settle();
		expect(t.props.updateAttendance).not.toHaveBeenCalled();
		expect(sheet()?.getAttribute('data-sheet')).toBe('p:dee');
		// held for a second: marked absent, and the sheet closes
		await holdAway();
		expect(t.props.updateAttendance).toHaveBeenCalledExactlyOnceWith(dee, false);
		expect(sheet()).toBeNull();
		await afterHold();
		await click('[data-row-key="g:g-nana"]');
		expect(sheet()?.getAttribute('data-sheet')).toBe('g:g-nana');
		expect(document.querySelector('[data-sheet-away]')).toBeNull();
		await afterHold();
		await click('[data-sheet-done]');
		await afterHold();
		await click('[data-row-key="g:g-rose"]');
		expect(document.querySelector('[data-sheet-away]')).toBeNull();
	});

	it("shows no faces until today's answers are in, so a tap can't replace a pad's saved picks", async () => {
		let answersIn = () => {};
		const t = setup({
			rows: [answerRow('p:ann', ['sad', 'tired'])],
			loadAfter: new Promise<void>((done) => (answersIn = done))
		});
		await settle();
		expect(t.answers.loaded).toBe(false);
		// Ann answered on her pad (sad, tired); the board's load is still on its way
		await click('[data-row-key="p:ann"]');
		expect(sheet()?.getAttribute('data-sheet')).toBe('p:ann');
		expect(sheet()?.textContent).toContain('How does Ann feel today?');
		expect(sheet()?.querySelector('[data-answers-loading]')).not.toBeNull();
		expect(sheet()?.querySelectorAll('[data-sheet-face]')).toHaveLength(0);
		// (and a tap through the screen's own handler, had a face been there, saves nothing)
		await afterHold();
		t.answers.toggle({
			question: { ...FEELINGS_QUESTION, round: 0 },
			answerer: { person: ann },
			choiceId: 'happy',
			by: 'board'
		});
		await settle();
		expect(t.saves).toHaveLength(0);
		// Done still closes it
		await click('[data-sheet-done]');
		expect(sheet()).toBeNull();
		// the answers come in: the sheet shows her picks, and a tap adds to them
		answersIn();
		await settle();
		await afterHold();
		await click('[data-row-key="p:ann"]');
		expect(sheet()?.querySelector('[data-answers-loading]')).toBeNull();
		expect(ringed()).toEqual(['tired', 'sad']);
		await afterHold();
		await click('[data-sheet-face="happy"]');
		await settle();
		expect(t.saves).toHaveLength(1);
		expect(t.saves[0].value).toEqual({ choices: ['sad', 'tired', 'happy'] });
		expect(t.server.get('r-ann')?.value).toEqual({ choices: ['sad', 'tired', 'happy'] });
	});

	it('closes by itself when the person leaves the row (marked absent elsewhere)', async () => {
		const t = setup();
		await settle();
		await click('[data-row-key="p:bob"]');
		expect(sheet()).not.toBeNull();
		await t.rerender({
			personDailyMap: new Map([
				here(ann, 'present'),
				here(bob, 'absent'),
				here(dee, 'present'),
				here(kay, 'present'),
				here(bo, 'present')
			])
		});
		expect(sheet()).toBeNull();
		expect(rowKeys()).not.toContain('p:bob');
	});

	it('after midnight a tap saves nothing: the page reloads instead (a feeling, or "Not here today")', async () => {
		const t = setup();
		await settle();
		await click('[data-row-key="p:ann"]');
		await afterHold();
		vi.setSystemTime(new Date('2026-12-01T00:00:30'));
		t.clock.today = '2026-12-01';
		await click('[data-sheet-face="happy"]');
		expect(t.onDayChanged).toHaveBeenCalled();
		expect(t.saves).toHaveLength(0);
		await afterHold();
		await holdAway();
		expect(t.props.reload).toHaveBeenCalled();
		expect(t.props.updateAttendance).not.toHaveBeenCalled();
	});
});

describe('Feelings: → and ←, and the pads', () => {
	it('→ and ← go on at once, with nobody answered, while offline, and with the sheet open', async () => {
		const t = setup({ offline: true });
		await settle();
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		expect(t.props.pageRight).toHaveBeenCalledTimes(1);
		await fireEvent.keyDown(window, { key: 'ArrowLeft' });
		expect(t.props.pageLeft).toHaveBeenCalledTimes(1);
		await click('[data-row-key="p:ann"]');
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		expect(t.props.pageRight).toHaveBeenCalledTimes(2);
		// (not loaded: the eye waits, and nothing is published)
		expect(eye()?.disabled).toBe(true);
		expect(t.writes).toHaveLength(0);
	});

	it("a double tap that opens or closes the sheet doesn't go on to whatever is under it; the keys never wait", async () => {
		const t = setup({ rows: [answerRow('p:ann', ['happy'])] });
		await settle();
		// a button outside this screen, with no 0.4 s rule of its own
		const arrow = document.createElement('button');
		const paged = vi.fn();
		arrow.addEventListener('click', paged);
		document.body.append(arrow);
		const tapArrow = async () => {
			await fireEvent.click(arrow);
			await settle();
		};
		// a double tap on a picture: the sheet opens, and the second tap waits
		await click('[data-row-key="p:ann"]');
		await tapArrow();
		expect(paged).not.toHaveBeenCalled();
		expect(sheet()).not.toBeNull();
		// a double tap on Done: the sheet closes, and the second tap waits
		await afterHold();
		await click('[data-sheet-done]');
		expect(sheet()).toBeNull();
		await tapArrow();
		expect(paged).not.toHaveBeenCalled();
		// a double tap just outside the sheet: the same
		await afterHold();
		await click('[data-row-key="p:bob"]');
		await afterHold();
		await click('[data-sheet-backdrop]');
		expect(sheet()).toBeNull();
		await tapArrow();
		expect(paged).not.toHaveBeenCalled();
		// the keys never wait
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		expect(t.props.pageRight).toHaveBeenCalledTimes(1);
		// Show (and Hide): the screen changes under a finger too
		await afterHold();
		await click('[data-eye]');
		expect(document.querySelector('[data-feelings]')?.getAttribute('data-feelings')).toBe('shown');
		await tapArrow();
		expect(paged).not.toHaveBeenCalled();
		// 0.4 s later it works as always (and, as before, has no hold of its own)
		await afterHold();
		await tapArrow();
		await tapArrow();
		expect(paged).toHaveBeenCalledTimes(2);
		arrow.remove();
	});

	it("the slide's own ← → never wait: with a sheet open, just after it opened or closed, or after Show", async () => {
		const t = setup({ rows: [answerRow('p:ann', ['happy'])] });
		await settle();
		// NavArrows: drawn above the sheet's backdrop on this screen (raised), so a tap on → reaches
		// it, never the backdrop
		const arrows = document.createElement('div');
		arrows.setAttribute('data-nav-arrows', '');
		const right = document.createElement('button');
		right.append(document.createElement('svg'));
		arrows.append(right);
		document.body.append(arrows);
		const paged = vi.fn();
		right.addEventListener('click', paged);
		const tapRight = async () => {
			await fireEvent.click(right.firstElementChild!);
			await settle();
		};
		await click('[data-row-key="p:ann"]');
		await tapRight(); // at once after the sheet opened
		expect(paged).toHaveBeenCalledTimes(1);
		await afterHold();
		await tapRight(); // with the sheet open
		expect(paged).toHaveBeenCalledTimes(2);
		await click('[data-sheet-done]');
		await tapRight(); // at once after it closed
		expect(paged).toHaveBeenCalledTimes(3);
		await afterHold();
		await click('[data-eye]');
		await tapRight(); // at once after Show
		expect(paged).toHaveBeenCalledTimes(4);
		expect(t.props.pageRight).not.toHaveBeenCalled(); // (the slide pages: the test's arrow)
		arrows.remove();
	});

	it('arriving: the question goes on the pads once the answers have loaded', async () => {
		const t = setup({ arrived: true, pads: { now: null } });
		await settle();
		const now = t.writes.find((w) => w.column === 'pads' && 'now' in w.partial)?.partial
			.now as PadQuestion;
		expect(now).toMatchObject({ v: 1, key: 'feelings', kind: 'many', round: 0 });
		expect(now.choices.map((c) => c.id)).toHaveLength(9);
		expect(now.lots).toEqual({ from: 4, label: 'A lot of Feelings!' });
		await settle();
		expect(document.querySelector('[data-pads-status]')?.getAttribute('data-pads-status')).toBe(
			'on'
		);
		// leaving: it takes its own question off the pads
		t.view.unmount();
		expect(t.writes.at(-1)).toEqual({ column: 'pads', partial: { now: null } });
	});

	it('loaded here (not arrived) with another question on the pads: "Pads are on: …" and Show on pads', async () => {
		const other = {
			v: 1,
			key: 'calendar.weekday',
			prompt: 'What day is it?',
			promptFor: 'What day does {name} say it is?',
			kind: 'one',
			layout: 'pills',
			choices: [{ id: 'monday', label: 'Monday' }],
			who: 'present',
			round: 0,
			screen: 'otherscreen01',
			at: '2026-11-30T17:00:00.000Z'
		} as PadQuestion;
		const t = setup({ pads: { now: other } });
		await settle();
		expect(t.writes).toHaveLength(0); // a load never takes the pads
		expect(document.querySelector('[data-pads-status]')?.getAttribute('data-pads-status')).toBe(
			'other'
		);
		expect(document.querySelector('[data-pads-other]')?.textContent).toContain('What day is it?');
		await click('[data-show-on-pads]');
		expect((t.writes.at(-1)?.partial.now as PadQuestion).key).toBe('feelings');
	});

	it('says "Not connected" in the rail (for adults) once a tap here hasn\'t been sent for 10 s', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const t = setup({ failSaves: true });
		await settle();
		await click('[data-row-key="p:ann"]');
		await afterHold();
		await click('[data-sheet-face="happy"]');
		// the tap shows at once, saved or not
		expect(ringed()).toEqual(['happy']);
		await settle();
		expect(t.save).toHaveBeenCalled();
		expect(document.querySelector('[data-unsent]')).toBeNull();
		vi.setSystemTime(new Date(`${DAY}T09:00:11`));
		await new Promise((done) => setTimeout(done, 1100));
		await settle();
		expect(document.querySelector('[data-unsent]')?.textContent?.trim()).toBe('Not connected');
		t.view.unmount();
	});

	it('without the answers collection: says so, publishes nothing, no rail, and → works', async () => {
		const t = setup({ missing: true, arrived: true });
		await settle();
		expect(document.querySelector('[data-feelings]')?.getAttribute('data-feelings')).toBe(
			'missing'
		);
		expect(document.querySelector('[data-feelings-missing]')?.textContent).toContain(
			"Feelings answers aren't set up on this server yet"
		);
		expect(document.querySelector('[data-pads-rail]')).toBeNull();
		expect(document.querySelectorAll('[data-row-key]')).toHaveLength(0);
		await click('[data-face-button="happy"]');
		expect(sheet()).toBeNull();
		expect(t.writes).toHaveLength(0);
		await fireEvent.keyDown(window, { key: 'ArrowRight' });
		expect(t.props.pageRight).toHaveBeenCalledTimes(1);
	});
});
