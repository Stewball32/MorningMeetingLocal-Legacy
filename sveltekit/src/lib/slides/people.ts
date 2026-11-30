// Who the slides show, worked out from the `people` collection.
//
// - active = false hides a person everywhere on the slides (their history is kept).
// - is_guest = true people (regular guests) are on the guest screen (after the teachers), and
//   never on the student or teacher attendance pages.

import { iconPictureUrl } from '#lib/pb/icons.ts';
import { recordFileUrl } from '#lib/pb/requests.ts';
import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
import type { PersonFields } from '#lib/people/form.ts';
import { displayName } from '#lib/people/people.ts';
import { isUnreachable } from '#lib/present/saveError.ts';

export const DEFAULT_AVATAR = '/defaults/avatar.png';

/** Shown on the student attendance page. */
export const isListedStudent = (person: Person) =>
	person.role === 'student' && !person.is_guest && person.active;

/** Shown on the teacher attendance page. */
export const isListedTeacher = (person: Person) =>
	person.role === 'teacher' && !person.is_guest && person.active;

/** A regular guest: on the guest screen with their own picture. */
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

// --- The guest screen ------------------------------------------------------------------------

/**
 * What a guest's check-in saves (with the presenter's date): the fields the old Add Guest dialog
 * saved, so earlier check-ins and new ones read the same.
 */
export interface GuestCheckInFields {
	name: string;
	pronoun: 'he' | 'she' | '';
	/** IconRecord.id, or '' for none (a regular guest with their own picture, or no icon) */
	avatar: string;
	/** Person.id for a regular guest, '' for a one-off guest */
	person: string;
}

/** One guest the guest screen can show (on the board, or found with the search). */
export interface GuestTile {
	/**
	 * Stays the same while the guest screen changes: 'person:<id>' for a regular guest,
	 * 'visitor:<name>' for a one-off guest (earlier or today; the name in lower case),
	 * 'visitor+<icon id>:<name>' for another one-off guest with that name (and another picture),
	 * 'checkin:<id>' for another of today's check-ins.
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
	/**
	 * Their most recent appearance before today (YYYY-MM-DD): the date of their latest earlier
	 * check-in, or, for a regular guest who never checked in, the day they were added on the People
	 * page. '' for a guest new today. Today doesn't count, so a tap never moves a guest.
	 */
	lastSeen: string;
	/**
	 * When this screen first saw them checked in today (that check-in's `created`), if it did, even
	 * if they were taken back since: they stay on the board (see guestBoard).
	 */
	hereSince?: string;
}

const newestFirst = (list: readonly GuestDaily[]) =>
	[...list].sort((a, b) => (isLater(a, b) ? -1 : isLater(b, a) ? 1 : 0));
const oldestFirst = (list: readonly GuestDaily[]) =>
	[...list].sort((a, b) => (isLater(a, b) ? 1 : isLater(b, a) ? -1 : 0));

const pronounOf = (record: { pronoun?: string }): GuestCheckInFields['pronoun'] =>
	record.pronoun === 'he' || record.pronoun === 'she' ? record.pronoun : '';

/** The name as the guest screen tells guests apart: no extra spaces, any case. */
const nameKey = (name: string) => cleanGuestName(name).toLocaleLowerCase();

/**
 * The classroom's day (YYYY-MM-DD, in the local time zone, like the presenter's day and the
 * check-ins' dates) of a PocketBase timestamp, which is in UTC: in California
 * '2026-11-21 02:00:00.000Z' is the evening of 2026-11-20. '' if there is none.
 */
