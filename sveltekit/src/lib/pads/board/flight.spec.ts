import { describe, expect, it } from 'vitest';
import { FADE_MS, FLIGHT_MS, flightStart, flyIn, shrinkOut } from './flight.ts';

const box = (left: number, top: number, size: number) => ({ left, top, width: size, height: size });

/** an element drawn at `rect` on screen, `layout` px wide (the stage's scale = rect / layout) */
const drawnAt = (rect: ReturnType<typeof box>, layout = rect.width) =>
	({
		getBoundingClientRect: () => rect,
		offsetWidth: layout
	}) as unknown as HTMLElement;

describe('flightStart', () => {
	it('starts over the source, centre on centre, at its size', () => {
		expect(flightStart(box(100, 400, 50), box(300, 100, 80), 1)).toEqual({
			x: 215,
			y: -285,
			size: 1.6
		});
	});

	it('divides screen distances by the stage scale (the transform is in the unscaled stage)', () => {
		// the same flight on a stage drawn at half size
		expect(flightStart(box(50, 200, 25), box(150, 50, 40), 0.5)).toEqual({
			x: 215,
			y: -285,
			size: 1.6
		});
	});
});

describe('flyIn', () => {
	it('flies from the source to its place, above what it passes over', () => {
		const t = flyIn(drawnAt(box(100, 400, 50)), { from: () => box(300, 100, 80), delay: 30 });
		expect(t.duration).toBe(FLIGHT_MS);
		expect(t.delay).toBe(30);
		// at the start (t = 0) it is over the source; at the end, at home
		expect(t.css?.(0, 1)).toContain('translate(215px, -285px) scale(1.6)');
		expect(t.css?.(1, 0)).toContain('translate(0px, 0px) scale(1)');
		expect(t.css?.(0.5, 0.5)).toContain('z-index: 40');
	});

	it('fades in when there is nowhere to fly from (or nothing is laid out)', () => {
		const none = flyIn(drawnAt(box(100, 400, 50)), { from: () => undefined });
		expect(none.duration).toBe(FADE_MS);
		expect(none.css?.(0.3, 0.7)).toBe('opacity: 0.3');
		const hidden = flyIn(drawnAt(box(0, 0, 0), 0), { from: () => box(300, 100, 80) });
		expect(hidden.css?.(0.3, 0.7)).toBe('opacity: 0.3');
	});

	it('prefers-reduced-motion: a fade, never a flight, and no wait', () => {
		const t = flyIn(drawnAt(box(100, 400, 50)), {
			from: () => box(300, 100, 80),
			delay: 200,
			reduced: true
		});
		expect(t.delay).toBe(0);
		expect(t.css?.(0.5, 0.5)).toBe('opacity: 0.5');
	});
});

describe('shrinkOut', () => {
	it('shrinks away, or (reduced motion) fades', () => {
		const node = drawnAt(box(0, 0, 50));
		expect(shrinkOut(node).css(0.5)).toContain('scale(0.7)');
		expect(shrinkOut(node, { reduced: true }).css(0.5)).toBe('opacity: 0.5');
	});
});
