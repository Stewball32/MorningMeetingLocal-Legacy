import { describe, it, expect } from 'vitest';
import { ClientResponseError } from 'pocketbase';
import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
import {
	BOARD_PAGE_SIZE,
	DEFAULT_AVATAR,
	GUEST_NAME_MAX,
	applyPersonEvent,
	boardPageCount,
	boardPageOf,
	checkNewGuestName,
	clampBoardPage,
	cleanGuestName,
	guestBoardError,
	guestBoardTiles,
	guestCheckInError,
	guestDisplayName,
	guestHistoryRange,
	guestIconOptions,
	isGuestIcon,
	guestPeopleOf,
	guestPerson,
	guestPictureUrl,
	inCheckInOrder,
	isPerson,
	lastIconOf,
	olderTwin,
	rememberGuests,
	samePictureProblem,
	SMALL_PICTURE,
	studentsOf,
	teachersOf,
	visibleGuestDailies,
	welcomeLine,
	type GuestTile
} from './people.ts';

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({
	id,
	collectionId: 'pbc_1795321340',
	collectionName: 'people',
	name,
	role: 'student',
	is_guest: false,
	active: true,
	...extra
});

const guest = (id: string, name: string, extra: Partial<GuestDaily> = {}): GuestDaily => ({
	id,
	collectionId: 'pbc_4221468678',
	collectionName: 'guest_dailies',
	date: '2026-11-20',
	here: '',
	name,
	avatar: '',
	...extra
});

const icon = (id: string, extra: Partial<IconRecord> = {}) =>
	({
		id,
		collectionId: 'pbc_icons',
		collectionName: 'icons',
		name: `Icon ${id}`,
		image: `${id}.png`,
		for_guests: true,
		for_calendar: false,
		...extra
	}) as IconRecord;

/** The small copy's URL of a picture stored on a record. */
const small = (collectionId: string, id: string, file: string) =>
	`http://pocketbase.invalid/api/files/${collectionId}/${id}/${file}?thumb=100x100`;
/** The URL of a picture stored on a record, as uploaded. */
const full = (collectionId: string, id: string, file: string) =>
	`http://pocketbase.invalid/api/files/${collectionId}/${id}/${file}`;

const ids = (people: { id: string }[]) => people.map((p) => p.id);

const amy = person('amy', 'Amy');
const ben = person('ben', 'Ben', { pronoun: 'he' });
const oldStudent = person('old', 'Olive', { active: false });
const guestStudent = person('gst', 'Gus', { is_guest: true });
const msLee = person('lee', 'Lee', { role: 'teacher', title: 'Ms.' });
const oldTeacher = person('olt', 'Otto', { role: 'teacher', active: false });
const grandma = person('gma', 'Grandma', { role: 'teacher', is_guest: true, avatar: 'gma.png' });
const oldGuest = person('ogu', 'Opal', { is_guest: true, active: false });
const everyone = [amy, ben, grandma, guestStudent, msLee, oldGuest, oldStudent, oldTeacher];

describe('who the attendance pages show', () => {
	it('lists active students who are not regular guests on the student page', () => {
		expect(ids(studentsOf(everyone))).toEqual(['amy', 'ben']);
	});

	it('lists active teachers who are not regular guests on the teacher page', () => {
		expect(ids(teachersOf(everyone))).toEqual(['lee']);
	});

	it('offers active regular guests (students or teachers) on the guest board', () => {
		expect(ids(guestPeopleOf(everyone))).toEqual(['gma', 'gst']);
	});

	it('treats a missing flag like PocketBase does (false)', () => {
		const legacy = { ...amy } as Partial<Person>;
		delete legacy.active;
		expect(studentsOf([legacy as Person])).toEqual([]);
	});

	it('tells people apart from guest check-ins', () => {
		expect(isPerson(amy)).toBe(true);
		expect(isPerson(guest('g1', 'Visitor'))).toBe(false);
	});
});

