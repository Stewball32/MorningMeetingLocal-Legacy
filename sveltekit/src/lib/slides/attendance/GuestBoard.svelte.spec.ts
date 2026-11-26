// The guest screen in a page (jsdom), with PocketBase faked: "Any guests today?" and what each
// answer shows, what → waits for after a tap (settled), a tap whose save gets no answer, and the
// search. The slide's arrows and keys, Welcome, the realtime updates and the sizes are checked
// in the browsers.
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
vi.mock('#lib/pb/index.ts', () => ({
	pb: {
		filter: (expression: string, params: Record<string, string>) =>
			expression.replace(/\{:(\w+)\}/g, (_, key) => JSON.stringify(params[key]))
	},
	getPbImageUrl: (collectionId: string, recordId: string, file: string) =>
		`http://pb/api/files/${collectionId}/${recordId}/${file}`,
	isNotFound: (error: unknown) => (error as { status?: number } | null)?.status === 404,
	listGuestDailies: async (filter: string) => (filter.startsWith('date < ') ? [...history] : []),
	createGuestDaily: (fields: Partial<GuestDaily>) =>
		new Promise((answer, fail) => saves.push({ fields, answer, fail })),
	deleteGuestDaily: async () => true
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
	history.length = 0;
	saveStatus.message = '';
	saveStatus.source = '';
});

// Each test is a presenter's day of its own: the screen remembers the guests it saw on its day
// (taken back too) while the presenter is open.
let days = 0;

function setup(options: { hasGuests?: boolean; guestDailies?: GuestDaily[] } = {}) {
	const { guestDailies = [] } = options;
	const hasGuests = 'hasGuests' in options ? options.hasGuests : true;
	const answers: (boolean | undefined)[] = [];
	const date = `2026-10-${String(++days).padStart(2, '0')}`;
	const view = render(GuestBoard, {
		date,
		guestPeople: [dan],
		peopleById: new Map([[dan.id, dan]]),
		guestDailies,
		guestAvatarMap: new Map<string, IconRecord>(),
		hasGuests,
		answer: (value: boolean | undefined) => answers.push(value),
		pageLeft: () => {},
		pageRight: () => {}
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
		root,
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
		show: (props: { guestDailies?: GuestDaily[]; hasGuests?: boolean | undefined }) =>
			view.rerender(props)
	};
}

describe('Any guests today?', () => {
	it('asks first, and saves the answer tapped', async () => {
		const screen = setup({ hasGuests: undefined });
		expect(screen.shows()).toBe('question');
		expect(screen.text()).toContain('Any guests today?');
		await screen.click(screen.button('Yes'));
		expect(screen.answers).toEqual([true]);
		await screen.click(screen.button('No'));
		expect(screen.answers).toEqual([true, false]);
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
			expect(screen.button('Guests:').textContent).toContain('Yes');
			await screen.click(screen.button('Guests: Yes'));
			expect(screen.answers).toEqual([]); // nothing saved, nobody taken back
			expect(screen.text()).toContain(
				'A guest is checked in, so the answer stays Yes. Tap the checked-in guest to take them back first.'
			);
			expect(screen.state()).toEqual({ here: true, busy: false });
			// taken back on another screen: the note goes, and the answer can change
			await screen.show({ guestDailies: [] });
			expect(screen.text()).not.toContain('the answer stays Yes');
		}
	);

	it('saves Yes when a guest is tapped on a board shown for a check-in', async () => {
		const here = checkInOf({ name: 'Officer Dan', person: dan.id });
		const screen = setup({ hasGuests: undefined, guestDailies: [here] });
		await screen.tap(); // taken back
		expect(screen.answers).toEqual([true]);
		await screen.show({ guestDailies: [], hasGuests: true });
		expect(screen.shows()).toBe('board'); // still there, so the tap can be undone
	});
});

describe('→ right after a tap (settled)', () => {
	it('waits for the check-in to show on the board, then lets → go on (to Welcome)', async () => {
		const screen = setup();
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
