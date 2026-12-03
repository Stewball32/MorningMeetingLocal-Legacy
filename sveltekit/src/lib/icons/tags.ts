// Icon tags (icon_tags and icons.tags, migration 1795344915_icon_tags.js): an icon can have any
// number of tags, and a tag can have sub-tags, one level deep ("Animals", "Birds" under Animals,
// the class's own "Winter"). The emoji tool (tools/guest-icons) makes its tags with a `key` and a
// `sort`; the teachers make their own on the Icons page (key '', sort 0).
//
// Pure, no PocketBase: the order the page lists tags in, their names ("Animals › Birds"), which
// tags a filter by one tag takes in, and the small list edits for an icon's tags.
import type { IconRecord, IconTag } from '#lib/pb/types.ts';
import { textKey, textRank } from '#lib/search.ts';

/** The tag filter's value for "No tags" (a tag's id is never empty). */
export const NO_TAGS = '';

/** The longest name a tag can have (the field's max). */
export const TAG_NAME_MAX = 40;

/** Between a sub-tag's parent and its name: "Animals › Birds". */
export const TAG_PATH = ' › ';

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** The tool's order for a tag; 0 (no order) for the teachers' own and anything odd. */
const sortOf = (tag: Pick<IconTag, 'sort'>) => {
	const sort = Number(tag.sort);
	return Number.isFinite(sort) && sort > 0 ? sort : 0;
};

/**
 * The order tags are listed in: the emoji tool's (sort above 0) in its order, then the teachers'
 * own (sort 0) by name, any case. The same for sub-tags under one parent.
 */
