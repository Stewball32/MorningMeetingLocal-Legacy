// The guest screen in a page (jsdom), with PocketBase faked: "Any guests today?" and what each
// answer shows, what → waits for after a tap (settled), a tap whose save gets no answer, the
// search, the board waiting for the earlier guests, and taps on what just came up under the
// finger. The slide's arrows, Welcome, the realtime updates and the sizes are checked in the
// browsers.
import { ClientResponseError } from 'pocketbase';
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
import { saveStatus } from '#lib/present/saveStatus.svelte.ts';

// (jsdom has no dev server to hand out the env: the address is never asked for)
vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

// Each check-in waits until the test answers it (or gives up, as a save does after 15 s).
const saves: {
	fields: Partial<GuestDaily>;
	answer: (record: GuestDaily) => void;
	fail: (error: unknown) => void;
}[] = [];
/** the earlier check-ins the screen loads */
const history: GuestDaily[] = [];
/** while set, loading them waits for it */
let historyWait: Promise<void> | undefined;
vi.mock('#lib/pb/index.ts', () => ({
	pb: {
		filter: (expression: string, params: Record<string, string>) =>
			expression.replace(/\{:(\w+)\}/g, (_, key) => JSON.stringify(params[key]))
	},
	getPbImageUrl: (collectionId: string, recordId: string, file: string) =>
		`http://pb/api/files/${collectionId}/${recordId}/${file}`,
	isNotFound: (error: unknown) => (error as { status?: number } | null)?.status === 404,
	listGuestDailies: async (filter: string) => {
		if (!filter.startsWith('date < ')) return [];
		await historyWait;
		return [...history];
	},
	createGuestDaily: (fields: Partial<GuestDaily>) =>
		new Promise((answer, fail) => saves.push({ fields, answer, fail })),
	deleteGuestDaily: async () => true
}));
// Add New Guest's new people: each waits until the test answers it
const made: {
	fields: Record<string, unknown>;
	picture: string;
	answer: (person: Person) => void;
	fail: (error: unknown) => void;
}[] = [];
vi.mock('#lib/pb/people.ts', () => ({
	createPersonWithPicture: (fields: Record<string, unknown>, picture: string) =>
		new Promise((answer, fail) => made.push({ fields, picture, answer, fail }))
}));

const GuestBoard = (await import('./GuestBoard.svelte')).default;

const DAY = '2026-11-24';
const dan: Person = {
	id: 'p1danxxxxxxxxxx',
	collectionId: 'pbc_1795321340',
	collectionName: 'people',
	name: 'Dan',
	title: 'Officer',
	role: 'teacher',
	pronoun: 'he',
	is_guest: true,
	active: true
} as Person;
const checkInOf = (fields: Partial<GuestDaily>): GuestDaily =>
	({
		id: `g${saves.length}checkinxxxxx`,
		collectionId: 'pbc_guest_dailies',
		collectionName: 'guest_dailies',
		created: `${DAY} 09:00:0${saves.length}.000Z`,
		updated: `${DAY} 09:00:01.000Z`,
		date: DAY,
		here: '',
		name: '',
		avatar: '',
		pronoun: '',
		person: '',
		...fields
	}) as GuestDaily;
const visit = (name: string, date: string): GuestDaily =>
	({
		id: `h${name.replace(/\W/g, '')}xxxxxxxxxx`.slice(0, 15),
		collectionId: 'pbc_guest_dailies',
		collectionName: 'guest_dailies',
		created: `${date} 09:00:00.000Z`,
		date,
		here: '',
		name,
		avatar: '',
		pronoun: '',
		person: ''
	}) as GuestDaily;

afterEach(() => {
	saves.length = 0;
	made.length = 0;
	history.length = 0;
	historyWait = undefined;
	saveStatus.message = '';
	saveStatus.source = '';
});

// Each test is a presenter's day of its own: the screen remembers the guests it saw on its day
// (taken back too) while the presenter is open.
let days = 0;

/** longer than a double tap (0.4 s): what came up under the finger can be tapped again */
const afterDoubleTap = () => new Promise((done) => setTimeout(done, 450));

