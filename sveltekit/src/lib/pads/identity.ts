// Who a pad is: its Safari address keeps it, with a copy on the device (design F4).
//
// - The address is the main copy: `/pad?me=<person id>` (a student or teacher), `/pad?helper`
//   (answering for others), `/pad?guest=<check-in id>` (a guest, for that day only) or `/pad?who`
//   ("Who are you?", what Not me goes to). A reload, a crash or a Wi-Fi blip comes back as the
//   same person, and a bookmark opens as its owner.
// - localStorage['mm-pad'] is the fallback (`{ me }` or `{ helper: true }`), so `/pad` typed fresh
//   on that device returns to the same person: the address is then rewritten to say it. A guest
//   is never stored, so a child's iPad lent to a guest still knows its child; Not me doesn't clear
//   it either. It is only replaced when a student, a teacher or Helper is picked.
// - Precedence: the address, then the stored copy, then "Who are you?". A person or check-in the
//   address names that can't be found shows "Who are you?", never the stored copy.
// - A guest is resolved against today's check-ins only (the pad keeps today's), through
//   guestAnswerers, so it must be one the guest screen shows. Another day's, one taken back, or
//   one now hidden shows "Who are you?".

import type { GuestDaily, Person, PersonDaily } from '#lib/pb/types.ts';
import { guestAnswerers, listedPeople, type Answerer } from './protocol.ts';

/** The device's copy of who it is (never a guest). */
export const PAD_STORAGE_KEY = 'mm-pad';

/** What an address (or the stored copy) says the pad is. */
export type PadAddress =
	| { kind: 'me'; id: string }
	| { kind: 'guest'; id: string }
	| { kind: 'helper' }
	| { kind: 'who' }
	/** a bare `/pad`: the stored copy decides */
	| { kind: 'none' };

/** The stored copy. */
export type StoredPad = { me: string } | { helper: true };

/** PocketBase record ids: what `me` and `guest` may be (anything else is ignored). */
const RECORD_ID = /^[a-z0-9]{1,30}$/i;

/**
 * What the address's query says. `?who` wins (Not me), then `?me`, `?guest` and `?helper`. A `me`
 * or `guest` that can't be a record id counts as not given.
 */
export const readAddress = (params: Pick<URLSearchParams, 'get' | 'has'>): PadAddress => {
	if (params.has('who')) return { kind: 'who' };
	const me = params.get('me');
	if (me && RECORD_ID.test(me)) return { kind: 'me', id: me };
	const guest = params.get('guest');
	if (guest && RECORD_ID.test(guest)) return { kind: 'guest', id: guest };
	if (params.has('helper')) return { kind: 'helper' };
	return { kind: 'none' };
};

/** The query that says `address` ('' for none): `?me=<id>`, `?helper`, `?guest=<id>`, `?who`. */
export const addressQuery = (address: PadAddress): '' | `?${string}` => {
	switch (address.kind) {
		case 'me':
			return `?me=${encodeURIComponent(address.id)}`;
		case 'guest':
			return `?guest=${encodeURIComponent(address.id)}`;
		case 'helper':
			return '?helper';
		case 'who':
			return '?who';
		case 'none':
			return '';
	}
};

/** The same address: what the page would show is the same. */
export const sameAddress = (a: PadAddress, b: PadAddress) => addressQuery(a) === addressQuery(b);

/**
 * The stored copy, or null when there is none (or it can't be read: storage switched off, a
 * Private tab, something else written there).
 */
export const readStored = (storage: Pick<Storage, 'getItem'> | undefined): StoredPad | null => {
	try {
		const value: unknown = JSON.parse(storage?.getItem(PAD_STORAGE_KEY) ?? 'null');
		if (typeof value !== 'object' || value === null) return null;
		const { me, helper } = value as { me?: unknown; helper?: unknown };
		if (typeof me === 'string' && RECORD_ID.test(me)) return { me };
		if (helper === true) return { helper: true };
		return null;
	} catch {
		return null;
	}
};

/**
 * Keeps `stored` as the device's copy. Never a guest (the type has no room for one). False when it
 * couldn't be written (Safari's Private tabs refuse): the address still has it.
 */
export const writeStored = (
	storage: Pick<Storage, 'setItem'> | undefined,
	stored: StoredPad
): boolean => {
	try {
		storage?.setItem(PAD_STORAGE_KEY, JSON.stringify(stored));
		return !!storage;
	} catch {
		return false;
	}
};

/** The address the stored copy stands for. */
export const storedAddress = (stored: StoredPad): PadAddress =>
	'me' in stored ? { kind: 'me', id: stored.me } : { kind: 'helper' };

/** The stored copy an address should leave (only a student, teacher or Helper; never a guest). */
export const toStore = (address: PadAddress): StoredPad | null =>
	address.kind === 'me' ? { me: address.id } : address.kind === 'helper' ? { helper: true } : null;

/**
 * Where a pad starts: the address if it names someone (or "Who are you?"), else the stored copy,
 * else "Who are you?". `rewrite` is the query to put in the address (replacing the history entry)
 * when it came from the stored copy, so the next reload has it there.
 */
export const startAddress = (
	fromUrl: PadAddress,
	stored: StoredPad | null
): { address: PadAddress; rewrite?: string } => {
	if (fromUrl.kind !== 'none') return { address: fromUrl };
	if (!stored) return { address: { kind: 'who' } };
	const address = storedAddress(stored);
	return { address, rewrite: addressQuery(address) };
};

/** What a pad shows for its address, with today's lists. */
export type PadIdentity =
	| { mode: 'who' }
	| { mode: 'helper' }
	/** a student or teacher (their own pad), or a guest for today (as their check-in) */
	| { mode: 'me'; answerer: Answerer };

/** The pad's lists for today, as the pad keeps them (padLive). */
export interface PadLists {
	/** everyone, active or not */
	people: readonly Person[];
	/** today's attendance by person id */
	dailyMap: ReadonlyMap<string, Pick<PersonDaily, 'here'>>;
	/** today's check-ins (any other day's are left out here too) */
	guestDailies: readonly GuestDaily[];
	/** the pad's today (YYYY-MM-DD) */
	today: string;
}

/**
 * What the pad shows for `address`. A `me` must be an active student or teacher (absent ones
 * too: their pad says they're marked not here); a `guest` must be one of today's check-ins the
 * guest screen shows, and checked in today. Anything else, a bare address included, shows "Who
 * are you?".
 */
export const resolveIdentity = (address: PadAddress, lists: PadLists): PadIdentity => {
	if (address.kind === 'helper') return { mode: 'helper' };
	if (address.kind === 'me') {
		const { students, teachers, away } = listedPeople(lists.people, lists.dailyMap);
		const person = [...students, ...teachers, ...away].find((p) => p.id === address.id);
		return person ? { mode: 'me', answerer: { person } } : { mode: 'who' };
	}
	if (address.kind === 'guest') {
		const peopleById = new Map(lists.people.map((person) => [person.id, person]));
		const todays = lists.guestDailies.filter((guest) => guest.date === lists.today);
		const answerer = guestAnswerers(todays, peopleById).find(
			(guest) => guest.guest?.id === address.id
		);
		return answerer ? { mode: 'me', answerer } : { mode: 'who' };
	}
	return { mode: 'who' };
};