export const localDayOf = (timestamp: string | undefined) => {
	const date = new Date((timestamp ?? '').replace(' ', 'T'));
	if (Number.isNaN(date.getTime())) return '';
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${date.getFullYear()}-${month}-${day}`;
};

/** A name as the search compares it: no accents, any case, one space between words. */
export const searchKey = (text: string) =>
	cleanGuestName(text).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

const byLabel = (a: string, b: string) => {
	const [x, y] = [searchKey(a), searchKey(b)];
	if (x !== y) return x < y ? -1 : 1;
	return a < b ? -1 : a > b ? 1 : 0;
};

/**
 * The board's order: the most recent appearance first (today doesn't count), then the regular
 * guest first, then by name.
 */
export const byRecency = (a: GuestTile, b: GuestTile) => {
	if (a.lastSeen !== b.lastSeen) return a.lastSeen > b.lastSeen ? -1 : 1;
	if (a.kind !== b.kind) return a.kind === 'regular' ? -1 : 1;
	return byLabel(a.label, b.label);
};

export interface GuestBoardInput {
	/** the regular guests: active is_guest people (guestPeopleOf) */
	guestPeople: readonly Person[];
	/** every earlier check-in (all-time, before today), in any order */
	history: readonly GuestDaily[];
	/**
	 * Today's check-ins this screen has seen (rememberGuests), in any order: a guest taken back by
	 * mistake keeps their place on the board.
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
 * Every guest the guest screen can show, the most recent first (byRecency), each with whether
 * they are here (`checkIn`):
 *
 * 1. the regular guests (active is_guest people): their own picture, else the icon of their
 *    latest check-in, else the default avatar;
 * 2. the one-off guests, each name once (any case, no extra spaces): every earlier one, all-time,
 *    as they came last, and today's new ones, as they came first. Check-ins of people (regular
 *    guests now, or no longer guests) are left out, and so are the names of regular guests;
 * 3. the other one-off guests seen today with one of those names and another picture (e.g. a
 *    second Mom);
 * 4. today's other check-ins that no picture stands for (e.g. a one-off guest with a regular
 *    guest's name, or the same name and picture twice).
 *
 * A one-off guest is told apart by their name and picture (Add New Guest doesn't give two guests
 * with the same name the same picture): a check-in is on the picture with its name and icon, so
 * checking one guest in or out never changes another one's check-in.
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
	// the first of a guest's check-ins today that this screen has seen (its `created`)
	const firstOf = (list: readonly GuestDaily[]) =>
		list.length ? (oldestFirst(list)[0].created ?? '') : undefined;
	const seenOrHere = [...seenToday, ...today];

	const shown = new Set<string>(); // today's check-ins that have their picture
	const regular: GuestTile[] = guestPeople.map((person) => {
		const checkIn = today.find((guest) => guest.person === person.id);
		if (checkIn) shown.add(checkIn.id);
		const lastIcon = lastIconOf(person.id, history, icons);
		const visits = history.filter((guest) => guest.person === person.id);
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
			},
			// never checked in: the day they were added on the People page (the classroom's day)
			lastSeen: visits.length ? newestFirst(visits)[0].date : localDayOf(person.created),
			hereSince: firstOf(seenOrHere.filter((guest) => guest.person === person.id))
		};
	});

	const regularNames = new Set(regular.map((tile) => nameKey(tile.label)));
	const isVisitor = (guest: GuestDaily) =>
		!(guest.person && peopleById.has(guest.person)) && !regularNames.has(nameKey(guest.name));
	// the icon a one-off guest has on the board ('' when they have none, or it was deleted)
	const avatarOf = (guest: GuestDaily) => (icons.has(guest.avatar) ? guest.avatar : '');
	// a one-off guest's name and picture (an icon id has no ':')
	const identityOf = (guest: GuestDaily) => `${avatarOf(guest)}:${nameKey(guest.name)}`;
	const visitorTile = (key: string, guest: GuestDaily, lastSeen: string): GuestTile => {
		// (as Add New Guest saves a name now: an old one may have extra spaces)
		const name = cleanGuestName(guest.name);
		return {
			key,
			kind: 'visitor',
			label: name,
			picture: guestPictureUrl(undefined, icons.get(avatarOf(guest))),
			// a tap checks them in as they came
			fields: { name, pronoun: pronounOf(guest), avatar: avatarOf(guest), person: '' },
			lastSeen
		};
	};

	// each earlier visitor's latest visit
	const earlier = new Map<string, GuestDaily>();
	for (const guest of newestFirst(history)) {
		const name = nameKey(guest.name);
		if (isVisitor(guest) && !earlier.has(name)) earlier.set(name, guest);
	}
	// today's one-off guests this screen has seen (taken back too) and those here now (their
	// latest version), in the order they came
	const seenById = new Map(
		seenToday.filter((guest) => !guest.person).map((guest) => [guest.id, guest])
	);
	for (const guest of today) seenById.set(guest.id, guest);
	const todays = oldestFirst([...seenById.values()]).filter(isVisitor);
	// each name new today, as it came first
	const newToday = new Map<string, GuestDaily>();
	for (const guest of todays) {
		const name = nameKey(guest.name);
		if (!earlier.has(name) && !newToday.has(name)) newToday.set(name, guest);
	}
	const byIdentity = new Map<string, GuestTile>();
	const visitors: GuestTile[] = [];
	const addVisitor = (key: string, guest: GuestDaily, lastSeen: string) => {
		const tile = visitorTile(key, guest, lastSeen);
		visitors.push(tile);
		byIdentity.set(identityOf(guest), tile);
	};
	for (const [name, guest] of earlier) addVisitor(`visitor:${name}`, guest, guest.date);
	for (const [name, guest] of newToday) addVisitor(`visitor:${name}`, guest, '');
	// the other guests with one of those names (another picture), in the order they came
	for (const guest of todays)
		if (!byIdentity.has(identityOf(guest))) addVisitor(`visitor+${identityOf(guest)}`, guest, '');
	// (oldest first: the first check-in of each)
	for (const guest of todays) byIdentity.get(identityOf(guest))!.hereSince ??= guest.created ?? '';

	const others: GuestTile[] = [];
	for (const guest of oldestFirst(today)) {
		if (shown.has(guest.id)) continue;
		const person = guest.person ? peopleById.get(guest.person) : undefined;
		const picture = guestPictureUrl(person, icons.get(guest.avatar));
		// (the same name and picture twice: the oldest one is on the picture, the rest apart)
		const tile = isVisitor(guest) ? byIdentity.get(identityOf(guest)) : undefined;
		if (tile && !tile.checkIn) {
			tile.checkIn = guest;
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
			},
			lastSeen: '',
			hereSince: guest.created ?? ''
		});
	}
	return [...regular, ...visitors, ...others].sort(byRecency);
};

/**
 * `seen` with today's check-ins it doesn't have yet (the same array when there are none), so the
 * guest screen keeps a guest checked in today on the board after they are taken back.
 */
export const rememberGuests = (
	seen: readonly GuestDaily[],
	today: readonly GuestDaily[]
): readonly GuestDaily[] => {
	const known = new Set(seen.map((guest) => guest.id));
	const added = today.filter((guest) => !known.has(guest.id));
	return added.length ? [...seen, ...added] : seen;
};

/** How many guests the board shows: two rows of four. */
export const BOARD_SIZE = 8;

/**
 * The order the guest screen keeps its guests in (their keys), the most recent first. It is
 * worked out when the screen loads, the day changes, or the guest history reloads, and kept
 * meanwhile, so a realtime update never reshuffles the board under a child's finger.
 */
export const guestOrder = (tiles: readonly GuestTile[]) =>
	[...tiles].sort(byRecency).map((tile) => tile.key);

export interface GuestBoard {
	/** what the board shows: at most `size` guests, unless more are here today */
	board: GuestTile[];
	/** every guest, the most recent first: today's (the latest first), then the order */
	all: GuestTile[];
}

/** Today's guests as the guest screen has seen them come (see guestBoard). */
export interface GuestsToday {
	/** guests tapped in here whose check-in is on its way (their keys), in tap order */
	pending?: readonly string[];
	/**
	 * The keys of today's guests in the order they came to this screen: checked in when it opened
	 * (by their check-in's `created`), tapped in here, or seen checked in on another screen. A
	 * guest tapped here keeps that place when their check-in comes back, even if another screen's
	 * check-in reached PocketBase first. Guests it doesn't have come after, by `created`.
	 */
	arrivals?: readonly string[];
}

/**
 * The board: the first `size` guests of the order (guests the order doesn't have yet, e.g. one
 * just added on the People page, come after the others), and every guest here today.
 *
 * Someone here today who isn't on the board (checked in with the search, Add New Guest, or on
 * another screen) takes a place at the front, and the last guest who isn't here today drops off
 * the end. Being here today (`hereSince`, or a check-in on its way: `pending`) lasts until the
 * screen reloads, even for a guest taken back, so a tap never moves, adds or removes a guest on
 * the board. With more than `size` guests here today, they are all on it.
 */
export const guestBoard = (
	tiles: readonly GuestTile[],
	order: readonly string[],
	{ pending = [], arrivals = [] }: GuestsToday = {},
	size = BOARD_SIZE
): GuestBoard => {
	const rank = new Map(order.map((key, at) => [key, at]));
	const ranked = tiles
		.filter((tile) => rank.has(tile.key))
		.sort((a, b) => rank.get(a.key)! - rank.get(b.key)!);
	const natural = [...ranked, ...tiles.filter((tile) => !rank.has(tile.key)).sort(byRecency)];
	// today's guests in the order they came (see GuestsToday)
	const came = new Map(arrivals.map((key, at) => [key, at]));
	const tapped = new Map(pending.map((key, at) => [key, at]));
	const cameAt = (tile: GuestTile): [number, string, number] =>
		came.has(tile.key)
			? [came.get(tile.key)!, '', 0]
			: tile.hereSince !== undefined
				? [Infinity, tile.hereSince, 0]
				: [Infinity, '\uffff', tapped.get(tile.key)!];
	const todays = natural
		.filter((tile) => tile.hereSince !== undefined || tapped.has(tile.key))
		.sort((a, b) => {
			const [x, y] = [cameAt(a), cameAt(b)];
			if (x[0] !== y[0]) return x[0] < y[0] ? -1 : 1;
			if (x[1] !== y[1]) return x[1] < y[1] ? -1 : 1;
			return x[2] - y[2];
		});
	// as it happened: each of today's guests who wasn't on the board came to the front, and the
	// last one who wasn't here (yet) dropped off
	const board = natural.slice(0, size);
	const stays = new Set<GuestTile>();
	for (const tile of todays) {
		stays.add(tile);
		if (board.includes(tile)) continue;
		board.unshift(tile);
		if (board.length <= size) continue;
		for (let at = board.length - 1; at >= 0; at--)
			if (!stays.has(board[at])) {
				board.splice(at, 1);
				break;
			}
	}
	return {
		board,
		all: [...[...todays].reverse(), ...natural.filter((tile) => !stays.has(tile))]
	};
};

/**
 * `arrivals` (see GuestsToday) with today's guests it doesn't have yet: those checked in (by
 * their check-in's `created`), then those tapped in (`pending`, in tap order). The same list when
 * there is nobody new.
 */
export const rememberArrivals = (
	arrivals: readonly string[],
	tiles: readonly GuestTile[],
	pending: readonly string[] = []
): readonly string[] => {
	const known = new Set(arrivals);
	const added = [
		...tiles
			.filter((tile) => tile.hereSince !== undefined && !known.has(tile.key))
			.sort((a, b) => (a.hereSince! < b.hereSince! ? -1 : a.hereSince! > b.hereSince! ? 1 : 0))
			.map((tile) => tile.key),
		...pending.filter((key) => !known.has(key))
	];
	return added.length ? [...arrivals, ...new Set(added)] : arrivals;
};

/**
 * How the board lays out `count` guests in a box `aspect` times as wide as it is high: two rows
 * of four for up to eight (the board never changes shape for fewer), and for more (guests here
 * today) the columns and rows that give the biggest square tiles, two rows at least. `gapX` and
 * `gapY` are the gaps between the tiles, as parts of the box's height.
 */
export const boardLayout = (
	count: number,
	aspect: number,
	gapX = 0.025,
	gapY = 0.03
): { columns: number; rows: number } => {
	if (count <= BOARD_SIZE || !(aspect > 0))
		return { columns: 4, rows: Math.max(2, Math.ceil(count / 4)) };
	let best = { columns: 4, rows: Math.ceil(count / 4), size: 0 };
	for (let rows = 2; rows <= Math.ceil(count / 4); rows++) {
		const columns = Math.max(4, Math.ceil(count / rows));
		const size = Math.min(
			(1 - (rows - 1) * gapY) / rows,
			(aspect - (columns - 1) * gapX) / columns
		);
		if (size > best.size) best = { columns, rows: Math.ceil(count / columns), size };
	}
	return { columns: best.columns, rows: best.rows };
};

export interface GuestSearch {
	/** the first `limit` guests found */
	tiles: GuestTile[];
	/** how many were found in all */
	found: number;
}

/**
 * The guests whose name has `text` in it (any case, with or without accents): those with a word
 * that starts with it first, then those that only contain it, each in the order of `all` (the
 * most recent first; see guestBoard). At most `limit` of them.
 */
export const searchGuests = (
	all: readonly GuestTile[],
	text: string,
	limit = BOARD_SIZE
): GuestSearch => {
	const query = searchKey(text);
	if (!query) return { tiles: [], found: 0 };
	const starts: GuestTile[] = [];
	const contains: GuestTile[] = [];
	for (const tile of all) {
		const name = searchKey(tile.label);
		let at = name.indexOf(query);
		if (at === -1) continue;
		let wordStart = false;
		for (; at !== -1 && !wordStart; at = name.indexOf(query, at + 1))
			wordStart = at === 0 || !/[\p{L}\p{N}]/u.test(name[at - 1]);
		(wordStart ? starts : contains).push(tile);
	}
	const found = [...starts, ...contains];
	return { tiles: found.slice(0, limit), found: found.length };
};

/**
 * `tiles` in the order of `keys` (an earlier order of them), and the guests it doesn't have after
 * them, as they come. The search keeps its results in the order the guests had when its text last
 * changed: a guest tapped there (their check-in on its way puts them first in guestBoard's `all`),
 * or checked in on another screen meanwhile, doesn't move, so the second tap of a double tap (or
 * a slow save) never lands on another guest.
 */
export const inOrderOf = (tiles: readonly GuestTile[], keys: readonly string[]): GuestTile[] => {
	const rank = new Map(keys.map((key, at) => [key, at]));
	return [
		...tiles
			.filter((tile) => rank.has(tile.key))
			.sort((a, b) => rank.get(a.key)! - rank.get(b.key)!),
		...tiles.filter((tile) => !rank.has(tile.key))
	];
};

// --- Any guests today? -----------------------------------------------------------------------

/**
 * The answer the guest screen shows: the saved `attendance.hasGuests` (true, false, or none),
 * except that a guest checked in today makes it Yes (check-ins are never hidden).
 */
export const guestAnswer = (saved: unknown, checkedIn: number): boolean | undefined =>
	checkedIn > 0 || saved === true ? true : saved === false ? false : undefined;

/** What tapping Yes or No saves: that answer, or none when it was the answer already. */
export const tappedAnswer = (saved: unknown, tapped: boolean): boolean | undefined =>
	saved === tapped ? undefined : tapped;

/**
 * Why the answer can't change to `to` (false: No, undefined: no answer) now, if it can't: while
 * a guest is checked in it stays Yes. (A Yes / No tap never takes a guest back.)
 */
export const answerProblem = (to: boolean | undefined, checkedIn: number): string | undefined => {
	if (to === true || checkedIn === 0) return undefined;
	// (one line on the guest screen, even at 800x600)
	return checkedIn === 1
		? 'A guest is checked in, so it stays Yes. Tap them to take them back first.'
		: 'Guests are checked in, so it stays Yes. Tap them to take them back first.';
};

// --- The Welcome screen ----------------------------------------------------------------------

/** Today's check-ins in the order they were made (the Welcome screen names them that way). */
export const inCheckInOrder = (today: readonly GuestDaily[]) => oldestFirst(today);

/** "Let's welcome Grandma Rose, Coach Carter and Officer Dan!" */
export const welcomeLine = (names: readonly string[]) => {
	if (names.length === 0) return "Let's welcome our guests!";
	if (names.length === 1) return `Let's welcome ${names[0]}!`;
	return `Let's welcome ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}!`;
};

