// Who the slides show, worked out from the `people` collection.
//
// - active = false hides a person everywhere on the slides (their history is kept).
// - is_guest = true people (regular guests) each have a picture on the guest board, and are
//   never on the student or teacher attendance pages.

import { iconPictureUrl } from '#lib/pb/icons.ts';
import { recordFileUrl } from '#lib/pb/requests.ts';
import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
import { displayName } from '#lib/people/people.ts';
import { isUnreachable } from '#lib/present/saveError.ts';

export const DEFAULT_AVATAR = '/defaults/avatar.png';

/** Shown on the student attendance page. */
export const isListedStudent = (person: Person) =>
	person.role === 'student' && !person.is_guest && person.active;

/** Shown on the teacher attendance page. */
export const isListedTeacher = (person: Person) =>
	person.role === 'teacher' && !person.is_guest && person.active;

/** A regular guest: on the guest board with their own picture. */
export const isListedGuest = (person: Person) => person.is_guest && person.active;

export const studentsOf = (people: Person[]) => people.filter(isListedStudent);
export const teachersOf = (people: Person[]) => people.filter(isListedTeacher);
export const guestPeopleOf = (people: Person[]) => people.filter(isListedGuest);

/** Tells a person apart from a guest check-in (both end up in the "How Many People?" lists). */
export const isPerson = (record: Person | GuestDaily): record is Person =>
	record.collectionName === 'people';

/** The person a guest check-in belongs to, if it was a regular guest who still exists. */
export const guestPerson = (guest: GuestDaily, peopleById: Map<string, Person>) =>
	guest.person ? peopleById.get(guest.person) : undefined;

/**
 * Today's check-ins without those of people who are no longer regular guests: switched off (not
 * active), or switched to Guest off (then they are a student or teacher again and counted as one).
 */
export const visibleGuestDailies = (guestDailies: GuestDaily[], peopleById: Map<string, Person>) =>
	guestDailies.filter((guest) => {
		const person = guestPerson(guest, peopleById);
		return !person || isListedGuest(person);
	});

/**
 * The name a guest check-in shows: a regular guest's current name with their title (like the
 * teacher page), or the name saved at check-in when it is a one-off guest or the person is gone.
 */
export const guestDisplayName = (guest: GuestDaily, person: Person | undefined) =>
	person ? displayName(person) : guest.name;

/**
 * For small pictures (e.g. guestIconOptions' 'small'): PocketBase's 100x100 copy. It makes one of
 * a JPEG, PNG or GIF, and sends a WebP or SVG as it is.
 */
export const SMALL_PICTURE = '100x100';

/**
 * The picture a guest check-in shows: the person's own picture when it belongs to a person who
 * has one, else the icon picked at check-in (if it has a picture), else the default avatar.
 * `thumb`: SMALL_PICTURE for a small copy.
 */
export const guestPictureUrl = (
	person: Person | undefined,
	icon: IconRecord | null | undefined,
	thumb?: typeof SMALL_PICTURE
) => {
	if (person?.avatar) return recordFileUrl(person, person.avatar, thumb);
	if (icon?.image) return iconPictureUrl(icon, thumb);
	return DEFAULT_AVATAR;
};

const isLater = (a: GuestDaily, b: GuestDaily) =>
	a.date !== b.date ? a.date > b.date : (a.created ?? '') > (b.created ?? '');

/**
 * The icon a regular guest picked at their latest earlier check-in that has one (by date, then
 * by when it was saved), from the presenter's map of every icon; undefined if there is none.
 */
export const lastIconOf = (
	personId: string,
	previousGuests: readonly GuestDaily[],
	icons: ReadonlyMap<string, IconRecord>
): IconRecord | undefined => {
	let latest: GuestDaily | undefined;
	for (const guestDaily of previousGuests) {
		if (guestDaily.person !== personId || !icons.has(guestDaily.avatar)) continue;
		if (!latest || isLater(guestDaily, latest)) latest = guestDaily;
	}
	return latest && icons.get(latest.avatar);
};

// PocketBase sorts `name` with SQLite's default (binary) collation; comparing UTF-16 code units
// gives the same order for everything outside the astral planes.
const byName = (a: Person, b: Person) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/**
 * Applies a realtime `people` event to a name-sorted list (like getAllPeople returns) and returns
 * the new list. People with the same name keep their order.
 */
export const applyPersonEvent = (people: Person[], action: string, record: Person): Person[] => {
	if (action === 'delete') return people.filter((person) => person.id !== record.id);
	if (action !== 'create' && action !== 'update') return people;
	const next = people.some((person) => person.id === record.id)
		? people.map((person) => (person.id === record.id ? record : person))
		: [...people, record];
	return next.sort(byName);
};

