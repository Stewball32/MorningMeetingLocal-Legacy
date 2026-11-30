import { describe, expect, it } from 'vitest';
import {
	POCKET_AVATAR,
	POCKET_GAP,
	pocketLayout,
	ROW_ITEM_HEIGHT,
	ROW_ITEM_WIDTH,
	ROW_PICTURE,
	ROW_PICTURE_SHOWN,
	rowLayout,
	showDelay
} from './layout.ts';

// the TV: a 1645 x 987 slide; the row is 95% wide
const TV = { width: 1563, rowHeight: 222, shownHeight: 148, slide: 987 };

describe('rowLayout (the picture row)', () => {
	it('gives the TV its 84 px pictures, and 56 px after Show', () => {
		expect(Math.round(TV.slide * ROW_PICTURE)).toBe(84);
		expect(Math.round(TV.slide * ROW_PICTURE_SHOWN)).toBe(56);
	});

	it('a few people: one row at the biggest size', () => {
		expect(rowLayout(8, TV.width, TV.rowHeight, 84)).toEqual({ size: 84, columns: 8, rows: 1 });
	});

	it('a class with guests (25 + 4 + 3): two rows of 84 px pictures that fit across', () => {
		const layout = rowLayout(32, TV.width, TV.rowHeight, 84);
		expect(layout.rows).toBe(2);
		expect(layout.columns).toBe(16);
		expect(layout.size).toBeLessThanOrEqual(84);
		expect(layout.size).toBeGreaterThanOrEqual(74);
		expect(layout.columns * layout.size * ROW_ITEM_WIDTH).toBeLessThanOrEqual(TV.width);
		expect(layout.rows * layout.size * ROW_ITEM_HEIGHT).toBeLessThanOrEqual(TV.rowHeight);
	});

	it('never a third row: more people make every picture smaller', () => {
		for (const count of [33, 40, 50, 64]) {
			const layout = rowLayout(count, TV.width, TV.rowHeight, 84);
			expect(layout.rows).toBeLessThanOrEqual(2);
			expect(layout.columns * layout.rows).toBeGreaterThanOrEqual(count);
			expect(layout.columns * layout.size * ROW_ITEM_WIDTH).toBeLessThanOrEqual(TV.width);
		}
		expect(rowLayout(64, TV.width, TV.rowHeight, 84).size).toBeLessThan(
			rowLayout(32, TV.width, TV.rowHeight, 84).size
		);
	});

	it('after Show it fits the smaller strip', () => {
		const layout = rowLayout(32, TV.width, TV.shownHeight, 56);
		expect(layout.size).toBeLessThanOrEqual(56);
		expect(layout.rows * layout.size * ROW_ITEM_HEIGHT).toBeLessThanOrEqual(TV.shownHeight);
	});

	it('nobody, or not laid out yet', () => {
		expect(rowLayout(0, TV.width, TV.rowHeight, 84)).toEqual({ size: 84, columns: 0, rows: 0 });
		expect(rowLayout(5, 0, 0, 84)).toEqual({ size: 84, columns: 5, rows: 1 });
	});
});

describe('pocketLayout (the avatars in a pocket)', () => {
	// a face's pocket on the TV after Show: about 240 x 140 px
	const W = 240;
	const H = 140;
	const max = Math.round(TV.slide * POCKET_AVATAR);

	it('gives the TV its 52 px avatars', () => {
		expect(max).toBe(52);
		expect(pocketLayout(3, W, H, max)).toMatchObject({ size: 52, rows: 1 });
	});

	it('fills rows across before going down, at the biggest size', () => {
		const layout = pocketLayout(7, W, H, max);
		expect(layout.size).toBe(52);
		expect(layout.columns).toBe(4);
		expect(layout.rows).toBe(2);
	});

	it('a crowded pocket shrinks its avatars so they all fit', () => {
		for (const count of [10, 15, 25, 32]) {
			const layout = pocketLayout(count, W, H, max);
			expect(layout.columns * layout.rows).toBeGreaterThanOrEqual(count);
			const across = layout.columns * layout.size + (layout.columns - 1) * layout.size * POCKET_GAP;
			const down = layout.rows * layout.size + (layout.rows - 1) * layout.size * POCKET_GAP;
			expect(across).toBeLessThanOrEqual(W + 0.5);
			expect(down).toBeLessThanOrEqual(H + 0.5);
		}
		expect(pocketLayout(25, W, H, max).size).toBeLessThan(52);
		expect(pocketLayout(25, W, H, max).size).toBeGreaterThan(20);
	});

	it('empty, or not laid out yet', () => {
		expect(pocketLayout(0, W, H, max)).toEqual({ size: max, columns: 0, rows: 0 });
		expect(pocketLayout(4, 0, 0, max)).toEqual({ size: max, columns: 4, rows: 1 });
	});
});

describe('showDelay', () => {
	it('one after another in the board order, all within half a second', () => {
		expect(showDelay(0, 1)).toBe(0);
		expect(showDelay(0, 30)).toBe(0);
		const delays = Array.from({ length: 30 }, (_, i) => showDelay(i, 30));
		expect([...delays].sort((a, b) => a - b)).toEqual(delays);
		expect(delays.at(-1)).toBeLessThanOrEqual(450);
		expect(showDelay(2, 3)).toBeLessThanOrEqual(75);
	});
});
