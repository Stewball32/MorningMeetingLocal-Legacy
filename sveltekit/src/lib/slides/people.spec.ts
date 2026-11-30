import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { ClientResponseError } from 'pocketbase';
import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
import {
	BOARD_SIZE,
	DEFAULT_AVATAR,
	GUEST_NAME_MAX,
	PICTURES_AT_ONCE,
	answerProblem,
	applyPersonEvent,
	boardLayout,
	checkNewGuestName,
	cleanGuestName,
	dealPictures,
	guestAnswer,
	guestBoard,
	guestBoardError,
	guestBoardTiles,
	guestCheckInError,
	guestDisplayName,
	guestIconOptions,
	guestOrder,
	isGuestIcon,
	guestPeopleOf,
	guestPerson,
	guestPictureUrl,
	inCheckInOrder,
	inOrderOf,
	isPerson,
	lastIconOf,
	localDayOf,
	namesakeNote,
	newGuestCheckInProblem,
	newGuestError,
	newGuestPersonFields,
	newGuestPictures,
	newGuestShownName,
	newGuestTitle,
	newPersonTile,
	olderTwin,
	pronounForTitle,
	tapPronoun,
	titlePronoun,
	rememberArrivals,
	rememberGuests,
	samePictureProblem,
	tellApartNote,
	searchGuests,
	searchKey,
	shuffled,
	SMALL_PICTURE,
	studentsOf,
	tappedAnswer,
	teachersOf,
	topUpPictures,
	visibleGuestDailies,
	welcomeLine,
	type GuestTile
} from './people.ts';

