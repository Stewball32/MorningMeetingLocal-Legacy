// Add New Guest in a page (jsdom): one page with the name, he / she (optional, no Skip), and a
// random set of pictures (made the same every run with a seeded `random`), "Other pictures",
// the picture picked kept, Add, and the problems said inside the popup. The sizes, the keyboard
// and the real saves are checked in the browsers.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { GuestDaily, IconRecord } from '#lib/pb/types.ts';
import { guestBoardTiles, type GuestCheckInFields, type GuestTile } from '#lib/slides/people.ts';
import NewGuest from './NewGuest.svelte';

// (jsdom has no dev server to hand out the env: the address is never asked for)
vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const iconOf = (n: number, extra: Partial<IconRecord> = {}) =>
	({
		id: `icn${String(n).padStart(12, '0')}`,
		collectionId: 'pbc_423132189',
		collectionName: 'icons',
		name: `Animal ${String(n).padStart(2, '0')}`,
		image: `a${n}.png`,
		for_guests: true,
		for_calendar: false,
		...extra
	}) as IconRecord;
const iconMap = (list: IconRecord[]) => new Map(list.map((icon) => [icon.id, icon]));
/** A random sequence that is always the same (a small LCG). */
const seeded = (seed: number) => () => {
	seed = (seed * 1664525 + 1013904223) % 4294967296;
	return seed / 4294967296;
};

interface Options {
	icons?: Map<string, IconRecord>;
	tiles?: GuestTile[];
	inUse?: Set<string>;
	name?: string;
	/** what adding answers (undefined: they are in) */
	add?: (fields: GuestCheckInFields) => Promise<string | undefined>;
	checkIn?: (tile: GuestTile) => Promise<string | undefined>;
}

function setup({
	icons = iconMap(Array.from({ length: 40 }, (_, i) => iconOf(i + 1))),
	tiles = [],
	inUse = new Set<string>(),
	name = '',
	add = async () => undefined,
	checkIn = async () => undefined
}: Options = {}) {
	const added: GuestCheckInFields[] = [];
	const checkedIn: GuestTile[] = [];
	const close = vi.fn();
	const view = render(NewGuest, {
		icons,
		tiles,
		inUse,
		name,
		random: seeded(42),
		add: async (fields: GuestCheckInFields) => {
			added.push(fields);
			return add(fields);
		},
		checkIn: async (tile: GuestTile) => {
			checkedIn.push(tile);
			return checkIn(tile);
		},
		close
	});
	const dialog = () => document.querySelector<HTMLElement>('[data-new-guest]')!;
	const buttons = () => [...dialog().querySelectorAll('button')];
	const button = (text: string) => buttons().find((b) => b.textContent?.trim() === text)!;
	const text = () => dialog().textContent!.replace(/\s+/g, ' ').trim();
	const click = async (element: HTMLElement) => {
		await fireEvent.click(element);
		await tick();
	};
	const shownPictures = () =>
		[...dialog().querySelectorAll<HTMLElement>('[data-picture]')].map((b) => b.dataset.picture!);
	return {
		added,
		checkedIn,
		close,
		/** the presenter's live maps changed */
		show: (props: { icons?: Map<string, IconRecord> }) => view.rerender(props),
		text,
		button,
		buttons,
		click,
		shownPictures,
		nameBox: () => dialog().querySelector<HTMLInputElement>('#new-guest-name')!,
		pronoun: (value: string) => dialog().querySelector<HTMLElement>(`[data-pronoun="${value}"]`)!,
		picture: (id: string) => dialog().querySelector<HTMLElement>(`[data-picture="${id}"]`)!,
		/** the preview above Add (from 1024 px stages; a small one has just the picture, beside Add) */
		preview: () => dialog().querySelector<HTMLElement>('[data-new-guest-preview]')!,
		addButton: () => dialog().querySelector<HTMLElement>('[data-new-guest-add]')!,
		problem: () => dialog().querySelector('[data-new-guest-problem]')?.textContent?.trim() ?? '',
		async type(value: string) {
			await fireEvent.input(this.nameBox(), { target: { value } });
			await tick();
		}
	};
}