describe('guest check-ins', () => {
	const peopleById = new Map(everyone.map((p) => [p.id, p]));

	it('finds the person a check-in belongs to', () => {
		expect(guestPerson(guest('g1', 'Grandma', { person: 'gma' }), peopleById)).toBe(grandma);
		expect(guestPerson(guest('g2', 'Visitor'), peopleById)).toBeUndefined();
		expect(guestPerson(guest('g3', 'Gone', { person: 'deleted' }), peopleById)).toBeUndefined();
	});

	it('hides check-ins of people who are no longer active', () => {
		const dailies = [
			guest('g1', 'Visitor'),
			guest('g2', 'Grandma', { person: 'gma' }),
			guest('g3', 'Opal', { person: 'ogu' }),
			guest('g4', 'Gone', { person: 'deleted' })
		];
		expect(ids(visibleGuestDailies(dailies, peopleById))).toEqual(['g1', 'g2', 'g4']);
	});

	it('hides check-ins of people switched to Guest off (they count as a student or teacher now)', () => {
		const dailies = [
			guest('g1', 'Gus', { person: 'gst' }),
			guest('g2', 'Amy', { person: 'amy' }),
			guest('g3', 'Ms. Lee', { person: 'lee' })
		];
		expect(ids(visibleGuestDailies(dailies, peopleById))).toEqual(['g1']);
		const gusNoLongerAGuest = new Map(peopleById).set('gst', { ...guestStudent, is_guest: false });
		expect(visibleGuestDailies(dailies, gusNoLongerAGuest)).toEqual([]);
	});

	it("shows a regular guest's current name and title, else the name saved at check-in", () => {
		const officer = person('ofc', 'Dan', { role: 'teacher', title: 'Officer', is_guest: true });
		const checkIn = guest('g1', 'Dan', { person: 'ofc' });
		expect(guestDisplayName(checkIn, officer)).toBe('Officer Dan');
		expect(guestDisplayName(checkIn, { ...officer, name: 'Daniel' })).toBe('Officer Daniel');
		expect(guestDisplayName(checkIn, { ...officer, title: '' })).toBe('Dan');
		expect(guestDisplayName(guest('g2', 'Officer Dan', { person: 'gone' }), undefined)).toBe(
			'Officer Dan'
		);
		expect(guestDisplayName(guest('g3', 'Visitor'), undefined)).toBe('Visitor');
	});

	it("shows the person's own picture, else the icon, else the default avatar", () => {
		const star = icon('star');
		expect(guestPictureUrl(grandma, star)).toMatch(/\/api\/files\/pbc_1795321340\/gma\/gma\.png$/);
		expect(guestPictureUrl(amy, star)).toMatch(/\/api\/files\/pbc_icons\/star\/star\.png$/);
		expect(guestPictureUrl(undefined, star)).toMatch(/\/api\/files\/pbc_icons\/star\/star\.png$/);
		expect(guestPictureUrl(amy, null)).toBe(DEFAULT_AVATAR);
		expect(guestPictureUrl(undefined, undefined)).toBe(DEFAULT_AVATAR);
	});

	it('shows the default avatar for an icon without a picture', () => {
		const old = icon('old', { image: '' });
		expect(guestPictureUrl(undefined, old)).toBe(DEFAULT_AVATAR);
		expect(guestPictureUrl(amy, old, SMALL_PICTURE)).toBe(DEFAULT_AVATAR);
		expect(guestPictureUrl(grandma, old, SMALL_PICTURE)).toBe(
			small('pbc_1795321340', 'gma', 'gma.png')
		);
	});

	it('asks PocketBase for a small copy when told to', () => {
		const star = icon('star');
		expect(guestPictureUrl(undefined, star, SMALL_PICTURE)).toBe(
			small('pbc_icons', 'star', 'star.png')
		);
		expect(guestPictureUrl(grandma, star, SMALL_PICTURE)).toBe(
			small('pbc_1795321340', 'gma', 'gma.png')
		);
		expect(guestPictureUrl(undefined, null, SMALL_PICTURE)).toBe(DEFAULT_AVATAR);
	});
});

describe('lastIconOf', () => {
	const icons = new Map(['cat', 'dog', 'owl'].map((id) => [id, icon(id)]));

	it("finds the icon of a person's latest check-in that has one", () => {
		const previous = [
			guest('p1', 'Gus', { person: 'gst', avatar: 'cat', date: '2026-10-01' }),
			guest('p2', 'Gus', { person: 'gst', avatar: 'dog', date: '2026-11-02' }),
			guest('p3', 'Gus', { person: 'gst', avatar: 'owl', date: '2026-10-15' }),
			guest('p4', 'Visitor', { avatar: 'owl', date: '2026-11-19' })
		];
		expect(lastIconOf('gst', previous, icons)?.id).toBe('dog');
		expect(lastIconOf('gma', previous, icons)).toBeUndefined();
	});

	it('takes the one saved last on the same day', () => {
		const previous = [
			guest('p1', 'Gus', { person: 'gst', avatar: 'cat', created: '2026-11-02 09:00:00.000Z' }),
			guest('p2', 'Gus', { person: 'gst', avatar: 'dog', created: '2026-11-02 08:00:00.000Z' })
		];
		expect(lastIconOf('gst', previous, icons)?.id).toBe('cat');
	});

	it('skips check-ins without an icon, or whose icon is gone', () => {
		const previous = [
			guest('p1', 'Gus', { person: 'gst', avatar: 'cat', date: '2026-10-01' }),
			guest('p2', 'Gus', { person: 'gst', avatar: '', date: '2026-11-02' }),
			guest('p3', 'Gus', { person: 'gst', avatar: 'deleted', date: '2026-11-03' })
		];
		expect(lastIconOf('gst', previous, icons)?.id).toBe('cat');
		expect(lastIconOf('gst', previous.slice(1), icons)).toBeUndefined();
	});
});

describe('guestCheckInError', () => {
	// what the SDK throws for a 400 (see ClientResponseError's constructor)
	const pbError = (data: Record<string, { code: string; message: string }>) =>
		new ClientResponseError({
			url: 'http://pb/api/collections/guest_dailies/records',
			status: 400,
			data: { data, message: 'Failed to create record.', status: 400 }
		});
	// createGuestDaily wraps the SDK error
	const wrapped = (cause: unknown) => new Error(`Error creating guest daily: ${cause}`, { cause });
	const notUnique = { code: 'validation_not_unique', message: 'Value must be unique.' };

	it('reports a unique clash as already checked in (regular or one-off guest)', () => {
		const twice = pbError({ date: notUnique, person: notUnique });
		expect(guestCheckInError('Officer Dan', wrapped(twice))).toBe(
			'Officer Dan is already checked in today.'
		);
		expect(guestCheckInError('Officer Dan', twice)).toBe(
			'Officer Dan is already checked in today.'
		);
		const sameOneOff = pbError({
			avatar: notUnique,
			date: notUnique,
			name: notUnique,
			person: notUnique
		});
		expect(guestCheckInError('Visitor', wrapped(sameOneOff))).toBe(
			'Visitor is already checked in today.'
		);
	});

	it('reports a person deleted meanwhile', () => {
		const gone = pbError({
			person: {
				code: 'validation_missing_rel_records',
				message: 'Failed to find all relation records with the provided ids.'
			}
		});
		expect(guestCheckInError('Grandma', wrapped(gone))).toBe(
			"Grandma was deleted on the People page, so they can't be checked in."
		);
	});

	it('reports an icon deleted meanwhile', () => {
		const iconGone = pbError({
			avatar: {
				code: 'validation_missing_rel_records',
				message: 'Failed to find all relation records with the provided ids.'
			}
		});
		expect(guestCheckInError('Visitor', wrapped(iconGone))).toBe(
			'The icon picked for Visitor was just deleted on the Icons page. Please pick another one.'
		);
	});

	it('says it could not add them otherwise', () => {
		const offline = new ClientResponseError({ url: 'x', status: 0, isAbort: false });
		expect(guestCheckInError('Visitor', wrapped(offline))).toBe(
			"Couldn't add Visitor. Please try again."
		);
		expect(guestCheckInError('Visitor', new Error('boom'))).toBe(
			"Couldn't add Visitor. Please try again."
		);
		expect(guestCheckInError('Visitor', undefined)).toBe("Couldn't add Visitor. Please try again.");
	});
});