// The board counts the day a regular guest was added in the classroom's time zone (localDayOf):
// these tests are for a classroom in California, wherever they run.
const ownTimeZone = process.env.TZ;
const setTimeZone = (zone: string | undefined) => {
	if (zone === undefined) delete process.env.TZ;
	else process.env.TZ = zone;
};
beforeAll(() => setTimeZone('America/Los_Angeles'));
afterAll(() => setTimeZone(ownTimeZone));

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

	it('offers active regular guests (students or teachers) on the guest screen', () => {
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

describe('localDayOf', () => {
	it('gives the day of a PocketBase timestamp in the local time zone', () => {
		expect(localDayOf('2026-11-21 02:00:00.000Z')).toBe('2026-11-20');
		expect(localDayOf('2026-11-20 17:00:00.000Z')).toBe('2026-11-20');
		expect(localDayOf('2026-01-01 07:59:59.999Z')).toBe('2025-12-31');
		expect(localDayOf('2026-01-01 08:00:00.000Z')).toBe('2026-01-01');
		expect(localDayOf('')).toBe('');
		expect(localDayOf(undefined)).toBe('');
		expect(localDayOf('not a date')).toBe('');
	});

	it('follows the time zone it runs in', () => {
		try {
			setTimeZone('Asia/Tokyo');
			expect(localDayOf('2026-11-20 16:00:00.000Z')).toBe('2026-11-21');
			setTimeZone('UTC');
			expect(localDayOf('2026-11-20 16:00:00.000Z')).toBe('2026-11-20');
		} finally {
			setTimeZone('America/Los_Angeles');
		}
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

	it('gives the full pictures for the big Add New Guest grid', () => {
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

	it('puts the most recent appearance first, regular guests and visitors alike', () => {
		const history = [
			guest('h1', 'Coach Carter', { date: '2026-11-02', avatar: 'dog' }),
			guest('h2', 'Ms. Frizzle', { date: '2026-09-10', avatar: 'cat' }),
			guest('h3', 'Grandpa Joe', { date: '2026-10-05', avatar: 'owl' }),
			guest('h4', 'Ms. Frizzle', { date: '2026-11-20', avatar: 'owl' }),
			guest('h5', 'Gus', { person: 'gst', date: '2026-10-10' }),
			guest('h6', 'Grandma', { person: 'gma', date: '2026-08-01' })
		];
		const tiles = board({ history });
		expect(tiles.map((tile) => [tile.key, tile.kind, tile.label, tile.lastSeen])).toEqual([
			['visitor:ms. frizzle', 'visitor', 'Ms. Frizzle', '2026-11-20'],
			['visitor:coach carter', 'visitor', 'Coach Carter', '2026-11-02'],
			['person:gst', 'regular', 'Gus', '2026-10-10'],
			['visitor:grandpa joe', 'visitor', 'Grandpa Joe', '2026-10-05'],
			['person:gma', 'regular', 'Grandma', '2026-08-01']
		]);
		// each name once, with the icon of the latest visit
		expect(tiles[0].picture).toBe(full('pbc_icons', 'owl', 'owl.png'));
		expect(tiles[0].fields).toEqual({
			name: 'Ms. Frizzle',
			pronoun: '',
			avatar: 'owl',
			person: ''
		});
		expect(here(tiles)).toEqual([]);
	});

	it('counts the day a regular guest was added when they never checked in', () => {
		const rose = person('ros', 'Rose', {
			role: 'teacher',
			title: 'Grandma',
			is_guest: true,
			created: '2026-11-23 15:04:05.123Z'
		});
		const pat = person('pat', 'Pat', { is_guest: true, created: '2025-01-01 08:00:00.000Z' });
		const history = [
			guest('h1', 'Mom', { date: '2026-11-20', avatar: 'cat' }),
			// an earlier check-in counts, not when the person was added
			guest('h2', 'Pat', { person: 'pat', date: '2026-11-21' })
		];
		const tiles = board({
			guestPeople: [rose, pat],
			history,
			peopleById: new Map([...peopleById, ['ros', rose], ['pat', pat]])
		});
		expect(tiles.map((tile) => [tile.key, tile.lastSeen])).toEqual([
			['person:ros', '2026-11-23'],
			['person:pat', '2026-11-21'],
			['visitor:mom', '2026-11-20']
		]);
	});

	it('counts the classroom’s day a regular guest was added, not the UTC one (added in the evening)', () => {
		// 2026-11-21 02:00 UTC is Friday 2026-11-20, 6 pm, in California
		const kim = person('kim', 'Kim', {
			role: 'teacher',
			title: 'Coach',
			is_guest: true,
			created: '2026-11-21 02:00:00.000Z'
		});
		const history = [
			guest('h1', 'Banjo Bill', { date: '2026-11-21', avatar: 'cat' }),
			guest('h2', 'Ms. Frizzle', { date: '2026-11-20', avatar: 'dog' })
		];
		const tiles = board({
			guestPeople: [kim],
			history,
			peopleById: new Map([...peopleById, ['kim', kim]])
		});
		expect(tiles.map((tile) => [tile.label, tile.lastSeen])).toEqual([
			['Banjo Bill', '2026-11-21'],
			// (a tie: the regular guest first)
			['Coach Kim', '2026-11-20'],
			['Ms. Frizzle', '2026-11-20']
		]);
	});

	it('breaks a tie with the regular guest first, then by name (any case, no accents)', () => {
		const day = '2026-11-02';
		const history = [
			guest('h1', 'zoë', { date: day, avatar: 'cat' }),
			guest('h2', 'Abe', { date: day, avatar: 'dog' }),
			guest('h3', 'Zed', { date: day, avatar: 'owl' }),
			guest('h4', 'Émile', { date: day }),
			guest('h5', 'Gus', { person: 'gst', date: day }),
			guest('h6', 'Grandma', { person: 'gma', date: day })
		];
		expect(board({ history }).map((tile) => tile.label)).toEqual([
			'Grandma',
			'Gus',
			'Abe',
			'Émile',
			'Zed',
			'zoë'
		]);
	});

	it('keeps every earlier visitor, all-time (the search reaches them), the most recent first', () => {
		const history = [
			guest('h1', 'José', { date: '2025-03-10', avatar: 'cat' }),
			guest('h2', 'Old Friend', { date: '2019-09-09' }),
			guest('h3', 'Mom', { date: '2026-11-10', avatar: 'dog' })
		];
		expect(board({ guestPeople: [], history }).map((tile) => [tile.label, tile.lastSeen])).toEqual([
			['Mom', '2026-11-10'],
			['José', '2025-03-10'],
			['Old Friend', '2019-09-09']
		]);
	});

	it('shows a visitor once per name (any case, extra spaces), as they came last', () => {
		// (the name as it is saved now: without the extra spaces)
		const history = [
			guest('h1', 'aunt may', { date: '2026-09-01', avatar: 'cat', pronoun: 'she' }),
			guest('h2', ' Aunt  May ', { date: '2026-10-20', avatar: 'dog' }),
			guest('h3', 'AUNT MAY', { date: '2026-10-01', avatar: 'owl' })
		];
		const tiles = board({ guestPeople: [], history });
		expect(tiles.map((tile) => [tile.key, tile.label, tile.fields.avatar, tile.lastSeen])).toEqual([
			['visitor:aunt may', 'Aunt May', 'dog', '2026-10-20']
		]);
		// checked in today as "Aunt May" with that picture: the same guest
		const today = [guest('t1', 'Aunt May', { avatar: 'dog', date: '2026-11-24' })];
		expect(here(board({ guestPeople: [], history, today }))).toEqual(['visitor:aunt may=t1']);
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
		const newGus = board({}).find((tile) => tile.key === 'person:gst')!;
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
		expect(here(tiles)).toEqual(['visitor:visitor=t2', 'person:gst=t1']);
		expect(tiles.find((t) => t.key === 'person:gst')!.picture).toBe(
			full('pbc_icons', 'owl', 'owl.png')
		);
		expect(tiles[0].picture).toBe(full('pbc_icons', 'cat', 'cat.png'));
	});

	it("doesn't count today for the order: checking in never moves a guest", () => {
		const history = [
			guest('h1', 'Aunt May', { avatar: 'cat', date: '2026-10-20' }),
			guest('h2', 'Mom', { avatar: 'dog', date: '2026-11-10' }),
			guest('h3', 'Visitor', { avatar: 'owl', date: '2026-09-01' }),
			guest('h4', 'Grandma', { person: 'gma', date: '2026-10-01' })
		];
		const before = keys(board({ history }));
		const may = guest('t1', 'Aunt May', { avatar: 'cat', date: '2026-11-24' });
		const gma = guest('t2', 'Grandma', { person: 'gma', date: '2026-11-24' });
		const seenToday = rememberGuests([], [may, gma]);
		expect(keys(board({ history, seenToday, today: [may, gma] }))).toEqual(before);
		expect(keys(board({ history, seenToday, today: [gma] }))).toEqual(before);
		expect(before).toEqual([
			'visitor:mom',
			'visitor:aunt may',
			'person:gma',
			'visitor:visitor',
			'person:gst'
		]);
	});

	it("says since when this screen has seen a guest here today, even once they're taken back", () => {
		const at = (hour: number) => `2026-11-24 0${hour}:00:00.000Z`;
		const history = [guest('h1', 'Mom', { avatar: 'cat', date: '2026-11-10' })];
		const mom = guest('t1', 'Mom', { avatar: 'cat', date: '2026-11-24', created: at(8) });
		const again = guest('t3', 'Mom', { avatar: 'cat', date: '2026-11-24', created: at(9) });
		const gus = guest('t2', 'Gus', { person: 'gst', date: '2026-11-24', created: at(7) });
		const since = (tiles: GuestTile[]) =>
			Object.fromEntries(tiles.filter((t) => t.hereSince).map((t) => [t.key, t.hereSince]));
		expect(since(board({ history }))).toEqual({});
		const seenToday = rememberGuests([], [mom, gus]);
		expect(since(board({ history, seenToday, today: [mom, gus] }))).toEqual({
			'visitor:mom': at(8),
			'person:gst': at(7)
		});
		// both taken back, then Mom checked in again: still since her first check-in
		expect(since(board({ history, seenToday, today: [] }))).toEqual({
			'visitor:mom': at(8),
			'person:gst': at(7)
		});
		const seenAgain = rememberGuests(seenToday, [again]);
		expect(since(board({ history, seenToday: seenAgain, today: [again] }))).toEqual({
			'visitor:mom': at(8),
			'person:gst': at(7)
		});
	});

	it('gives a second guest with the same name a picture of their own', () => {
		const today = [
			guest('t2', 'Mom', { avatar: 'dog', created: '2026-11-24 09:00:00.000Z' }),
			guest('t1', 'Mom', { avatar: 'cat', created: '2026-11-24 08:00:00.000Z' }),
			guest('t3', 'New Friend', { avatar: 'owl', created: '2026-11-24 10:00:00.000Z' })
		];
		const history = [guest('h1', 'Mom', { avatar: 'cat', date: '2026-11-02' })];
		const tiles = board({ guestPeople: [], history, today });
		// (the guests new today after the earlier ones, by name: they are here, so the board shows
		// them anyway; see guestBoard)
		expect(keys(tiles)).toEqual(['visitor:mom', 'visitor+dog:mom', 'visitor:new friend']);
		expect(here(tiles)).toEqual(['visitor:mom=t1', 'visitor+dog:mom=t2', 'visitor:new friend=t3']);
		expect(tiles[1].picture).toBe(full('pbc_icons', 'dog', 'dog.png'));
		expect(tiles[1].fields).toEqual({ name: 'Mom', pronoun: '', avatar: 'dog', person: '' });
	});

	it('gives someone new with the name of an earlier visitor a picture of their own', () => {
		// "No, someone new": the earlier Abuela keeps her picture, and isn't here
		const history = [guest('h1', 'Abuela', { avatar: 'cat', date: '2026-11-18' })];
		const today = [guest('t1', 'Abuela', { avatar: 'dog', date: '2026-11-24' })];
		const tiles = board({ guestPeople: [], history, seenToday: today, today });
		expect(keys(tiles)).toEqual(['visitor:abuela', 'visitor+dog:abuela']);
		expect(here(tiles)).toEqual(['visitor+dog:abuela=t1']);
		expect(tiles[0].picture).toBe(full('pbc_icons', 'cat', 'cat.png'));
		expect(tiles[0].fields.avatar).toBe('cat');
		// a tap on the earlier Abuela checks her in as she came last time: then both are here
		const again = guest('t2', 'Abuela', { avatar: 'cat', date: '2026-11-24' });
		const both = board({ guestPeople: [], history, seenToday: today, today: [...today, again] });
		expect(here(both)).toEqual(['visitor:abuela=t2', 'visitor+dog:abuela=t1']);
	});

	it('keeps each of two guests with the same name on their picture when one is taken back', () => {
		const at = (hour: number) => `2026-11-24 0${hour}:00:00.000Z`;
		for (const history of [[guest('h1', 'Mom', { avatar: 'cat', date: '2026-11-10' })], []]) {
			const first = guest('t1', 'Mom', { avatar: 'cat', created: at(8) });
			const second = guest('t2', 'Mom', { avatar: 'dog', created: at(9) });
			const seenToday = rememberGuests([], [first, second]);
			const tiles = (today: GuestDaily[]) => board({ guestPeople: [], history, seenToday, today });
			const before = tiles([first, second]);
			expect(keys(before)).toEqual(['visitor:mom', 'visitor+dog:mom']);
			expect(here(before)).toEqual(['visitor:mom=t1', 'visitor+dog:mom=t2']);
			// the first one taken back: the second one stays on her own picture
			const withoutFirst = tiles([second]);
			expect(keys(withoutFirst)).toEqual(keys(before));
			expect(here(withoutFirst)).toEqual(['visitor+dog:mom=t2']);
			expect(withoutFirst[0].fields.avatar).toBe('cat');
			// the second one taken back: her picture stays, so a tap checks her in again
			const withoutSecond = tiles([first]);
			expect(keys(withoutSecond)).toEqual(keys(before));
			expect(here(withoutSecond)).toEqual(['visitor:mom=t1']);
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
		expect(here(tiles)).toEqual(['visitor:mom=t1', 'checkin:t2=t2']);
	});

	it('keeps a guest added today on the screen after they are removed again (rememberGuests)', () => {
		const added = guest('t1', 'New Friend', { avatar: 'owl', date: '2026-11-24' });
		const seen = rememberGuests([], [added]);
		expect(here(board({ guestPeople: [], history: [], seenToday: seen, today: [added] }))).toEqual([
			'visitor:new friend=t1'
		]);
		const removed = board({ guestPeople: [], history: [], seenToday: seen, today: [] });
		expect(keys(removed)).toEqual(['visitor:new friend']);
		expect(removed[0].fields).toEqual({
			name: 'New Friend',
			pronoun: '',
			avatar: 'owl',
			person: ''
		});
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
		expect(otherNana.key).toBe('visitor+dog:nana');
	});

	it('leaves out check-ins of people, and visitors with the name of a regular guest', () => {
		const history = [
			guest('h1', 'Granny', { person: 'gma' }), // Grandma, renamed since
			guest('h2', 'Ms. Lee', { person: 'lee' }), // no longer a guest: on the teacher page
			guest('h3', 'Opal', { person: 'ogu' }), // switched off
			guest('h4', 'grandma', { avatar: 'cat' }), // a one-off guest called Grandma
			guest('h5', 'Gone', { person: 'deleted', avatar: 'cat', date: '2026-11-19' }) // a person the map doesn't have
		];
		expect(keys(board({ history }))).toEqual(['person:gma', 'visitor:gone', 'person:gst']);
		// a regular guest's check-in seen today, then taken back: no one-off guest with their name
		const gus = guest('t1', 'Gus', { person: 'gst', date: '2026-11-24' });
		expect(keys(board({ history, seenToday: [gus], today: [] }))).toEqual([
			'person:gma',
			'visitor:gone',
			'person:gst'
		]);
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
		expect(
			Object.fromEntries(
				board({ guestPeople: [], history }).map((tile) => [tile.label, tile.fields.pronoun])
			)
		).toEqual({ Visitor: 'she', Pal: '' });
	});

	it('follows the people and icons maps live', () => {
		const history = [guest('h1', 'Visitor', { avatar: 'cat' })];
		const noCat = new Map(icons);
		noCat.delete('cat');
		expect(board({ guestPeople: [], history, icons: noCat })[0].picture).toBe(DEFAULT_AVATAR);
		const renamed = { ...grandma, name: 'Grandma Rose' };
		expect(board({ guestPeople: [renamed] })[0].label).toBe('Grandma Rose');
	});

	it('remembers every check-in of today, each once, and keeps the same list when nothing is new', () => {
		const seen = [guest('t1', 'Visitor')];
		expect(rememberGuests(seen, [seen[0]])).toBe(seen);
		expect(ids([...rememberGuests(seen, [guest('t2', 'Gus', { person: 'gst' })])])).toEqual([
			't1',
			't2'
		]);
	});
});

describe('the board (guestBoard)', () => {
	const icons = new Map(['cat', 'dog', 'owl'].map((id) => [id, icon(id)]));
	// twelve earlier visitors, V01 (the most recent) to V12
	const history = Array.from({ length: 12 }, (_, i) =>
		guest(`h${i + 1}`, `V${String(i + 1).padStart(2, '0')}`, {
			date: `2026-11-${String(20 - i).padStart(2, '0')}`
		})
	);
	const tilesOf = (today: GuestDaily[] = [], seenToday: GuestDaily[] = today) =>
		guestBoardTiles({ guestPeople: [], history, seenToday, today, peopleById: new Map(), icons });
	const order = guestOrder(tilesOf());
	const labels = (list: GuestTile[]) => list.map((tile) => tile.label);
	const at = (minute: number) => `2026-11-24 09:${String(minute).padStart(2, '0')}:00.000Z`;
	const checkIn = (name: string, minute: number) =>
		guest(`t-${name}`, name, { date: '2026-11-24', created: at(minute) });
	const first8 = ['V01', 'V02', 'V03', 'V04', 'V05', 'V06', 'V07', 'V08'];

	it('shows the first eight of the order', () => {
		expect(BOARD_SIZE).toBe(8);
		expect(labels(guestBoard(tilesOf(), order).board)).toEqual(first8);
		expect(labels(guestBoard(tilesOf(), order).all)).toEqual([
			...first8,
			'V09',
			'V10',
			'V11',
			'V12'
		]);
	});

	it('never changes the board when a guest on it is tapped in or out', () => {
		const before = labels(guestBoard(tilesOf(), order).board);
		// a tap on its way
		expect(labels(guestBoard(tilesOf(), order, { pending: ['visitor:v03'] }).board)).toEqual(
			before
		);
		// saved, then taken back (this screen saw it)
		const v03 = checkIn('V03', 1);
		expect(labels(guestBoard(tilesOf([v03]), order).board)).toEqual(before);
		expect(labels(guestBoard(tilesOf([], [v03]), order).board)).toEqual(before);
		// and in again, with V08 at the end too
		const v08 = checkIn('V08', 2);
		expect(labels(guestBoard(tilesOf([v03, v08]), order).board)).toEqual(before);
	});

	it('puts a guest checked in from the search at the front, and the last one goes', () => {
		const v11 = checkIn('V11', 1);
		// on its way: at the front already, so the board shows it as soon as the search clears
		expect(labels(guestBoard(tilesOf(), order, { pending: ['visitor:v11'] }).board)).toEqual([
			'V11',
			...first8.slice(0, 7)
		]);
		const after = labels(guestBoard(tilesOf([v11]), order).board);
		expect(after).toEqual(['V11', ...first8.slice(0, 7)]);
		// taken back: it stays, and so does everything else
		expect(labels(guestBoard(tilesOf([], [v11]), order).board)).toEqual(after);
		// a second one: the newest first, and the last guest who isn't here goes
		const v10 = checkIn('V10', 2);
		expect(labels(guestBoard(tilesOf([v11, v10]), order).board)).toEqual([
			'V10',
			'V11',
			...first8.slice(0, 6)
		]);
		// one checked in on the board stays where it is, and isn't pushed off
		const v06 = checkIn('V06', 3);
		const v12 = checkIn('V12', 4);
		expect(labels(guestBoard(tilesOf([v11, v10, v06, v12]), order).board)).toEqual([
			'V12',
			'V10',
			'V11',
			'V01',
			'V02',
			'V03',
			'V04',
			'V06'
		]);
	});

	it('keeps a tile tapped on the board where it is when another screen checks someone in meanwhile', () => {
		// V08 (the last tile) tapped here, and on its way
		const pending = ['visitor:v08'];
		let arrivals = rememberArrivals([], tilesOf(), pending);
		expect(arrivals).toEqual(['visitor:v08']);
		expect(labels(guestBoard(tilesOf(), order, { pending, arrivals }).board)).toEqual(first8);
		// another screen checks V11 in (from its search) before V08's check-in is back: V11 comes to
		// the front, V07 goes, and V08 stays where it is
		const v11 = checkIn('V11', 5);
		arrivals = rememberArrivals(arrivals, tilesOf([v11]), pending);
		const meanwhile = ['V11', ...first8.slice(0, 6), 'V08'];
		expect(labels(guestBoard(tilesOf([v11]), order, { pending, arrivals }).board)).toEqual(
			meanwhile
		);
		// V08's check-in is back, saved before V11's or (a slow network) after it: nothing moves
		for (const minute of [4, 6]) {
			const today = [v11, checkIn('V08', minute)];
			expect(rememberArrivals(arrivals, tilesOf(today))).toBe(arrivals);
			expect(labels(guestBoard(tilesOf(today), order, { arrivals }).board)).toEqual(meanwhile);
		}
		// (a reload goes by when they were saved)
		const today = [v11, checkIn('V08', 6)];
		const reloaded = rememberArrivals([], tilesOf(today));
		expect(reloaded).toEqual(['visitor:v11', 'visitor:v08']);
		expect(labels(guestBoard(tilesOf(today), order, { arrivals: reloaded }).board)).toEqual([
			'V08',
			'V11',
			...first8.slice(0, 6)
		]);
	});

	it('puts a guest tapped in from the search after the guests who came before, and before later ones', () => {
		const v10 = checkIn('V10', 1);
		let arrivals = rememberArrivals([], tilesOf([v10]));
		// V12 tapped in from the search; then V11 is checked in on another screen
		arrivals = rememberArrivals(arrivals, tilesOf([v10]), ['visitor:v12']);
		const v11 = checkIn('V11', 3);
		arrivals = rememberArrivals(arrivals, tilesOf([v10, v11]), ['visitor:v12']);
		expect(arrivals).toEqual(['visitor:v10', 'visitor:v12', 'visitor:v11']);
		const board = guestBoard(tilesOf([v10, v11]), order, { pending: ['visitor:v12'], arrivals });
		expect(labels(board.board)).toEqual(['V11', 'V12', 'V10', ...first8.slice(0, 5)]);
		// V12's check-in is back (saved after V11's): the same board
		const today = [v10, v11, checkIn('V12', 4)];
		expect(labels(guestBoard(tilesOf(today), order, { arrivals }).board)).toEqual(
			labels(board.board)
		);
		// nobody new: the same list
		expect(rememberArrivals(arrivals, tilesOf(today))).toBe(arrivals);
	});

	it("lists today's guests first for the search, the latest first", () => {
		const today = [checkIn('V11', 1), checkIn('V03', 2)];
		expect(labels(guestBoard(tilesOf(today), order).all)).toEqual([
			'V03',
			'V11',
			'V01',
			'V02',
			'V04',
			'V05',
			'V06',
			'V07',
			'V08',
			'V09',
			'V10',
			'V12'
		]);
	});

	it('shows every guest here today, even more than eight', () => {
		const today = history.slice(0, 10).map((h, i) => checkIn(h.name, i));
		const { board } = guestBoard(tilesOf(today), order);
		expect(board).toHaveLength(10);
		expect(board.every((tile) => tile.checkIn)).toBe(true);
		expect(new Set(labels(board))).toEqual(new Set(history.slice(0, 10).map((h) => h.name)));
	});

	it('keeps its order when the tiles change, and puts guests it has no place for last', () => {
		const tiles = tilesOf();
		// V12 visits again (the history reloads): the order kept until then still has it last
		const newer = guestBoardTiles({
			guestPeople: [],
			history: [...history, guest('h13', 'V12', { date: '2026-11-23' })],
			today: [],
			peopleById: new Map(),
			icons
		});
		expect(labels(guestBoard(newer, order).all).at(-1)).toBe('V12');
		expect(labels(guestBoard(newer, guestOrder(newer)).all)[0]).toBe('V12');
		// someone just added on the People page: after the others, until the order is worked out again
		const pat = person('pat', 'Pat', { is_guest: true, created: '2026-11-24 08:00:00.000Z' });
		const withPat = guestBoardTiles({
			guestPeople: [pat],
			history,
			today: [],
			peopleById: new Map([[pat.id, pat]]),
			icons
		});
		expect(labels(guestBoard(withPat, order).all).at(-1)).toBe('Pat');
		expect(labels(guestBoard(withPat, guestOrder(withPat)).board)[0]).toBe('Pat');
		expect(labels(guestBoard(tiles, []).board)).toEqual(first8);
	});
});

describe('boardLayout', () => {
	it('is two rows of four for up to eight guests, whatever the size', () => {
		for (const count of [0, 1, 5, 8]) {
			expect(boardLayout(count, 2.7)).toEqual({ columns: 4, rows: 2 });
			expect(boardLayout(count, 0)).toEqual({ columns: 4, rows: 2 });
		}
	});

	it('gives more than eight guests the columns and rows with the biggest tiles', () => {
		// the guest screen's grid is about 2.7 times as wide as it is high
		expect(boardLayout(9, 2.7)).toEqual({ columns: 5, rows: 2 });
		expect(boardLayout(10, 2.7)).toEqual({ columns: 5, rows: 2 });
		expect(boardLayout(12, 2.7)).toEqual({ columns: 6, rows: 2 });
		expect(boardLayout(17, 2.7)).toEqual({ columns: 6, rows: 3 });
		// a narrow box: more rows
		expect(boardLayout(12, 1)).toEqual({ columns: 4, rows: 3 });
		// not measured (yet): rows of four
		expect(boardLayout(12, 0)).toEqual({ columns: 4, rows: 3 });
	});
});

describe('searchGuests', () => {
	const tile = (label: string, extra: Partial<GuestTile> = {}) =>
		({ key: `visitor:${label}`, kind: 'visitor', label, lastSeen: '', ...extra }) as GuestTile;
	const names = (list: GuestTile[]) => list.map((t) => t.label);

	it('finds names with the text, any case, with or without accents', () => {
		const all = [tile('José'), tile('Zoë Smith'), tile('Officer Dan'), tile('Joseph')];
		expect(names(searchGuests(all, 'jose').tiles)).toEqual(['José', 'Joseph']);
		expect(names(searchGuests(all, 'JOSÉ').tiles)).toEqual(['José', 'Joseph']);
		expect(names(searchGuests(all, 'zoe').tiles)).toEqual(['Zoë Smith']);
		expect(names(searchGuests(all, 'zoë s').tiles)).toEqual(['Zoë Smith']);
		expect(names(searchGuests(all, ' dan ').tiles)).toEqual(['Officer Dan']);
		expect(searchGuests(all, 'Uncl')).toEqual({ tiles: [], found: 0 });
		expect(searchGuests(all, '   ')).toEqual({ tiles: [], found: 0 });
	});

	it('puts names with a word that starts with it first, then those that contain it', () => {
		// (`all` is the most recent first: within each group that order stays)
		const all = [
			tile('Grandma Rose'),
			tile('Mary-Ann'),
			tile('Ann'),
			tile('Joanne'),
			tile('Annie')
		];
		expect(names(searchGuests(all, 'ann').tiles)).toEqual(['Mary-Ann', 'Ann', 'Annie', 'Joanne']);
		expect(names(searchGuests(all, 'ma').tiles)).toEqual(['Mary-Ann', 'Grandma Rose']);
		expect(names(searchGuests(all, 'ROSE').tiles)).toEqual(['Grandma Rose']);
	});

	it('shows at most eight, and says how many it found', () => {
		const all = Array.from({ length: 11 }, (_, i) => tile(`Visitor ${i + 1}`));
		const found = searchGuests(all, 'visitor');
		expect(found.tiles).toHaveLength(8);
		expect(found.found).toBe(11);
		expect(names(found.tiles)[0]).toBe('Visitor 1');
		expect(searchGuests(all, 'visitor 1').found).toBe(3); // 1, 10, 11
		expect(searchGuests(all, 'visitor', 3).tiles).toHaveLength(3);
	});

	it('finds regular guests by their title or name', () => {
		const all = [tile('Officer Dan', { kind: 'regular' }), tile('Danielle')];
		expect(names(searchGuests(all, 'off').tiles)).toEqual(['Officer Dan']);
		expect(names(searchGuests(all, 'dan').tiles)).toEqual(['Officer Dan', 'Danielle']);
		expect(searchKey('  Zoë   Ñandú ')).toBe('zoe nandu');
	});

	it('keeps the results in an earlier order (inOrderOf): a guest on their way in doesn’t jump to the front', () => {
		const tiles = Array.from({ length: 10 }, (_, i) =>
			tile(`Visitor ${String(i + 1).padStart(2, '0')}`)
		);
		const order = tiles.map((t) => t.key);
		// the order when the search text was typed
		const before = guestBoard(tiles, order).all;
		expect(names(searchGuests(before, 'visitor').tiles)[7]).toBe('Visitor 08');
		// Visitor 08 tapped in the results: on their way in, they are first in `all`
		const now = guestBoard(tiles, order, { pending: ['visitor:Visitor 08'] }).all;
		expect(names(now)[0]).toBe('Visitor 08');
		const kept = searchGuests(
			inOrderOf(
				now,
				before.map((t) => t.key)
			),
			'visitor'
		);
		expect(names(kept.tiles)).toEqual(names(searchGuests(before, 'visitor').tiles));
		// guests the earlier order doesn't have come after, as they come
		const added = [tile('New One'), ...now];
		expect(names(inOrderOf(added, order)).slice(-2)).toEqual(['Visitor 10', 'New One']);
		expect(inOrderOf([], order)).toEqual([]);
		expect(names(inOrderOf(now, []))).toEqual(names(now));
	});
});

describe('Any guests today?', () => {
	it('shows the saved answer, or none', () => {
		expect(guestAnswer(true, 0)).toBe(true);
		expect(guestAnswer(false, 0)).toBe(false);
		for (const saved of [undefined, null, '', 'yes', 1, {}])
			expect(guestAnswer(saved, 0)).toBe(undefined);
	});

	it('shows Yes whenever a guest is checked in, whatever was saved', () => {
		for (const saved of [true, false, undefined]) expect(guestAnswer(saved, 2)).toBe(true);
	});

	it('clears the answer when the chosen one is tapped again', () => {
		expect(tappedAnswer(undefined, true)).toBe(true);
		expect(tappedAnswer(undefined, false)).toBe(false);
		expect(tappedAnswer(true, true)).toBe(undefined);
		expect(tappedAnswer(false, false)).toBe(undefined);
		expect(tappedAnswer(true, false)).toBe(false);
		expect(tappedAnswer(false, true)).toBe(true);
	});

	it('refuses No (or no answer) while a guest is checked in, and says why', () => {
		expect(answerProblem(false, 0)).toBeUndefined();
		expect(answerProblem(undefined, 0)).toBeUndefined();
		expect(answerProblem(true, 3)).toBeUndefined();
		expect(answerProblem(false, 1)).toBe(
			'A guest is checked in, so it stays Yes. Tap them to take them back first.'
		);
		expect(answerProblem(undefined, 2)).toBe(
			'Guests are checked in, so it stays Yes. Tap them to take them back first.'
		);
	});
});

describe('Add New Guest: the pictures', () => {
	/** A random sequence that is always the same (a small LCG). */
	const seeded = (seed: number) => () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296;
		return seed / 4294967296;
	};
	const ids40 = Array.from({ length: 40 }, (_, i) => `i${String(i).padStart(2, '0')}`);

	it('offers the icons for guests that have a picture, full size', () => {
		const icons = new Map(
			[
				icon('a', { name: 'Ant' }),
				icon('b', { name: 'Bee', image: '' }),
				icon('c', { for_guests: false })
			].map((i) => [i.id, i])
		);
		expect(newGuestPictures(icons)).toEqual([
			{ label: 'Ant', value: 'a', picture: full('pbc_icons', 'a', 'a.png') }
		]);
	});

	it('deals 25 different pictures, the same ones for the same random numbers', () => {
		expect(PICTURES_AT_ONCE).toBe(25);
		const deal = dealPictures({ choices: ids40, random: seeded(1) });
		expect(deal).toHaveLength(25);
		expect(new Set(deal).size).toBe(25);
		expect(dealPictures({ choices: ids40, random: seeded(1) })).toEqual(deal);
		expect(dealPictures({ choices: ids40, random: seeded(2) })).not.toEqual(deal);
		// (not just the first 25 in their order)
		expect(deal).not.toEqual(ids40.slice(0, 25));
	});

	it('prefers pictures nobody uses today, and fills up with the others only when needed', () => {
		const inUse = new Set(ids40.slice(0, 20));
		const deal = dealPictures({ choices: ids40, inUse, random: seeded(3) });
		expect(deal.filter((id) => inUse.has(id))).toHaveLength(5); // 20 free, 5 more needed
		expect(ids40.slice(20).every((id) => deal.includes(id))).toBe(true);
		const plenty = dealPictures({
			choices: ids40,
			inUse: new Set(ids40.slice(0, 10)),
			random: seeded(3)
		});
		expect(plenty.some((id) => ids40.slice(0, 10).includes(id))).toBe(false);
	});

	it('shows other pictures after a refresh while there are enough', () => {
		const first = dealPictures({ choices: ids40, random: seeded(4) });
		const second = dealPictures({ choices: ids40, previous: first, random: seeded(5) });
		// 15 that weren't shown, then 10 of the first ones
		expect(second.filter((id) => !first.includes(id))).toHaveLength(15);
		const fifty = Array.from({ length: 50 }, (_, i) => `p${i}`);
		const a = dealPictures({ choices: fifty, random: seeded(6) });
		const b = dealPictures({ choices: fifty, previous: a, random: seeded(7) });
		expect(b.some((id) => a.includes(id))).toBe(false);
		// new pictures first: those nobody uses, then those in use; those just shown last
		const inUse = new Set(fifty.slice(0, 10));
		const fresh = fifty.filter((id) => !inUse.has(id) && !a.includes(id));
		const freshInUse = fifty.filter((id) => inUse.has(id) && !a.includes(id));
		const c = dealPictures({ choices: fifty, inUse, previous: a, random: seeded(8) });
		expect(fresh.every((id) => c.includes(id))).toBe(true);
		expect(c.filter((id) => freshInUse.includes(id))).toHaveLength(
			Math.min(freshInUse.length, 25 - fresh.length)
		);
		expect(c.filter((id) => a.includes(id))).toHaveLength(
			Math.max(0, 25 - fresh.length - freshInUse.length)
		);
	});

	it('shows as many new pictures as there are after a refresh, with 40 and 10 of them in use', () => {
		// (the first set has none in use: 30 free; the refresh has 5 free and 10 in use that are new)
		const inUse = new Set(ids40.slice(0, 10));
		const first = dealPictures({ choices: ids40, inUse, random: seeded(13) });
		expect(first.some((id) => inUse.has(id))).toBe(false);
		const second = dealPictures({ choices: ids40, inUse, previous: first, random: seeded(14) });
		expect(second.filter((id) => !first.includes(id))).toHaveLength(15);
		expect(second.filter((id) => inUse.has(id))).toHaveLength(10);
	});

	it('tops the pictures up when more come while Add New Guest is open, keeping those there', () => {
		// three icons turned on one at a time
		let dealt: readonly string[] = dealPictures({ choices: ['fox'], random: seeded(15) });
		expect(dealt).toEqual(['fox']);
		dealt = topUpPictures({ dealt, choices: ['fox', 'owl'], random: seeded(16) });
		expect(dealt).toEqual(['fox', 'owl']);
		dealt = topUpPictures({ dealt, choices: ['fox', 'owl', 'tulip'], random: seeded(17) });
		expect(dealt).toEqual(['fox', 'owl', 'tulip']);
		// nothing new: the same list
		expect(topUpPictures({ dealt, choices: ['tulip', 'owl', 'fox'] })).toBe(dealt);
		// a full grid stays as it is when more come
		const full = dealPictures({ choices: ids40.slice(0, 30), random: seeded(18) });
		expect(topUpPictures({ dealt: full, choices: ids40 })).toBe(full);
		// one deleted: another takes its place at the end (nobody's first)
		const gone = full[3];
		const inUse = new Set(ids40.filter((id) => !full.includes(id) && id !== 'i39'));
		const after = topUpPictures({
			dealt: full,
			choices: ids40.filter((id) => id !== gone),
			inUse,
			random: seeded(19)
		});
		expect(after).toEqual([...full.filter((id) => id !== gone), 'i39']);
		// everything there: nothing to add
		expect(topUpPictures({ dealt: [], choices: [] })).toEqual([]);
	});

	it('shows all of fewer than 25 pictures, shuffled', () => {
		const few = ids40.slice(0, 12);
		const deal = dealPictures({ choices: few, random: seeded(9) });
		expect([...deal].sort()).toEqual(few);
		expect(deal).not.toEqual(few);
		expect(dealPictures({ choices: [], random: seeded(9) })).toEqual([]);
	});

	it('keeps the picked picture, in its place, when other pictures are dealt', () => {
		const first = dealPictures({ choices: ids40, random: seeded(10) });
		const picked = first[7];
		const second = dealPictures({
			choices: ids40,
			previous: first,
			keep: picked,
			random: seeded(11)
		});
		expect(second).toHaveLength(25);
		expect(second[7]).toBe(picked);
		expect(second.filter((id) => id === picked)).toHaveLength(1);
		expect(second.filter((id) => id !== picked && first.includes(id))).toHaveLength(9);
		// picked but not shown (gone from the grid): first; deleted meanwhile: not kept
		expect(dealPictures({ choices: ids40, keep: 'i39', random: seeded(12) })[0]).toBe('i39');
		expect(dealPictures({ choices: ids40, keep: 'gone', random: seeded(12) })).not.toContain(
			'gone'
		);
	});

	it('shuffles with the random numbers it is given', () => {
		expect(shuffled([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
		expect(shuffled([1, 2, 3, 4], () => 0.999)).toEqual([1, 2, 3, 4]);
		const list = [1, 2, 3];
		shuffled(list, seeded(1));
		expect(list).toEqual([1, 2, 3]);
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

	it('saves the name without extra spaces, and says how it is shown (with the title)', () => {
		expect(checkNewGuestName('  Aunt   May ', tiles())).toEqual({
			ok: true,
			name: 'Aunt May',
			shownAs: 'Aunt May'
		});
		expect(checkNewGuestName(' Lopez ', tiles(), { title: ' Mr. ' })).toEqual({
			ok: true,
			name: 'Lopez',
			shownAs: 'Mr. Lopez'
		});
		expect(cleanGuestName('\tAunt \n May ')).toBe('Aunt May');
	});

	it("points to a regular guest's picture instead: the same name with the title, any case and accents", () => {
		for (const [typed, title] of [
			['Officer Dan', ''],
			['officer dan', ''],
			['Dan', 'Officer'],
			[' DÁN ', 'officer']
		]) {
			const check = checkNewGuestName(typed, tiles(), { title });
			expect(check).toEqual({
				ok: false,
				problem:
					"Officer Dan is one of the regular guests already, so there's no need to add them.",
				tile: expect.objectContaining({ key: 'person:ofc' })
			});
		}
		// the name without the title, or with another one: someone else (said, but allowed)
		for (const title of ['', 'Mr.']) {
			const check = checkNewGuestName('Dan', tiles(), { title });
			expect(check).toMatchObject({
				ok: true,
				namesake: { person: officer, tile: expect.objectContaining({ key: 'person:ofc' }) }
			});
		}
		const checkedIn = tiles([guest('t1', 'Grandma', { person: 'gma' })]);
		expect(checkNewGuestName('grandma', checkedIn)).toEqual({
			ok: false,
			problem: 'Grandma is already here today: they are checked in.',
			tile: expect.objectContaining({ key: 'person:gma' })
		});
	});

	it('allows the name of an earlier visitor, and says which picture has it', () => {
		const check = checkNewGuestName('mom', tiles());
		expect(check).toEqual({
			ok: true,
			name: 'mom',
			shownAs: 'mom',
			visitor: expect.objectContaining({ key: 'visitor:mom' })
		});
		// (with the title it is the name of the visitor, too: "Coach Mom" isn't "Mom")
		expect(checkNewGuestName('mom', tiles(), { title: 'Coach' })).toEqual({
			ok: true,
			name: 'mom',
			shownAs: 'Coach mom'
		});
	});

	it('says when an active student or teacher has the name (with or without the title)', () => {
		const people = [...everyone, person('sm', 'Smith', { role: 'teacher', title: 'Mrs.' })];
		const namesakeOf = (typed: string, title = '') => {
			const check = checkNewGuestName(typed, tiles(), { title, people });
			return check.ok ? check.namesake?.person.id : 'not ok';
		};
		expect(namesakeOf('amy')).toBe('amy');
		expect(namesakeOf('Ámy')).toBe('amy');
		expect(namesakeOf('Lee', 'Ms.')).toBe('lee');
		expect(namesakeOf('Lee')).toBe('lee');
		expect(namesakeOf('Ms. Lee')).toBe('lee');
		expect(namesakeOf('Smith', 'Mr.')).toBe('sm');
		// not someone inactive, or a guest (a regular guest's name is checked on the board's tiles)
		expect(namesakeOf('Olive')).toBeUndefined();
		expect(namesakeOf('Otto')).toBeUndefined();
		expect(namesakeOf('Gus')).toBeUndefined();
		expect(namesakeOf('Zed')).toBeUndefined();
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
		expect(visitorOf(board([dogMom], [dogMom]))).toBe('visitor:mom');
		// the earlier Mom is here, the other one was taken back
		expect(visitorOf(board([catMom, dogMom], [catMom]))).toBe('visitor+dog:mom');
		// both are here
		expect(visitorOf(board([catMom, dogMom], [catMom, dogMom]))).toBe('visitor:mom');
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
			'The other Mom has the plain picture too. Please add something to the name (like “mom B.”), so the two can be told apart.'
		);
	});

	it('allows any other picture, and any picture for another name', () => {
		expect(samePictureProblem('Mom', 'cat', tiles)).toBeUndefined();
		expect(samePictureProblem('Abuela', '', tiles)).toBeUndefined();
		expect(samePictureProblem('Aunt May', 'cat', tiles)).toBeUndefined();
	});
});

describe('Add New Guest: a regular guest on the People page', () => {
	it('knows which titles go with He and She (any case, with or without the dot)', () => {
		expect(titlePronoun('Mr.')).toBe('he');
		expect(titlePronoun(' mr ')).toBe('he');
		for (const title of ['Mrs.', 'Ms.', 'Miss', 'MS', 'miss.'])
			expect(titlePronoun(title)).toBe('she');
		for (const title of ['', 'Dr.', 'Coach', 'Officer', 'Mister'])
			expect(titlePronoun(title)).toBe('');
	});

	it('lets a title choose He or She until one is tapped by hand', () => {
		const none = { pronoun: '', byHand: false } as const;
		expect(pronounForTitle(none, 'Mr.')).toEqual({ pronoun: 'he', byHand: false });
		expect(pronounForTitle({ pronoun: 'he', byHand: false }, 'Mrs.')).toEqual({
			pronoun: 'she',
			byHand: false
		});
		expect(pronounForTitle({ pronoun: 'she', byHand: false }, 'Dr.')).toEqual(none);
		// tapped by hand: a title never changes it
		const he = tapPronoun(none, 'he');
		expect(he).toEqual({ pronoun: 'he', byHand: true });
		expect(pronounForTitle(he, 'Mrs.')).toBe(he);
		expect(pronounForTitle(he, '')).toBe(he);
		expect(tapPronoun(he, 'she')).toEqual({ pronoun: 'she', byHand: true });
		// the one chosen tapped again: none (and the next title may choose)
		expect(tapPronoun(he, 'he')).toEqual(none);
		expect(tapPronoun({ pronoun: 'she', byHand: false }, 'she')).toEqual(none);
	});

	it('saves a title for a teacher only, and shows the name with it', () => {
		expect(newGuestTitle({ role: 'teacher', title: ' Mr. ' })).toBe('Mr.');
		expect(newGuestTitle({ role: 'student', title: 'Mr.' })).toBe('');
		expect(newGuestShownName({ name: ' Lopez ', role: 'teacher', title: 'Mr.' })).toBe('Mr. Lopez');
		expect(newGuestShownName({ name: 'Lopez', role: 'teacher', title: '' })).toBe('Lopez');
		expect(newGuestShownName({ name: 'Maya', role: 'student', title: 'Ms.' })).toBe('Maya');
	});

	it('makes an active regular guest with the role, title and pronoun', () => {
		expect(
			newGuestPersonFields({
				name: '  Lopez ',
				role: 'teacher',
				title: 'Mr.',
				pronoun: 'he',
				icon: 'cat'
			})
		).toEqual({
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
		expect(
			newGuestPersonFields({ name: 'Maya', role: 'student', title: 'Ms.', pronoun: '', icon: '' })
		).toMatchObject({ role: 'student', title: '', pronoun: '', is_guest: true, active: true });
	});

	it('checks the new person in like a regular guest, with the icon when the picture was refused', () => {
		const icons = new Map([['cat', icon('cat')]]);
		const lopez = person('lpz', 'Lopez', {
			role: 'teacher',
			title: 'Mr.',
			pronoun: 'he',
			is_guest: true,
			avatar: 'cat_x1.png'
		});
		expect(newPersonTile(lopez, 'cat', icons)).toEqual({
			key: 'person:lpz',
			kind: 'regular',
			label: 'Mr. Lopez',
			picture: full('pbc_1795321340', 'lpz', 'cat_x1.png'),
			person: lopez,
			fields: { name: 'Mr. Lopez', pronoun: 'he', avatar: '', person: 'lpz' },
			lastSeen: ''
		});
		const refused = { ...lopez, avatar: '' };
		expect(newPersonTile(refused, 'cat', icons)).toMatchObject({
			picture: full('pbc_icons', 'cat', 'cat.png'),
			fields: { name: 'Mr. Lopez', pronoun: 'he', avatar: 'cat', person: 'lpz' }
		});
		// (an icon gone meanwhile: the plain picture)
		expect(newPersonTile(refused, 'dog', icons)).toMatchObject({
			picture: DEFAULT_AVATAR,
			fields: { avatar: '' }
		});
		// the same key as the board's tile for them, so it stays put when they come in
		const board = guestBoardTiles({
			guestPeople: [lopez],
			history: [],
			today: [],
			peopleById: new Map([['lpz', lopez]]),
			icons
		});
		expect(board[0].key).toBe(newPersonTile(lopez, 'cat', icons).key);
	});

	it('says what went wrong, and whether to try the check-in again', () => {
		const offline = new ClientResponseError({ url: 'x', status: 0, isAbort: false });
		const refused = (data: Record<string, { code: string; message: string }>) =>
			new Error('Error creating guest daily', {
				cause: new ClientResponseError({
					url: 'http://pb/api/collections/guest_dailies/records',
					status: 400,
					data: { data, message: 'Failed to create record.', status: 400 }
				})
			});
		expect(newGuestError('Mr. Lopez', offline)).toBe(
			"Can't reach PocketBase, so Mr. Lopez wasn't added. Please try again in a moment."
		);
		expect(newGuestError('Mr. Lopez', new Error('?'))).toBe(
			"Couldn't add Mr. Lopez. Please try again."
		);
		expect(newGuestCheckInProblem('Mr. Lopez', offline)).toEqual({
			done: false,
			gone: false,
			problem:
				"Mr. Lopez is on the People page now, but isn't checked in: can't reach PocketBase. Tap “Try again” in a moment."
		});
		expect(newGuestCheckInProblem('Mr. Lopez', new Error('?'))).toEqual({
			done: false,
			gone: false,
			problem:
				"Mr. Lopez is on the People page now, but couldn't be checked in. Tap “Try again” to check them in."
		});
		// checked in already (another screen tapped them): done
		const notUnique = { code: 'validation_not_unique', message: 'Value must be unique.' };
		expect(newGuestCheckInProblem('Mr. Lopez', refused({ person: notUnique }))).toEqual({
			done: true
		});
		// deleted on the People page meanwhile: Add makes them again
		const missing = { code: 'validation_missing_rel_records', message: 'Missing.' };
		expect(newGuestCheckInProblem('Mr. Lopez', refused({ person: missing }))).toEqual({
			done: false,
			gone: true,
			problem: 'Mr. Lopez was just deleted on the People page. Tap Add to add them again.'
		});
	});

	it('says plainly who else has the name', () => {
		const smith = person('sm', 'Smith', { role: 'teacher', title: 'Mrs.' });
		expect(namesakeNote({ person: smith })).toBe(
			'Mrs. Smith is on the teacher page already. If this is someone else, you can still add them.'
		);
		expect(namesakeNote({ person: amy })).toBe(
			'Amy is on the student page already. If this is someone else, you can still add them.'
		);
		const [tile] = guestBoardTiles({
			guestPeople: [grandma],
			history: [],
			today: [],
			peopleById: new Map(),
			icons: new Map()
		});
		expect(namesakeNote({ person: grandma, tile })).toBe(
			'Grandma is a regular guest already. If this is someone else, you can still add them.'
		);
		expect(
			namesakeNote({ person: grandma, tile: { ...tile, checkIn: guest('t', 'Grandma') } })
		).toBe(
			'Grandma (a regular guest) is here today. If this is someone else, you can still add them.'
		);
	});
});

describe('tellApartNote', () => {
	it("asks someone new with an earlier visitor's name for a title (a teacher) or more name", () => {
		expect(tellApartNote(' Banjo  Bill ', 'teacher')).toBe(
			'So the two can be told apart, please add a title, or something to the name (like “Banjo Bill B.”).'
		);
		expect(tellApartNote('Mom', 'student')).toBe(
			'So the two can be told apart, please add something to the name (like “Mom B.”).'
		);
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
		// Add New Guest: the same name and picture as a guest who is here
		const clash = refused({ date: notUnique, name: notUnique, avatar: notUnique });
		expect(guestBoardError('Mom', clash, 'add')).toBe(
			'Mom with this picture is already checked in today. If this is someone else, please pick a different picture.'
		);
	});

	it('tells a tap apart from Add New Guest when the icon was just deleted', () => {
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
