// Sizes on the board's Feelings screen, worked out from the room there is (measured in layout
// pixels, which the stage's scale doesn't change): the picture row, and the avatars in a pocket.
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
 */
export const rowLayout = (count: number, width: number, height: number, max: number): RowLayout => {
	if (count <= 0) return { size: max, columns: 0, rows: 0 };
	// not laid out yet (or in a test): the biggest size, one row
	if (!(width > 0) || !(height > 0)) return { size: max, columns: count, rows: 1 };
	let best: RowLayout | undefined;
	for (let rows = 1; rows <= ROW_MAX_ROWS; rows++) {
		const columns = Math.ceil(count / rows);
		const size = Math.min(
			max,
			width / (columns * ROW_ITEM_WIDTH),
			height / (Math.ceil(count / columns) * ROW_ITEM_HEIGHT)
		);
		// (one row when two aren't bigger)
		if (!best || size > best.size + 0.5) best = { size, columns, rows: Math.ceil(count / columns) };
	}
	return { ...best!, size: Math.max(0, Math.floor(best!.size)) };
};

/** The gap between avatars in a pocket, per px of avatar. */
export const POCKET_GAP = 0.12;

export interface PocketLayout {
	/** the avatars' size (px) */
	size: number;
	columns: number;
	rows: number;
}

/**
 * A pocket's avatars: as big as they fit in `width` x `height` (px), at most `max` px, in rows
 * filled from the top. A crowded pocket shrinks its avatars, as the guest board fits its tiles.
 */
export const pocketLayout = (
	count: number,
	width: number,
	height: number,
	max: number
): PocketLayout => {
	if (count <= 0) return { size: max, columns: 0, rows: 0 };
	if (!(width > 0) || !(height > 0)) return { size: max, columns: count, rows: 1 };
	let best = 0;
	for (let columns = 1; columns <= count; columns++) {
		const rows = Math.ceil(count / columns);
		// n avatars and n - 1 gaps across, and down
		const size = Math.min(
			max,
			width / (columns + (columns - 1) * POCKET_GAP),
			height / (rows + (rows - 1) * POCKET_GAP)
		);
		best = Math.max(best, size);
		if (size >= max) break;
	}
	const size = Math.max(0, Math.floor(best));
	// rows filled across first: as many columns as fit at that size
	const columns = Math.max(
		1,
		Math.min(count, Math.floor((width + size * POCKET_GAP) / (size * (1 + POCKET_GAP)) || 1))
	);
	return { size, columns, rows: Math.ceil(count / columns) };
};

/**
 * Show: avatars fly into the pockets one after another, in the board's order (`index`), but all
 * of them within about half a second.
 */
export const showDelay = (index: number, count: number) =>
	count <= 1
		? 0
		: Math.round((Math.min(index, count - 1) / (count - 1)) * Math.min(450, count * 25));