function setup(
	options: {
		hasGuests?: boolean;
		guestDailies?: GuestDaily[];
		follow?: boolean;
		date?: string;
		icons?: Map<string, IconRecord>;
	} = {}
) {
	const { guestDailies = [], follow = false } = options;
	const hasGuests = 'hasGuests' in options ? options.hasGuests : true;
	const answers: (boolean | undefined)[] = [];
	const pages: string[] = [];
	const date =
		options.date ??
		`2026-${String(Math.floor(days / 28) + 1).padStart(2, '0')}-${String((days++ % 28) + 1).padStart(2, '0')}`;
	const view = render(GuestBoard, {
		date,
		guestPeople: [dan],
		peopleById: new Map([[dan.id, dan]]),
		guestDailies,
		guestAvatarMap: options.icons ?? new Map<string, IconRecord>(),
		hasGuests,
		answer: (value: boolean | undefined) => {
			answers.push(value);
			// (as the presenter does: the answer shows at once)
			if (follow) view.rerender({ hasGuests: value });
		},
		pageLeft: () => pages.push('left'),
		pageRight: () => pages.push('right')
	});
	const root = view.container;
	const tile = (name = 'Officer Dan') =>
		root.querySelector<HTMLButtonElement>(`[data-guest-tile][title="${name}"]`)!;
	const button = (text: string) =>
		[...document.querySelectorAll('button')].find((b) => b.textContent?.trim().includes(text))!;
	const click = async (element: HTMLElement) => {
		await fireEvent.click(element);
		await tick();
	};
	return {
		date,
		answers,
		pages,
		root,
		/** the board has its guests (it waits for the earlier ones first) */
		ready: () => vi.waitFor(() => expect(root.querySelector('[data-guest-loading]')).toBeNull()),
		tile,
		button,
		click,
		/** which view the screen shows */
		shows: () => root.querySelector('[data-guest-screen]')?.getAttribute('data-guest-screen'),
		text: () => root.textContent!.replace(/\s+/g, ' ').trim(),
		labels: () =>
			[...root.querySelectorAll('[data-guest-tile]')].map((t) => t.getAttribute('title')),
		settled: () => view.component.settled() as Promise<boolean>,
		tap: async (name?: string) => click(tile(name)),
		/** the tile: here (aria-pressed), and whether its save is on its way */
		state: (name?: string) => ({
			here: tile(name).getAttribute('aria-pressed') === 'true',
			busy: tile(name).getAttribute('aria-busy') === 'true'
		}),
		search: async (text: string) => {
			const box = root.querySelector<HTMLInputElement>('[data-guest-search]')!;
			await fireEvent.input(box, { target: { value: text } });
			await tick();
			return box;
		},
		openNewGuest: async () => click(button('Add New Guest')),
		dialogOpen: () => !!document.querySelector('[data-new-guest]'),
		/** what the presenter has: today's check-ins (realtime) and the saved answer */
		show: (props: {
			guestDailies?: GuestDaily[];
			hasGuests?: boolean | undefined;
			guestPeople?: Person[];
			peopleById?: Map<string, Person>;
		}) => view.rerender(props),
		/** the screen goes (← or → to another one) */
		unmount: () => view.unmount()
	};
}

