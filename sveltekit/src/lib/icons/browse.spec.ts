import { describe, expect, it } from 'vitest';
import type { IconRecord } from '#lib/pb/types.ts';
import {
	compareIcons,
	countFacets,
	dropFromView,
	filterIcons,
	isFiltered,
	makeView,
	matchesFilter,
	NO_FILTER,
	placeFirst,
	syncView,
	USE_FILTERS,
	viewTiles,
	type IconFilter
} from './browse.ts';

let next = 0;
function icon(fields: Partial<IconRecord> = {}): IconRecord {
	next++;
	return {
		id: `icon${String(next).padStart(11, '0')}`,
		collectionId: 'pbc_423132189',
		collectionName: 'icons',
		name: `Icon ${next}`,
		image: 'pic.png',
		for_guests: false,
		for_calendar: false,
		category: '',
		created: `2026-01-01 00:00:${String(next % 60).padStart(2, '0')}.000Z`,
		...fields
	} as IconRecord;
}

const filter = (change: Partial<IconFilter> = {}): IconFilter => ({ ...NO_FILTER, ...change });
const names = (icons: readonly IconRecord[]) => icons.map((each) => each.name);

const fox = icon({ name: 'Fox', category: 'animals', for_guests: true, created: '2026-01-03' });
const firefly = icon({ name: 'Firefly', category: 'animals', created: '2026-01-05' });
const cafe = icon({ name: 'Café', category: 'places', for_calendar: true, created: '2026-01-02' });
const tree = icon({
	name: 'Christmas Tree',
	category: 'events',
	for_guests: true,
	for_calendar: true,
	created: '2026-01-04'
});
const mine = icon({ name: 'our class pet', category: '', created: '2026-01-01' });
const odd = icon({ name: 'T-Rex', category: 'dinosaurs', created: '2026-01-06' });
const all = [fox, firefly, cafe, tree, mine, odd];

describe('the "Used for" choices', () => {
	it('are All, one per use (from USES), and Not used', () => {
		expect(USE_FILTERS.map((choice) => [choice.key, choice.label])).toEqual([
			['all', 'All'],
			['guests', 'Guests'],
			['calendar', 'Calendar'],
			['unused', 'Not used']
		]);
	});
});

describe('filterIcons', () => {
	it('shows every icon by name, any case, numbers by value', () => {
		const two = icon({ name: 'Icon 2' });
		const ten = icon({ name: 'Icon 10' });
		const apple = icon({ name: 'apple' });
		const zebra = icon({ name: 'Zebra' });
		expect(names(filterIcons([zebra, ten, apple, two], filter()))).toEqual([
			'apple',
			'Icon 2',
			'Icon 10',
			'Zebra'
		]);
		expect(names(filterIcons(all, filter()))).toEqual([
			'Café',
			'Christmas Tree',
			'Firefly',
			'Fox',
			'our class pet',
			'T-Rex'
		]);
	});

	it('sorts newest first, then by name', () => {
		expect(names(filterIcons(all, filter({ sort: 'newest' })))).toEqual([
			'T-Rex',
			'Firefly',
			'Christmas Tree',
			'Fox',
			'Café',
			'our class pet'
		]);
		const twinA = icon({ name: 'B twin', created: '2026-02-01' });
		const twinB = icon({ name: 'A twin', created: '2026-02-01' });
		expect([twinA, twinB].sort(compareIcons('newest'))).toEqual([twinB, twinA]);
	});

	it('finds by name, any case, accents optional, word starts first (like the guest search)', () => {
		// Café only contains an f: after the names with a word starting with it
		expect(names(filterIcons(all, filter({ query: 'f' })))).toEqual(['Firefly', 'Fox', 'Café']);
		// "Firefly" has "fly" only inside a word: after the names with a word starting with it
		const fly = icon({ name: 'Fly' });
		expect(names(filterIcons([...all, fly], filter({ query: 'FLY' })))).toEqual(['Fly', 'Firefly']);
		expect(names(filterIcons(all, filter({ query: 'cafe' })))).toEqual(['Café']);
		expect(names(filterIcons(all, filter({ query: '  tree ' })))).toEqual(['Christmas Tree']);
		expect(names(filterIcons(all, filter({ query: 'rex' })))).toEqual(['T-Rex']);
		expect(filterIcons(all, filter({ query: 'zzz' }))).toEqual([]);
	});

	it('filters by use: guests, calendar, or none', () => {
		expect(names(filterIcons(all, filter({ use: 'guests' })))).toEqual(['Christmas Tree', 'Fox']);
		expect(names(filterIcons(all, filter({ use: 'calendar' })))).toEqual([
			'Café',
			'Christmas Tree'
		]);
		expect(names(filterIcons(all, filter({ use: 'unused' })))).toEqual([
			'Firefly',
			'our class pet',
			'T-Rex'
		]);
	});

	it('filters by category: a key, My own (empty), or one the table does not know', () => {
		expect(names(filterIcons(all, filter({ category: 'animals' })))).toEqual(['Firefly', 'Fox']);
		expect(names(filterIcons(all, filter({ category: '' })))).toEqual(['our class pet']);
		expect(names(filterIcons(all, filter({ category: 'dinosaurs' })))).toEqual(['T-Rex']);
		// before migration 11 there is no category: every icon is My own
		const old = { ...fox, category: undefined };
		expect(filterIcons([old], filter({ category: '' }))).toEqual([old]);
	});

	it('combines them', () => {
		expect(
			names(filterIcons(all, filter({ query: 'f', use: 'unused', category: 'animals' })))
		).toEqual(['Firefly']);
		expect(isFiltered(filter())).toBe(false);
		expect(isFiltered(filter({ sort: 'newest', query: '  ' }))).toBe(false);
		expect(isFiltered(filter({ category: '' }))).toBe(true);
		expect(matchesFilter(fox, filter({ use: 'guests', query: 'fo' }))).toBe(true);
		expect(matchesFilter(fox, filter({ use: 'calendar' }))).toBe(false);
	});

	it('keeps up with a rename (each record is read anew)', () => {
		const renamed = { ...fox, name: 'Wolf' };
		expect(filterIcons([renamed], filter({ query: 'fox' }))).toEqual([]);
		expect(filterIcons([renamed], filter({ query: 'wolf' }))).toEqual([renamed]);
	});
});

