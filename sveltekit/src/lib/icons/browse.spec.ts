import { describe, expect, it } from 'vitest';
import type { IconRecord, IconTag } from '#lib/pb/types.ts';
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
	subRowFor,
	syncView,
	tagChips,
	tagChoices,
	USE_FILTERS,
	viewTiles,
	type IconFilter
} from './browse.ts';
import { indexTags, NO_TAGS } from './tags.ts';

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
		tags: [],
		created: `2026-01-01 00:00:${String(next % 60).padStart(2, '0')}.000Z`,
		...fields
	} as IconRecord;
}

let nextTag = 0;
function tag(name: string, fields: Partial<IconTag> = {}): IconTag {
	nextTag++;
	return {
		id: `tag${String(nextTag).padStart(12, '0')}`,
		collectionId: 'pbc_1795344915',
		collectionName: 'icon_tags',
		name,
		parent: '',
		key: '',
		sort: 0,
		...fields
	} as IconTag;
}

// The emoji tool's tags (a key, an order), some with sub-tags, and the teachers' own
const animals = tag('Animals', { key: 'animals', sort: 10 });
const birds = tag('Birds', { parent: animals.id, key: 'animals/birds', sort: 11 });
const bugs = tag('Bugs', { parent: animals.id, key: 'animals/bugs', sort: 12 });
const places = tag('Places', { key: 'places', sort: 110 });
const events = tag('Holidays & events', { key: 'events', sort: 120 });
const flags = tag('Flags', { key: 'flags', sort: 160 });
const winter = tag('Winter');
const dinos = tag('Dinosaurs');
const tags = indexTags([winter, bugs, places, animals, flags, dinos, events, birds]);

const filter = (change: Partial<IconFilter> = {}): IconFilter => ({ ...NO_FILTER, ...change });
const names = (icons: readonly IconRecord[]) => icons.map((each) => each.name);