// --- Add New Guest ---------------------------------------------------------------------------

/** The longest name a new guest can have, in characters (an emoji counts as one). */
export const GUEST_NAME_MAX = 60;

/** The name as it is saved: no spaces at the ends, and one space between words. */
export const cleanGuestName = (text: string) => text.replace(/\s+/g, ' ').trim();

const sameName = (a: string, b: string) =>
	cleanGuestName(a).toLocaleLowerCase() === cleanGuestName(b).toLocaleLowerCase();

/** The same name for Add New Guest: any case, with or without accents ("José" is "jose"). */
const sameShownName = (a: string, b: string) => searchKey(a) === searchKey(b);

/** The titles Add New Guest offers for a teacher (besides "No title", '', and one typed in). */
export const GUEST_TITLES = ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.'] as const;

/** The longest title Add New Guest's "Other…" takes, in characters. */
export const GUEST_TITLE_MAX = 20;

/** The pronoun a title goes with: Mr. is he; Mrs., Ms. and Miss are she; any other, none. */
export const titlePronoun = (title: string): GuestCheckInFields['pronoun'] => {
	const key = cleanGuestName(title).toLocaleLowerCase().replace(/\.$/, '');
	if (key === 'mr') return 'he';
	if (key === 'mrs' || key === 'ms' || key === 'miss') return 'she';
	return '';
};

