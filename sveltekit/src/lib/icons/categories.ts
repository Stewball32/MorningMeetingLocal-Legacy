// Icon categories (icons.category, migration 1795344915_icon_categories.js): which group of
// pictures an icon belongs to. The keys are the emoji tool's group keys (tools/guest-icons), which
// writes them; the Icons page, its edit form and "Choose from Icons" read them. Empty means "My
// own": a picture the teacher uploaded.
//
// This table is the one place that names them, in the order the page lists them. A key that isn't
// here (typed in the dashboard, or from a later tool) shows as itself, capitalised.
import type { IconRecord } from '#lib/pb/types.ts';

export interface Category {
	/** What icons.category holds ('' for "My own"). */
	key: string;
	/** What the page shows. */
	label: string;
}

/** The key of "My own": an icon without a category. */
export const OWN = '';

export const CATEGORIES: readonly Category[] = [
	{ key: 'animals', label: 'Animals' },
	{ key: 'plants', label: 'Plants' },
	{ key: 'food', label: 'Food & drink' },
	{ key: 'sports', label: 'Sports' },
	{ key: 'games', label: 'Games & toys' },
	{ key: 'art', label: 'Art' },
	{ key: 'vehicles', label: 'Vehicles' },
	{ key: 'sky', label: 'Sky & weather' },
	{ key: 'smileys', label: 'Faces' },
	{ key: 'people', label: 'People & hands' },
	{ key: 'places', label: 'Places' },
	{ key: 'events', label: 'Holidays & events' },
	{ key: 'clothing', label: 'Clothes' },
	{ key: 'objects', label: 'Things' },
	{ key: 'symbols', label: 'Symbols' },
	{ key: 'flags', label: 'Flags' },
	{ key: OWN, label: 'My own' }
];

const byKey = new Map(CATEGORIES.map((category, index) => [category.key, { category, index }]));

/**
 * An icon's category key as the page compares it: spaces around it and upper case don't count
 * ("Animals " is animals), and a missing field (before migration 11) is "My own".
 */
export function categoryOf(icon: Pick<IconRecord, 'category'>): string {
	return (icon.category ?? '').trim().toLowerCase();
}

/** Whether the key is one of the table's. */
export const isKnownCategory = (key: string) => byKey.has(key);

/** "Food & drink" for 'food', "My own" for '', "Dinosaurs" for a key it doesn't know. */
export function categoryLabel(key: string): string {
	const known = byKey.get(key);
	if (known) return known.category.label;
	return key.charAt(0).toLocaleUpperCase() + key.slice(1);
}

/**
 * Sorts category keys the way the page lists them: the table's order, then keys it doesn't know
 * (by name), and "My own" last.
 */
export function compareCategories(a: string, b: string): number {
	const rank = (key: string) =>
		key === OWN ? Infinity : (byKey.get(key)?.index ?? CATEGORIES.length - 1);
	const difference = rank(a) - rank(b);
	if (difference !== 0) return difference;
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Whether these icons come from a PocketBase with icons.category (migration 11): PocketBase sends
 * every field of a record, so the field is missing on all of them before the migration. Unknown
 * (false) without icons: the page then has nothing to filter anyway.
 */
export function hasCategories(icons: readonly Pick<IconRecord, 'category'>[]): boolean {
	return icons.some((icon) => icon.category !== undefined);
}