describe('Any guests today?', () => {
	it('asks first, and saves the answer tapped', async () => {
		const screen = setup({ hasGuests: undefined });
		expect(screen.shows()).toBe('question');
		expect(screen.text()).toContain('Any guests today?');
		await screen.click(screen.button('Yes'));
		expect(screen.answers).toEqual([true]);
		await afterDoubleTap();
		await screen.click(screen.button('No'));
		expect(screen.answers).toEqual([true, false]);
	});

	it('moves the focus to what stands for the answer now, and says it in its name', async () => {
		const screen = setup({ hasGuests: undefined, follow: true });
		await screen.click(screen.button('Yes'));
		await tick();
		const control = screen.root.querySelector<HTMLElement>('[data-answer-change]')!;
		expect(document.activeElement).toBe(control);
		expect(control.getAttribute('aria-label')).toMatch(/^Guests: Yes\b/);
		await afterDoubleTap();
		await screen.click(control);
		await tick();
		expect(screen.shows()).toBe('question');
		expect(document.activeElement).toBe(screen.root.querySelector('[data-answer="yes"]'));
		await afterDoubleTap();
		await screen.click(screen.button('No'));
		await tick();
		expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Guests: No\b/);
	});

	it('says "No guests today!" on No, with a way to change it', async () => {
		const screen = setup({ hasGuests: false });
		expect(screen.shows()).toBe('no');
		expect(screen.text()).toContain('No guests today!');
		expect(screen.labels()).toEqual([]);
		await screen.click(screen.button('Guests: No'));
		expect(screen.answers).toEqual([undefined]); // back to the question
	});

	it('shows the board on Yes, and the answer can be cleared', async () => {
		const screen = setup({ hasGuests: true });
		expect(screen.shows()).toBe('board');
		await screen.ready();
		expect(screen.text()).toContain('Who is here?');
		expect(screen.text()).toContain('Tap each guest who is here.');
		expect(screen.labels()).toEqual(['Officer Dan']);
		await screen.click(screen.button('Guests: Yes'));
		expect(screen.answers).toEqual([undefined]);
	});

	it('follows the answer saved on another screen', async () => {
		const screen = setup({ hasGuests: undefined });
		await screen.show({ hasGuests: true });
		expect(screen.shows()).toBe('board');
		await screen.show({ hasGuests: false });
		expect(screen.shows()).toBe('no');
	});

	it.each([false, undefined])(
		'shows the board whenever a guest is checked in (saved: %s), and No waits for the take-back',
		async (hasGuests) => {
			const here = checkInOf({ name: 'Officer Dan', person: dan.id });
			const screen = setup({ hasGuests, guestDailies: [here] });
			expect(screen.shows()).toBe('board');
			await screen.ready();
			expect(screen.button('Guests:').textContent).toContain('Yes');
			await screen.click(screen.button('Guests: Yes'));
			expect(screen.answers).toEqual([]); // nothing saved, nobody taken back
			expect(screen.text()).toContain(
				'A guest is checked in, so it stays Yes. Tap them to take them back first.'
			);
			expect(screen.state()).toEqual({ here: true, busy: false });
			// taken back on another screen: the note goes, and the answer can change
			await screen.show({ guestDailies: [] });
			expect(screen.text()).not.toContain('it stays Yes');
		}
	);

	it('saves Yes when a guest is tapped on a board shown for a check-in', async () => {
		const here = checkInOf({ name: 'Officer Dan', person: dan.id });
		const screen = setup({ hasGuests: undefined, guestDailies: [here] });
		await screen.ready();
		await screen.tap(); // taken back
		expect(screen.answers).toEqual([true]);
		await screen.show({ guestDailies: [], hasGuests: true });
		expect(screen.shows()).toBe('board'); // still there, so the tap can be undone
	});
});

describe('→ right after a tap (settled)', () => {
	it('waits for the check-in to show on the board, then lets → go on (to Welcome)', async () => {
		const screen = setup();
		await screen.ready();
		await screen.tap();
		expect(screen.state()).toEqual({ here: true, busy: true });
		let done: boolean | undefined;
		const waiting = screen.settled().then((ok) => (done = ok));
		await new Promise((r) => setTimeout(r, 100));
		expect(done).toBeUndefined(); // still on its way
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await screen.show({ guestDailies: [record] });
		await waiting;
		expect(done).toBe(true);
	});

	it("doesn't let → go on when Add New Guest was opened meanwhile (what is typed would be lost)", async () => {
		const screen = setup();
		await screen.ready();
		await screen.tap();
		const waiting = screen.settled();
		await new Promise((r) => setTimeout(r, 100));
		await screen.openNewGuest();
		expect(screen.dialogOpen()).toBe(true);
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await screen.show({ guestDailies: [record] });
		expect(await waiting).toBe(false);
		expect(screen.dialogOpen()).toBe(true);
	});

	it("doesn't let → go on either when Add New Guest was opened and closed meanwhile", async () => {
		const screen = setup();
		await screen.ready();
		await screen.tap();
		const waiting = screen.settled();
		await screen.openNewGuest();
		await fireEvent.keyDown(window, { key: 'Escape' });
		await tick();
		expect(screen.dialogOpen()).toBe(false);
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await screen.show({ guestDailies: [record] });
		expect(await waiting).toBe(false);
		// the next → goes on as usual
		expect(await screen.settled()).toBe(true);
	});
});