/** Add New Guest's He / She: the one chosen, and whether it was tapped (not set by the title). */
export interface GuestPronoun {
	pronoun: GuestCheckInFields['pronoun'];
	byHand: boolean;
}

/**
 * He or She tapped: it is chosen (by hand), or, when it was the one chosen, nothing is (and a
 * title picked next may choose one again).
 */
export const tapPronoun = (now: GuestPronoun, tapped: 'he' | 'she'): GuestPronoun =>
	now.pronoun === tapped ? { pronoun: '', byHand: false } : { pronoun: tapped, byHand: true };

/**
 * Another title picked (or typed): its pronoun (Mr.: He; Mrs., Ms., Miss: She; any other: none),
 * unless He or She was tapped by hand: a title never changes that.
 */
export const pronounForTitle = (now: GuestPronoun, title: string): GuestPronoun =>
	now.byHand ? now : { pronoun: titlePronoun(title), byHand: false };

/** Who Add New Guest adds: a regular guest on the People page. */
export interface NewGuest {
	/** the name without the title, as typed (e.g. "Lopez") */
	name: string;
	role: Person['role'];
	/** the title (e.g. "Mr."); only a teacher's is saved */
	title: string;
	pronoun: GuestCheckInFields['pronoun'];
	/** the icon picked (its picture is copied to the person), or '' for none */
	icon: string;
}

