import { describe, expect, it, vi } from 'vitest';
import {
	addressQuery,
	PAD_STORAGE_KEY,
	readAddress,
	readStored,
	resolveIdentity,
	startAddress,
	storedAddress,
	toStore,
	writeStored,
	type PadAddress,
	type PadLists
} from './identity.ts';
import {
	ann,
	dailyMapOf,
	DAILIES,
	danIn,
	dee,
	GUESTS,
	kay,
	old,
	PEOPLE,
	person,
	rose,
	roseIn,
	TODAY,
	yesterdaysIn
} from './testFixtures.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const params = (query: string) => new URLSearchParams(query);

/** A Storage in memory. */
const memory = (initial: Record<string, string> = {}) => {
	const items = new Map(Object.entries(initial));
	return {
		items,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value)
	};
};

const lists = (fields: Partial<PadLists> = {}): PadLists => ({
	people: PEOPLE,
	dailyMap: dailyMapOf(DAILIES),
	guestDailies: GUESTS,
	today: TODAY,
	...fields
});

describe('the address', () => {
	it('reads ?me, ?helper, ?guest and ?who', () => {
		expect(readAddress(params('me=ann'))).toEqual({ kind: 'me', id: 'ann' });
		expect(readAddress(params('helper'))).toEqual({ kind: 'helper' });
		expect(readAddress(params('guest=gdaninxxxxxxxx'))).toEqual({
			kind: 'guest',
			id: 'gdaninxxxxxxxx'
		});
		expect(readAddress(params('who'))).toEqual({ kind: 'who' });
		expect(readAddress(params(''))).toEqual({ kind: 'none' });
	});

	it("lets ?who win (Not me), and ignores what can't be a record id", () => {
		expect(readAddress(params('who&me=ann'))).toEqual({ kind: 'who' });
		expect(readAddress(params('me=ann&helper'))).toEqual({ kind: 'me', id: 'ann' });
		expect(readAddress(params('me=a%20b'))).toEqual({ kind: 'none' });
		expect(readAddress(params('me='))).toEqual({ kind: 'none' });
		expect(readAddress(params('guest=../x'))).toEqual({ kind: 'none' });
	});

	it('writes each address as its query', () => {
		const addresses: PadAddress[] = [
			{ kind: 'me', id: 'ann' },
			{ kind: 'guest', id: 'g1' },
			{ kind: 'helper' },
			{ kind: 'who' }
		];
		for (const address of addresses)
			expect(readAddress(params(addressQuery(address).slice(1)))).toEqual(address);
		expect(addressQuery({ kind: 'none' })).toBe('');
	});
});

describe('the stored copy', () => {
	it('keeps a student, a teacher or Helper, never a guest', () => {
		expect(toStore({ kind: 'me', id: 'ann' })).toEqual({ me: 'ann' });
		expect(toStore({ kind: 'helper' })).toEqual({ helper: true });
		expect(toStore({ kind: 'guest', id: 'g1' })).toBeNull();
		expect(toStore({ kind: 'who' })).toBeNull();
	});

	it('reads back what was written, and nothing else', () => {
		const storage = memory();
		expect(readStored(storage)).toBeNull();
		expect(writeStored(storage, { me: 'ann' })).toBe(true);
		expect(storage.items.get(PAD_STORAGE_KEY)).toBe('{"me":"ann"}');
		expect(readStored(storage)).toEqual({ me: 'ann' });
		writeStored(storage, { helper: true });
		expect(readStored(storage)).toEqual({ helper: true });
		for (const junk of ['not json', '"ann"', '{"guest":"g1"}', '{"me":"a b"}', 'null'])
			expect(readStored(memory({ [PAD_STORAGE_KEY]: junk }))).toBeNull();
	});

	it("is safe when storage can't be used (a Private tab, storage switched off)", () => {
		const throwing = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(readStored(throwing)).toBeNull();
		expect(writeStored(throwing, { me: 'ann' })).toBe(false);
		expect(readStored(undefined)).toBeNull();
		expect(writeStored(undefined, { me: 'ann' })).toBe(false);
	});
});

describe('where a pad starts', () => {
	it('takes the address first', () => {
		expect(startAddress({ kind: 'me', id: 'bo' }, { me: 'ann' })).toEqual({
			address: { kind: 'me', id: 'bo' }
		});
		expect(startAddress({ kind: 'who' }, { me: 'ann' })).toEqual({ address: { kind: 'who' } });
		expect(startAddress({ kind: 'guest', id: 'g1' }, { me: 'ann' })).toEqual({
			address: { kind: 'guest', id: 'g1' }
		});
	});

	it('then the stored copy, rewritten into the address', () => {
		expect(startAddress({ kind: 'none' }, { me: 'ann' })).toEqual({
			address: { kind: 'me', id: 'ann' },
			rewrite: '?me=ann'
		});
		expect(startAddress({ kind: 'none' }, { helper: true })).toEqual({
			address: { kind: 'helper' },
			rewrite: '?helper'
		});
	});

	it('then "Who are you?"', () => {
		expect(startAddress({ kind: 'none' }, null)).toEqual({ address: { kind: 'who' } });
	});
});