describe('Add New Guest: one page', () => {
	it('has the name, he / she and the pictures on one page, with no Skip and no steps', () => {
		const popup = setup();
		expect(popup.text()).toContain('Add New Guest');
		expect(popup.text()).toContain('He or she? (optional)');
		expect(popup.text()).toContain('Pick a picture');
		expect(popup.button('Skip')).toBeUndefined();
		expect(popup.button('Next →')).toBeUndefined();
		expect(popup.text()).not.toMatch(/Step \d/);
		expect(popup.shownPictures()).toHaveLength(25);
		// an empty name: the box has the keyboard
		return vi.waitFor(() => expect(document.activeElement).toBe(popup.nameBox()));
	});

	it('starts with the name from the search', async () => {
		const popup = setup({ name: 'Uncle Bob' });
		expect(popup.nameBox().value).toBe('Uncle Bob');
		await tick();
		await tick();
		expect(document.activeElement).not.toBe(popup.nameBox());
		expect(popup.preview().textContent).toContain('Uncle Bob');
	});

	it('toggles he and she: tapping the chosen one again unselects it', async () => {
		const popup = setup({ name: 'Ms. Rivera' });
		await popup.click(popup.pronoun('she'));
		expect(popup.pronoun('she').getAttribute('aria-pressed')).toBe('true');
		expect(popup.pronoun('he').getAttribute('aria-pressed')).toBe('false');
		await popup.click(popup.pronoun('he'));
		expect(popup.pronoun('she').getAttribute('aria-pressed')).toBe('false');
		expect(popup.pronoun('he').getAttribute('aria-pressed')).toBe('true');
		await popup.click(popup.pronoun('he'));
		expect(popup.pronoun('he').getAttribute('aria-pressed')).toBe('false');
		const [first] = popup.shownPictures();
		await popup.click(popup.picture(first));
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toEqual([{ name: 'Ms. Rivera', pronoun: '', avatar: first, person: '' }]);
	});

	it('adds the guest with the name, pronoun and picture picked', async () => {
		const popup = setup();
		await popup.type('  Aunt   Lily ');
		await popup.click(popup.pronoun('she'));
		const picture = popup.shownPictures()[3];
		await popup.click(popup.picture(picture));
		expect(popup.picture(picture).getAttribute('aria-pressed')).toBe('true');
		expect(popup.addButton().textContent?.trim()).toBe('Add Aunt Lily');
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toEqual([
			{ name: 'Aunt Lily', pronoun: 'she', avatar: picture, person: '' }
		]);
		// (closed with the guest in: the guest screen holds taps for a moment)
		expect(popup.close).toHaveBeenCalledWith(true);
	});

	it('says what is missing: a name, then a picture', async () => {
		const popup = setup();
		await popup.click(popup.addButton());
		expect(popup.problem()).toBe("Type the guest's name first.");
		await popup.type('Aunt Lily');
		expect(popup.problem()).toBe('');
		await popup.click(popup.addButton());
		expect(popup.problem()).toBe('Pick a picture for Aunt Lily first.');
		await popup.type('x'.repeat(61));
		expect(popup.text()).toContain('Too long: up to 60 letters, please.');
		await popup.click(popup.addButton());
		expect(popup.problem()).toBe('That name is too long. Please keep it to 60 letters or fewer.');
		expect(popup.added).toEqual([]);
	});

	it('saves once on a double tap, and says inside the popup what went wrong', async () => {
		let answer: (value: string | undefined) => void = () => {};
		const popup = setup({
			name: 'Mom',
			add: () => new Promise((done) => (answer = done))
		});
		await popup.click(popup.picture(popup.shownPictures()[0]));
		await fireEvent.click(popup.addButton());
		await fireEvent.click(popup.addButton());
		await tick();
		expect(popup.added).toHaveLength(1);
		expect(popup.addButton().textContent?.trim()).toBe('Adding Mom…');
		answer("Can't reach PocketBase, so Mom wasn't added. Please try again in a moment.");
		await vi.waitFor(() =>
			expect(popup.problem()).toBe(
				"Can't reach PocketBase, so Mom wasn't added. Please try again in a moment."
			)
		);
		expect(popup.close).not.toHaveBeenCalled();
		expect(popup.addButton().textContent?.trim()).toBe('Add Mom');
	});

	it("doesn't close on Escape while Add saves (like Cancel), so what went wrong is said", async () => {
		let answer: (value: string | undefined) => void = () => {};
		const popup = setup({
			name: 'Uncle Bob',
			add: () => new Promise((done) => (answer = done))
		});
		await popup.click(popup.picture(popup.shownPictures()[0]));
		await popup.click(popup.addButton());
		expect(popup.button('Cancel').hasAttribute('disabled')).toBe(true);
		await fireEvent.keyDown(window, { key: 'Escape' });
		expect(popup.close).not.toHaveBeenCalled();
		answer("Can't reach PocketBase, so Uncle Bob wasn't added. Please try again in a moment.");
		await vi.waitFor(() => expect(popup.problem()).toContain("Uncle Bob wasn't added"));
		// once it is done, Escape cancels again (nobody checked in)
		await fireEvent.keyDown(window, { key: 'Escape' });
		expect(popup.close).toHaveBeenCalledTimes(1);
		expect(popup.close).toHaveBeenCalledWith();
	});
});