/** Icons switched on for guests (the `for_guests` field). */
export const isGuestIcon = (icon: IconRecord) =>
	(icon as IconRecord & { for_guests?: boolean }).for_guests === true;

export interface GuestIconOption {
	label: string;
	value: string;
	/** The icon's picture, or the default avatar when it has none; never empty. */
	picture: string;
}

/**
 * The pictures a new guest can pick from: the icons for guests, by name (in PocketBase's order,
 * like the people), from the presenter's live map of every icon. `size`: 'small' for
 * PocketBase's small copies, 'full' for the pictures as they were uploaded.
 */
export const guestIconOptions = (
	icons: ReadonlyMap<string, IconRecord>,
	size: 'small' | 'full' = 'small'
): GuestIconOption[] =>
	[...icons.values()]
		.filter(isGuestIcon)
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1))
		.map((icon) => ({
			label: icon.name,
			value: icon.id,
			picture: guestPictureUrl(undefined, icon, size === 'small' ? SMALL_PICTURE : undefined)
		}));

// --- The guest board -------------------------------------------------------------------------

/** What a guest's check-in saves (with the presenter's date): the fields Add Guest saved. */
export interface GuestCheckInFields {
	name: string;
	pronoun: 'he' | 'she' | '';
	/** IconRecord.id, or '' for none (a regular guest with their own picture, or no icon) */
	avatar: string;
	/** Person.id for a regular guest, '' for a one-off guest */
	person: string;
}

/** One picture on the guest board. */
export interface GuestTile {
	/**
	 * Stays the same while the board changes: 'person:<id>' for a regular guest, 'visitor:<name>'
	 * for a one-off guest (earlier or today), 'checkin:<id>' for another of today's check-ins.
	 */
	key: string;
	kind: 'regular' | 'visitor';
	/** the name shown */
	label: string;
	/** the picture shown (full size); never empty */
	picture: string;
	/** the regular guest (or the person of one of today's other check-ins) */
	person?: Person;
	/** today's check-in, when the guest is here (a tap then removes it) */
	checkIn?: GuestDaily;
	/** what a tap saves when the guest isn't here */
	fields: GuestCheckInFields;
}

const newestFirst = (list: readonly GuestDaily[]) =>
	[...list].sort((a, b) => (isLater(a, b) ? -1 : isLater(b, a) ? 1 : 0));
const oldestFirst = (list: readonly GuestDaily[]) =>
	[...list].sort((a, b) => (isLater(a, b) ? 1 : isLater(b, a) ? -1 : 0));

const pronounOf = (record: { pronoun?: string }): GuestCheckInFields['pronoun'] =>
	record.pronoun === 'he' || record.pronoun === 'she' ? record.pronoun : '';

export interface GuestBoardInput {
	/** the regular guests: active is_guest people, in the slides' order (guestPeopleOf) */
	guestPeople: readonly Person[];
	/** earlier check-ins (this school year, before today), in any order */
	history: readonly GuestDaily[];
	/**
	 * Today's one-off check-ins this screen has seen (rememberGuests), in any order: a guest
	 * taken back by mistake keeps their picture.
	 */
	seenToday?: readonly GuestDaily[];
	/** today's check-ins (visibleGuestDailies) */
	today: readonly GuestDaily[];
	/** everyone, active or not */
	peopleById: ReadonlyMap<string, Person>;
	/** every icon by id (the presenter's live map) */
	icons: ReadonlyMap<string, IconRecord>;
}

/**
 * The pictures on the guest board, each with whether the guest is here (`checkIn`):
 *
 * 1. the regular guests (active is_guest people): their own picture, else the icon of their
 *    latest check-in, else the default avatar;
 * 2. the one-off guests, each name once: today's new ones (in the order they came), then the
 *    earlier ones, the most recent first, with the icon of their latest visit. Check-ins of
 *    people (regular guests now, or no longer guests) are left out, and so are the names of
 *    regular guests. Checking a guest in or out never moves a picture;
 * 3. today's other check-ins that no picture stands for (e.g. a second one-off guest with the
 *    same name).
 *
 * Every check-in of today has exactly one picture, and each picture at most one check-in: a tap
 * on a guest who is here removes that check-in, and a tap on one who isn't saves `fields`.
 */