describe('guestIconOptions', () => {
	const named = (id: string, name: string, forGuests: boolean) =>
		({ ...icon(id), name, for_guests: forGuests }) as IconRecord;

	it('offers only the icons for guests, by name, from the live map', () => {
		const icons = new Map(
			[
				named('z', 'Zebra', true),
				named('c', 'Calendar only', false),
				named('a', 'Ant', true),
				named('b', 'bee', true) // lowercase sorts after uppercase, like PocketBase
			].map((i) => [i.id, i])
		);
		expect(guestIconOptions(icons).map((option) => option.label)).toEqual(['Ant', 'Zebra', 'bee']);
		expect(guestIconOptions(icons)[0]).toEqual({
			label: 'Ant',
			value: 'a',
			picture: small('pbc_icons', 'a', 'a.png')
		});
	});

	it("shows each icon's small picture, or the default avatar when it has none", () => {
		const icons = new Map(
			[named('a', 'Ant', true), { ...named('o', 'Old', true), image: '' }].map((i) => [i.id, i])
		);
		expect(guestIconOptions(icons).map((option) => option.picture)).toEqual([
			small('pbc_icons', 'a', 'a.png'),
			DEFAULT_AVATAR
		]);
	});

	it('follows icons switched off for guests or deleted', () => {
		const icons = new Map(
			[named('a', 'Ant', true), named('z', 'Zebra', true)].map((i) => [i.id, i])
		);
		icons.set('a', named('a', 'Ant', false));
		icons.delete('z');
		expect(guestIconOptions(icons)).toEqual([]);
		expect(isGuestIcon(named('x', 'X', true))).toBe(true);
	});

	it('gives the full pictures for the big + New guest grid', () => {
		const icons = new Map(
			[named('a', 'Ant', true), { ...named('o', 'Old', true), image: '' }].map((i) => [i.id, i])
		);
		expect(guestIconOptions(icons, 'full').map((option) => option.picture)).toEqual([
			full('pbc_icons', 'a', 'a.png'),
			DEFAULT_AVATAR
		]);
	});
});

