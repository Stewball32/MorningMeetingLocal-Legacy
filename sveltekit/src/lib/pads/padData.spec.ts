import { ClientResponseError } from 'pocketbase';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuestDaily, Person, PersonDaily } from '#lib/pb/types.ts';
import { ann, bo, daily, danIn, person, roseIn } from './testFixtures.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

// PocketBase faked: every request is recorded, and answered by `answer`
const requests: { collection: string; method: string; args: unknown[] }[] = [];
let answer: (method: string, collection: string) => unknown = () => [];
vi.mock('#lib/pb/index.ts', () => ({
	pb: {
		filter: (expression: string, params: Record<string, string>) =>
			expression.replace(/\{:(\w+)\}/g, (_, key) => JSON.stringify(params[key])),
		collection: (collection: string) => {
			const call =
				(method: string) =>
				async (...args: unknown[]) => {
					requests.push({ collection, method, args });
					const value = answer(method, collection);
					if (value instanceof Error) throw value;
					return value;
				};
			return { getFirstListItem: call('getFirstListItem'), getFullList: call('getFullList') };
		}
	},
	isNotFound: (error: unknown) => (error as { status?: number } | null)?.status === 404
}));

const {
	applyChange,
	byId,
	dailyMapOf,
	findPointer,
	listPadPeople,
	listPersonDailies,
	listTodaysGuests,
	loadIcons,
	missingIcon,
	peopleByName,
	POINTER_FIELDS
} = await import('./padData.ts');

beforeEach(() => {
	requests.length = 0;
	answer = () => [];
});

describe("a pad's reads", () => {
	it("reads today's pointer with only its fields, and gives null when there is none", async () => {
		const record = { id: 'c1', date: '2026-11-30', updated: 'u', pads: null };
		answer = () => record;
		expect(await findPointer('2026-11-30')).toBe(record);
		expect(requests[0]).toMatchObject({ collection: 'class_dailies', method: 'getFirstListItem' });
		expect(requests[0].args[0]).toBe('date = "2026-11-30"');
		expect(requests[0].args[1]).toMatchObject({ fields: POINTER_FIELDS, requestKey: null });
		expect((requests[0].args[1] as { signal: unknown }).signal).toBeInstanceOf(AbortSignal);
		answer = () => new ClientResponseError({ status: 404 });
		expect(await findPointer('2026-11-30')).toBeNull();
	});

	it('throws when PocketBase can\'t be reached (never taken for "no question")', async () => {
		answer = () => new ClientResponseError({ status: 0 });
		await expect(findPointer('2026-11-30')).rejects.toMatchObject({ status: 0 });
		await expect(findPointer('30-11-2026')).rejects.toThrow('Invalid date');
	});

	it('reads people, attendance, check-ins and icons with their fields and a timeout', async () => {
		answer = (method, collection) => (collection === 'icons' ? [{ id: 'frog' }] : []);
		await listPadPeople();
		await listPersonDailies('2026-11-30');
		await listTodaysGuests('2026-11-30');
		const icons = await loadIcons();
		expect(icons.get('frog')).toEqual({ id: 'frog' });
		expect(requests.map((r) => r.collection)).toEqual([
			'people',
			'people_dailies',
			'guest_dailies',
			'icons'
		]);
		for (const request of requests) {
			const options = request.args[0] as { fields: string; signal: unknown };
			expect(options.fields).toMatch(/^id,/);
			expect(options.signal).toBeInstanceOf(AbortSignal);
		}
		expect((requests[1].args[0] as { filter: string }).filter).toBe('date = "2026-11-30"');
		expect((requests[2].args[0] as { fields: string }).fields).toContain('name');
	});
});

describe('live changes', () => {
	const v = (updated: string, fields: Partial<Person> = {}) =>
		person('ann', { updated, ...fields });

	it('keeps the newest version of a record, whatever order they come in', () => {
		let map = byId([v('2026-11-30 09:00:01.000Z', { name: 'Ann' })]);
		map = applyChange(map, 'update', v('2026-11-30 09:00:03.000Z', { name: 'Annie' }));
		map = applyChange(map, 'update', v('2026-11-30 09:00:02.000Z', { name: 'Old news' }));
		expect(map.get('ann')?.name).toBe('Annie');
		// on a tie, the incoming one
		map = applyChange(map, 'update', v('2026-11-30 09:00:03.000Z', { name: 'Ann B.' }));
		expect(map.get('ann')?.name).toBe('Ann B.');
	});

	it('removes a deleted record whatever its updated, and ignores other actions', () => {
		const map = byId([ann, bo]);
		const after = applyChange(map, 'delete', { ...ann, updated: '2000-01-01 00:00:00.000Z' });
		expect([...after.keys()]).toEqual(['bo']);
		expect(map.size).toBe(2); // a new map, the old one unchanged
		expect(applyChange(map, 'something', ann)).toEqual(map);
	});

	it("gives today's attendance by person, the newest record of each", () => {
		const older = daily('ann', 'absent', { id: 'd1', updated: '2026-11-30 08:00:00.000Z' });
		const newer = daily('ann', 'present', { id: 'd2', updated: '2026-11-30 08:05:00.000Z' });
		const map = dailyMapOf(byId<PersonDaily>([newer, older, daily('bo', 'present')]));
		expect(map.get('ann')?.here).toBe('present');
		expect(map.get('bo')?.here).toBe('present');
	});

	it('sorts everyone by name like PocketBase (binary), the same names by id', () => {
		const people = byId([
			person('z1', { name: 'bob' }),
			person('a1', { name: 'Zed' }),
			person('b2', { name: 'Ann' }),
			person('b1', { name: 'Ann' })
		]);
		expect(peopleByName(people).map((p) => p.id)).toEqual(['b1', 'b2', 'a1', 'z1']);
	});

	it('notices a check-in naming an icon the pad does not have', () => {
		const icons = new Map([['frog', {}]]);
		expect(missingIcon([roseIn, danIn], icons)).toBe(false);
		expect(missingIcon([{ avatar: 'owl' } as GuestDaily], icons)).toBe(true);
		expect(missingIcon([{ avatar: '' } as GuestDaily], new Map())).toBe(false);
	});
});