export function compareTags(
	a: Pick<IconTag, 'id' | 'name' | 'sort'>,
	b: Pick<IconTag, 'id' | 'name' | 'sort'>
): number {
	const sa = sortOf(a);
	const sb = sortOf(b);
	if (sa > 0 !== sb > 0) return sa > 0 ? -1 : 1;
	return sa - sb || collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Whether the emoji tool made the tag (the teachers' own have no key). */
export const isBuiltIn = (tag: Pick<IconTag, 'key'>) => !!tag.key;

/** Every tag, looked up and in order. */
export interface TagIndex {
	byId: ReadonlyMap<string, IconTag>;
	/** The top-level tags, in order. */
	top: readonly IconTag[];
	/** Each top-level tag's sub-tags, in order, by the parent's id (none: not there). */
	children: ReadonlyMap<string, readonly IconTag[]>;
	/** Each sub-tag's parent, by the sub-tag's id. */
	parents: ReadonlyMap<string, IconTag>;
	/** Every tag in list order: each top-level tag, then its sub-tags. */
	ordered: readonly IconTag[];
}

export const NO_TAG_INDEX: TagIndex = {
	byId: new Map(),
	top: [],
	children: new Map(),
	parents: new Map(),
	ordered: []
};

// The last index made of each list (the page's live list is replaced on every change)
const indexes = new WeakMap<readonly IconTag[], TagIndex>();

/**
 * Indexes a list of tags. A tag counts as a sub-tag when its parent is a top-level tag that is in
 * the list; any other (a parent just deleted, or a sub-tag's sub-tag put in by hand) is listed as
 * a top-level tag, so every tag can be seen and fixed.
 */
export function indexTags(tags: readonly IconTag[]): TagIndex {
	const cached = indexes.get(tags);
	if (cached) return cached;
	const byId = new Map(tags.map((tag) => [tag.id, tag]));
	const top: IconTag[] = [];
	const children = new Map<string, IconTag[]>();
	const parents = new Map<string, IconTag>();
	for (const tag of tags) {
		const parent = tag.parent ? byId.get(tag.parent) : undefined;
		if (parent && parent.id !== tag.id && !byId.has(parent.parent ?? '')) {
			const list = children.get(parent.id);
			if (list) list.push(tag);
			else children.set(parent.id, [tag]);
			parents.set(tag.id, parent);
		} else top.push(tag);
	}
	top.sort(compareTags);
	for (const list of children.values()) list.sort(compareTags);
	const ordered = top.flatMap((tag) => [tag, ...(children.get(tag.id) ?? [])]);
	const index: TagIndex = { byId, top, children, parents, ordered };
	indexes.set(tags, index);
	return index;
}

/** The top-level tag a tag is under (its parent), or undefined for a top-level tag. */
export function parentOf(index: TagIndex, id: string): IconTag | undefined {
	return index.parents.get(id);
}

/** The top-level tag of a tag: its parent, or itself. */
export function topOf(index: TagIndex, id: string): IconTag | undefined {
	return parentOf(index, id) ?? index.byId.get(id);
}

/** "Animals › Birds" for a sub-tag, "Winter" for a top-level tag, '' for an unknown id. */
export function tagLabel(index: TagIndex, id: string): string {
	const tag = index.byId.get(id);
	if (!tag) return '';
	const parent = parentOf(index, id);
	return parent ? `${parent.name}${TAG_PATH}${tag.name}` : tag.name;
}

/**
 * The tags a filter by this one takes in: a top-level tag and its sub-tags ("Animals" shows the
 * Birds too), or a sub-tag alone.
 */
export function tagFamily(index: TagIndex, id: string): Set<string> {
	return new Set([id, ...(index.children.get(id) ?? []).map((tag) => tag.id)]);
}

/**
 * Whether these icons come from a PocketBase with icon tags (migration 11): PocketBase sends
 * every field of a record ([] for an icon without tags), so the field is missing on all of them
 * before the migration. Unknown (false) without icons.
 */
export function hasTags(icons: readonly Pick<IconRecord, 'tags'>[]): boolean {
	return icons.some((icon) => icon.tags !== undefined);
}

/** An icon's tag ids ([] before migration 11). */
export const tagsOf = (icon: Pick<IconRecord, 'tags'>): readonly string[] => icon.tags ?? [];

/** Whether the icon has this tag itself (not counting sub-tags). */
export const hasTag = (icon: Pick<IconRecord, 'tags'>, id: string) => tagsOf(icon).includes(id);

/** The icon's tags with this one added at the end (the same list when it is there). */
export function withTag(tags: readonly string[], id: string): string[] {
	return tags.includes(id) ? [...tags] : [...tags, id];
}

/** The icon's tags without this one. */
export function withoutTag(tags: readonly string[], id: string): string[] {
	return tags.filter((each) => each !== id);
}

/** How tag names are compared: not counting upper and lower case or spaces around them. */
const nameKey = (name: string) => name.trim().toLocaleLowerCase();

/**
 * The tag that already has this name, not counting upper and lower case or spaces around it
 * (PocketBase's unique index refuses a second "winter"), or undefined. `exceptId`: the tag being
 * renamed.
 */
export function tagWithName(
	name: string,
	tags: readonly IconTag[],
	exceptId?: string
): IconTag | undefined {
	const key = nameKey(name);
	if (!key) return undefined;
	return tags.find((tag) => tag.id !== exceptId && nameKey(tag.name ?? '') === key);
}

/** Why a tag can't have this name ('' when it can). */
export function tagNameProblem(name: string, tags: readonly IconTag[], exceptId?: string): string {
	const trimmed = name.trim();
	if (!trimmed) return 'Please enter a name.';
	if (trimmed.length > TAG_NAME_MAX)
		return `Tag names can be ${TAG_NAME_MAX} letters long at most (this one has ${trimmed.length}).`;
	const other = tagWithName(trimmed, tags, exceptId);
	if (other) return `There's already a tag called “${other.name}”.`;
	return '';
}

// Each label as the tag search compares it, by the label itself (not by the tag's record:
// renaming a top-level tag changes its sub-tags' labels, "Creatures › Birds", while their records
// stay the same). Only this class's tags and their earlier names; emptied if it ever gets big.
const labelKeys = new Map<string, string>();
const LABEL_KEYS_MAX = 2000;

/**
 * The tags whose name (or "Parent › name") has the search in it: those with a word that starts
 * with it first, then those that only contain it, each in list order. Without a search, `ids` in
 * list order.
 */
export function searchTags(index: TagIndex, query: string, ids?: readonly string[]): IconTag[] {
	const offered = ids ? new Set(ids) : null;
	const list = offered ? index.ordered.filter((tag) => offered.has(tag.id)) : index.ordered;
	const wanted = textKey(query);
	if (!wanted) return [...list];
	const starts: IconTag[] = [];
	const contains: IconTag[] = [];
	for (const tag of list) {
		const label = tagLabel(index, tag.id);
		let key = labelKeys.get(label);
		if (key === undefined) {
			if (labelKeys.size >= LABEL_KEYS_MAX) labelKeys.clear();
			key = textKey(label);
			labelKeys.set(label, key);
		}
		const rank = textRank(key, wanted);
		if (rank === 2) starts.push(tag);
		else if (rank === 1) contains.push(tag);
	}
	return [...starts, ...contains];
}

/**
 * For each tag, how many of these icons have it; a top-level tag counts the icons with it or any
 * of its sub-tags, each icon once (what a filter by it shows).
 */
export function countTagged(
	icons: readonly Pick<IconRecord, 'tags'>[],
	index: TagIndex
): Map<string, number> {
	const counts = new Map<string, number>();
	const seen: string[] = [];
	for (const icon of icons) {
		const ids = tagsOf(icon);
		if (ids.length === 0) continue;
		seen.length = 0;
		for (const id of ids) {
			const parent = parentOf(index, id);
			for (const each of parent ? [id, parent.id] : [id]) {
				if (seen.includes(each)) continue;
				seen.push(each);
				counts.set(each, (counts.get(each) ?? 0) + 1);
			}
		}
	}
	return counts;
}
