// Browsing the Icons page (pure, no PocketBase): the filter (search, "Used for", tag, sort), the
// counts next to each choice, and the view: which icons the grid shows, in what order.
//
// The view stays put while the teacher works. It is made when the filter changes (or with Update
// view) and then only grows or marks:
// - an icon that changes (a pill flipped, edited, renamed, tagged or untagged, here or in another
//   window, or a tag deleted) keeps its tile and place, even when it no longer matches; its tile
//   says so;
// - an icon added in another window that matches goes at the end; one added here goes first;
// - an icon deleted in another window leaves an empty tile; one deleted here goes.
// viewTiles counts what a fresh view would show differently: "2 icons changed since".
import { compareByName } from '#lib/editor/list.ts';
import type { IconRecord } from '#lib/pb/types.ts';
import { textKey, textRank } from '#lib/search.ts';
import {
	isBuiltIn,
	NO_TAG_INDEX,
	NO_TAGS,
	parentOf,
	TAG_PATH,
	tagFamily,
	tagsOf,
	type TagIndex
} from './tags.ts';
import { USES, type UseKey } from './uses.ts';

/** "Used for": every icon, the icons on for one use, or those on for none. */
export type UseFilter = 'all' | UseKey | 'unused';
export type SortKey = 'name' | 'newest';

export interface IconFilter {
	/** The search, as typed. */
	query: string;
	use: UseFilter;
	/**
	 * A tag's id (a top-level tag takes in its sub-tags), NO_TAGS for the icons without any, or
	 * null for every icon.
	 */
	tag: string | null;
	sort: SortKey;
}

export const NO_FILTER: IconFilter = { query: '', use: 'all', tag: null, sort: 'name' };

/** The "Used for" choices, in order (one per use, built from USES). */
export const USE_FILTERS: readonly { key: UseFilter; label: string }[] = [
	{ key: 'all', label: 'All' },
	...USES.map((use) => ({ key: use.key, label: use.label })),
	{ key: 'unused', label: 'Not used' }
];

export const SORTS: readonly { key: SortKey; label: string }[] = [
	{ key: 'name', label: 'Name A–Z' },
	{ key: 'newest', label: 'Newest first' }
];

/** Whether the filter shows fewer than every icon (the sort doesn't count). */
export function isFiltered(filter: IconFilter): boolean {
	return !!textKey(filter.query) || filter.use !== 'all' || filter.tag !== null;
}

// --- Matching ----------------------------------------------------------------------------------

/** Whether the icon is on for this "Used for" choice. */
export function matchesUse(icon: IconRecord, use: UseFilter): boolean {
	if (use === 'all') return true;
	if (use === 'unused') return USES.every((each) => !icon[each.field]);
	const field = USES.find((each) => each.key === use)?.field;
	return !!field && !!icon[field];
}

// Each record's name as the search compares it, kept while the record is (records are replaced,
// never changed, so a renamed icon is a new record with a new key).
const nameKeys = new WeakMap<IconRecord, string>();
function nameKey(icon: IconRecord): string {
	let key = nameKeys.get(icon);
	if (key === undefined) {
		key = textKey(icon.name ?? '');
		nameKeys.set(icon, key);
	}
	return key;
}

/** The filter's tests, made once for a pass over every icon. */
interface Matcher {
	wanted: string;
	/** 0: the search doesn't find it; 1: its name contains the search; 2: a word starts with it. */
	search: (icon: IconRecord) => 0 | 1 | 2;
	use: (icon: IconRecord) => boolean;
	tag: (icon: IconRecord) => boolean;
	all: (icon: IconRecord) => boolean;
}

/** The test for the filter's tag: `tags` says which sub-tags a top-level tag takes in. */
function tagTest(tag: string | null, tags: TagIndex): (icon: IconRecord) => boolean {
	if (tag === null) return () => true;
	if (tag === NO_TAGS) return (icon) => tagsOf(icon).length === 0;
	const family = tagFamily(tags, tag);
	if (family.size === 1) return (icon) => tagsOf(icon).includes(tag);
	return (icon) => tagsOf(icon).some((id) => family.has(id));
}

function matcher(filter: IconFilter, tags: TagIndex): Matcher {
	const wanted = textKey(filter.query);
	const search = (icon: IconRecord) => (wanted ? textRank(nameKey(icon), wanted) : 2);
	const use = (icon: IconRecord) => matchesUse(icon, filter.use);
	const tag = tagTest(filter.tag, tags);
	return {
		wanted,
		search,
		use,
		tag,
		all: (icon) => use(icon) && tag(icon) && search(icon) > 0
	};
}

