import { describe, expect, it } from 'vitest';
import {
	initialsOf,
	NAME_EM,
	NAME_LINE,
	NAME_SHRINK,
	NAME_WRAP_EM,
	nameLeast,
	nameSize,
	needsTwoLines,
	POCKET_AVATAR,
	POCKET_GAP,
	POCKET_NAMED_LEAST,
	POCKET_NAMED_WIDTH,
	pocketLayout,
	ROW_GAP_X,
	ROW_ITEM_HEIGHT,
	ROW_ITEM_MAX_WIDTH,
	ROW_ITEM_WIDTH,
	ROW_NAME,
	ROW_PICTURE,
	ROW_PICTURE_SHOWN,
	rowItemWidth,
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

	it('keeps room for the names at their least size under small pictures (after Show)', () => {
		const least = nameLeast(TV.slide);
		for (const [height, max] of [
			[TV.rowHeight, 84],
			[TV.shownHeight, 56],
			// a 1366x768 laptop after Show
			[106, 40]
		]) {
			const layout = rowLayout(32, TV.width, height, max, least);
			// each row: the picture, the gap and a name no smaller than `least`
			const name = Math.max(least, layout.size * ROW_NAME) * NAME_LINE;
			const perRow = layout.size * (ROW_ITEM_HEIGHT - ROW_NAME * NAME_LINE) + name;
			expect(layout.rows * perRow).toBeLessThanOrEqual(height + 0.5);
			expect(layout.columns * layout.size * ROW_ITEM_WIDTH).toBeLessThanOrEqual(TV.width);
		}
		// before Show the TV's names are bigger than the least anyway: the same pictures as without
		expect(rowLayout(32, TV.width, TV.rowHeight, 84, least)).toEqual(
			rowLayout(32, TV.width, TV.rowHeight, 84)
		);
	});
});

describe('rowItemWidth (a picture and its name)', () => {
	it("is about the picture's share of the row when the row is full across", () => {
		const layout = rowLayout(32, TV.width, TV.rowHeight, 84);
		const width = rowItemWidth(layout, TV.width);
		// (the size is a whole number of px: what is left over is shared)
		expect(width).toBeGreaterThanOrEqual(layout.size * (ROW_ITEM_WIDTH - ROW_GAP_X));
		expect(width).toBeLessThan(layout.size * (ROW_ITEM_WIDTH - ROW_GAP_X) + 2);
		expect(
			layout.columns * width + (layout.columns - 1) * layout.size * ROW_GAP_X
		).toBeLessThanOrEqual(TV.width + 0.5);
	});

	it('gives the names the room to spare after Show, up to a limit, still fitting across', () => {
		const layout = rowLayout(30, TV.width, TV.shownHeight, 56, nameLeast(TV.slide));
		const width = rowItemWidth(layout, TV.width);
		expect(width).toBeGreaterThan(layout.size * (ROW_ITEM_WIDTH - ROW_GAP_X));
		expect(width).toBeLessThanOrEqual(layout.size * ROW_ITEM_MAX_WIDTH);
		expect(
			layout.columns * width + (layout.columns - 1) * layout.size * ROW_GAP_X
		).toBeLessThanOrEqual(TV.width + 0.5);
		// "Grandma Rose" then fits at the least name size
		expect(nameSize('Grandma Rose', width, nameLeast(TV.slide))).toBe(nameLeast(TV.slide));
	});

	it('a row measured in whole px (rounded up) still fits the real, fractional width', () => {
		// e.g. a 1562.75 px row measured as 1563: filled exactly to 1563, its last picture wrapped
		// onto a third line (28 invited on the TV before Show)
		let checked = 0;
		for (let real = 600; real <= 2000; real += 0.25) {
			const measured = Math.round(real);
			for (const [height, max] of [
				[TV.rowHeight, 84],
				[TV.shownHeight, 56],
				[148, 65],
				[106, 40]
			]) {
				for (let count = 1; count <= 40; count++) {
					const layout = rowLayout(count, measured, height, max, nameLeast(TV.slide));
					const width = rowItemWidth(layout, measured);
					const row = layout.columns * width + (layout.columns - 1) * layout.size * ROW_GAP_X;
					// (half a px left for the browser's own rounding of each picture's width)
					expect(row).toBeLessThanOrEqual(real - 0.5 + 1e-9);
					checked++;
				}
			}
		}
		expect(checked).toBeGreaterThan(100_000);
	});

	it('not laid out yet', () => {
		expect(rowItemWidth({ size: 50, columns: 3, rows: 1 }, 0)).toBeCloseTo(
			50 * (ROW_ITEM_WIDTH - ROW_GAP_X),
			5
		);
	});
});

