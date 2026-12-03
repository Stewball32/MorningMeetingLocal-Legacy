import { describe, expect, it, vi } from 'vitest';

// A fake of the SDK, as far as the icon requests use it: getList answers how many records match.
const requests: { collection: string; options: Record<string, unknown> }[] = [];
const matches: Record<string, number> = {};
/** Records that point at icons, for the filters with several ids: "guest_dailies avatar" -> ids. */
const pointers: Record<string, string[]> = {};
const countPointers = (collection: string, filter: string) =>
	Object.entries(pointers)
		.filter(([key]) => key.startsWith(`${collection} `))
		.reduce((total, [key, ids]) => {
			const field = key.split(' ')[1];
			return total + ids.filter((id) => filter.includes(`${field} = "${id}"`)).length;
		}, 0);
vi.mock('#lib/pb/index.ts', () => ({
	pb: {
		filter: (expression: string, params: Record<string, string>) =>
			expression.replace(/\{:(\w+)\}/g, (_, key) => JSON.stringify(params[key])),
		collection: (collection: string) => ({
			getList: async (_page: number, _perPage: number, options: Record<string, unknown>) => {
				requests.push({ collection, options });
				const key = `${collection} ${options.filter}`;
				const totalItems = String(options.filter).includes('||')
					? countPointers(collection, String(options.filter))
					: (matches[key] ?? 0);
				return { totalItems, items: [] };
			}
		})
	},
	getPbImageUrl: (collectionId: string, recordId: string, file: string) =>
		`http://pb/api/files/${collectionId}/${recordId}/${file}`
}));

const { COUNT_CHUNK, countIconUses, countUsesOfIcons, iconPictureUrl } = await import('./icons.ts');

describe('countIconUses', () => {
	it('counts the guest check-ins and observances that point at the icon', async () => {
		matches['guest_dailies avatar = "mh7f9dlc7939t2o"'] = 12;
		matches['calendar_observances icon = "mh7f9dlc7939t2o"'] = 1;
		expect(await countIconUses('mh7f9dlc7939t2o')).toEqual({ guests: 12, calendar: 1 });
		// One tiny request each, never cancelled by the other (requestKey: null), and given up on
		// if PocketBase doesn't answer (signal).
		const signal = expect.any(AbortSignal);
		expect(requests.map((request) => request.options)).toEqual([
			{ filter: 'avatar = "mh7f9dlc7939t2o"', fields: 'id', requestKey: null, signal },
			{ filter: 'icon = "mh7f9dlc7939t2o"', fields: 'id', requestKey: null, signal }
		]);
		expect(await countIconUses('somethingelse12')).toEqual({ guests: 0, calendar: 0 });
	});
});

describe('countUsesOfIcons', () => {
	it('counts what uses any of many icons in a few requests, a chunk of ids each', async () => {
		requests.length = 0;
		const ids = Array.from(
			{ length: COUNT_CHUNK + 5 },
			(_, index) => `id${String(index).padStart(13, '0')}`
		);
		// two check-ins with the first icon, one with the last; an observance with the 41st
		pointers['guest_dailies avatar'] = [ids[0], ids[0], ids.at(-1) ?? ''];
		pointers['calendar_observances icon'] = [ids[COUNT_CHUNK]];
		expect(await countUsesOfIcons(ids)).toEqual({ guests: 3, calendar: 1 });
		// two chunks for each use
		expect(requests.map((request) => request.collection)).toEqual([
			'guest_dailies',
			'guest_dailies',
			'calendar_observances',
			'calendar_observances'
		]);
		const first = String(requests[0].options.filter);
		expect(first.split(' || ')).toHaveLength(COUNT_CHUNK);
		expect(first.startsWith(`avatar = "${ids[0]}" || avatar = "${ids[1]}"`)).toBe(true);
		expect(String(requests[1].options.filter).split(' || ')).toHaveLength(5);
	});

	it('asks nothing for no icons', async () => {
		requests.length = 0;
		expect(await countUsesOfIcons([])).toEqual({ guests: 0, calendar: 0 });
		expect(requests).toEqual([]);
	});
});

describe('iconPictureUrl', () => {
	const icon = { collectionId: 'pbc_423132189', id: 'mh7f9dlc7939t2o', image: 'rocket.png' };

	it('points at the picture, or a small copy of it', () => {
		expect(iconPictureUrl(icon)).toBe(
			'http://pb/api/files/pbc_423132189/mh7f9dlc7939t2o/rocket.png'
		);
		expect(iconPictureUrl(icon, '100x100')).toBe(
			'http://pb/api/files/pbc_423132189/mh7f9dlc7939t2o/rocket.png?thumb=100x100'
		);
	});

	it("is '' without a picture (never a URL that can't load)", () => {
		expect(iconPictureUrl({ ...icon, image: '' }, '100x100')).toBe('');
	});
});