describe('Add New Guest: the pictures', () => {
	it('shows 25 at once, in a random order, others than those in use first', () => {
		const icons = iconMap(Array.from({ length: 40 }, (_, i) => iconOf(i + 1)));
		const inUse = new Set([...icons.keys()].slice(0, 20));
		const popup = setup({ icons, inUse });
		const shown = popup.shownPictures();
		expect(shown).toHaveLength(25);
		expect(shown.filter((id) => inUse.has(id))).toHaveLength(5);
		expect(shown).not.toEqual([...icons.keys()].slice(0, 25));
	});

	it('deals other pictures, keeping the one picked in its place and in the preview', async () => {
		const popup = setup({ name: 'Uncle Bob' });
		const before = popup.shownPictures();
		const picked = before[6];
		await popup.click(popup.picture(picked));
		expect(popup.preview().querySelector('img')?.getAttribute('src')).toContain(`/${picked}/`);
		await popup.click(popup.button('Other pictures'));
		const after = popup.shownPictures();
		expect(after).toHaveLength(25);
		expect(after[6]).toBe(picked);
		expect(popup.picture(picked).getAttribute('aria-pressed')).toBe('true');
		// 40 pictures: the 15 not shown, then 9 of the others
		expect(after.filter((id) => !before.includes(id))).toHaveLength(15);
		await popup.click(popup.button('Other pictures'));
		expect(popup.shownPictures()).toContain(picked);
		expect(popup.preview().textContent).toContain('Uncle Bob');
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.added[0]?.avatar).toBe(picked));
	});

	it('shows all of fewer than 25 pictures, with nothing else to deal', () => {
		const icons = iconMap([iconOf(1), iconOf(2), iconOf(3, { image: '' }), iconOf(4)]);
		const popup = setup({ icons });
		expect([...popup.shownPictures()].sort()).toEqual(
			[iconOf(1), iconOf(2), iconOf(4)].map((icon) => icon.id).sort()
		);
		expect(popup.button('Other pictures').hasAttribute('disabled')).toBe(true);
	});

	it('adds pictures turned on for guests while it is open, until the grid is full', async () => {
		const off = (n: number) => iconOf(n, { for_guests: false });
		const popup = setup({ icons: iconMap([off(1), off(2), off(3)]), name: 'Pat' });
		expect(popup.text()).toContain('There are no pictures for guests yet');
		// turned on one at a time on the Icons page
		await popup.show({ icons: iconMap([iconOf(1), off(2), off(3)]) });
		expect(popup.shownPictures()).toEqual([iconOf(1).id]);
		await popup.click(popup.picture(iconOf(1).id));
		await popup.show({ icons: iconMap([iconOf(1), iconOf(2), off(3)]) });
		await popup.show({ icons: iconMap([iconOf(1), iconOf(2), iconOf(3)]) });
		expect(popup.shownPictures()).toEqual([iconOf(1), iconOf(2), iconOf(3)].map((i) => i.id));
		expect(popup.picture(iconOf(1).id).getAttribute('aria-pressed')).toBe('true');
		// a full grid stays as it is when more come
		const many = Array.from({ length: 40 }, (_, i) => iconOf(i + 1));
		await popup.show({ icons: iconMap(many) });
		const full = popup.shownPictures();
		expect(full).toHaveLength(25);
		expect(full.slice(0, 3)).toEqual([iconOf(1), iconOf(2), iconOf(3)].map((i) => i.id));
		await popup.show({ icons: iconMap([...many, iconOf(41)]) });
		expect(popup.shownPictures()).toEqual(full);
	});

	it('shows the pictures names small, in full on hover', () => {
		const leaf = iconOf(1, { name: 'Leaf Fluttering In Wind' });
		const popup = setup({ icons: iconMap([leaf]) });
		const cell = popup.picture(leaf.id);
		expect(cell.getAttribute('title')).toBe('Leaf Fluttering In Wind');
		expect(cell.querySelector('.truncate')?.textContent?.trim()).toBe('Leaf Fluttering In Wind');
	});

	it('gives the plain picture when there are no pictures for guests, and says how to add some', async () => {
		const popup = setup({ icons: iconMap([iconOf(1, { for_guests: false })]), name: 'Pat' });
		expect(popup.text()).toContain('There are no pictures for guests yet');
		expect(popup.text()).toContain('open the Icons page and turn on “For guests”');
		expect(popup.preview().querySelector('img')?.getAttribute('src')).toBe('/defaults/avatar.png');
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toEqual([{ name: 'Pat', pronoun: '', avatar: '', person: '' }]);
	});
});

