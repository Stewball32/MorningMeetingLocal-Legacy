// The guest board in a page (jsdom), with PocketBase faked: what → waits for after a tap
// (settled), and a tap whose save gets no answer. The slide's arrows and keys, Welcome and the
// realtime updates are checked in the browsers.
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
vi.mock('#lib/pb/index.ts', () => ({
	pb: {
		filter: (expression: string, params: Record<string, string>) =>
			expression.replace(/\{:(\w+)\}/g, (_, key) => JSON.stringify(params[key]))
	},
	getPbImageUrl: (collectionId: string, recordId: string, file: string) =>
		`http://pb/api/files/${collectionId}/${recordId}/${file}`,
	isNotFound: (error: unknown) => (error as { status?: number } | null)?.status === 404,
	listGuestDailies: async () => [],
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
	name: 'Officer Dan',
	role: 'teacher',
	pronoun: 'he',
	is_guest: true,
	active: true
} as Person;
const checkInOf = (fields: Partial<GuestDaily>): GuestDaily =>
	({
		id: 'g1checkinxxxxxx',
		collectionId: 'pbc_guest_dailies',
		collectionName: 'guest_dailies',
		created: `${DAY} 09:00:01.000Z`,
		updated: `${DAY} 09:00:01.000Z`,
		date: DAY,
		here: '',
		name: '',
		avatar: '',
		pronoun: '',
		person: '',
		...fields
	}) as GuestDaily;

afterEach(() => {
	saves.length = 0;
	saveStatus.message = '';
	saveStatus.source = '';
});

function setup() {
	const view = render(GuestBoard, {
		date: DAY,
		guestPeople: [dan],
		peopleById: new Map([[dan.id, dan]]),
		guestDailies: [] as GuestDaily[],
		guestAvatarMap: new Map<string, IconRecord>(),
		pageLeft: () => {},
		pageRight: () => {}
	});
	const root = view.container;
	const tile = () =>
		root.querySelector<HTMLButtonElement>('[data-guest-tile][title="Officer Dan"]')!;
	return {
		settled: () => view.component.settled() as Promise<boolean>,
		tap: async () => {
			await fireEvent.click(tile());
			await tick();
		},
		/** the tile: here (aria-pressed), and whether its save is on its way */
		state: () => ({
			here: tile().getAttribute('aria-pressed') === 'true',
			busy: tile().getAttribute('aria-busy') === 'true'
		}),
		openNewGuest: async () => {
			const button = [...root.querySelectorAll('button')].find((b) =>
				b.textContent?.includes('New guest')
			)!;
			await fireEvent.click(button);
			await tick();
		},
		dialogOpen: () => !!document.querySelector('[data-new-guest]'),
		/** today's check-ins as the presenter's realtime list has them */
		showToday: (guests: GuestDaily[]) => view.rerender({ guestDailies: guests })
	};
}

describe('→ right after a tap (settled)', () => {
	it('waits for the check-in to show on the board, then lets → go on (to Welcome)', async () => {
		const board = setup();
		await board.tap();
		expect(board.state()).toEqual({ here: true, busy: true });
		let done: boolean | undefined;
		const waiting = board.settled().then((ok) => (done = ok));
		await new Promise((r) => setTimeout(r, 100));
		expect(done).toBeUndefined(); // still on its way
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await board.showToday([record]);
		await waiting;
		expect(done).toBe(true);
	});

	it("doesn't let → go on when + New guest was opened meanwhile (what is typed would be lost)", async () => {
		const board = setup();
		await board.tap();
		const waiting = board.settled();
		await new Promise((r) => setTimeout(r, 100));
		await board.openNewGuest();
		expect(board.dialogOpen()).toBe(true);
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await board.showToday([record]);
		expect(await waiting).toBe(false);
		expect(board.dialogOpen()).toBe(true);
	});

	it("doesn't let → go on either when + New guest was opened and closed meanwhile", async () => {
		const board = setup();
		await board.tap();
		const waiting = board.settled();
		await board.openNewGuest();
		await fireEvent.keyDown(window, { key: 'Escape' });
		await tick();
		expect(board.dialogOpen()).toBe(false);
		const record = checkInOf(saves[0].fields);
		saves[0].answer(record);
		await board.showToday([record]);
		expect(await waiting).toBe(false);
		// the next → goes on as usual
		expect(await board.settled()).toBe(true);
	});
});

describe('a check-in that gets no answer', () => {
	it('shows the tile as it was once the save gives up, says why, and can be tapped again', async () => {
		const board = setup();
		await board.tap();
		expect(board.state()).toEqual({ here: true, busy: true });
		await board.tap(); // ignored while it is on its way
		expect(saves).toHaveLength(1);
		const waiting = board.settled();
		// what createGuestDaily throws when its 15 s run out (see #lib/pb/guests.spec.ts)
		saves[0].fail(
			new Error('Error creating guest daily', {
				cause: new ClientResponseError(new DOMException('The operation timed out.', 'TimeoutError'))
			})
		);
		await vi.waitFor(() => expect(board.state()).toEqual({ here: false, busy: false }));
		expect(saveStatus.message).toBe(
			"Can't reach PocketBase, so Officer Dan wasn't checked in. Please try again in a moment."
		);
		expect(await waiting).toBe(false); // → stays on the board, with the problem shown
		await board.tap();
		expect(saves).toHaveLength(2);
		expect(board.state()).toEqual({ here: true, busy: true });
	});
});