describe('countFacets', () => {
	it('counts each choice with the other filters', () => {
		const facets = countFacets(all, filter());
		expect(facets.uses).toEqual({ all: 6, guests: 2, calendar: 2, unused: 3 });
		expect(facets.categories).toEqual([
			{ key: 'animals', label: 'Animals', count: 2 },
			{ key: 'places', label: 'Places', count: 1 },
			{ key: 'events', label: 'Holidays & events', count: 1 },
			{ key: 'dinosaurs', label: 'Dinosaurs', count: 1 },
			{ key: '', label: 'My own', count: 1 }
		]);
		expect(facets.total).toBe(6);
	});

	it('counts "Used for" within the search and category, and categories within the search and use', () => {
		const facets = countFacets(all, filter({ use: 'guests', category: 'animals' }));
		expect(facets.uses).toEqual({ all: 2, guests: 1, calendar: 0, unused: 1 });
		// every category that has icons stays listed, with 0 where the use has none
		expect(facets.categories.map((each) => [each.key, each.count])).toEqual([
			['animals', 1],
			['places', 0],
			['events', 1],
			['dinosaurs', 0],
			['', 0]
		]);
		expect(facets.total).toBe(1);
		expect(countFacets(all, filter({ query: 'tree' })).uses).toEqual({
			all: 1,
			guests: 1,
			calendar: 1,
			unused: 0
		});
	});

	it('always lists My own, and nothing else without icons', () => {
		expect(countFacets([], filter())).toEqual({
			uses: { all: 0, guests: 0, calendar: 0, unused: 0 },
			categories: [{ key: '', label: 'My own', count: 0 }],
			total: 0
		});
	});
});

