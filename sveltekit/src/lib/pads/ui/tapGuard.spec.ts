import { describe, expect, it } from 'vitest';
import { DOUBLE_TAP_MS, TapGuard } from './tapGuard.ts';

/** A clock the test moves by hand. */
const clock = () => {
	let now = 1000;
	return { now: () => now, wait: (ms: number) => (now += ms) };
};

describe('the 0.4 s double-tap rule', () => {
	it('is 400 ms, like the guest screen', () => {
		expect(DOUBLE_TAP_MS).toBe(400);
	});

	it('ignores a second tap within 0.4 s, and counts one after it', () => {
		const time = clock();
		const guard = new TapGuard(time.now);
		expect(guard.tap('happy')).toBe(true);
		time.wait(150);
		expect(guard.tap('happy')).toBe(false); // the double tap: picked once, not taken off
		time.wait(249);
		expect(guard.tap('happy')).toBe(false);
		time.wait(1);
		expect(guard.tap('happy')).toBe(true); // a deliberate second tap takes it off
	});

	it('an ignored tap does not hold the tile any longer', () => {
		const time = clock();
		const guard = new TapGuard(time.now);
		guard.tap('happy');
		time.wait(300);
		expect(guard.tap('happy')).toBe(false);
		time.wait(100);
		expect(guard.tap('happy')).toBe(true);
	});

	it('holds tiles apart: different tiles never wait for each other', () => {
		const time = clock();
		const guard = new TapGuard(time.now);
		for (const id of ['happy', 'calm', 'excited', 'silly', 'scared']) {
			expect(guard.tap(id)).toBe(true);
			time.wait(50);
		}
		expect(guard.held('happy')).toBe(true);
		expect(guard.held('mad')).toBe(false);
	});

	it('holds every tile for 0.4 s when the screen changes under a finger', () => {
		const time = clock();
		const guard = new TapGuard(time.now);
		expect(guard.tap('next')).toBe(true);
		guard.holdAll(); // the Helper moved on to the next child
		time.wait(100);
		expect(guard.tap('happy')).toBe(false); // the second tap of a double tap on Next
		expect(guard.held()).toBe(true);
		time.wait(300);
		expect(guard.held()).toBe(false);
		expect(guard.tap('happy')).toBe(true);
	});

	it('is a time, not a timer: a stalled event loop cannot swallow a later tap', () => {
		const time = clock();
		const guard = new TapGuard(time.now);
		guard.tap('happy');
		guard.holdAll();
		// nothing ran for 5 s (a busy or hidden tab): no timer had to fire for the hold to end
		time.wait(5000);
		expect(guard.tap('happy')).toBe(true);
		expect(guard.tap('calm')).toBe(true);
	});

	it('forgets every hold on clear', () => {
		const time = clock();
		const guard = new TapGuard(time.now);
		guard.tap('happy');
		guard.holdAll();
		guard.clear();
		expect(guard.tap('happy')).toBe(true);
	});

	it('uses performance.now by default', () => {
		const guard = new TapGuard();
		expect(guard.tap('a')).toBe(true);
		expect(guard.tap('a')).toBe(false);
	});
});