/**
 * What Add did: the guest is added and checked in (no `problem`), or what went wrong. `made`: the
 * person it added to the People page, who isn't checked in yet (the next Add only checks them in).
 */
export interface NewGuestOutcome {
	problem?: string;
	made?: Person;
}

/** The title saved: a teacher's, without extra spaces; a student has none (like the People form). */
export const newGuestTitle = ({ role, title }: Pick<NewGuest, 'role' | 'title'>) =>
	role === 'teacher' ? cleanGuestName(title) : '';

/** The name the new guest is shown with, like the slides show people: "Mr. Lopez". */
export const newGuestShownName = (guest: Pick<NewGuest, 'name' | 'role' | 'title'>) =>
	displayName({ name: cleanGuestName(guest.name), title: newGuestTitle(guest) });

/** The People record Add New Guest creates (without the picture): an active regular guest. */
export const newGuestPersonFields = (guest: NewGuest): PersonFields => ({
	name: cleanGuestName(guest.name),
	role: guest.role,
	title: newGuestTitle(guest),
	pronoun: guest.pronoun,
	video_id: '',
	video_start: 0,
	video_end: 0,
	birthday: '',
	is_guest: true,
	active: true
});

/**
 * The board's tile for a regular guest Add New Guest just made (the board may not have them yet):
 * a tap checks them in like any regular guest, with the icon picked when PocketBase didn't take
 * it as their own picture (so the board still shows it).
 */
