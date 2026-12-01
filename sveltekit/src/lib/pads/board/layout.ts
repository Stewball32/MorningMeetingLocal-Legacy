// Sizes on the board's Feelings screen, worked out from the room there is (measured in layout
// pixels, which the stage's scale doesn't change): the picture row, the avatars in a pocket, and
// the names under them.
//
// The biggest sizes are fractions of the slide's height, so the TV (a 987 px high slide) gets the
// design's 84 px pictures, 56 px after Show, and 52 px avatars, and a 1366x768 laptop the same
// proportions.

/** The picture row's pictures, at most: 84 px on the TV. */
export const ROW_PICTURE = 0.085;
/** After Show the row gets smaller (56 px on the TV), so the pockets have room. */
export const ROW_PICTURE_SHOWN = 0.057;
/** An avatar in a pocket, at most: 52 px on the TV. */
export const POCKET_AVATAR = 0.053;
/** The picture row never needs more than this many rows: its pictures get smaller instead. */
export const ROW_MAX_ROWS = 2;

/** A picture in the row with its name under it: how wide and high it is, per px of picture. */
export const ROW_ITEM_WIDTH = 1.28;
export const ROW_ITEM_HEIGHT = 1.36;
/** The gaps between the row's pictures, across and down, per px of picture. */
export const ROW_GAP_X = 0.08;
export const ROW_GAP_Y = 0.06;
/** A name in the row can take up to this much of the row's spare width, per px of picture. */
export const ROW_ITEM_MAX_WIDTH = 1.8;
/**
 * The row is filled across to this many px less than its measured width. The width is measured
 * in whole px (up to half a px more than the row really has), and a row filled exactly to it was
 * then a hair too wide, and its last pictures went onto another line, over the names and what is
 * under the row.
 */
export const ROW_SLACK = 1;

// --- Names -----------------------------------------------------------------------------------
// "Pictures first, names always": every picture in the row has its name under it, and so does
// every avatar in a pocket that has room for names.

/** A name under a picture, per px of picture: 16.8 px under the TV's 84 px pictures. */
export const ROW_NAME = 0.2;
/** A name is never smaller than this, as a fraction of the slide's height: 12.3 px on the TV. */
export const NAME_LEAST = 0.0125;
/** ... nor than this many px (a 1366x768 laptop). */
export const NAME_LEAST_PX = 10;
/** A line of names is this many px high, per px of font. */
export const NAME_LINE = 1.25;
/**
 * How wide a name is drawn, per character and px of font, about (ABeeZee: 0.46 to 0.65 for
 * names, a little more in Firefox). Only used to shrink a long name to fit, before it is cut off.
 */
export const NAME_EM = 0.62;
/** A long name can shrink to this much of the name size to fit, and is cut off (…) below it. */
export const NAME_SHRINK = 0.75;
/**
 * How wide a name is, about, per character and px of font, when deciding whether it needs a
 * second line: on the wide side (ABeeZee's capitals and m, Firefox), so a name that may not fit
 * on one line gets the second one.
 */
export const NAME_WRAP_EM = 0.72;

/** The smallest a name is drawn on a slide `slideHeight` px high (12.3 px on the TV). */
export const nameLeast = (slideHeight: number) => Math.max(NAME_LEAST_PX, slideHeight * NAME_LEAST);

/**
 * The font size (px) for `name` in `room` px across, drawn at `size` px: a long name gets
 * smaller so it fits on its line, down to NAME_SHRINK of `size`, and never below `least` (it is
 * cut off with … then).
 */
export const nameSize = (name: string, room: number, size: number, least = 0) => {
	const characters = [...name.trim()].length;
	if (characters === 0 || !(room > 0)) return size;
	const fit = Math.max(size * NAME_SHRINK, Math.min(size, room / (characters * NAME_EM)));
	return Math.min(size, Math.max(least, fit));
};

/** Whether `name` may not fit on one line `room` px wide at `size` px (on the wide side). */
export const needsTwoLines = (name: string, room: number, size: number) =>
	room > 0 && [...name.trim()].length * NAME_WRAP_EM * size > room;

/**
 * Up to two letters for a person drawn without their own picture where there is no room for
 * their name (a crowded pocket): the first letter of each of the first two words of the name
 * ("Nora" N, "Officer Dan" OD), so the grey "?" avatars there can still be told apart.
 */
export const initialsOf = (name: string) =>
	name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((word) => [...word][0] ?? '')
		.join('')
		.toLocaleUpperCase();

// --- The picture row -------------------------------------------------------------------------

export interface RowLayout {
	/** the pictures' size (px) */
	size: number;
	/** pictures per row (the last row may have fewer) */
	columns: number;
	rows: number;
}

/**
 * The picture row: everyone invited in one or two rows, as big as they fit, at most `max` px.
 * More people than fit in two rows at `max` make every picture smaller (never a third row).
 * `least`: the smallest name (px, nameLeast), so the names under small pictures stay readable.
 */