/**
 * Whether the filter shows this icon (the sort doesn't matter). `tags`: every tag, for a top-level
 * tag's sub-tags.
 */
export function matchesFilter(
	icon: IconRecord,
	filter: IconFilter,
	tags: TagIndex = NO_TAG_INDEX
): boolean {
	return matcher(filter, tags).all(icon);
}

// --- Sorting -----------------------------------------------------------------------------------

// Names as people read them: any case ("apple" next to "Apple"), numbers by value ("Icon 2"
// before "Icon 10"); then as the slides sort them (compareByName), so the order never flickers.
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export function compareIcons(sort: SortKey): (a: IconRecord, b: IconRecord) => number {
	const byName = (a: IconRecord, b: IconRecord) =>
		collator.compare(a.name ?? '', b.name ?? '') || compareByName(a, b);
	if (sort === 'name') return byName;
	return (a, b) => {
		// PocketBase's dates ("2026-12-02 09:15:00.123Z") sort as text
		const created = (b.created ?? '').localeCompare(a.created ?? '');
		return created || byName(a, b);
	};
}

// The last list sorted for each sort: typing in the search sorts the same list again otherwise.
const sortedCache = new WeakMap<readonly IconRecord[], Map<SortKey, IconRecord[]>>();
function sortedIcons(items: readonly IconRecord[], sort: SortKey): IconRecord[] {
	let bySort = sortedCache.get(items);
	if (!bySort) {
		bySort = new Map();
		sortedCache.set(items, bySort);
	}
	let sorted = bySort.get(sort);
	if (!sorted) {
		sorted = [...items].sort(compareIcons(sort));
		bySort.set(sort, sorted);
	}
	return sorted;
}

/**
 * The icons the filter shows, in its order: with a search, those with a word that starts with it
 * first, then those that only contain it (like the guest search), each in the sort's order.
 */
export function filterIcons(
	items: readonly IconRecord[],
	filter: IconFilter,
	tags: TagIndex = NO_TAG_INDEX
): IconRecord[] {
	const test = matcher(filter, tags);
	const starts: IconRecord[] = [];
	const contains: IconRecord[] = [];
	for (const icon of sortedIcons(items, filter.sort)) {
		if (!test.use(icon) || !test.tag(icon)) continue;
		const rank = test.search(icon);
		if (rank === 2) starts.push(icon);
		else if (rank === 1) contains.push(icon);
	}
	return contains.length === 0 ? starts : [...starts, ...contains];
}

// --- Counts ------------------------------------------------------------------------------------

export interface TagFacets {
	/**
	 * For each tag id: how many icons it would show with the search and "Used for" (a top-level
	 * tag counts its sub-tags' icons too, each icon once).
	 */
	counts: ReadonlyMap<string, number>;
	/** The tags that some icon has (whatever the search), a top-level tag also through a sub-tag. */
	present: ReadonlySet<string>;
	/** "All tags": the icons the search and "Used for" show, tagged or not. */
	all: number;
	/** "No tags": those of them without any tag. */
	none: number;
}

export interface Facets {
	/** For each "Used for" choice: how many icons it would show with the search and tag. */
	uses: Record<UseFilter, number>;
	tags: TagFacets;
	/** How many icons the whole filter shows. */
	total: number;
}

/**
 * The counts next to the filter's choices, in one pass over the icons. `tags`: every tag, for
 * the top-level tags' sub-tags.
 */
export function countFacets(
	items: readonly IconRecord[],
	filter: IconFilter,
	tags: TagIndex = NO_TAG_INDEX
): Facets {
	const test = matcher(filter, tags);
	const uses = Object.fromEntries(USE_FILTERS.map((choice) => [choice.key, 0])) as Record<
		UseFilter,
		number
	>;
	const counts = new Map<string, number>();
	const present = new Set<string>();
	// an icon's tags and their parents, each once
	const family: string[] = [];
	let all = 0;
	let none = 0;
	let total = 0;
	for (const icon of items) {
		const ids = tagsOf(icon);
		family.length = 0;
		for (const id of ids) {
			const parent = parentOf(tags, id);
			if (!family.includes(id)) family.push(id);
			if (parent && !family.includes(parent.id)) family.push(parent.id);
		}
		for (const id of family) present.add(id);
		if (test.search(icon) === 0) continue;
		const inTag = test.tag(icon);
		const used = USES.filter((use) => icon[use.field]);
		if (inTag) {
			uses.all++;
			for (const use of used) uses[use.key]++;
			if (used.length === 0) uses.unused++;
		}
		if (test.use(icon)) {
			all++;
			if (ids.length === 0) none++;
			for (const id of family) counts.set(id, (counts.get(id) ?? 0) + 1);
			if (inTag) total++;
		}
	}
	return { uses, tags: { counts, present, all, none }, total };
}