const fox = icon({ name: 'Fox', tags: [animals.id], for_guests: true, created: '2026-01-03' });
const firefly = icon({ name: 'Firefly', tags: [bugs.id], created: '2026-01-05' });
const cafe = icon({
	name: 'Café',
	tags: [places.id, winter.id],
	for_calendar: true,
	created: '2026-01-02'
});
const tree = icon({
	name: 'Christmas Tree',
	tags: [events.id, winter.id],
	for_guests: true,
	for_calendar: true,
	created: '2026-01-04'
});
const mine = icon({ name: 'our class pet', tags: [], created: '2026-01-01' });
const odd = icon({ name: 'T-Rex', tags: [dinos.id], created: '2026-01-06' });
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

	it('filters by tag: a top-level tag takes in its sub-tags, a sub-tag only itself', () => {
		expect(names(filterIcons(all, filter({ tag: animals.id }), tags))).toEqual(['Firefly', 'Fox']);
		expect(names(filterIcons(all, filter({ tag: bugs.id }), tags))).toEqual(['Firefly']);
		expect(filterIcons(all, filter({ tag: birds.id }), tags)).toEqual([]);
		expect(names(filterIcons(all, filter({ tag: winter.id }), tags))).toEqual([
			'Café',
			'Christmas Tree'
		]);
		// without the tags at hand, a tag is only itself
		expect(names(filterIcons(all, filter({ tag: animals.id })))).toEqual(['Fox']);
		// a tag deleted meanwhile shows nothing
		expect(filterIcons(all, filter({ tag: 'tagdeletedjust' }), tags)).toEqual([]);
	});

	it('filters the icons without tags ("No tags"), before migration 11 too', () => {
		expect(names(filterIcons(all, filter({ tag: NO_TAGS }), tags))).toEqual(['our class pet']);
		const old = { ...fox, tags: undefined };
		expect(filterIcons([old], filter({ tag: NO_TAGS }), tags)).toEqual([old]);
	});

	it('combines them', () => {
		expect(
			names(filterIcons(all, filter({ query: 'f', use: 'unused', tag: animals.id }), tags))
		).toEqual(['Firefly']);
		expect(isFiltered(filter())).toBe(false);
		expect(isFiltered(filter({ sort: 'newest', query: '  ' }))).toBe(false);
		expect(isFiltered(filter({ tag: NO_TAGS }))).toBe(true);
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
		const facets = countFacets(all, filter(), tags);
		expect(facets.uses).toEqual({ all: 6, guests: 2, calendar: 2, unused: 3 });
		// a top-level tag counts its sub-tags' icons too
		expect(Object.fromEntries(facets.tags.counts)).toEqual({
			[animals.id]: 2,
			[bugs.id]: 1,
			[places.id]: 1,
			[events.id]: 1,
			[winter.id]: 2,
			[dinos.id]: 1
		});
		expect(facets.tags.all).toBe(6);
		expect(facets.tags.none).toBe(1);
		expect(facets.total).toBe(6);
	});

	it('counts an icon once under a top-level tag, with it and a sub-tag or two sub-tags', () => {
		const both = icon({ tags: [animals.id, bugs.id, birds.id] });
		const counts = countFacets([both], filter(), tags).tags.counts;
		expect(counts.get(animals.id)).toBe(1);
		expect(counts.get(bugs.id)).toBe(1);
		expect(counts.get(birds.id)).toBe(1);
	});

	it('counts "Used for" within the search and tag, and tags within the search and use', () => {
		const facets = countFacets(all, filter({ use: 'guests', tag: animals.id }), tags);
		expect(facets.uses).toEqual({ all: 2, guests: 1, calendar: 0, unused: 1 });
		expect(Object.fromEntries(facets.tags.counts)).toEqual({
			[animals.id]: 1,
			[events.id]: 1,
			[winter.id]: 1
		});
		expect(facets.tags.all).toBe(2);
		expect(facets.tags.none).toBe(0);
		expect(facets.total).toBe(1);
		// the tags some icon has, whatever the search and use
		expect([...facets.tags.present].sort()).toEqual(
			[animals.id, bugs.id, places.id, events.id, winter.id, dinos.id].sort()
		);
		expect(countFacets(all, filter({ query: 'tree' }), tags).uses).toEqual({
			all: 1,
			guests: 1,
			calendar: 1,
			unused: 0
		});
	});

	it('counts nothing without icons', () => {
		expect(countFacets([], filter(), tags)).toEqual({
			uses: { all: 0, guests: 0, calendar: 0, unused: 0 },
			tags: { counts: new Map(), present: new Set(), all: 0, none: 0 },
			total: 0
		});
	});
});