export const rowLayout = (
	count: number,
	width: number,
	height: number,
	max: number,
	least = 0
): RowLayout => {
	if (count <= 0) return { size: max, columns: 0, rows: 0 };
	// not laid out yet (or in a test): the biggest size, one row
	if (!(width > 0) || !(height > 0)) return { size: max, columns: count, rows: 1 };
	let best: RowLayout | undefined;
	for (let rows = 1; rows <= ROW_MAX_ROWS; rows++) {
		const columns = Math.ceil(count / rows);
		const down = Math.ceil(count / columns);
		// a picture and its name: ROW_ITEM_HEIGHT of a picture, or more for a name kept at `least`
		const perRow = height / down;
		const size = Math.min(
			max,
			width / (columns * ROW_ITEM_WIDTH),
			perRow / ROW_ITEM_HEIGHT,
			(perRow - least * NAME_LINE) / (ROW_ITEM_HEIGHT - ROW_NAME * NAME_LINE)
		);
		// (one row when two aren't bigger)
		if (!best || size > best.size + 0.5) best = { size, columns, rows: down };
	}
	return { ...best!, size: Math.max(0, Math.floor(best!.size)) };
};

/**
 * How wide a picture with its name is in the row (px, without the gap): at least the picture's
 * share (ROW_ITEM_WIDTH, less the gap), and more when the row has room to spare across (after
 * Show it does), up to ROW_ITEM_MAX_WIDTH, so long names ("Grandma Rose") fit under small
 * pictures. `width`: the row's width as measured (whole px); a full row leaves ROW_SLACK of it.
 */
export const rowItemWidth = ({ size, columns }: RowLayout, width: number) => {
	const least = size * (ROW_ITEM_WIDTH - ROW_GAP_X);
	if (columns <= 0 || !(width > 0)) return least;
	const share = (width - ROW_SLACK - (columns - 1) * size * ROW_GAP_X) / columns;
	return Math.max(least, Math.min(size * ROW_ITEM_MAX_WIDTH, share));
};

// --- The pockets -----------------------------------------------------------------------------

/** The gap between avatars in a pocket, per px of avatar. */
export const POCKET_GAP = 0.12;
/** An avatar with its name under it takes at least this much across, per px of avatar. */
export const POCKET_NAMED_WIDTH = 1.3;
/** ... and at most this much, when the pocket has room to spare. */
export const POCKET_NAMED_MAX_WIDTH = 1.6;
/**
 * A pocket shows the names under its avatars while they can stay at least this big (of their
 * biggest size) with them; a more crowded pocket draws them bigger, without names.
 */
export const POCKET_NAMED_LEAST = 0.7;

export interface PocketLayout {
	/** the avatars' size (px) */
	size: number;
	columns: number;
	rows: number;
	/** each avatar has its name under it */
	named: boolean;
	/** the distance from one avatar to the next across (px): the avatar and its gap or name */
	pitch: number;
}

/** The biggest avatars `count` of them can be in rows, each `across` px wide per px of avatar. */
const fitAvatars = (
	count: number,
	width: number,
	height: number,
	max: number,
	across: number,
	nameLine: number
) => {
	let best = 0;
	for (let columns = 1; columns <= count; columns++) {
		const rows = Math.ceil(count / columns);
		// across: n avatars (with their names) and the gaps; down: n avatars, names and n - 1 gaps
		const size = Math.min(
			max,
			width / (columns * across - (nameLine > 0 ? 0 : POCKET_GAP)),
			(height - rows * nameLine) / (rows + (rows - 1) * POCKET_GAP)
		);
		best = Math.max(best, size);
		if (size >= max) break;
	}
	return Math.max(0, Math.floor(best));
};

/**
 * A pocket's avatars: as big as they fit in `width` x `height` (px), at most `max` px, in rows
 * filled from the top. With `nameLine` (px: the height of a line of names), each avatar has its
 * name under it while the avatars can still be `namedLeast` px (POCKET_NAMED_LEAST of `max`, the
 * Feelings screen's); a more crowded pocket leaves the names out and shrinks its avatars to fit,
 * as the guest board fits its tiles.
 */
export const pocketLayout = (
	count: number,
	width: number,
	height: number,
	max: number,
	nameLine = 0,
	namedLeast = max * POCKET_NAMED_LEAST
): PocketLayout => {
	const named = nameLine > 0;
	const empty = { size: max, rows: 0, named, pitch: max * (named ? POCKET_NAMED_WIDTH : 1) };
	if (count <= 0) return { ...empty, columns: 0 };
	if (!(width > 0) || !(height > 0)) return { ...empty, columns: count, rows: 1 };
	if (named) {
		const size = fitAvatars(count, width, height, max, POCKET_NAMED_WIDTH, nameLine);
		if (size > 0 && size >= namedLeast) {
			// rows filled across first: as many columns as fit at that size
			const columns = Math.max(
				1,
				Math.min(count, Math.floor(width / (size * POCKET_NAMED_WIDTH)) || 1)
			);
			// (the names share the room to spare across)
			const pitch = Math.min(size * POCKET_NAMED_MAX_WIDTH, width / columns);
			return { size, columns, rows: Math.ceil(count / columns), named: true, pitch };
		}
	}
	const size = fitAvatars(count, width, height, max, 1 + POCKET_GAP, 0);
	// rows filled across first: as many columns as fit at that size
	const columns = Math.max(
		1,
		Math.min(count, Math.floor((width + size * POCKET_GAP) / (size * (1 + POCKET_GAP))) || 1)
	);
	return {
		size,
		columns,
		rows: Math.ceil(count / columns),
		named: false,
		pitch: size * (1 + POCKET_GAP)
	};
};

/**
 * Show: avatars fly into the pockets one after another, in the board's order (`index`), but all
 * of them within about half a second.
 */
export const showDelay = (index: number, count: number) =>
	count <= 1
		? 0
		: Math.round((Math.min(index, count - 1) / (count - 1)) * Math.min(450, count * 25));