export interface TagChip {
	/** A tag's id; NO_TAGS for "No tags"; null for "All tags" (or "All <tag>" under a tag). */
	value: string | null;
	label: string;
	count: number;
}

export interface TagChips {
	/** "All tags", the top-level tags, "No tags". */
	top: TagChip[];
	/**
	 * The second row, for the chosen top-level tag (or the chosen sub-tag's parent) when it has
	 * sub-tags: "All <tag>", then its sub-tags. Null when there is none.
	 */
	sub: { parent: string; chips: TagChip[] } | null;
	/** The top-level chip that is on: the chosen tag, or the chosen sub-tag's parent. */
	topValue: string | null;
}

/**
 * The tag chips for the toolbar: "All tags", the emoji tool's top-level tags that some icon has
 * (in its order), the teachers' own tags (all of them, by name), and "No tags", each with how many
 * icons it would show; then, under a chosen tag with sub-tags, "All <tag>" and the sub-tags (the
 * same rule). The chosen tag is always listed. `subRowOf`: the top-level tag whose second row is
 * shown (the page keeps it while a view lasts, so a sub-tag added meanwhile doesn't add a row).
 */
export function tagChips(
	tags: TagIndex,
	facets: TagFacets,
	chosen: string | null,
	subRowOf: string | null
): TagChips {
	const count = (id: string) => facets.counts.get(id) ?? 0;
	const listed = (tag: { id: string; key: string }, on: boolean) =>
		on || !isBuiltIn(tag) || facets.present.has(tag.id);
	const chosenTag = chosen ? tags.byId.get(chosen) : undefined;
	const topValue = chosenTag ? (parentOf(tags, chosenTag.id) ?? chosenTag).id : chosen;
	const top: TagChip[] = [
		{ value: null, label: 'All tags', count: facets.all },
		...tags.top
			.filter((tag) => listed(tag, tag.id === topValue))
			.map((tag) => ({ value: tag.id, label: tag.name, count: count(tag.id) })),
		{ value: NO_TAGS, label: 'No tags', count: facets.none }
	];
	const parent = subRowOf ? tags.byId.get(subRowOf) : undefined;
	const sub =
		parent && tags.top.includes(parent)
			? {
					parent: parent.id,
					chips: [
						{ value: parent.id, label: `All ${parent.name}`, count: count(parent.id) },
						...(tags.children.get(parent.id) ?? [])
							.filter((tag) => listed(tag, tag.id === chosen))
							.map((tag) => ({ value: tag.id, label: tag.name, count: count(tag.id) }))
					]
				}
			: null;
	return { top, sub, topValue };
}

/**
 * The same choices in one list, for a select (narrow screens, "Choose from Icons"): "All tags",
 * each listed top-level tag followed by its listed sub-tags ("Animals › Birds"), "No tags".
 */
export function tagChoices(tags: TagIndex, facets: TagFacets, chosen: string | null): TagChip[] {
	const count = (id: string) => facets.counts.get(id) ?? 0;
	const listed = (tag: { id: string; key: string }) =>
		tag.id === chosen || !isBuiltIn(tag) || facets.present.has(tag.id);
	const chosenTop = chosen ? (parentOf(tags, chosen)?.id ?? chosen) : null;
	return [
		{ value: null, label: 'All tags', count: facets.all },
		...tags.top
			.filter((tag) => listed(tag) || tag.id === chosenTop)
			.flatMap((tag) => [
				{ value: tag.id, label: tag.name, count: count(tag.id) },
				...(tags.children.get(tag.id) ?? []).filter(listed).map((sub) => ({
					value: sub.id,
					label: `${tag.name}${TAG_PATH}${sub.name}`,
					count: count(sub.id)
				}))
			]),
		{ value: NO_TAGS, label: 'No tags', count: facets.none }
	];
}

/**
 * The top-level tag whose sub-tags get a second row of chips for this choice: the chosen tag (or
 * the chosen sub-tag's parent) when it has sub-tags; null otherwise.
 */
export function subRowFor(tags: TagIndex, chosen: string | null): string | null {
	if (!chosen) return null;
	const tag = tags.byId.get(chosen);
	if (!tag) return null;
	const top = parentOf(tags, tag.id) ?? tag;
	return tags.children.has(top.id) ? top.id : null;
}