describe('names', () => {
	it('are never smaller than 12 px on the TV, nor 10 px on a laptop', () => {
		expect(nameLeast(987)).toBeCloseTo(12.34, 1);
		expect(nameLeast(707)).toBe(10);
		expect(nameLeast(0)).toBe(10);
	});

	it('a short name keeps its size; a long one gets smaller to fit, but not much', () => {
		expect(nameSize('Ava', 97, 16)).toBe(16);
		const grandma = nameSize('Grandma Rose', 97, 16.2);
		expect(grandma).toBeLessThan(16.2);
		expect(grandma).toBeGreaterThanOrEqual(16.2 * NAME_SHRINK);
		expect(12 * NAME_EM * grandma).toBeLessThanOrEqual(97);
		// far too long: the least it shrinks to (and it is cut off with …)
		expect(nameSize('Professor Maximiliana Montgomery-Wellington', 97, 16)).toBe(16 * NAME_SHRINK);
		// nothing to fit
		expect(nameSize('', 97, 16)).toBe(16);
		expect(nameSize('Ava', 0, 16)).toBe(16);
	});

	it('never smaller than the least size given (it is cut off with … instead)', () => {
		expect(nameSize('Grandma Rose', 60, 12.3, 12.3)).toBe(12.3);
		expect(nameSize('Grandma Rose', 97, 16.2, 15)).toBeGreaterThanOrEqual(15);
		expect(nameSize('Ava', 97, 16, 12)).toBe(16);
	});

	it('a long name needs a second line (judged on the wide side); a short one never', () => {
		const least = nameLeast(TV.slide);
		// a pocket on the TV: about 77 px for a name
		expect(needsTwoLines('Ava', 77, least)).toBe(false);
		expect(needsTwoLines('Arthur', 77, least)).toBe(false);
		expect(needsTwoLines('Grandma Rose', 77, least)).toBe(true);
		expect(needsTwoLines('Ms. Frizzle', 77, least)).toBe(true);
		expect(needsTwoLines('Mr. Jake', 77, least)).toBe(false);
		expect(needsTwoLines('Grandma Rose', 0, least)).toBe(false);
		expect(NAME_WRAP_EM).toBeGreaterThan(NAME_EM);
	});

	it('initials: the first letter of each of the first two words', () => {
		expect(initialsOf('Nora')).toBe('N');
		expect(initialsOf('Officer Dan')).toBe('OD');
		expect(initialsOf('  mary   jane smith ')).toBe('MJ');
		expect(initialsOf('Zoë')).toBe('Z');
		expect(initialsOf('Élodie')).toBe('É');
		expect(initialsOf('')).toBe('');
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
		expect(pocketLayout(0, W, H, max)).toMatchObject({ size: max, columns: 0, rows: 0 });
		expect(pocketLayout(4, 0, 0, max)).toMatchObject({ size: max, columns: 4, rows: 1 });
	});

	it('without names (no name line) it never has names', () => {
		for (const count of [1, 3, 7, 25]) expect(pocketLayout(count, W, H, max).named).toBe(false);
	});
});

describe('pocketLayout with names', () => {
	// a face's pocket on the TV after Show, as drawn: 241 x 113 px; names 12.3 px
	const W = 241;
	const H = 113;
	const max = 52;
	const line = nameLeast(TV.slide) * NAME_LINE;
	const fits = (count: number, layout: ReturnType<typeof pocketLayout>) => {
		expect(layout.columns * layout.rows).toBeGreaterThanOrEqual(count);
		const nameLine = layout.named ? line : 0;
		const down =
			layout.rows * (layout.size + nameLine) + (layout.rows - 1) * layout.size * POCKET_GAP;
		expect(down).toBeLessThanOrEqual(H + 0.5);
		expect(layout.columns * layout.pitch).toBeLessThanOrEqual(W + 0.5 + layout.size * POCKET_GAP);
	};

	it('a pocket with room: every avatar has its name under it, as big as it fits', () => {
		const few = pocketLayout(3, W, H, max, line);
		expect(few).toMatchObject({ size: 52, rows: 1, named: true });
		fits(3, few);
		for (const count of [4, 5, 8]) {
			const layout = pocketLayout(count, W, H, max, line);
			expect(layout.named).toBe(true);
			expect(layout.size).toBeGreaterThanOrEqual(max * POCKET_NAMED_LEAST);
			// room across for the name: at least POCKET_NAMED_WIDTH of the avatar
			expect(layout.pitch).toBeGreaterThanOrEqual(layout.size * POCKET_NAMED_WIDTH - 0.01);
			fits(count, layout);
		}
	});

	it('a crowded pocket leaves the names out, so the avatars stay big enough to count', () => {
		for (const count of [12, 25, 32]) {
			const layout = pocketLayout(count, W, H, max, line);
			expect(layout.named).toBe(false);
			expect(layout).toEqual(pocketLayout(count, W, H, max));
			fits(count, layout);
		}
	});

	it('a smaller pocket (a 1366x768 laptop) has names only for a few', () => {
		const laptop = { W: 169, H: 79, max: 37, line: nameLeast(707) * NAME_LINE };
		expect(pocketLayout(3, laptop.W, laptop.H, laptop.max, laptop.line).named).toBe(true);
		expect(pocketLayout(8, laptop.W, laptop.H, laptop.max, laptop.line).named).toBe(false);
	});

	it('keeps the names down to `namedLeast` px when given (the Question of the Day: big avatars)', () => {
		// a Yes column on the TV: 108 px at most, names kept while the avatars are 52 px or more
		const W = 420;
		const H = 340;
		const line = 21;
		const crowded = pocketLayout(13, W, H, 108, line);
		expect(crowded.named).toBe(false);
		const named = pocketLayout(13, W, H, 108, line, 52);
		expect(named.named).toBe(true);
		expect(named.size).toBeGreaterThanOrEqual(52);
		const down = named.rows * (named.size + line) + (named.rows - 1) * named.size * POCKET_GAP;
		expect(down).toBeLessThanOrEqual(H);
		expect(named.columns * named.pitch).toBeLessThanOrEqual(W);
		// a few: as big as allowed, with names
		expect(pocketLayout(3, W, H, 108, line, 52)).toMatchObject({ size: 108, named: true });
		// without it, as before (POCKET_NAMED_LEAST of max)
		expect(pocketLayout(13, W, H, 108, line, 108 * POCKET_NAMED_LEAST)).toEqual(crowded);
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
