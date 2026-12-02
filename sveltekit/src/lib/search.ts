// Searching a list by its text as you type (the Videos list, the questions), the way the guest
// screen's search finds guests (searchGuests in #lib/slides/people.ts): any case, with or without
// accents, a word that starts with the text first. Pure, with no PocketBase behind it.

/**
 * A text as the search compares it: no accents, any case, one space between words (the same key
 * as searchKey in #lib/slides/people.ts, which this module doesn't import: that one brings
 * PocketBase along).
 */
export const textKey = (text: string) =>
	text.replace(/\s+/g, ' ').trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/**
 * The items whose text has `query` in it (any case, with or without accents, one space between
 * words): those with a word that starts with it first, then those that only contain it, each in
 * the order of `items`. An empty query (or only spaces) gives every item, in order.
 */
export function searchByText<T>(
	items: readonly T[],
	query: string,
	textOf: (item: T) => string
): T[] {
	const wanted = textKey(query);
	if (!wanted) return [...items];
	const starts: T[] = [];
	const contains: T[] = [];
	for (const item of items) {
		const rank = textRank(textKey(textOf(item)), wanted);
		if (rank === 2) starts.push(item);
		else if (rank === 1) contains.push(item);
	}
	return [...starts, ...contains];
}

/**
 * How well a text matches, both already made keys with textKey: 2 when a word in `text` starts
 * with `wanted`, 1 when it only contains it, 0 when it doesn't (searchByText's rule, for a list
 * that keeps its keys).
 */
export function textRank(text: string, wanted: string): 0 | 1 | 2 {
	let at = text.indexOf(wanted);
	if (at === -1) return 0;
	for (; at !== -1; at = text.indexOf(wanted, at + 1))
		if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1])) return 2;
	return 1;
}
