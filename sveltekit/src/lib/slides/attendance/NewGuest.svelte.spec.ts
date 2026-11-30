// Add New Guest in a page (jsdom): one page with Teacher / Student, a teacher's title, the name,
// He / She (no question, no Skip), and a random set of pictures (made the same every run with a
// seeded `random`), "Other pictures", the picture picked kept, Add (a People guest, then the
// check-in, tried again on its own when only that failed), and the problems said inside the
// popup. The sizes, the keyboard and the real saves are checked in the browsers.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
import {
	guestBoardTiles,
	type GuestTile,
	type NewGuest as NewGuestInput,
	type NewGuestOutcome
} from '#lib/slides/people.ts';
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
	people?: Person[];
	inUse?: Set<string>;
	name?: string;
	/** what adding answers ({}: they are in) */
	add?: (guest: NewGuestInput, made?: Person) => Promise<NewGuestOutcome>;
	checkIn?: (tile: GuestTile) => Promise<string | undefined>;
}

function setup({
	icons = iconMap(Array.from({ length: 40 }, (_, i) => iconOf(i + 1))),
	tiles = [],
	people = [],
	inUse = new Set<string>(),
	name = '',
	add = async () => ({}),
	checkIn = async () => undefined
}: Options = {}) {
	const added: NewGuestInput[] = [];
	/** the person each Add was given (an earlier Add made them) */
	const madeBefore: (Person | undefined)[] = [];
	const checkedIn: GuestTile[] = [];
	const close = vi.fn();
	const view = render(NewGuest, {
		icons,
		tiles,
		people,
		inUse,
		name,
		random: seeded(42),
		add: async (guest: NewGuestInput, made?: Person) => {
			added.push(guest);
			madeBefore.push(made);
			return add(guest, made);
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
		madeBefore,
		checkedIn,
		close,
		/** the presenter's live maps changed */
		show: (props: { icons?: Map<string, IconRecord> }) => view.rerender(props),
		text,
		dialog,
		button,
		buttons,
		click,
		shownPictures,
		nameBox: () => dialog().querySelector<HTMLInputElement>('#new-guest-name')!,
		pronoun: (value: string) => dialog().querySelector<HTMLElement>(`[data-pronoun="${value}"]`)!,
		role: (value: string) => dialog().querySelector<HTMLElement>(`[data-role="${value}"]`)!,
		/** a title chip ('' is "No title"), or null when there are none (a student) */
		title: (value: string) => dialog().querySelector<HTMLElement>(`[data-title="${value}"]`),
		pressed: (element: HTMLElement | null) => element?.getAttribute('aria-pressed') === 'true',
		namesake: () => dialog().querySelector('[data-namesake]')?.textContent?.trim() ?? '',
		/** what is asked of someone new with an earlier visitor's name */
		tellApart: () => dialog().querySelector('[data-tell-apart]')?.textContent?.trim() ?? '',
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
	it('has Teacher / Student, the titles, the name, he / she and the pictures on one page', () => {
		const popup = setup();
		expect(popup.text()).toContain('Add New Guest');
		expect(popup.text()).toContain('Pick a picture');
		// He and She without a question
		expect(popup.text()).not.toMatch(/He or she\?|\(optional\)/i);
		const pronouns = popup.pronoun('he').closest('[role="group"]')!;
		expect(pronouns.getAttribute('aria-label')).toBe('He or she');
		expect([...pronouns.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
			'He',
			'She'
		]);
		// a teacher, with no title, by default
		expect(popup.pressed(popup.role('teacher'))).toBe(true);
		expect(popup.pressed(popup.role('student'))).toBe(false);
		expect(
			[...popup.dialog().querySelectorAll('[data-titles] button')].map((b) => b.textContent?.trim())
		).toEqual(['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.', 'No title', 'Other…']);
		expect(popup.pressed(popup.title(''))).toBe(true);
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
		const popup = setup({ name: 'Rivera' });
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
		expect(popup.added).toEqual([
			{ name: 'Rivera', role: 'teacher', title: '', pronoun: '', icon: first }
		]);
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
			{ name: 'Aunt Lily', role: 'teacher', title: '', pronoun: 'she', icon: picture }
		]);
		// (closed with the guest in: the guest screen holds taps for a moment)
		expect(popup.close).toHaveBeenCalledWith(true);
	});

	it('adds a teacher with a title: shown with it, saved apart from the name', async () => {
		const popup = setup();
		await popup.type('Lopez');
		await popup.click(popup.title('Mr.')!);
		expect(popup.pressed(popup.title('Mr.'))).toBe(true);
		expect(popup.pressed(popup.title(''))).toBe(false);
		expect(popup.preview().textContent).toContain('Mr. Lopez');
		expect(popup.addButton().textContent?.trim()).toBe('Add Mr. Lopez');
		await popup.click(popup.picture(popup.shownPictures()[0]));
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalledWith(true));
		expect(popup.added).toEqual([
			{
				name: 'Lopez',
				role: 'teacher',
				title: 'Mr.',
				pronoun: 'he',
				icon: popup.shownPictures()[0]
			}
		]);
	});

	it('picks He for Mr., and She for Mrs., Ms. and Miss, unless one was tapped by hand', async () => {
		const popup = setup({ name: 'Lopez' });
		const chosen = () =>
			['he', 'she'].filter((value) => popup.pressed(popup.pronoun(value))).join() || 'none';
		await popup.click(popup.title('Mr.')!);
		expect(chosen()).toBe('he');
		for (const title of ['Mrs.', 'Ms.', 'Miss']) {
			await popup.click(popup.title(title)!);
			expect(chosen()).toBe('she');
		}
		await popup.click(popup.title('Dr.')!);
		expect(chosen()).toBe('none');
		await popup.click(popup.title('Mr.')!);
		await popup.click(popup.title('')!);
		expect(chosen()).toBe('none');
		// tapped by hand: a title never changes it
		await popup.click(popup.pronoun('he'));
		await popup.click(popup.title('Mrs.')!);
		expect(chosen()).toBe('he');
		await popup.click(popup.title('Dr.')!);
		expect(chosen()).toBe('he');
		// tapped again: none chosen, and the next title chooses again
		await popup.click(popup.pronoun('he'));
		expect(chosen()).toBe('none');
		await popup.click(popup.title('Miss')!);
		expect(chosen()).toBe('she');
	});

	it('takes another title typed with Other…', async () => {
		const popup = setup({ name: 'Dan' });
		await popup.click(popup.dialog().querySelector<HTMLElement>('[data-title-other]')!);
		const box = popup.dialog().querySelector<HTMLInputElement>('[data-title-other-box]')!;
		expect(box.maxLength).toBe(20);
		await vi.waitFor(() => expect(document.activeElement).toBe(box));
		await fireEvent.input(box, { target: { value: '  Officer ' } });
		await tick();
		expect(popup.preview().textContent).toContain('Officer Dan');
		expect(popup.pressed(popup.title(''))).toBe(false);
		await popup.click(popup.picture(popup.shownPictures()[1]));
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added[0]).toMatchObject({ name: 'Dan', role: 'teacher', title: 'Officer' });
	});

	it('adds a student without a title (it is kept in case Teacher is tapped again)', async () => {
		const popup = setup({ name: 'Maya' });
		await popup.click(popup.title('Ms.')!);
		await popup.click(popup.role('student'));
		expect(popup.pressed(popup.role('student'))).toBe(true);
		expect(popup.title('Ms.')).toBeNull();
		expect(popup.preview().textContent).toContain('Maya');
		expect(popup.preview().textContent).not.toContain('Ms.');
		await popup.click(popup.role('teacher'));
		expect(popup.pressed(popup.title('Ms.'))).toBe(true);
		await popup.click(popup.role('student'));
		await popup.click(popup.picture(popup.shownPictures()[0]));
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		// (Ms. chose She; that stays)
		expect(popup.added).toEqual([
			{ name: 'Maya', role: 'student', title: '', pronoun: 'she', icon: popup.shownPictures()[0] }
		]);
	});

	it('only checks in the person made before when their check-in failed, and says so', async () => {
		const made = { id: 'p2lopezxxxxxxxx', name: 'Lopez', title: 'Mr.' } as Person;
		const answers: NewGuestOutcome[] = [
			{
				problem:
					"Mr. Lopez is on the People page now, but isn't checked in: can't reach PocketBase. Tap “Try again” in a moment.",
				made
			},
			{}
		];
		const popup = setup({ name: 'Lopez', add: async () => answers.shift()! });
		await popup.click(popup.title('Mr.')!);
		await popup.click(popup.picture(popup.shownPictures()[0]));
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.problem()).toContain('is on the People page now'));
		expect(popup.close).not.toHaveBeenCalled();
		expect(popup.addButton().textContent?.trim()).toBe('Try again');
		// nothing can change now: they are on the People page as they are
		expect(popup.role('student').hasAttribute('disabled')).toBe(true);
		expect(popup.title('Mrs.')!.hasAttribute('disabled')).toBe(true);
		expect(popup.pronoun('she').hasAttribute('disabled')).toBe(true);
		expect(popup.nameBox().readOnly).toBe(true);
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalledWith(true));
		expect(popup.added).toHaveLength(2);
		expect(popup.added[1]).toEqual(popup.added[0]);
		expect(popup.madeBefore).toEqual([undefined, made]);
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
		let answer: (value: string) => void = () => {};
		const popup = setup({
			name: 'Mom',
			add: () => new Promise((done) => (answer = (problem) => done({ problem })))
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
		let answer: (value: string) => void = () => {};
		const popup = setup({
			name: 'Uncle Bob',
			add: () => new Promise((done) => (answer = (problem) => done({ problem })))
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
		await vi.waitFor(() => expect(popup.added[0]?.icon).toBe(picked));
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
		expect(popup.added).toEqual([
			{ name: 'Pat', role: 'teacher', title: '', pronoun: '', icon: '' }
		]);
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

	it('finds the regular guest by the name with the title picked, any case and accents', async () => {
		const popup = setup({ tiles: tilesWith(), name: 'dàn' });
		// without the title: someone else may have the name, so it is only said (with a check-in)
		expect(popup.namesake()).toBe(
			'Officer Dan is a regular guest already. If this is someone else, you can still add them.'
		);
		expect(popup.button('Check in Officer Dan')).toBeDefined();
		await popup.click(popup.dialog().querySelector<HTMLElement>('[data-title-other]')!);
		await fireEvent.input(popup.dialog().querySelector('[data-title-other-box]')!, {
			target: { value: 'OFFICER' }
		});
		await tick();
		expect(popup.text()).toContain('Officer Dan is one of the regular guests already');
		expect(popup.button('Check in Officer Dan')).toBeDefined();
		// another title: someone else
		await popup.click(popup.title('Mr.')!);
		expect(popup.text()).not.toContain('one of the regular guests');
		expect(popup.namesake()).toContain('Officer Dan is a regular guest already.');
	});

	it('checks in the regular guest whose name was typed without the title, if asked', async () => {
		const popup = setup({ tiles: tilesWith(), name: 'Dan' });
		await popup.click(popup.button('Check in Officer Dan'));
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalledWith(true));
		expect(popup.checkedIn.map((tile) => tile.key)).toEqual(['person:p1danxxxxxxxxxx']);
		expect(popup.added).toEqual([]);
	});

	it('only says so when the regular guest whose name was typed is here already', () => {
		const tiles = tilesWith([
			{ ...visit('t1', 'Officer Dan', '', '2026-11-24'), person: 'p1danxxxxxxxxxx' } as GuestDaily
		]);
		const again = setup({ tiles, name: 'Dan' });
		expect(again.namesake()).toBe(
			'Officer Dan (a regular guest) is here today. If this is someone else, you can still add them.'
		);
		expect(again.dialog().querySelector('[data-namesake-check-in]')).toBeNull();
	});

	it('says when a student or teacher has the name, and adds the guest all the same', async () => {
		const person = (id: string, name: string, extra: Partial<Person>) =>
			({ id, collectionName: 'people', name, active: true, is_guest: false, ...extra }) as Person;
		const people = [
			person('s1', 'Maya', { role: 'student' }),
			person('t1', 'Smith', { role: 'teacher', title: 'Mrs.' }),
			person('t2', 'Gone', { role: 'teacher', active: false })
		];
		const popup = setup({ people, name: 'maya' });
		await popup.click(popup.role('student'));
		expect(popup.namesake()).toBe(
			'Maya is on the student page already. If this is someone else, you can still add them.'
		);
		await popup.type('Smith');
		await popup.click(popup.role('teacher'));
		expect(popup.namesake()).toBe(
			'Mrs. Smith is on the teacher page already. If this is someone else, you can still add them.'
		);
		await popup.type('Gone');
		expect(popup.namesake()).toBe('');
		await popup.type('Smith');
		await popup.click(popup.title('Mr.')!);
		await popup.click(popup.picture(popup.shownPictures()[0]));
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalledWith(true));
		expect(popup.added[0]).toMatchObject({ name: 'Smith', title: 'Mr.' });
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

	it('adds someone new only once the name is a little different (the visitor stays on the board)', async () => {
		// (ten pictures: all of them are shown, his too)
		const ten = iconMap(Array.from({ length: 10 }, (_, i) => iconOf(i + 1)));
		const popup = setup({ icons: ten, tiles: tilesWith(), name: 'Grandpa Joe' });
		// (the question has the room the preview above Add would take, and shows who it is)
		expect(popup.preview()).toBeNull();
		await popup.click(popup.button('No, someone new'));
		expect(popup.text()).not.toContain('Is it the same person?');
		const note =
			'So the two can be told apart, please add a title, or something to the name (like “Grandpa Joe B.”).';
		expect(popup.tellApart()).toBe(note);
		// the name box gets the keyboard, after the name
		await vi.waitFor(() => expect(document.activeElement).toBe(popup.nameBox()));
		expect(popup.nameBox().selectionStart).toBe('Grandpa Joe'.length);
		const other = popup.shownPictures().find((id) => id !== cat)!;
		await popup.click(popup.picture(other));
		await popup.click(popup.addButton());
		expect(popup.problem()).toBe(
			'Please change the name a little first, so the two can be told apart.'
		);
		expect(popup.added).toEqual([]);
		// typing on (still the same name) doesn't ask again
		await popup.type('grandpa joe ');
		expect(popup.text()).not.toContain('Is it the same person?');
		expect(popup.tellApart()).toBe(note);
		expect(popup.problem()).toBe('');
		// a student has no title
		await popup.click(popup.role('student'));
		expect(popup.tellApart()).toBe(
			'So the two can be told apart, please add something to the name (like “Grandpa Joe B.”).'
		);
		await popup.click(popup.role('teacher'));
		await popup.type('Grandpa Joe B.');
		expect(popup.tellApart()).toBe('');
		expect(popup.text()).not.toContain('Is it the same person?');
		expect(popup.preview().textContent).toContain('Grandpa Joe B.');
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toEqual([
			{ name: 'Grandpa Joe B.', role: 'teacher', title: '', pronoun: '', icon: other }
		]);
		expect(popup.checkedIn).toEqual([]);
	});

	it('takes a title as different enough, even with the picture the visitor had', async () => {
		const ten = iconMap(Array.from({ length: 10 }, (_, i) => iconOf(i + 1)));
		const popup = setup({ icons: ten, tiles: tilesWith(), name: 'Grandpa Joe' });
		await popup.click(popup.button('No, someone new'));
		// back to the visitor's name: still someone new (no question again)
		await popup.click(popup.title('Mr.')!);
		expect(popup.tellApart()).toBe('');
		await popup.click(popup.picture(cat));
		await popup.click(popup.title('')!);
		expect(popup.tellApart()).not.toBe('');
		expect(popup.text()).not.toContain('Is it the same person?');
		await popup.click(popup.title('Mr.')!);
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toEqual([
			{ name: 'Grandpa Joe', role: 'teacher', title: 'Mr.', pronoun: 'he', icon: cat }
		]);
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
		// the question is gone, and so is what Add said about it: the name needs to be different
		expect(popup.text()).not.toContain('Is this someone else');
		expect(popup.problem()).toBeFalsy();
		expect(popup.tellApart()).toContain('So the two can be told apart');
		await popup.type('Grandpa Joe 2');
		await popup.click(popup.addButton());
		await vi.waitFor(() => expect(popup.close).toHaveBeenCalled());
		expect(popup.added).toHaveLength(1);
		expect(popup.added[0].name).toBe('Grandpa Joe 2');
		expect(popup.checkedIn).toEqual([]);
	});
});