describe('who the pad is today', () => {
	it('is the student or teacher the address names', () => {
		expect(resolveIdentity({ kind: 'me', id: 'ann' }, lists())).toEqual({
			mode: 'me',
			answerer: { person: ann }
		});
		expect(resolveIdentity({ kind: 'me', id: 'kay' }, lists())).toEqual({
			mode: 'me',
			answerer: { person: kay }
		});
		expect(resolveIdentity({ kind: 'helper' }, lists())).toEqual({ mode: 'helper' });
		expect(resolveIdentity({ kind: 'who' }, lists())).toEqual({ mode: 'who' });
		expect(resolveIdentity({ kind: 'none' }, lists())).toEqual({ mode: 'who' });
	});

	it('keeps a child marked absent (their pad says they are marked not here)', () => {
		expect(resolveIdentity({ kind: 'me', id: 'dee' }, lists())).toEqual({
			mode: 'me',
			answerer: { person: dee }
		});
	});

	it('is "Who are you?" for someone missing, inactive or now a guest, with no fallback', () => {
		expect(resolveIdentity({ kind: 'me', id: 'nobody' }, lists())).toEqual({ mode: 'who' });
		expect(resolveIdentity({ kind: 'me', id: old.id }, lists())).toEqual({ mode: 'who' });
		expect(resolveIdentity({ kind: 'me', id: rose.id }, lists())).toEqual({ mode: 'who' });
		const nowGuest = person('ann', { is_guest: true });
		expect(
			resolveIdentity(
				{ kind: 'me', id: 'ann' },
				lists({ people: PEOPLE.map((p) => (p.id === 'ann' ? nowGuest : p)) })
			)
		).toEqual({ mode: 'who' });
	});

	it("is a guest as today's check-in, People guest or earlier visitor", () => {
		expect(resolveIdentity({ kind: 'guest', id: roseIn.id }, lists())).toEqual({
			mode: 'me',
			answerer: { guest: roseIn }
		});
		expect(resolveIdentity({ kind: 'guest', id: danIn.id }, lists())).toEqual({
			mode: 'me',
			answerer: { guest: danIn }
		});
	});

	it('is "Who are you?" for a guest on the next day, taken back or hidden', () => {
		// yesterday's check-in (the pad's list would leave it out anyway)
		expect(
			resolveIdentity(
				{ kind: 'guest', id: yesterdaysIn.id },
				lists({ guestDailies: [...GUESTS, yesterdaysIn] })
			)
		).toEqual({ mode: 'who' });
		// the same check-in, the pad's clock past midnight
		expect(
			resolveIdentity({ kind: 'guest', id: danIn.id }, lists({ today: '2026-12-01' }))
		).toEqual({ mode: 'who' });
		// taken back on the guest screen
		expect(
			resolveIdentity({ kind: 'guest', id: danIn.id }, lists({ guestDailies: [roseIn] }))
		).toEqual({ mode: 'who' });
		// hidden: their People record switched off
		expect(
			resolveIdentity(
				{ kind: 'guest', id: roseIn.id },
				lists({ people: PEOPLE.map((p) => (p.id === 'rose' ? { ...rose, active: false } : p)) })
			)
		).toEqual({ mode: 'who' });
	});

	it("lends a child's iPad to a guest and comes back to the child (the stored copy is kept)", () => {
		const storage = memory();
		// set up for Ann: "Yes, that's me!"
		writeStored(storage, toStore({ kind: 'me', id: 'ann' })!);
		// Not me: the address says who, the copy stays
		expect(startAddress(readAddress(params('who')), readStored(storage)).address).toEqual({
			kind: 'who'
		});
		// the guest picks themselves: only the address changes
		const guest: PadAddress = { kind: 'guest', id: danIn.id };
		expect(toStore(guest)).toBeNull();
		expect(resolveIdentity(guest, lists())).toEqual({ mode: 'me', answerer: { guest: danIn } });
		// /pad typed fresh: Ann again
		const fresh = startAddress(readAddress(params('')), readStored(storage));
		expect(fresh).toEqual({ address: { kind: 'me', id: 'ann' }, rewrite: '?me=ann' });
		expect(resolveIdentity(fresh.address, lists())).toEqual({
			mode: 'me',
			answerer: { person: ann }
		});
		expect(storedAddress({ me: 'ann' })).toEqual({ kind: 'me', id: 'ann' });
	});
});