export const guestBoardTiles = ({
	guestPeople,
	history,
	seenToday = [],
	today,
	peopleById,
	icons
}: GuestBoardInput): GuestTile[] => {
	const shown = new Set<string>(); // today's check-ins that have their picture
	const regular: GuestTile[] = guestPeople.map((person) => {
		const checkIn = today.find((guest) => guest.person === person.id);
		if (checkIn) shown.add(checkIn.id);
		const lastIcon = lastIconOf(person.id, history, icons);
		const name = displayName(person);
		return {
			key: `person:${person.id}`,
			kind: 'regular',
			label: name,
			picture: guestPictureUrl(person, checkIn ? icons.get(checkIn.avatar) : lastIcon),
			person,
			checkIn,
			fields: {
				name,
				pronoun: pronounOf(person),
				avatar: person.avatar ? '' : (lastIcon?.id ?? ''),
				person: person.id
			}
		};
	});

	const regularNames = new Set(regular.map((tile) => tile.label));
	const isVisitor = (guest: GuestDaily) =>
		!(guest.person && peopleById.has(guest.person)) && !regularNames.has(guest.name);
	// each name's latest visit (today's too): a tap checks them in as they were then
	const latest = new Map<string, GuestDaily>();
	for (const guest of newestFirst([...seenToday, ...history]))
		if (isVisitor(guest) && !latest.has(guest.name)) latest.set(guest.name, guest);
	// The order only depends on the earlier visits, so a tap never moves a picture: today's new
	// guests first (in the order they came), then the earlier visitors, the most recent first.
	const earlierNames = newestFirst(history)
		.filter(isVisitor)
		.map((guest) => guest.name);
	const order = new Set([
		...oldestFirst(seenToday)
			.filter((guest) => isVisitor(guest) && !earlierNames.includes(guest.name))
			.map((guest) => guest.name),
		...earlierNames
	]);
	const visitors = new Map<string, GuestTile>();
	for (const name of order) {
		const guest = latest.get(name)!;
		const icon = icons.get(guest.avatar);
		visitors.set(name, {
			key: `visitor:${name}`,
			kind: 'visitor',
			label: name,
			picture: guestPictureUrl(undefined, icon),
			fields: {
				name,
				pronoun: pronounOf(guest),
				avatar: icon ? icon.id : '',
				person: ''
			}
		});
	}

	const others: GuestTile[] = [];
	for (const guest of oldestFirst(today)) {
		if (shown.has(guest.id)) continue;
		const person = guest.person ? peopleById.get(guest.person) : undefined;
		const picture = guestPictureUrl(person, icons.get(guest.avatar));
		const tile = person ? undefined : visitors.get(guest.name);
		if (tile && !tile.checkIn) {
			tile.checkIn = guest;
			tile.picture = picture;
			continue;
		}
		others.push({
			key: `checkin:${guest.id}`,
			kind: 'visitor',
			label: guestDisplayName(guest, person),
			picture,
			person,
			checkIn: guest,
			fields: {
				name: guest.name,
				pronoun: pronounOf(guest),
				avatar: icons.has(guest.avatar) ? guest.avatar : '',
				person: person?.id ?? ''
			}
		});
	}
	// (the others last: a second guest of the same name doesn't move the pictures there are)
	return [...regular, ...visitors.values(), ...others];
};

/**
 * `seen` with today's one-off check-ins it doesn't have yet (the same array when there are none),
 * so the board keeps a guest added today after they are removed again.
 */
export const rememberGuests = (
	seen: readonly GuestDaily[],
	today: readonly GuestDaily[]
): readonly GuestDaily[] => {
	const known = new Set(seen.map((guest) => guest.id));
	const added = today.filter((guest) => !guest.person && !known.has(guest.id));
	return added.length ? [...seen, ...added] : seen;
};

/** How many pictures one page of the guest board shows (two rows of five). */
export const BOARD_PAGE_SIZE = 10;

/** The number of pages of the guest board (at least one, even when it is empty). */
export const boardPageCount = (tiles: number, size = BOARD_PAGE_SIZE) =>
	Math.max(1, Math.ceil(tiles / size));

/** `page`, or the nearest page there is (e.g. the last one when the board got shorter). */
export const clampBoardPage = (page: number, tiles: number, size = BOARD_PAGE_SIZE) =>
	Math.min(Math.max(0, Math.floor(page) || 0), boardPageCount(tiles, size) - 1);

/** The page that shows the picture with this key, or undefined if there is none. */
export const boardPageOf = (tiles: readonly GuestTile[], key: string, size = BOARD_PAGE_SIZE) => {
	const at = tiles.findIndex((tile) => tile.key === key);
	return at === -1 ? undefined : Math.floor(at / size);
};

/**
 * The earlier check-ins the board shows, as dates (YYYY-MM-DD): from August 1st of the school
 * year of the day before `date`, up to that day. (On August 1st that is still last school year.)
 */
export const guestHistoryRange = (date: string) => {
	const [year, month, day] = date.split('-').map(Number);
	const dayBefore = new Date(Date.UTC(year, month - 1, day - 1));
	const before = dayBefore.toISOString().slice(0, 10);
	const startYear = dayBefore.getUTCFullYear() - (dayBefore.getUTCMonth() + 1 < 8 ? 1 : 0);
	return { after: `${startYear}-08-01`, before };
};