describe('the tag chips', () => {
	const facets = countFacets(all, filter(), tags).tags;
	const row = (chips: { value: string | null; label: string; count: number }[]) =>
		chips.map((chip) => `${chip.label} ${chip.count}`);

	it('list All tags, the built-in tags with icons in order, the own ones by name, No tags', () => {
		const chips = tagChips(tags, facets, null, null);
		// Flags has no icons: not listed; Birds and Bugs are sub-tags: not in the first row
		expect(row(chips.top)).toEqual([
			'All tags 6',
			'Animals 2',
			'Places 1',
			'Holidays & events 1',
			'Dinosaurs 1',
			'Winter 2',
			'No tags 1'
		]);
		expect(chips.top[0].value).toBeNull();
		expect(chips.top.at(-1)?.value).toBe(NO_TAGS);
		expect(chips.sub).toBeNull();
		expect(chips.topValue).toBeNull();
	});

	it('list an own tag without icons, and the chosen tag even without icons', () => {
		const spring = tag('Spring');
		const more = indexTags([...tags.ordered, spring]);
		const counted = countFacets(all, filter(), more).tags;
		expect(row(tagChips(more, counted, null, null).top)).toContain('Spring 0');
		expect(row(tagChips(more, counted, flags.id, null).top)).toContain('Flags 0');
	});

	it('add a second row under a tag with sub-tags: All <tag>, then its sub-tags', () => {
		expect(subRowFor(tags, animals.id)).toBe(animals.id);
		expect(subRowFor(tags, bugs.id)).toBe(animals.id);
		expect(subRowFor(tags, winter.id)).toBeNull();
		expect(subRowFor(tags, NO_TAGS)).toBeNull();
		expect(subRowFor(tags, null)).toBeNull();
		expect(subRowFor(tags, 'tagdeletedjust')).toBeNull();
		const chips = tagChips(tags, facets, bugs.id, animals.id);
		// the parent of the chosen sub-tag is on in the first row
		expect(chips.topValue).toBe(animals.id);
		expect(chips.sub?.parent).toBe(animals.id);
		// Birds has no icons: not listed (unless chosen)
		expect(row(chips.sub?.chips ?? [])).toEqual(['All Animals 2', 'Bugs 1']);
		expect(chips.sub?.chips[0].value).toBe(animals.id);
		expect(row(tagChips(tags, facets, birds.id, animals.id).sub?.chips ?? [])).toEqual([
			'All Animals 2',
			'Birds 0',
			'Bugs 1'
		]);
		// the row the page keeps: none when it says so, even under Animals
		expect(tagChips(tags, facets, animals.id, null).sub).toBeNull();
	});

	it('come as one list for a select, sub-tags as "Animals › Bugs"', () => {
		expect(row(tagChoices(tags, facets, null))).toEqual([
			'All tags 6',
			'Animals 2',
			'Animals › Bugs 1',
			'Places 1',
			'Holidays & events 1',
			'Dinosaurs 1',
			'Winter 2',
			'No tags 1'
		]);
		expect(row(tagChoices(tags, facets, birds.id))).toContain('Animals › Birds 0');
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

	it('marks an icon renamed or untagged away from the search or tag', () => {
		const view = makeView(all, filter({ query: 'f', tag: animals.id }), tags);
		expect(view.order).toEqual([firefly.id, fox.id]);
		const renamed = all.map((each) => (each === fox ? { ...fox, name: 'Wolverine' } : each));
		expect(viewTiles(view, renamed, tags).tiles[1].stale).toBe(true);
		const untagged = all.map((each) => (each === fox ? { ...fox, tags: [winter.id] } : each));
		expect(viewTiles(view, untagged, tags).tiles.map((tile) => tile.stale)).toEqual([false, true]);
		// a sub-tag instead of the top-level tag still matches
		const moved = all.map((each) => (each === fox ? { ...fox, tags: [birds.id] } : each));
		expect(viewTiles(view, moved, tags).changed).toBe(0);
	});

	it('keeps the tiles when a tag is added, taken off or deleted, and counts the changes', () => {
		const view = makeView(all, filter({ tag: winter.id }), tags);
		expect(view.order).toEqual([cafe.id, tree.id]);
		// Winter added to the fox (say in another window): counted, not added
		const tagged = all.map((each) =>
			each === fox ? { ...fox, tags: [animals.id, winter.id] } : each
		);
		expect(syncView(view, tagged, tags)).toBe(view);
		expect(viewTiles(view, tagged, tags)).toMatchObject({ shown: 2, changed: 1 });
		// Winter deleted: PocketBase takes it off both icons; they stay, marked
		const gone = indexTags(tags.ordered.filter((each) => each !== winter));
		const without = all.map((each) =>
			each.tags?.includes(winter.id)
				? { ...each, tags: each.tags.filter((id) => id !== winter.id) }
				: each
		);
		const tiles = viewTiles(view, without, gone);
		expect(tiles.tiles.map((tile) => [tile.id, tile.stale])).toEqual([
			[cafe.id, true],
			[tree.id, true]
		]);
		expect(tiles.changed).toBe(2);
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
		const view = makeView(all, filter({ tag: animals.id }), tags);
		const result = viewTiles(
			view,
			all.filter((each) => each !== firefly),
			tags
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
				all.filter((each) => each !== firefly),
				tags
			).changed
		).toBe(0);
		expect(dropFromView(dropped, ['someotherid'])).toBe(dropped);
	});
});