describe('a check-in that gets no answer', () => {
	it('shows the tile as it was once the save gives up, says why, and can be tapped again', async () => {
		const screen = setup();
		await screen.ready();
		await screen.tap();
		expect(screen.state()).toEqual({ here: true, busy: true });
		await screen.tap(); // ignored while it is on its way
		expect(saves).toHaveLength(1);
		const waiting = screen.settled();
		// what createGuestDaily throws when its 15 s run out (see #lib/pb/guests.spec.ts)
		saves[0].fail(
			new Error('Error creating guest daily', {
				cause: new ClientResponseError(new DOMException('The operation timed out.', 'TimeoutError'))
			})
		);
		await vi.waitFor(() => expect(screen.state()).toEqual({ here: false, busy: false }));
		expect(saveStatus.message).toBe(
			"Can't reach PocketBase, so Officer Dan wasn't checked in. Please try again in a moment."
		);
		expect(await waiting).toBe(false); // → stays on the board, with the problem shown
		await screen.tap();
		expect(saves).toHaveLength(2);
		expect(screen.state()).toEqual({ here: true, busy: true });
	});
});

describe('the board and the search', () => {
	// eleven earlier visitors, the most recent first: Visitor 01 (2026-11-20) to Visitor 11
	const manyVisitors = () => {
		for (let i = 1; i <= 11; i++)
			history.push(visit(`Visitor ${String(i).padStart(2, '0')}`, `2026-11-${30 - i - 9}`));
		history.push(visit('José', '2025-03-10'));
	};
	const loaded = async (screen: ReturnType<typeof setup>) =>
		vi.waitFor(() => expect(screen.labels().length).toBeGreaterThan(1));

	it('shows eight guests, the most recent first, and no pages', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		expect(screen.labels()).toEqual([
			'Visitor 01',
			'Visitor 02',
			'Visitor 03',
			'Visitor 04',
			'Visitor 05',
			'Visitor 06',
			'Visitor 07',
			'Visitor 08'
		]);
		expect(screen.text()).not.toMatch(/More guests|of 2/);
	});

	it('finds the others, accents or not, and checks one in at the front of the board', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		await screen.search('jose');
		expect(screen.labels()).toEqual(['José']);
		await screen.tap('José');
		expect(saves[0].fields).toMatchObject({ name: 'José', person: undefined, date: screen.date });
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await screen.show({ guestDailies: [record] });
		// the search is cleared: the board, with José here at the front, and still eight
		await vi.waitFor(() =>
			expect(screen.root.querySelector<HTMLInputElement>('[data-guest-search]')!.value).toBe('')
		);
		expect(screen.labels()[0]).toBe('José');
		expect(screen.labels()).toHaveLength(8);
		expect(screen.labels()).not.toContain('Visitor 08');
		expect(screen.state('José').here).toBe(true);
		// (the answer was Yes already: nothing more is saved)
		expect(screen.answers).toEqual([]);
	});

	it('says when there are more than eight, and when there is none', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		await screen.search('visitor');
		expect(screen.labels()).toHaveLength(8);
		expect(screen.text()).toContain('Keep typing to see more.');
		await screen.search('Uncl');
		expect(screen.labels()).toEqual([]);
		expect(screen.text()).toContain('No guest called “Uncl” yet.');
		// Add New Guest stands out, and starts with that name
		expect(screen.button('Add New Guest').className).toContain('preset-filled-success-500');
		await screen.openNewGuest();
		expect(document.querySelector<HTMLInputElement>('#new-guest-name')!.value).toBe('Uncl');
	});

	it('lets → go on after Enter checked the guest found in (the empty search box keeps no keys)', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		const box = await screen.search('visitor 11');
		box.focus();
		// typing: the arrows move the caret
		await fireEvent.keyDown(box, { key: 'ArrowRight' });
		expect(screen.pages).toEqual([]);
		await fireEvent.keyDown(box, { key: 'Enter' });
		saves[0].answer(checkInOf(saves[0].fields));
		await vi.waitFor(() => expect(box.value).toBe(''));
		expect(document.activeElement).toBe(box);
		await fireEvent.keyDown(box, { key: 'ArrowRight' });
		expect(screen.pages).toEqual(['right']);
	});

	it('says that nothing was found where screen readers hear it', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		await screen.search('Uncl');
		const note = screen.root.querySelector('[data-guest-note]')!;
		expect(note.getAttribute('aria-live')).toBe('polite');
		expect(note.textContent).toContain('No guest called “Uncl” yet.');
	});

	it('checks the guest found in with Enter even right after the board changed', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		await screen.search('visitor 10');
		await screen.tap('Visitor 10');
		saves[0].answer(checkInOf(saves[0].fields));
		await vi.waitFor(() => expect(screen.labels()).toHaveLength(8)); // the board again
		expect(screen.labels()[0]).toBe('Visitor 10');
		// (a tap now would be ignored: the board just came back under the finger)
		const box = await screen.search('visitor 11');
		await fireEvent.keyDown(box, { key: 'Enter' });
		expect(saves).toHaveLength(2);
		expect(saves[1].fields.name).toBe('Visitor 11');
	});

	it('keeps the results where they are while a check-in from them is on its way: the second tap of a double tap lands on the same guest', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		await screen.search('visitor');
		const results = screen.labels();
		expect(results).toHaveLength(8);
		// the last one: on its way in, today is their most recent appearance, but they stay there
		await screen.tap(results[7]!);
		expect(screen.labels()).toEqual(results);
		expect(screen.state(results[7]!)).toEqual({ here: true, busy: true });
		// (a slow save: the second tap comes before its answer, on the same spot)
		await screen.click(screen.root.querySelectorAll<HTMLElement>('[data-guest-tile]')[7]);
		expect(saves).toHaveLength(1);
		expect(saves[0].fields.name).toBe(results[7]);
		saves[0].answer(checkInOf(saves[0].fields));
		await vi.waitFor(() =>
			expect(screen.root.querySelector<HTMLInputElement>('[data-guest-search]')!.value).toBe('')
		);
		expect(saves).toHaveLength(1);
	});

	it('keeps the results where they are when another screen checks one of them in, and the next search has them first', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		await screen.search('visitor');
		const results = screen.labels();
		const record = checkInOf({ name: 'Visitor 08' });
		await screen.show({ guestDailies: [record] });
		expect(screen.labels()).toEqual(results);
		expect(screen.state('Visitor 08').here).toBe(true);
		// typed again: today is their most recent appearance
		await screen.search('');
		await screen.search('visitor');
		expect(screen.labels()[0]).toBe('Visitor 08');
	});

	it('checks the one guest found in with Enter, and Escape clears the search', async () => {
		manyVisitors();
		const screen = setup();
		await loaded(screen);
		const box = await screen.search('visitor 11');
		await fireEvent.keyDown(box, { key: 'Enter' });
		await tick();
		expect(saves).toHaveLength(1);
		expect(saves[0].fields.name).toBe('Visitor 11');
		await screen.search('visitor 1');
		// (Visitor 11, on the way in, first: today is their most recent appearance)
		expect(screen.labels()).toEqual(['Visitor 11', 'Visitor 10']);
		await fireEvent.keyDown(box, { key: 'Enter' }); // two found: nothing
		await fireEvent.keyDown(box, { key: 'Escape' });
		await tick();
		expect(box.value).toBe('');
		expect(saves).toHaveLength(1);
	});
});