describe('guestBoardTiles', () => {
	const peopleById = new Map(everyone.map((p) => [p.id, p]));
	const icons = new Map(['cat', 'dog', 'owl'].map((id) => [id, icon(id)]));
	const board = (input: Partial<Parameters<typeof guestBoardTiles>[0]>) =>
		guestBoardTiles({
			guestPeople: guestPeopleOf(everyone),
			history: [],
			today: [],
			peopleById,
			icons,
			...input
		});
	const keys = (tiles: { key: string }[]) => tiles.map((tile) => tile.key);
	const here = (tiles: { key: string; checkIn?: GuestDaily }[]) =>
		tiles.filter((tile) => tile.checkIn).map((tile) => `${tile.key}=${tile.checkIn!.id}`);

	it('shows the regular guests first, then the earlier visitors, the most recent first', () => {
		const history = [
			guest('h1', 'Coach Carter', { date: '2026-11-02', avatar: 'dog' }),
			guest('h2', 'Ms. Frizzle', { date: '2026-09-10', avatar: 'cat' }),
			guest('h3', 'Grandpa Joe', { date: '2026-10-05', avatar: 'owl' }),
			guest('h4', 'Ms. Frizzle', { date: '2026-11-20', avatar: 'owl' })
		];
		const tiles = board({ history });
		expect(tiles.map((tile) => [tile.key, tile.kind, tile.label])).toEqual([
			['person:gma', 'regular', 'Grandma'],
			['person:gst', 'regular', 'Gus'],
			['visitor:Ms. Frizzle', 'visitor', 'Ms. Frizzle'],
			['visitor:Coach Carter', 'visitor', 'Coach Carter'],
			['visitor:Grandpa Joe', 'visitor', 'Grandpa Joe']
		]);
		// each name once, with the icon of the latest visit
		expect(tiles[2].picture).toBe(full('pbc_icons', 'owl', 'owl.png'));
		expect(tiles[2].fields).toEqual({
			name: 'Ms. Frizzle',
			pronoun: '',
			avatar: 'owl',
			person: ''
		});
		expect(here(tiles)).toEqual([]);
	});

	it('breaks a tie on the same day by when it was saved', () => {
		const history = [
			guest('h1', 'Visitor', { avatar: 'cat', created: '2026-11-20 08:00:00.000Z' }),
			guest('h2', 'Visitor', { avatar: 'dog', created: '2026-11-20 09:00:00.000Z' })
		];
		expect(board({ guestPeople: [], history })[0].fields.avatar).toBe('dog');
	});

	it("shows a regular guest's own picture, else their latest icon, else the default", () => {
		const history = [
			guest('h1', 'Gus', { person: 'gst', avatar: 'cat', date: '2026-10-01' }),
			guest('h2', 'Gus', { person: 'gst', avatar: 'dog', date: '2026-11-02' }),
			guest('h3', 'Grandma', { person: 'gma', avatar: 'owl', date: '2026-11-03' })
		];
		const [gma, gus] = board({ history });
		expect(gma.picture).toBe(full('pbc_1795321340', 'gma', 'gma.png'));
		expect(gma.fields).toEqual({ name: 'Grandma', pronoun: '', avatar: '', person: 'gma' });
		expect(gus.picture).toBe(full('pbc_icons', 'dog', 'dog.png'));
		expect(gus.fields).toEqual({ name: 'Gus', pronoun: '', avatar: 'dog', person: 'gst' });
		const [, newGus] = board({});
		expect(newGus.picture).toBe(DEFAULT_AVATAR);
		expect(newGus.fields.avatar).toBe('');
	});

	it("saves a regular guest's display name and pronoun", () => {
		const officer = person('ofc', 'Dan', {
			role: 'teacher',
			title: 'Officer',
			is_guest: true,
			pronoun: 'he'
		});
		const [tile] = board({ guestPeople: [officer] });
		expect(tile.label).toBe('Officer Dan');
		expect(tile.fields).toEqual({ name: 'Officer Dan', pronoun: 'he', avatar: '', person: 'ofc' });
	});

	it('marks the guests checked in today, with the picture of their check-in', () => {
		const history = [guest('h1', 'Visitor', { date: '2026-11-02', avatar: 'cat' })];
		const today = [
			guest('t1', 'Gus', { person: 'gst', avatar: 'owl', date: '2026-11-24' }),
			guest('t2', 'Visitor', { avatar: 'cat', date: '2026-11-24' })
		];
		const tiles = board({ history, today });
		expect(here(tiles)).toEqual(['person:gst=t1', 'visitor:Visitor=t2']);
		expect(tiles[1].picture).toBe(full('pbc_icons', 'owl', 'owl.png'));
		expect(tiles[2].picture).toBe(full('pbc_icons', 'cat', 'cat.png'));
	});

	it('gives a second guest with the same name a picture of their own', () => {
		const today = [
			guest('t2', 'Mom', { avatar: 'dog', created: '2026-11-24 09:00:00.000Z' }),
			guest('t1', 'Mom', { avatar: 'cat', created: '2026-11-24 08:00:00.000Z' }),
			guest('t3', 'New Friend', { avatar: 'owl', created: '2026-11-24 10:00:00.000Z' })
		];
		const history = [guest('h1', 'Mom', { avatar: 'cat', date: '2026-11-02' })];
		const tiles = board({ guestPeople: [], history, today });
		// (a second Mom after the pictures there are)
		expect(keys(tiles)).toEqual(['visitor:New Friend', 'visitor:Mom', 'visitor+dog:Mom']);
		expect(here(tiles)).toEqual(['visitor:New Friend=t3', 'visitor:Mom=t1', 'visitor+dog:Mom=t2']);
		expect(tiles[2].picture).toBe(full('pbc_icons', 'dog', 'dog.png'));
		expect(tiles[2].fields).toEqual({ name: 'Mom', pronoun: '', avatar: 'dog', person: '' });
	});

	it('gives someone new with the name of an earlier visitor a picture of their own', () => {
		// "No, someone new": the earlier Abuela keeps her picture, and isn't here
		const history = [guest('h1', 'Abuela', { avatar: 'cat', date: '2026-11-18' })];
		const today = [guest('t1', 'Abuela', { avatar: 'dog', date: '2026-11-24' })];
		const tiles = board({ guestPeople: [], history, seenToday: today, today });
		expect(keys(tiles)).toEqual(['visitor:Abuela', 'visitor+dog:Abuela']);
		expect(here(tiles)).toEqual(['visitor+dog:Abuela=t1']);
		expect(tiles[0].picture).toBe(full('pbc_icons', 'cat', 'cat.png'));
		expect(tiles[0].fields.avatar).toBe('cat');
		// a tap on the earlier Abuela checks her in as she came last time: then both are here
		const again = guest('t2', 'Abuela', { avatar: 'cat', date: '2026-11-24' });
		const both = board({ guestPeople: [], history, seenToday: today, today: [...today, again] });
		expect(here(both)).toEqual(['visitor:Abuela=t2', 'visitor+dog:Abuela=t1']);
	});

	it('keeps each of two guests with the same name on their picture when one is taken back', () => {
		const at = (hour: number) => `2026-11-24 0${hour}:00:00.000Z`;
		for (const history of [[guest('h1', 'Mom', { avatar: 'cat', date: '2026-11-10' })], []]) {
			const first = guest('t1', 'Mom', { avatar: 'cat', created: at(8) });
			const second = guest('t2', 'Mom', { avatar: 'dog', created: at(9) });
			const seenToday = rememberGuests([], [first, second]);
			const tiles = (today: GuestDaily[]) => board({ guestPeople: [], history, seenToday, today });
			const before = tiles([first, second]);
			expect(keys(before)).toEqual(['visitor:Mom', 'visitor+dog:Mom']);
			expect(here(before)).toEqual(['visitor:Mom=t1', 'visitor+dog:Mom=t2']);
			// the first one taken back: the second one stays on her own picture
			const withoutFirst = tiles([second]);
			expect(keys(withoutFirst)).toEqual(keys(before));
			expect(here(withoutFirst)).toEqual(['visitor+dog:Mom=t2']);
			expect(withoutFirst[0].fields.avatar).toBe('cat');
			// the second one taken back: her picture stays, so a tap checks her in again
			const withoutSecond = tiles([first]);
			expect(keys(withoutSecond)).toEqual(keys(before));
			expect(here(withoutSecond)).toEqual(['visitor:Mom=t1']);
			expect(withoutSecond[1].fields).toEqual({
				name: 'Mom',
				pronoun: '',
				avatar: 'dog',
				person: ''
			});
			expect(keys(tiles([]))).toEqual(keys(before));
		}
	});

	it('gives the same name and picture twice (two screens at the same moment) two pictures', () => {
		const history = [guest('h1', 'Mom', { date: '2026-11-10' })];
		const twice = [
			guest('t1', 'Mom', { created: '2026-11-24 08:00:00.000Z' }),
			guest('t2', 'Mom', { created: '2026-11-24 08:00:00.010Z' })
		];
		const tiles = board({ guestPeople: [], history, seenToday: twice, today: twice });
		expect(here(tiles)).toEqual(['visitor:Mom=t1', 'checkin:t2=t2']);
	});

	it('keeps a guest added today on the board after they are removed again (rememberGuests)', () => {
		const added = guest('t1', 'New Friend', { avatar: 'owl', date: '2026-11-24' });
		const seen = rememberGuests([], [added]);
		expect(here(board({ guestPeople: [], history: [], seenToday: seen, today: [added] }))).toEqual([
			'visitor:New Friend=t1'
		]);
		const removed = board({ guestPeople: [], history: [], seenToday: seen, today: [] });
		expect(keys(removed)).toEqual(['visitor:New Friend']);
		expect(removed[0].fields).toEqual({
			name: 'New Friend',
			pronoun: '',
			avatar: 'owl',
			person: ''
		});
	});

	it('puts the guests new today first among the visitors, in the order they came', () => {
		const history = [guest('h1', 'Aunt May', { avatar: 'cat', date: '2026-11-02' })];
		const seenToday = [
			guest('t2', 'Zed', { avatar: 'dog', created: '2026-11-24 09:00:00.000Z' }),
			guest('t1', 'Bea', { avatar: 'owl', created: '2026-11-24 08:00:00.000Z' })
		];
		expect(keys(board({ guestPeople: [], history, seenToday, today: seenToday }))).toEqual([
			'visitor:Bea',
			'visitor:Zed',
			'visitor:Aunt May'
		]);
	});

	it('never moves a picture when a guest is checked in or taken back', () => {
		const history = [
			guest('h1', 'Aunt May', { avatar: 'cat', date: '2026-10-20' }),
			guest('h2', 'Mom', { avatar: 'dog', date: '2026-11-10' }),
			guest('h3', 'Visitor', { avatar: 'owl', date: '2026-09-01' })
		];
		const before = keys(board({ history }));
		// Aunt May and Grandma checked in today, then Aunt May taken back
		const may = guest('t1', 'Aunt May', { avatar: 'cat', date: '2026-11-24' });
		const gma = guest('t2', 'Grandma', { person: 'gma', date: '2026-11-24' });
		const seenToday = rememberGuests([], [may, gma]);
		expect(keys(board({ history, seenToday, today: [may, gma] }))).toEqual(before);
		expect(keys(board({ history, seenToday, today: [gma] }))).toEqual(before);
		expect(before).toEqual([
			'person:gma',
			'person:gst',
			'visitor:Mom',
			'visitor:Aunt May',
			'visitor:Visitor'
		]);
	});

	it('checks an earlier visitor in as they came last time, not as a guest of today', () => {
		const history = [guest('h1', 'Mom', { avatar: 'cat', date: '2026-11-10' })];
		const seenToday = [guest('t1', 'Mom', { avatar: 'dog', date: '2026-11-24' })];
		const [mom, otherMom] = board({ guestPeople: [], history, seenToday, today: [] });
		expect(mom.fields.avatar).toBe('cat');
		expect(mom.picture).toBe(full('pbc_icons', 'cat', 'cat.png'));
		expect(otherMom.fields.avatar).toBe('dog');
	});

	it("checks a guest new today in as they came first (a second one's picture is their own)", () => {
		const seenToday = [
			guest('t2', 'Nana', { avatar: 'dog', created: '2026-11-24 09:00:00.000Z' }),
			guest('t1', 'Nana', { avatar: 'cat', created: '2026-11-24 08:00:00.000Z', pronoun: 'she' })
		];
		const [nana, otherNana] = board({ guestPeople: [], seenToday, today: [] });
		expect(nana.fields).toEqual({ name: 'Nana', pronoun: 'she', avatar: 'cat', person: '' });
		expect(otherNana.key).toBe('visitor+dog:Nana');
	});

	it('leaves out check-ins of people, and visitors with the name of a regular guest', () => {
		const history = [
			guest('h1', 'Granny', { person: 'gma' }), // Grandma, renamed since
			guest('h2', 'Ms. Lee', { person: 'lee' }), // no longer a guest: on the teacher page
			guest('h3', 'Opal', { person: 'ogu' }), // switched off
			guest('h4', 'Grandma', { avatar: 'cat' }), // a one-off guest called Grandma
			guest('h5', 'Gone', { person: 'deleted', avatar: 'cat' }) // a person the map doesn't have
		];
		expect(keys(board({ history }))).toEqual(['person:gma', 'person:gst', 'visitor:Gone']);
	});

	it('shows a visitor whose icon is gone with the default picture and saves them without one', () => {
		const history = [guest('h1', 'Visitor', { avatar: 'deleted' }), guest('h2', 'Nobody')];
		const tiles = board({ guestPeople: [], history });
		expect(tiles.map((tile) => [tile.picture, tile.fields.avatar])).toEqual([
			[DEFAULT_AVATAR, ''],
			[DEFAULT_AVATAR, '']
		]);
	});

	it('keeps the pronoun of the visit it reuses', () => {
		const history = [
			guest('h1', 'Visitor', { pronoun: 'she' }),
			guest('h2', 'Pal', { pronoun: '' })
		];
		expect(board({ guestPeople: [], history }).map((tile) => tile.fields.pronoun)).toEqual([
			'she',
			''
		]);
	});

	it('follows the people and icons maps live', () => {
		const history = [guest('h1', 'Visitor', { avatar: 'cat' })];
		const noCat = new Map(icons);
		noCat.delete('cat');
		expect(board({ guestPeople: [], history, icons: noCat })[0].picture).toBe(DEFAULT_AVATAR);
		const renamed = { ...grandma, name: 'Grandma Rose' };
		expect(board({ guestPeople: [renamed] })[0].label).toBe('Grandma Rose');
	});

	it('remembers only one-off check-ins, each once, and keeps the same list when nothing is new', () => {
		const seen = [guest('t1', 'Visitor')];
		expect(rememberGuests(seen, [seen[0], guest('t2', 'Gus', { person: 'gst' })])).toBe(seen);
		expect(ids([...rememberGuests(seen, [guest('t3', 'Pal')])])).toEqual(['t1', 't3']);
	});
});

