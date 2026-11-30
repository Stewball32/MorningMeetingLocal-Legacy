// What a pad reads from PocketBase, and how live changes are applied to it (design F1). Pads only
// read: they never write class_dailies (findPointer, never getClassDaily, which would create the
// record), people or attendance. Their only writes are answers (answers.ts).
//
// Each request asks for the fields the pad uses, and gives up after READ_TIMEOUT_MS, so a request
// that never gets an answer (the Pi's Wi-Fi) ends as an error and is tried again.

import type { RecordModel } from 'pocketbase';
import { isISOString } from '#lib';
import { isNotFound, pb } from '#lib/pb/index.ts';
import type { ClassDaily, GuestDaily, IconRecord, Person, PersonDaily } from '#lib/pb/types.ts';

/** A pad's reads give up after this long (then they are tried again). */
export const READ_TIMEOUT_MS = 10_000;

/** The open question's record: today's class_dailies with only what a pad needs. */
export const POINTER_FIELDS = 'id,date,updated,pads';
export const PERSON_DAILY_FIELDS = 'id,date,person,here,updated';
export const PEOPLE_FIELDS =
	'id,collectionId,collectionName,name,title,role,pronoun,avatar,is_guest,active,updated';
/** `name` is the name typed at check-in: the only one an earlier visitor has. */
export const GUEST_DAILY_FIELDS =
	'id,collectionId,collectionName,date,name,person,avatar,created,updated';

/** Today's class_dailies record as a pad reads it: the open question is in `pads.now`. */
export type Pointer = RecordModel & Pick<ClassDaily, 'date' | 'pads'> & { updated?: string };

const readOptions = () => ({ requestKey: null, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });

const checkDate = (date: string) => {
	if (!isISOString(date)) throw new Error(`Invalid date string: ${date}`);
};

/** Today's class_dailies record (only its pointer fields), or null when there is none yet. */
export const findPointer = async (date: string): Promise<Pointer | null> => {
	checkDate(date);
	try {
		return await pb
			.collection('class_dailies')
			.getFirstListItem<Pointer>(pb.filter('date = {:date}', { date }), {
				sort: 'created,id',
				fields: POINTER_FIELDS,
				...readOptions()
			});
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
};

/** Everyone (active or not), by name like getAllPeople. */
export const listPadPeople = async (): Promise<Person[]> =>
	await pb
		.collection('people')
		.getFullList<Person>({ sort: 'name', fields: PEOPLE_FIELDS, ...readOptions() });

/** The day's attendance records. */
export const listPersonDailies = async (date: string): Promise<PersonDaily[]> => {
	checkDate(date);
	return await pb.collection('people_dailies').getFullList<PersonDaily>({
		filter: pb.filter('date = {:date}', { date }),
		sort: '-created',
		fields: PERSON_DAILY_FIELDS,
		...readOptions()
	});
};

/** The day's guest check-ins. */
export const listTodaysGuests = async (date: string): Promise<GuestDaily[]> => {
	checkDate(date);
	return await pb.collection('guest_dailies').getFullList<GuestDaily>({
		filter: pb.filter('date = {:date}', { date }),
		sort: 'created',
		fields: GUEST_DAILY_FIELDS,
		...readOptions()
	});
};

/** What a pad needs of an icon: its picture. */
export const ICON_FIELDS = 'id,collectionId,collectionName,name,image';

/** Every icon by id (a guest's picture can be any icon picked at check-in). */
export const loadIcons = async (): Promise<Map<string, IconRecord>> => {
	const icons = await pb
		.collection('icons')
		.getFullList<IconRecord>({ sort: 'name', fields: ICON_FIELDS, ...readOptions() });
	return new Map(icons.map((icon) => [icon.id, icon]));
};

/** The requests a pad makes (a test passes fakes). */
export interface PadRequests {
	findPointer: typeof findPointer;
	listPeople: typeof listPadPeople;
	listPersonDailies: typeof listPersonDailies;
	listGuests: typeof listTodaysGuests;
	loadIcons: typeof loadIcons;
}

export const padRequests: PadRequests = {
	findPointer,
	listPeople: listPadPeople,
	listPersonDailies,
	listGuests: listTodaysGuests,
	loadIcons
};

// --- Live changes ---------------------------------------------------------------------------------

/** The newer of two versions of a record: the larger `updated` wins; on a tie, the incoming one. */
const newest = <T extends RecordModel>(known: T | undefined, incoming: T): T =>
	known && String(known.updated ?? '') > String(incoming.updated ?? '') ? known : incoming;

/** Records by id. */
export const byId = <T extends RecordModel>(records: Iterable<T>): Map<string, T> => {
	const map = new Map<string, T>();
	for (const record of records) map.set(record.id, newest(map.get(record.id), record));
	return map;
};

/**
 * A live change applied to records by id (a new Map): a `delete` removes the record whatever its
 * `updated` (records are never deleted and created again under the same id); a create or update
 * keeps the newer of the two versions (PocketBase sends each message from its own goroutine, so
 * they can come out of order).
 */
export const applyChange = <T extends RecordModel>(
	records: ReadonlyMap<string, T>,
	action: string,
	record: T
): Map<string, T> => {
	const next = new Map(records);
	if (action === 'delete') next.delete(record.id);
	else if (action === 'create' || action === 'update')
		next.set(record.id, newest(next.get(record.id), record));
	return next;
};

/** Today's attendance by person (the newest record of each), as the board's dailyMap. */
export const dailyMapOf = (dailies: ReadonlyMap<string, PersonDaily>): Map<string, PersonDaily> => {
	const map = new Map<string, PersonDaily>();
	for (const daily of dailies.values()) map.set(daily.person, newest(map.get(daily.person), daily));
	return map;
};

// PocketBase sorts `name` with SQLite's binary collation: comparing UTF-16 code units gives the
// same order (as applyPersonEvent in #lib/slides/people.ts). Same names: by id, so it is stable.
const byName = (a: Person, b: Person) =>
	a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** Everyone, by name (the board's order of students and of teachers). */
export const peopleByName = (people: ReadonlyMap<string, Person>): Person[] =>
	[...people.values()].sort(byName);

/** True when a check-in names an icon the pad doesn't have (added on the Icons page since). */
export const missingIcon = (
	guests: Iterable<Pick<GuestDaily, 'avatar'>>,
	icons: ReadonlyMap<string, unknown>
) => [...guests].some((guest) => !!guest.avatar && !icons.has(guest.avatar));