describe('the board waits for the earlier guests', () => {
	it("doesn't show other guests first: it says it is getting them, then shows the board once", async () => {
		let release = () => {};
		historyWait = new Promise((done) => (release = done));
		for (let i = 1; i <= 9; i++) history.push(visit(`Visitor 0${i}`, `2026-11-${10 + i}`));
		const screen = setup();
		await new Promise((done) => setTimeout(done, 50));
		expect(screen.labels()).toEqual([]);
		expect(screen.root.querySelector('[data-guest-loading]')?.textContent).toContain(
			'Getting the guests…'
		);
		release();
		await screen.ready();
		expect(screen.labels()[0]).toBe('Visitor 09');
		expect(screen.labels()).toHaveLength(8);
	});

	it('keeps them for the next time when the screen is gone before they came (→ right away)', async () => {
		let release = () => {};
		historyWait = new Promise((done) => (release = done));
		for (let i = 1; i <= 9; i++) history.push(visit(`Visitor 0${i}`, `2026-11-${10 + i}`));
		const warnings = vi.spyOn(console, 'warn');
		const first = setup({ date: '2027-03-01' });
		await new Promise((done) => setTimeout(done, 20));
		first.unmount();
		release();
		await new Promise((done) => setTimeout(done, 50));
		// nothing done on the screen that is gone (Svelte: "derived_inert")
		expect(warnings).not.toHaveBeenCalled();
		warnings.mockRestore();
		// the next one has them at once
		historyWait = new Promise(() => {}); // (its own lookup never answers)
		const next = setup({ date: '2027-03-01' });
		expect(next.root.querySelector('[data-guest-loading]')).toBeNull();
		expect(next.labels()[0]).toBe('Visitor 09');
		expect(next.labels()).toHaveLength(8);
	});

	it('shows what it has after a moment if they take long', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			historyWait = new Promise(() => {}); // never
			const screen = setup();
			await vi.advanceTimersByTimeAsync(1900);
			expect(screen.labels()).toEqual([]);
			await vi.advanceTimersByTimeAsync(200);
			expect(screen.labels()).toEqual(['Officer Dan']);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('a tap on what just came up under the finger (the second tap of a double tap)', () => {
	it('is ignored on the board that came up after Yes, for a moment', async () => {
		const screen = setup({ hasGuests: undefined, follow: true });
		await screen.click(screen.button('Yes'));
		await screen.ready();
		await screen.tap(); // Officer Dan's tile, where Yes was
		expect(saves).toHaveLength(0);
		await afterDoubleTap();
		await screen.tap();
		expect(saves).toHaveLength(1);
	});

	it('is ignored on the board that came up when another screen answered Yes, and on the question that came back', async () => {
		const screen = setup({ hasGuests: undefined });
		await new Promise((done) => setTimeout(done, 20));
		await screen.show({ hasGuests: true });
		await screen.ready();
		await screen.tap(); // Officer Dan's tile, where No (or Yes) was
		expect(saves).toHaveLength(0);
		await afterDoubleTap();
		await screen.tap();
		expect(saves).toHaveLength(1);
		saves[0].answer(checkInOf(saves[0].fields));
		await screen.show({ guestDailies: [] });
		await afterDoubleTap();
		// another screen's "Guests: Yes ✎": the question comes back under the finger
		await screen.show({ hasGuests: undefined });
		expect(screen.shows()).toBe('question');
		await screen.click(screen.button('No'));
		expect(screen.answers).toEqual([]);
		await afterDoubleTap();
		await screen.click(screen.button('No'));
		expect(screen.answers).toEqual([false]);
	});

	it("is ignored on the board that came up for another screen's check-in over the question", async () => {
		const screen = setup({ hasGuests: undefined });
		await new Promise((done) => setTimeout(done, 20));
		await screen.show({ guestDailies: [checkInOf({ name: 'Mom' })] });
		await screen.ready();
		expect(screen.shows()).toBe('board');
		await screen.tap();
		expect(saves).toHaveLength(0);
		await afterDoubleTap();
		await screen.tap();
		expect(saves).toHaveLength(1);
	});

	it('ends the hold on time, even when the browser runs timers late (a tab it counts as hidden)', async () => {
		let now = 1000;
		const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
		try {
			const screen = setup({ hasGuests: undefined, follow: true });
			await screen.click(screen.button('Yes'));
			await screen.ready();
			now += 300;
			await screen.tap();
			expect(saves).toHaveLength(0);
			// 0.4 s after Yes, whether or not a timer has run since
			now += 150;
			await screen.tap();
			expect(saves).toHaveLength(1);
		} finally {
			clock.mockRestore();
		}
	});

	it('is ignored on the board that came back after a check-in from the search', async () => {
		history.push(visit('José', '2025-03-10'), visit('Nana', '2026-11-16'));
		const screen = setup();
		await vi.waitFor(() => expect(screen.labels()).toHaveLength(3));
		await screen.search('jose');
		await screen.tap('José');
		saves[0].answer(checkInOf(saves[0].fields));
		await vi.waitFor(() => expect(screen.labels()).toHaveLength(3)); // the board again
		await screen.tap('Nana');
		await screen.tap('Officer Dan');
		expect(saves).toHaveLength(1);
		await afterDoubleTap();
		await screen.tap('Nana');
		expect(saves).toHaveLength(2);
	});

	it('is ignored on the board when Add New Guest closes after a check-in, not after Cancel', async () => {
		history.push(visit('Nana', '2026-11-16'));
		const screen = setup();
		await vi.waitFor(() => expect(screen.labels()).toHaveLength(2));
		await screen.openNewGuest();
		await fireEvent.input(document.querySelector('#new-guest-name')!, {
			target: { value: 'nana' }
		});
		await tick();
		await screen.click(screen.button('Yes, check in Nana'));
		saves[0].answer(checkInOf(saves[0].fields));
		await vi.waitFor(() => expect(screen.dialogOpen()).toBe(false));
		await screen.tap(); // Officer Dan, under the popup's button
		await screen.click(screen.button('Guests: Yes'));
		expect(saves).toHaveLength(1);
		expect(screen.answers).toEqual([]);
		await afterDoubleTap();
		// Cancel (or Escape): nothing changed under the finger, the board can be tapped at once
		await screen.openNewGuest();
		await fireEvent.keyDown(window, { key: 'Escape' });
		await tick();
		expect(screen.dialogOpen()).toBe(false);
		await screen.tap();
		expect(saves).toHaveLength(2);
	});
});

describe('Add New Guest: a regular guest on the People page, checked in', () => {
	const cat = {
		id: 'icncatxxxxxxxxx',
		collectionId: 'pbc_icons',
		collectionName: 'icons',
		name: 'Cat',
		image: 'cat_a1.png',
		for_guests: true,
		for_calendar: false
	} as IconRecord;
	const icons = new Map([[cat.id, cat]]);
	const lopezOf = (extra: Partial<Person> = {}): Person =>
		({
			id: 'p2lopezxxxxxxxx',
			collectionId: 'pbc_1795321340',
			collectionName: 'people',
			created: `2026-11-30 16:00:00.000Z`,
			name: 'Lopez',
			title: 'Mr.',
			role: 'teacher',
			pronoun: 'he',
			is_guest: true,
			active: true,
			avatar: 'cat_a1_x2.png',
			...extra
		}) as Person;

	/** opens Add New Guest, fills in Mr. Lopez with the cat, and taps Add */
	const addLopez = async (screen: ReturnType<typeof setup>) => {
		await screen.ready();
		await screen.openNewGuest();
		await fireEvent.input(document.querySelector('#new-guest-name')!, {
			target: { value: 'Lopez' }
		});
		await screen.click(document.querySelector<HTMLElement>('[data-title="Mr."]')!);
		await screen.click(document.querySelector<HTMLElement>(`[data-picture="${cat.id}"]`)!);
		await screen.click(document.querySelector<HTMLElement>('[data-new-guest-add]')!);
		await vi.waitFor(() => expect(made).toHaveLength(1));
	};
	const problem = () =>
		document.querySelector('[data-new-guest-problem]')?.textContent?.trim() ?? '';

	it('adds them to the People page with the picture, then checks them in at the front', async () => {
		// (a full board: a guest checked in who isn't on it comes to the front)
		for (let i = 1; i <= 9; i++) history.push(visit(`Visitor 0${i}`, `2026-11-${10 + i}`));
		const screen = setup({ icons });
		await addLopez(screen);
		expect(made[0].fields).toEqual({
			name: 'Lopez',
			role: 'teacher',
			title: 'Mr.',
			pronoun: 'he',
			video_id: '',
			video_start: 0,
			video_end: 0,
			birthday: '',
			is_guest: true,
			active: true
		});
		expect(made[0].picture).toBe('http://pb/api/files/pbc_icons/icncatxxxxxxxxx/cat_a1.png');
		expect(saves).toHaveLength(0);
		const lopez = lopezOf();
		made[0].answer(lopez);
		// then the check-in, like a tap on a regular guest (their own picture: no icon)
		await vi.waitFor(() => expect(saves).toHaveLength(1));
		// (for the presenter's day, or the real one if it changed while the popup was open)
		expect(saves[0].fields).toEqual({
			name: 'Mr. Lopez',
			pronoun: 'he',
			avatar: '',
			person: lopez.id,
			date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
		});
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await vi.waitFor(() => expect(screen.dialogOpen()).toBe(false));
		expect(screen.answers).toEqual([]); // (Yes already)
		// the realtime updates: the person, then the check-in
		await screen.show({
			guestPeople: [dan, lopez],
			peopleById: new Map([
				[dan.id, dan],
				[lopez.id, lopez]
			])
		});
		// (here at once, and at the front, before their check-in comes back)
		expect(screen.labels()[0]).toBe('Mr. Lopez');
		expect(screen.state('Mr. Lopez')).toEqual({ here: true, busy: false });
		await screen.show({ guestDailies: [record] });
		expect(screen.labels()).toHaveLength(8);
		expect(screen.labels()[0]).toBe('Mr. Lopez');
		expect(screen.state('Mr. Lopez')).toEqual({ here: true, busy: false });
		expect(screen.tile('Mr. Lopez').querySelector('img')?.getAttribute('src')).toBe(
			'http://pb/api/files/pbc_1795321340/p2lopezxxxxxxxx/cat_a1_x2.png'
		);
	});

	it('checks them in with the icon when PocketBase refused the picture', async () => {
		const screen = setup({ icons });
		await addLopez(screen);
		made[0].answer(lopezOf({ avatar: '' }));
		await vi.waitFor(() => expect(saves).toHaveLength(1));
		expect(saves[0].fields).toMatchObject({ person: 'p2lopezxxxxxxxx', avatar: cat.id });
	});

	it('says so when they are on the People page but not checked in, and only tries the check-in again', async () => {
		const screen = setup({ icons });
		await addLopez(screen);
		const lopez = lopezOf();
		made[0].answer(lopez);
		await vi.waitFor(() => expect(saves).toHaveLength(1));
		saves[0].fail(
			new Error('Error creating guest daily', {
				cause: new ClientResponseError({ url: 'x', status: 0, isAbort: false })
			})
		);
		await vi.waitFor(() =>
			expect(problem()).toBe(
				"Mr. Lopez is on the People page now, but isn't checked in: can't reach PocketBase. Tap “Try again” in a moment."
			)
		);
		expect(screen.dialogOpen()).toBe(true);
		// (the person comes in live meanwhile: it isn't taken for a regular guest with that name)
		await screen.show({
			guestPeople: [dan, lopez],
			peopleById: new Map([
				[dan.id, dan],
				[lopez.id, lopez]
			])
		});
		expect(document.querySelector('[data-name-question]')).toBeNull();
		await screen.click(document.querySelector<HTMLElement>('[data-new-guest-add]')!);
		await vi.waitFor(() => expect(saves).toHaveLength(2));
		expect(made).toHaveLength(1);
		expect(saves[1].fields).toMatchObject({ person: lopez.id, name: 'Mr. Lopez' });
		saves[1].answer(checkInOf(saves[1].fields));
		await vi.waitFor(() => expect(screen.dialogOpen()).toBe(false));
	});

	it("says so when they couldn't be added, and adds them on the next Add", async () => {
		const screen = setup({ icons });
		await addLopez(screen);
		made[0].fail(new ClientResponseError({ url: 'x', status: 0, isAbort: false }));
		await vi.waitFor(() =>
			expect(problem()).toBe(
				"Can't reach PocketBase, so Mr. Lopez wasn't added. Please try again in a moment."
			)
		);
		expect(saves).toHaveLength(0);
		await screen.click(document.querySelector<HTMLElement>('[data-new-guest-add]')!);
		await vi.waitFor(() => expect(made).toHaveLength(2));
	});
});