describe('the guest board pages', () => {
	it('shows ten pictures a page, and always at least one page', () => {
		expect(BOARD_PAGE_SIZE).toBe(10);
		expect([0, 1, 10, 11, 20, 21].map((n) => boardPageCount(n))).toEqual([1, 1, 1, 2, 2, 3]);
	});

	it('keeps the page in range when the board gets shorter', () => {
		expect(clampBoardPage(2, 25)).toBe(2);
		expect(clampBoardPage(2, 15)).toBe(1);
		expect(clampBoardPage(2, 0)).toBe(0);
		expect(clampBoardPage(-1, 15)).toBe(0);
		expect(clampBoardPage(NaN, 15)).toBe(0);
	});

	it('finds the page of a picture', () => {
		const tiles = Array.from({ length: 23 }, (_, i) => ({ key: `k${i}` }) as GuestTile);
		expect(boardPageOf(tiles, 'k0')).toBe(0);
		expect(boardPageOf(tiles, 'k9')).toBe(0);
		expect(boardPageOf(tiles, 'k10')).toBe(1);
		expect(boardPageOf(tiles, 'k22')).toBe(2);
		expect(boardPageOf(tiles, 'nope')).toBeUndefined();
	});
});

describe('guestHistoryRange', () => {
	it('starts on August 1st of the school year and ends the day before', () => {
		expect(guestHistoryRange('2026-11-25')).toEqual({ after: '2026-08-01', before: '2026-11-24' });
		expect(guestHistoryRange('2027-03-01')).toEqual({ after: '2026-08-01', before: '2027-02-28' });
		expect(guestHistoryRange('2028-03-01')).toEqual({ after: '2027-08-01', before: '2028-02-29' });
		expect(guestHistoryRange('2027-01-01')).toEqual({ after: '2026-08-01', before: '2026-12-31' });
	});

	it('still shows last school year on August 1st (like the old guest list)', () => {
		expect(guestHistoryRange('2027-08-01')).toEqual({ after: '2026-08-01', before: '2027-07-31' });
		expect(guestHistoryRange('2027-08-02')).toEqual({ after: '2027-08-01', before: '2027-08-01' });
	});
});