describe('Add New Guest: a name the guest screen has', () => {
	const visit = (id: string, name: string, avatar: string, date = '2026-11-10') =>
		({ id, collectionName: 'guest_dailies', date, name, avatar, here: '' }) as GuestDaily;
	const icons = iconMap(Array.from({ length: 30 }, (_, i) => iconOf(i + 1)));
	const cat = iconOf(1).id;
	const tilesWith = (today: GuestDaily[] = []) =>
		guestBoardTiles({
			guestPeople: [
				{
					id: 'p1danxxxxxxxxxx',
					collectionName: 'people',
					name: 'Dan',
					title: 'Officer',
					role: 'teacher',
					is_guest: true,
					active: true
				} as never
			],
			history: [visit('h1', 'Grandpa Joe', cat)],
			today,
			peopleById: new Map(),
			icons
		});

	it('offers to check a regular guest in instead', async () => {
		const popup = setup({ tiles: tilesWith(), name: 'officer dan' });
		expect(popup.text()).toContain(
			"Officer Dan is one of the regular guests already, so there's no need to add them."
		);
		await popup.click(popup.button('Check in Officer Dan'));
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.checkedIn.map((tile) => tile.key)).toEqual(['person:p1danxxxxxxxxxx']);
		expect(popup.added).toEqual([]);
	});

	it('asks about an earlier visitor: the same person is checked in with their picture', async () => {
		const popup = setup({ tiles: tilesWith(), name: 'Grandpa Joe' });
		expect(popup.text()).toContain('Grandpa Joe has been here before. Is it the same person?');
		await popup.click(popup.picture(popup.shownPictures()[0]));
		await popup.click(popup.addButton());
		expect(popup.problem()).toContain('is it the same person?');
		expect(popup.added).toEqual([]);
		await popup.click(popup.button('Yes, check in Grandpa Joe'));
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.checkedIn[0].fields).toEqual({
			name: 'Grandpa Joe',
			pronoun: '',
			avatar: cat,
			person: ''
		});
	});

	it('adds someone new with that name, but not with the same picture', async () => {
		// (ten pictures: all of them are shown, his too)
		const ten = iconMap(Array.from({ length: 10 }, (_, i) => iconOf(i + 1)));
		const popup = setup({ icons: ten, tiles: tilesWith(), name: 'Grandpa Joe' });
		// (the question has the room the preview above Add would take, and shows who it is)
		expect(popup.preview()).toBeNull();
		await popup.click(popup.button('No, someone new'));
		expect(popup.text()).not.toContain('Is it the same person?');
		expect(popup.preview().textContent).toContain('Grandpa Joe');
		await popup.click(popup.picture(cat));
		expect(popup.problem()).toBe(
			'The other Grandpa Joe has this picture. Please pick a different one, so the two can be told apart.'
		);
		expect(popup.picture(cat).getAttribute('aria-pressed')).toBe('false');
		const other = popup.shownPictures().find((id) => id !== cat)!;
		await popup.click(popup.picture(other));
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toEqual([{ name: 'Grandpa Joe', pronoun: '', avatar: other, person: '' }]);
	});

	it('asks whether it is someone else when the earlier visitor is here today', async () => {
		const here = { ...visit('t1', 'Grandpa Joe', cat, '2026-11-24'), person: '' } as GuestDaily;
		const popup = setup({ tiles: tilesWith([here]), name: 'Grandpa Joe' });
		expect(popup.text()).toContain(
			'Grandpa Joe is already here today. Is this someone else with the same name?'
		);
		await popup.click(popup.picture(popup.shownPictures().find((id) => id !== cat)!));
		await popup.click(popup.addButton());
		expect(popup.problem()).toBe(
			'Grandpa Joe is already here today. If this is someone else, tap “Yes, someone else” above.'
		);
		expect(popup.added).toEqual([]);
		await popup.click(popup.button('Yes, someone else'));
		// the question is gone, and so is what Add said about it
		expect(popup.text()).not.toContain('Is this someone else');
		expect(popup.problem()).toBeFalsy();
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toHaveLength(1);
		expect(popup.checkedIn).toEqual([]);
	});
});