// --- The view ----------------------------------------------------------------------------------

export interface IconView {
	/** The filter it was made with. */
	readonly filter: IconFilter;
	/** The ids it shows, in order. */
	readonly order: readonly string[];
	/** The same ids, to look them up. */
	readonly inView: ReadonlySet<string>;
	/** Each shown icon's name when it was placed: renamed, it would move under Name A–Z. */
	readonly names: ReadonlyMap<string, string>;
	/** Every id there was when it was made, or placed since: any other id is a new icon. */
	readonly known: ReadonlySet<string>;
	/** Ids placed after it was made (new icons): first or last, not where the sort puts them. */
	readonly placed: ReadonlySet<string>;
}

function view(
	filter: IconFilter,
	order: readonly string[],
	names: ReadonlyMap<string, string>,
	known: ReadonlySet<string>,
	placed: ReadonlySet<string>
): IconView {
	return { filter, order, inView: new Set(order), names, known, placed };
}

/** A fresh view of the icons for a filter (`tags`: every tag, for a top-level tag's sub-tags). */
export function makeView(
	items: readonly IconRecord[],
	filter: IconFilter,
	tags: TagIndex = NO_TAG_INDEX
): IconView {
	const shown = filterIcons(items, filter, tags);
	return view(
		filter,
		shown.map((icon) => icon.id),
		new Map(shown.map((icon) => [icon.id, icon.name])),
		new Set(items.map((icon) => icon.id)),
		new Set()
	);
}

/**
 * Brings the view up to date with the list after a change (a live update, a reload): new icons
 * that match go at the end. Returns the same view when there is nothing new.
 */
export function syncView(
	current: IconView,
	items: readonly IconRecord[],
	tags: TagIndex = NO_TAG_INDEX
): IconView {
	const test = matcher(current.filter, tags);
	const added = items.filter((icon) => !current.known.has(icon.id) && test.all(icon));
	if (added.length === 0) return current;
	const order = [...current.order, ...added.map((icon) => icon.id)];
	const names = new Map(current.names);
	const known = new Set(current.known);
	const placed = new Set(current.placed);
	for (const icon of added) {
		names.set(icon.id, icon.name);
		known.add(icon.id);
		placed.add(icon.id);
	}
	return view(current.filter, order, names, known, placed);
}

/** An icon added on this page: first in the view (even if it doesn't match), to be seen. */
export function placeFirst(current: IconView, icon: IconRecord): IconView {
	const order = [icon.id, ...current.order.filter((id) => id !== icon.id)];
	return view(
		current.filter,
		order,
		new Map(current.names).set(icon.id, icon.name),
		new Set(current.known).add(icon.id),
		new Set(current.placed).add(icon.id)
	);
}

/** Icons deleted on this page: their tiles go (the others close up). */
export function dropFromView(current: IconView, ids: Iterable<string>): IconView {
	const gone = new Set(ids);
	if (![...gone].some((id) => current.inView.has(id))) return current;
	return view(
		current.filter,
		current.order.filter((id) => !gone.has(id)),
		current.names,
		current.known,
		current.placed
	);
}

export interface Tile {
	id: string;
	/** null: deleted in another window (an empty tile keeps its place). */
	icon: IconRecord | null;
	/** It no longer matches the view's filter (it stays until the view changes). */
	stale: boolean;
}

export interface ViewTiles {
	tiles: Tile[];
	/** The icons shown (not the empty tiles). */
	shown: number;
	/** How many icons a fresh view would show differently (see the top of this file). */
	changed: number;
}

/** The view's tiles with the icons (and tags) as they are now. */
export function viewTiles(
	current: IconView,
	items: readonly IconRecord[],
	tags: TagIndex = NO_TAG_INDEX
): ViewTiles {
	const test = matcher(current.filter, tags);
	const byId = new Map(items.map((icon) => [icon.id, icon]));
	let changed = 0;
	let shown = 0;
	const tiles = current.order.map((id): Tile => {
		const icon = byId.get(id) ?? null;
		if (!icon) {
			changed++;
			return { id, icon, stale: false };
		}
		shown++;
		const stale = !test.all(icon);
		if (
			stale ||
			current.placed.has(id) ||
			(current.filter.sort === 'name' && current.names.get(id) !== icon.name)
		)
			changed++;
		return { id, icon, stale };
	});
	// Icons that match now but aren't shown (e.g. turned on for guests in another window)
	for (const icon of items) if (!current.inView.has(icon.id) && test.all(icon)) changed++;
	return { tiles, shown, changed };
}