describe('the Welcome screen', () => {
	it('welcomes the guests by name', () => {
		expect(welcomeLine([])).toBe("Let's welcome our guests!");
		expect(welcomeLine(['Grandma Rose'])).toBe("Let's welcome Grandma Rose!");
		expect(welcomeLine(['Grandma Rose', 'Officer Dan'])).toBe(
			"Let's welcome Grandma Rose and Officer Dan!"
		);
		expect(welcomeLine(['Grandma Rose', 'Coach Carter', 'Officer Dan'])).toBe(
			"Let's welcome Grandma Rose, Coach Carter and Officer Dan!"
		);
	});

	it('names them in the order they were checked in', () => {
		const today = [
			guest('b', 'B', { created: '2026-11-24 09:00:00.000Z' }),
			guest('a', 'A', { created: '2026-11-24 08:00:00.000Z' }),
			guest('c', 'C', { created: '2026-11-24 10:00:00.000Z' })
		];
		expect(ids(inCheckInOrder(today))).toEqual(['a', 'b', 'c']);
		expect(ids(today)).toEqual(['b', 'a', 'c']);
	});
});

describe('checkNewGuestName', () => {
	const peopleById = new Map(everyone.map((p) => [p.id, p]));
	const officer = person('ofc', 'Dan', { role: 'teacher', title: 'Officer', is_guest: true });
	const tiles = (today: GuestDaily[] = []) =>
		guestBoardTiles({
			guestPeople: [grandma, officer],
			history: [guest('h1', 'Mom', { avatar: 'cat' })],
			today,
			peopleById: new Map([...peopleById, ['ofc', officer]]),
			icons: new Map([['cat', icon('cat')]])
		});

	it('needs a name, and not too long a one', () => {
		expect(checkNewGuestName('', tiles())).toEqual({
			ok: false,
			problem: "Type the guest's name first."
		});
		expect(checkNewGuestName('   ', tiles()).ok).toBe(false);
		expect(checkNewGuestName('x'.repeat(GUEST_NAME_MAX), tiles()).ok).toBe(true);
		expect(checkNewGuestName('x'.repeat(GUEST_NAME_MAX + 1), tiles())).toEqual({
			ok: false,
			problem: 'That name is too long. Please keep it to 60 letters or fewer.'
		});
		// an emoji counts as one letter, like PocketBase counts it
		expect(checkNewGuestName('🦊'.repeat(GUEST_NAME_MAX), tiles()).ok).toBe(true);
	});

	it('saves the name without extra spaces', () => {
		expect(checkNewGuestName('  Aunt   May ', tiles())).toEqual({ ok: true, name: 'Aunt May' });
		expect(cleanGuestName('\tAunt \n May ')).toBe('Aunt May');
	});

	it("points to a regular guest's picture instead (any case, with or without the title)", () => {
		for (const typed of ['Officer Dan', 'officer dan', ' DAN ']) {
			const check = checkNewGuestName(typed, tiles());
			expect(check).toEqual({
				ok: false,
				problem: "Officer Dan already has a picture on the board, so there's no need to add them.",
				tile: expect.objectContaining({ key: 'person:ofc' })
			});
		}
		const checkedIn = tiles([guest('t1', 'Grandma', { person: 'gma' })]);
		expect(checkNewGuestName('grandma', checkedIn)).toEqual({
			ok: false,
			problem: 'Grandma is already here today: their picture on the board is checked in.',
			tile: expect.objectContaining({ key: 'person:gma' })
		});
	});

	it('allows the name of an earlier visitor, and says which picture has it', () => {
		const check = checkNewGuestName('mom', tiles());
		expect(check).toEqual({
			ok: true,
			name: 'mom',
			visitor: expect.objectContaining({ key: 'visitor:Mom' })
		});
	});

	it("points to a guest with that name who isn't here yet, if there is one", () => {
		const icons = new Map(['cat', 'dog'].map((id) => [id, icon(id)]));
		const board = (seenToday: GuestDaily[], today: GuestDaily[]) =>
			guestBoardTiles({
				guestPeople: [],
				history: [guest('h1', 'Mom', { avatar: 'cat' })],
				seenToday,
				today,
				peopleById,
				icons
			});
		const catMom = guest('t1', 'Mom', { avatar: 'cat', date: '2026-11-24' });
		const dogMom = guest('t2', 'Mom', { avatar: 'dog', date: '2026-11-24' });
		const visitorOf = (tiles: GuestTile[]) => {
			const check = checkNewGuestName('Mom', tiles);
			return check.ok ? check.visitor?.key : undefined;
		};
		// the earlier Mom isn't here, the other one is
		expect(visitorOf(board([dogMom], [dogMom]))).toBe('visitor:Mom');
		// the earlier Mom is here, the other one was taken back
		expect(visitorOf(board([catMom, dogMom], [catMom]))).toBe('visitor+dog:Mom');
		// both are here
		expect(visitorOf(board([catMom, dogMom], [catMom, dogMom]))).toBe('visitor:Mom');
	});
});