export const newPersonTile = (
	person: Person,
	icon: string,
	icons: ReadonlyMap<string, IconRecord>
): GuestTile => ({
	key: `person:${person.id}`,
	kind: 'regular',
	label: displayName(person),
	picture: guestPictureUrl(person, icons.get(icon)),
	person,
	fields: {
		name: displayName(person),
		pronoun: pronounOf(person),
		avatar: person.avatar || !icons.has(icon) ? '' : icon,
		person: person.id
	},
	lastSeen: ''
});

/** Someone else with the new guest's name: Add New Guest says so, but adds them all the same. */
export interface Namesake {
	/** a student or teacher (on their attendance page), or a regular guest with another title */
	person: Person;
	/** the regular guest's tile (check them in instead?) */
	tile?: GuestTile;
}

export type NewGuestName =
	/**
	 * The name can be used (`name`: as it is saved; `shownAs`: with the title). `visitor`: a one-off
	 * guest with that name came before (or today); `namesake`: someone else has the name.
	 */
	| { ok: true; name: string; shownAs: string; visitor?: GuestTile; namesake?: Namesake }
	/** it can't; `tile`: the regular guest with that name (check them in instead) */
	| { ok: false; problem: string; tile?: GuestTile };

/**
 * Checks the name typed for a new guest (`title`: the title saved with it), against every guest
 * the guest screen has (`tiles`) and everyone on the People page (`people`). The same name, with
 * the title, as a regular guest's: check them in instead. As an earlier visitor's: the same person?
 * (Someone new needs another name: see tellApartNote.) As an active student's or teacher's (or a
 * regular guest's without their title): said, but allowed. (Any case, with or without accents.)
 */
export const checkNewGuestName = (
	text: string,
	tiles: readonly GuestTile[],
	{ title = '', people = [] }: { title?: string; people?: readonly Person[] } = {}
): NewGuestName => {
	const name = cleanGuestName(text);
	if (!name) return { ok: false, problem: "Type the guest's name first." };
	if ([...name].length > GUEST_NAME_MAX)
		return {
			ok: false,
			problem: `That name is too long. Please keep it to ${GUEST_NAME_MAX} letters or fewer.`
		};
	const shownAs = displayName({ name, title: cleanGuestName(title) });
	const regular = tiles.find(
		(tile) => tile.kind === 'regular' && sameShownName(tile.label, shownAs)
	);
	if (regular)
		return {
			ok: false,
			problem: regular.checkIn
				? `${regular.label} is already here today: they are checked in.`
				: `${regular.label} is one of the regular guests already, so there's no need to add them.`,
			tile: regular
		};
	// a one-off guest with that name: the first one who isn't here, if there is one (the same
	// person, checked in with a tap?)
	const visitors = tiles.filter(
		(tile) => tile.kind === 'visitor' && sameShownName(tile.label, shownAs)
	);
	const visitor = visitors.find((tile) => !tile.checkIn) ?? visitors[0];
	// a student or teacher with that name (with or without the title), or a regular guest with
	// it and another title
	const sameAs = (person: Person) =>
		sameShownName(displayName(person), shownAs) || sameShownName(person.name, name);
	const student = people.find((person) => person.active && !person.is_guest && sameAs(person));
	const guest = tiles.find(
		(tile) => tile.kind === 'regular' && !!tile.person && sameShownName(tile.person.name, name)
	);
	const namesake: Namesake | undefined = student
		? { person: student }
		: guest?.person
			? { person: guest.person, tile: guest }
			: undefined;
	return {
		ok: true,
		name,
		shownAs,
		...(visitor && { visitor }),
		...(namesake && { namesake })
	};
};