/** Today's check-ins in the order they were made (the Welcome screen names them that way). */
export const inCheckInOrder = (today: readonly GuestDaily[]) => oldestFirst(today);

/** "Let's welcome Grandma Rose, Coach Carter and Officer Dan!" */
export const welcomeLine = (names: readonly string[]) => {
	if (names.length === 0) return "Let's welcome our guests!";
	if (names.length === 1) return `Let's welcome ${names[0]}!`;
	return `Let's welcome ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}!`;
};

// --- + New guest ---------------------------------------------------------------------------

/** The longest name a new guest can have, in characters (an emoji counts as one). */
export const GUEST_NAME_MAX = 60;

/** The name as it is saved: no spaces at the ends, and one space between words. */
export const cleanGuestName = (text: string) => text.replace(/\s+/g, ' ').trim();

const sameName = (a: string, b: string) =>
	cleanGuestName(a).toLocaleLowerCase() === cleanGuestName(b).toLocaleLowerCase();

export type NewGuestName =
	/** the name can be used; `visitor`: a one-off guest with that name is on the board already */
	| { ok: true; name: string; visitor?: GuestTile }
	/** it can't; `tile`: the regular guest with that name (tap their picture instead) */
	| { ok: false; problem: string; tile?: GuestTile };

/** Checks the name typed for a new guest, against the pictures on the board. */
export const checkNewGuestName = (text: string, tiles: readonly GuestTile[]): NewGuestName => {
	const name = cleanGuestName(text);
	if (!name) return { ok: false, problem: "Type the guest's name first." };
	if ([...name].length > GUEST_NAME_MAX)
		return {
			ok: false,
			problem: `That name is too long. Please keep it to ${GUEST_NAME_MAX} letters or fewer.`
		};
	const regular = tiles.find(
		(tile) =>
			tile.kind === 'regular' &&
			(sameName(tile.label, name) || (!!tile.person && sameName(tile.person.name, name)))
	);
	if (regular)
		return {
			ok: false,
			problem: regular.checkIn
				? `${regular.label} is already here today: their picture on the board is checked in.`
				: `${regular.label} already has a picture on the board, so there's no need to add them.`,
			tile: regular
		};
	const visitor = tiles.find((tile) => tile.kind === 'visitor' && sameName(tile.label, name));
	return { ok: true, name, visitor };
};

type FieldErrors = Record<string, { code?: string } | undefined>;

/**
 * PocketBase's per-field errors from a failed request: from a ClientResponseError, or from an
 * Error that wraps one as its cause (as createGuestDaily throws).
 */
const fieldErrors = (error: unknown): FieldErrors => {
	for (const candidate of [error, (error as { cause?: unknown } | null)?.cause]) {
		const data = (candidate as { response?: { data?: unknown } } | null)?.response?.data;
		if (data && typeof data === 'object') return data as FieldErrors;
	}
	return {};
};

/** What to tell the teacher when PocketBase didn't save a guest check-in. */
export const guestCheckInError = (name: string, error: unknown): string => {
	const fields = fieldErrors(error);
	// a unique index: the same regular guest, or the same one-off guest with the same icon
	if (Object.values(fields).some((field) => field?.code === 'validation_not_unique'))
		return `${name} is already checked in today.`;
	if (fields.person?.code === 'validation_missing_rel_records')
		return `${name} was deleted on the People page, so they can't be checked in.`;
	if (fields.avatar?.code === 'validation_missing_rel_records')
		return `The icon picked for ${name} was just deleted on the Icons page. Please pick another one.`;
	return `Couldn't add ${name}. Please try again.`;
};

/**
 * What the guest board says when a tap didn't go through: `checkIn` (a guest who wasn't here),
 * `remove` (one who was), or `add` (the last step of + New guest).
 */
export const guestBoardError = (
	name: string,
	error: unknown,
	action: 'checkIn' | 'remove' | 'add'
): string => {
	if (isUnreachable(error)) {
		const what = {
			checkIn: `${name} wasn't checked in`,
			remove: `${name} is still checked in`,
			add: `${name} wasn't added`
		}[action];
		return `Can't reach PocketBase, so ${what}. Please try again in a moment.`;
	}
	if (action === 'remove') return `Couldn't remove ${name}. Please try again.`;
	const fields = fieldErrors(error);
	if (action === 'checkIn' && fields.avatar?.code === 'validation_missing_rel_records')
		return `${name}'s picture was just deleted on the Icons page. Tap ${name} again to check them in with the plain picture.`;
	const message = guestCheckInError(name, error);
	return action === 'checkIn' && message === `Couldn't add ${name}. Please try again.`
		? `Couldn't check in ${name}. Please try again.`
		: message;
};