describe('samePictureProblem', () => {
	const icons = new Map(['cat', 'dog'].map((id) => [id, icon(id)]));
	const tiles = guestBoardTiles({
		guestPeople: [],
		history: [
			guest('h1', 'Abuela', { avatar: 'cat' }),
			guest('h2', 'Mom'),
			guest('h3', 'Pal', { avatar: 'dog' })
		],
		today: [guest('t1', 'Abuela', { avatar: 'dog', date: '2026-11-24' })],
		peopleById: new Map(),
		icons
	});

	it('refuses a picture a guest with the same name has (here or not), in any case', () => {
		const problem =
			'The other Abuela has this picture. Please pick a different one, so the two can be told apart.';
		expect(samePictureProblem('Abuela', 'cat', tiles)).toBe(problem);
		expect(samePictureProblem(' abuela ', 'dog', tiles)).toBe(problem);
	});

	it('refuses the plain picture when a guest with the same name has it', () => {
		expect(samePictureProblem('mom', '', tiles)).toBe(
			'The other Mom has the plain picture too. Tap ← Back and add something to the name (like “mom B.”), so the two can be told apart.'
		);
	});

	it('allows any other picture, and any picture for another name', () => {
		expect(samePictureProblem('Mom', 'cat', tiles)).toBeUndefined();
		expect(samePictureProblem('Abuela', '', tiles)).toBeUndefined();
		expect(samePictureProblem('Aunt May', 'cat', tiles)).toBeUndefined();
	});
});