/** What Add New Guest says about a namesake (see checkNewGuestName). */
export const namesakeNote = ({ person, tile }: Namesake) => {
	const who = displayName(person);
	if (tile)
		return tile.checkIn
			? `${who} (a regular guest) is here today. If this is someone else, you can still add them.`
			: `${who} is a regular guest already. If this is someone else, you can still add them.`;
	const page = person.role === 'teacher' ? 'teacher' : 'student';
	return `${who} is on the ${page} page already. If this is someone else, you can still add them.`;
};

/**
 * What Add New Guest asks when the teacher says the new guest isn't the earlier visitor with
 * their name (`visitor`: that name): to make the name different first. A regular guest with a
 * visitor's name takes that visitor's place on the guest screen (see guestBoardTiles: a visitor
 * added on the People page), so the earlier visitor would be gone from the board and the search.
 * A student has no title.
 */
export const tellApartNote = (visitor: string, role: Person['role']) =>
	`So the two can be told apart, please add ${role === 'teacher' ? 'a title, or ' : ''}something to the name (like “${cleanGuestName(visitor)} B.”).`;

/** What Add says while the new guest still has the earlier visitor's name (see tellApartNote). */
export const TELL_APART_FIRST =
	'Please change the name a little first, so the two can be told apart.';

/**
 * What is wrong with giving a new guest this picture (`avatar`: an icon id, or '' for the plain
 * one), if anything: a guest with the same name has it. Two guests with the same name need
 * different pictures, so the board (and a tap) can tell them apart.
 */
export const samePictureProblem = (
	name: string,
	avatar: string,
	tiles: readonly GuestTile[]
): string | undefined => {
	const other = tiles.find(
		(tile) => tile.kind === 'visitor' && sameName(tile.label, name) && tile.fields.avatar === avatar
	);
	if (!other) return undefined;
	return avatar
		? `The other ${other.label} has this picture. Please pick a different one, so the two can be told apart.`
		: `The other ${other.label} has the plain picture too. Please add something to the name (like “${cleanGuestName(name)} B.”), so the two can be told apart.`;
};

/** The pictures Add New Guest offers: the icons for guests that have a picture (live), full size. */
export const newGuestPictures = (icons: ReadonlyMap<string, IconRecord>): GuestIconOption[] =>
	guestIconOptions(new Map([...icons].filter(([, icon]) => !!icon.image)), 'full');

/** How many pictures Add New Guest shows at once: five rows of five. */
export const PICTURES_AT_ONCE = 25;

/** `list` in a random order (Fisher-Yates), with `random` like Math.random. */
export const shuffled = <T>(list: readonly T[], random: () => number = Math.random): T[] => {
	const out = [...list];
	for (let at = out.length - 1; at > 0; at--) {
		const other = Math.min(at, Math.floor(random() * (at + 1)));
		[out[at], out[other]] = [out[other], out[at]];
	}
	return out;
};

export interface PictureDeal {
	/** every picture there is (icon ids), in any order */
	choices: readonly string[];
	/**
	 * Pictures in use: the icons of today's check-ins and of the guests on the board. Others come
	 * first, so each guest looks different; these only fill up what is left.
	 */
	inUse?: ReadonlySet<string>;
	/** the pictures shown just before (🔄 Other pictures): others come first while there are some */
	previous?: readonly string[];
	/** the picture picked: it stays, in its place among `previous` (else first) */
	keep?: string;
	/** how many to show (PICTURES_AT_ONCE) */
	count?: number;
	/** like Math.random (injectable, for tests) */
	random?: () => number;
}

/**
 * A random set of pictures for Add New Guest, in a random order. The first time: pictures nobody
 * uses first, then those in use. Other pictures (with `previous`): those that weren't just shown
 * first (nobody's, then those in use), then those just shown (the same), so the button always
 * shows as many new ones as there are. With fewer pictures than `count`, all of them, shuffled.
 */
export const dealPictures = ({
	choices,
	inUse = new Set(),
	previous = [],
	keep,
	count = PICTURES_AT_ONCE,
	random = Math.random
}: PictureDeal): string[] => {
	const kept = keep && choices.includes(keep) ? keep : undefined;
	const shownBefore = new Set(previous);
	const tiers: string[][] = [[], [], [], []];
	for (const id of shuffled(choices, random)) {
		if (id === kept) continue;
		tiers[(shownBefore.has(id) ? 2 : 0) + (inUse.has(id) ? 1 : 0)].push(id);
	}
	const dealt = shuffled(tiers.flat().slice(0, Math.max(0, count - (kept ? 1 : 0))), random);
	if (kept) {
		const at = previous.indexOf(kept);
		dealt.splice(at === -1 ? 0 : Math.min(at, dealt.length), 0, kept);
	}
	return dealt;
};