describe('the view', () => {
	it('shows what the filter shows, and stays put when an icon stops matching', () => {
		const guests = filter({ use: 'guests' });
		const view = makeView(all, guests);
		expect(view.order).toEqual([tree.id, fox.id]);
		// Guests turned off for the tree: it keeps its place, marked; nothing else changes
		const items = all.map((each) => (each === tree ? { ...tree, for_guests: false } : each));
		expect(syncView(view, items)).toBe(view);
		const { tiles, shown, changed } = viewTiles(view, items);
		expect(tiles.map((tile) => [tile.id, tile.stale])).toEqual([
			[tree.id, true],
			[fox.id, false]
		]);
		expect(shown).toBe(2);
		expect(changed).toBe(1);
		// and back on: it matches again, nothing changed since
		expect(viewTiles(view, all).changed).toBe(0);
		// a fresh view drops it
		expect(makeView(items, guests).order).toEqual([fox.id]);
	});

	it('marks an icon renamed or recategorised away from the search or category', () => {
		const view = makeView(all, filter({ query: 'fox', category: 'animals' }));
		const renamed = all.map((each) => (each === fox ? { ...fox, name: 'Wolf' } : each));
		expect(viewTiles(view, renamed).tiles[0].stale).toBe(true);
		const moved = all.map((each) => (each === fox ? { ...fox, category: 'places' } : each));
		expect(viewTiles(view, moved).tiles[0].stale).toBe(true);
	});

	it('counts a rename under Name A-Z as changed (it would move), but not under Newest', () => {
		const items = all.map((each) => (each === fox ? { ...fox, name: 'A fox' } : each));
		const byName = viewTiles(makeView(all, filter()), items);
		expect(byName.changed).toBe(1);
		expect(byName.tiles.every((tile) => !tile.stale)).toBe(true);
		expect(viewTiles(makeView(all, filter({ sort: 'newest' })), items).changed).toBe(0);
	});

	it('counts icons that match now without being shown (changed in another window)', () => {
		const view = makeView(all, filter({ use: 'calendar' }));
		const items = all.map((each) => (each === fox ? { ...fox, for_calendar: true } : each));
		// known when the view was made: not added, but counted
		expect(syncView(view, items)).toBe(view);
		const result = viewTiles(view, items);
		expect(result.tiles.map((tile) => tile.id)).toEqual([cafe.id, tree.id]);
		expect(result.changed).toBe(1);
	});

	it('puts a new icon from another window at the end if it matches', () => {
		const view = makeView(all, filter({ use: 'guests' }));
		const added = icon({ name: 'Aardvark', for_guests: true });
		const other = icon({ name: 'Ant' }); // not for guests: not shown, not counted
		const synced = syncView(view, [...all, added, other]);
		expect(synced.order).toEqual([tree.id, fox.id, added.id]);
		const result = viewTiles(synced, [...all, added, other]);
		expect(result.changed).toBe(1);
		// it stays when it stops matching, like the others
		expect(syncView(synced, [...all, { ...added, for_guests: false }, other])).toBe(synced);
		// an icon that was new and didn't match joins once it matches
		const later = syncView(synced, [...all, added, { ...other, for_guests: true }]);
		expect(later.order).toEqual([tree.id, fox.id, added.id, other.id]);
	});

	it('puts an icon added here first, even when it does not match', () => {
		const view = makeView(all, filter({ use: 'guests' }));
		const added = icon({ name: 'Zebra' });
		const placed = placeFirst(view, added);
		expect(placed.order).toEqual([added.id, tree.id, fox.id]);
		const result = viewTiles(placed, [...all, added]);
		expect(result.tiles[0]).toEqual({ id: added.id, icon: added, stale: true });
		expect(result.changed).toBe(1);
		// the live event for it changes nothing more
		expect(syncView(placed, [...all, added])).toBe(placed);
	});

	it('moves an icon added here to the front when its live event came first', () => {
		const view = makeView(all, filter());
		const added = icon({ name: 'Zebra' });
		const synced = syncView(view, [...all, added]);
		expect(synced.order.at(-1)).toBe(added.id);
		const placed = placeFirst(synced, added);
		expect(placed.order[0]).toBe(added.id);
		expect(placed.order.filter((id) => id === added.id)).toHaveLength(1);
	});

	it('keeps an empty place for an icon deleted elsewhere, and drops one deleted here', () => {
		const view = makeView(all, filter({ category: 'animals' }));
		const result = viewTiles(
			view,
			all.filter((each) => each !== firefly)
		);
		expect(result.tiles).toEqual([
			{ id: firefly.id, icon: null, stale: false },
			{ id: fox.id, icon: fox, stale: false }
		]);
		expect(result.shown).toBe(1);
		expect(result.changed).toBe(1);
		const dropped = dropFromView(view, [firefly.id]);
		expect(dropped.order).toEqual([fox.id]);
		expect(
			viewTiles(
				dropped,
				all.filter((each) => each !== firefly)
			).changed
		).toBe(0);
		expect(dropFromView(dropped, ['someotherid'])).toBe(dropped);
	});
});