describe('olderTwin', () => {
	const at = (ms: number, id: string, extra: Partial<GuestDaily> = {}) =>
		guest(id, 'Mom', {
			date: '2026-11-24',
			created: `2026-11-24 08:00:00.${String(ms).padStart(3, '0')}Z`,
			...extra
		});

	it('keeps the check-in saved first when another screen saved the same guest too', () => {
		const mine = at(20, 'b');
		const theirs = at(10, 'z');
		expect(olderTwin(mine, [mine, theirs])).toBe(theirs);
		expect(olderTwin(theirs, [mine, theirs])).toBeUndefined();
	});

	it('breaks a tie by the id, so both screens keep the same one', () => {
		const [a, b] = [at(10, 'a'), at(10, 'b')];
		expect(olderTwin(b, [a, b])).toBe(a);
		expect(olderTwin(a, [a, b])).toBeUndefined();
	});

	it('only counts the same day, name, and no icon or person', () => {
		const mine = at(50, 'm');
		const others = [
			at(1, 'x', { date: '2026-11-23' }),
			at(2, 'y', { name: 'mom' }),
			at(3, 'w', { avatar: 'cat' }),
			at(4, 'v', { person: 'gma' })
		];
		expect(olderTwin(mine, others)).toBeUndefined();
		expect(olderTwin(at(60, 'n', { avatar: 'cat' }), [at(1, 'o', { avatar: 'cat' })])).toBe(
			undefined
		);
	});
});

describe('guestBoardError', () => {
	const offline = new ClientResponseError({ url: 'x', status: 0, isAbort: false });
	const wrapped = (cause: unknown) => new Error(`Error: ${cause}`, { cause });
	const refused = (data: Record<string, { code: string; message: string }>) =>
		wrapped(
			new ClientResponseError({
				url: 'http://pb/api/collections/guest_dailies/records',
				status: 400,
				data: { data, message: 'Failed to create record.', status: 400 }
			})
		);

	it("says PocketBase can't be reached, and what that means", () => {
		expect(guestBoardError('Mom', wrapped(offline), 'checkIn')).toBe(
			"Can't reach PocketBase, so Mom wasn't checked in. Please try again in a moment."
		);
		expect(guestBoardError('Mom', offline, 'remove')).toBe(
			"Can't reach PocketBase, so Mom is still checked in. Please try again in a moment."
		);
		expect(guestBoardError('Mom', new TypeError('Failed to fetch'), 'add')).toBe(
			"Can't reach PocketBase, so Mom wasn't added. Please try again in a moment."
		);
	});

	it('reports a double check-in in plain words', () => {
		const notUnique = { code: 'validation_not_unique', message: 'Value must be unique.' };
		const twice = refused({ date: notUnique, person: notUnique });
		expect(guestBoardError('Grandma', twice, 'checkIn')).toBe(
			'Grandma is already checked in today.'
		);
		// + New guest: the same name and picture as a guest who is here
		const clash = refused({ date: notUnique, name: notUnique, avatar: notUnique });
		expect(guestBoardError('Mom', clash, 'add')).toBe(
			'Mom with this picture is already checked in today. If this is someone else, tap ← Back and pick a different picture.'
		);
	});

	it('tells a tap apart from + New guest when the icon was just deleted', () => {
		const iconGone = refused({
			avatar: { code: 'validation_missing_rel_records', message: 'Failed to find.' }
		});
		expect(guestBoardError('Mom', iconGone, 'checkIn')).toBe(
			"Mom's picture was just deleted on the Icons page. Tap Mom again to check them in with the plain picture."
		);
		expect(guestBoardError('Mom', iconGone, 'add')).toBe(
			'The icon picked for Mom was just deleted on the Icons page. Please pick another one.'
		);
	});

	it('says what did not work otherwise', () => {
		expect(guestBoardError('Mom', new Error('boom'), 'checkIn')).toBe(
			"Couldn't check in Mom. Please try again."
		);
		expect(guestBoardError('Mom', new Error('boom'), 'add')).toBe(
			"Couldn't add Mom. Please try again."
		);
		expect(guestBoardError('Mom', new Error('boom'), 'remove')).toBe(
			"Couldn't remove Mom. Please try again."
		);
	});
});

describe('applyPersonEvent', () => {
	const list = [amy, ben, msLee];

	it('adds a new person in name order', () => {
		const bea = person('bea', 'Bea');
		expect(ids(applyPersonEvent(list, 'create', bea))).toEqual(['amy', 'bea', 'ben', 'lee']);
	});

	it('replaces an edited person and re-sorts on rename', () => {
		const renamed = { ...amy, name: 'Zoe' };
		const next = applyPersonEvent(list, 'update', renamed);
		expect(ids(next)).toEqual(['ben', 'lee', 'amy']);
		expect(next[2]).toBe(renamed);
	});

	it('keeps the other records as they are', () => {
		const next = applyPersonEvent(list, 'update', { ...ben, active: false });
		expect(next[0]).toBe(amy);
		expect(next[2]).toBe(msLee);
		expect(next[1].active).toBe(false);
	});

	it('adds a person it did not know yet on update', () => {
		expect(ids(applyPersonEvent(list, 'update', person('abe', 'Abe')))).toEqual([
			'abe',
			'amy',
			'ben',
			'lee'
		]);
	});

	it('removes a deleted person', () => {
		expect(ids(applyPersonEvent(list, 'delete', ben))).toEqual(['amy', 'lee']);
	});

	it('sorts like PocketBase (binary: capitals first) and keeps ties in order', () => {
		const lower = person('low', 'adam');
		const twin = person('twn', 'Amy');
		expect(ids(applyPersonEvent(list, 'create', lower))).toEqual(['amy', 'ben', 'lee', 'low']);
		expect(ids(applyPersonEvent(list, 'create', twin))).toEqual(['amy', 'twn', 'ben', 'lee']);
	});

	it('does not change the list it was given', () => {
		applyPersonEvent(list, 'create', person('bea', 'Bea'));
		expect(ids(list)).toEqual(['amy', 'ben', 'lee']);
	});
});