/**
 * `dealt` topped up to `count` pictures (or as many as there are) when more pictures came since
 * it was dealt (icons turned on for guests while Add New Guest is open): the ones there stay where
 * they are, pictures gone meanwhile go, and the new ones are added in a random order (nobody's
 * first). The same list when there is nothing to add or take away.
 */
export const topUpPictures = ({
	dealt,
	choices,
	inUse = new Set(),
	count = PICTURES_AT_ONCE,
	random = Math.random
}: {
	dealt: readonly string[];
	choices: readonly string[];
	inUse?: ReadonlySet<string>;
	count?: number;
	random?: () => number;
}): readonly string[] => {
	const there = new Set(choices);
	const kept = dealt.filter((id) => there.has(id));
	const want = Math.min(count, choices.length);
	if (kept.length >= want) return kept.length === dealt.length ? dealt : kept;
	const shown = new Set(kept);
	const more = dealPictures({
		choices: choices.filter((id) => !shown.has(id)),
		inUse,
		count: want - kept.length,
		random
	});
	return [...kept, ...more];
};

/**
 * The check-in to keep instead of `record` (one just saved for a one-off guest without an icon),
 * if one of `others` is the same: the same day, name, and no icon or person, saved before it (or
 * at the same moment, with a smaller id). Two screens that tap such a guest at the same moment
 * both save one (the database only stops that for guests with an icon); each then keeps the
 * oldest, so only one is left.
 */
export const olderTwin = (
	record: GuestDaily,
	others: readonly GuestDaily[]
): GuestDaily | undefined => {
	if (record.avatar || record.person) return undefined;
	let first = record;
	for (const other of others) {
		if (other.id === record.id || other.avatar || other.person) continue;
		if (other.date !== record.date || other.name !== record.name) continue;
		const [a, b] = [other.created ?? '', first.created ?? ''];
		if (a < b || (a === b && other.id < first.id)) first = other;
	}
	return first === record ? undefined : first;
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
 * What the guest screen says when a tap didn't go through: `checkIn` (a guest who wasn't here),
 * `remove` (one who was), or `add` (Add New Guest's Add).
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
	// (Add New Guest saves a one-off guest: the database only allows the same name and icon once)
	if (
		action === 'add' &&
		Object.values(fields).some((field) => field?.code === 'validation_not_unique')
	)
		return `${name} with this picture is already checked in today. If this is someone else, please pick a different picture.`;
	if (action === 'checkIn' && fields.avatar?.code === 'validation_missing_rel_records')
		return `${name}'s picture was just deleted on the Icons page. Tap ${name} again to check them in with the plain picture.`;
	const message = guestCheckInError(name, error);
	return action === 'checkIn' && message === `Couldn't add ${name}. Please try again.`
		? `Couldn't check in ${name}. Please try again.`
		: message;
};

/** What Add New Guest says when PocketBase didn't add the new guest to the People page. */
export const newGuestError = (name: string, error: unknown): string => {
	if (isUnreachable(error))
		return `Can't reach PocketBase, so ${name} wasn't added. Please try again in a moment.`;
	return `Couldn't add ${name}. Please try again.`;
};

/** How the check-in of a guest Add New Guest just made went wrong (see newGuestCheckInProblem). */
export type NewGuestCheckIn =
	/** they are checked in already (e.g. tapped on another screen meanwhile) */
	| { done: true }
	/** they weren't; `gone`: they were deleted on the People page meanwhile (Add makes them again) */
	| { done: false; problem: string; gone: boolean };

/** Add New Guest made the person, but couldn't check them in: what to say, and what Add does next. */
export const newGuestCheckInProblem = (name: string, error: unknown): NewGuestCheckIn => {
	const fields = fieldErrors(error);
	if (Object.values(fields).some((field) => field?.code === 'validation_not_unique'))
		return { done: true };
	if (fields.person?.code === 'validation_missing_rel_records')
		return {
			done: false,
			gone: true,
			problem: `${name} was just deleted on the People page. Tap Add to add them again.`
		};
	return {
		done: false,
		gone: false,
		problem: isUnreachable(error)
			? `${name} is on the People page now, but isn't checked in: can't reach PocketBase. Tap “Try again” in a moment.`
			: `${name} is on the People page now, but couldn't be checked in. Tap “Try again” to check them in.`
	};
};
