// The 0.4 s double-tap rule, for every tile and button of the answer pads and the board's
// Feelings screen (a feeling, Next, Done, the eye, a picture):
// - after a tap, the same tile ignores taps for 0.4 s, so a quick double tap picks once and
//   doesn't take it straight off again (a deliberate second tap, later, takes it off as usual);
// - when the screen changes under a finger (a new question, the Helper's next person, the sheet
//   opening or closing, Show or Hide), every tap waits 0.4 s (holdAll), so a tap aimed at the old
//   screen can't land on the new one.
//
// Like the guest board's tapsHeldUntil, these are times to tap again from, never timers: a
// browser can run a timer late (by a second or more in a tab it counts as hidden, or while it is
// busy), and the hold would then swallow the next real tap too. Different tiles never wait for
// each other, and a tile doesn't wait for its save (picks are local first, and queued).

/** How long a tap holds its tile, and a screen change every tile: as the guest board. */
export const DOUBLE_TAP_MS = 400;

export class TapGuard {
	readonly #now: () => number;
	readonly #holdMs: number;
	/** by tile: the time (#now) from which it takes a tap again */
	readonly #heldUntil = new Map<string, number>();
	/** every tile: the time from which taps count again */
	#allHeldUntil = Number.NEGATIVE_INFINITY;

	/** `now`: a clock in ms (performance.now by default). */
	constructor(now: () => number = () => performance.now(), holdMs: number = DOUBLE_TAP_MS) {
		this.#now = now;
		this.#holdMs = holdMs;
	}

	/**
	 * A tap on tile `id`: true when it counts (the caller acts on it), and the tile then ignores
	 * taps for 0.4 s; false when it is ignored (it is held), and nothing changes.
	 */
	tap(id: string): boolean {
		if (this.held(id)) return false;
		this.#heldUntil.set(id, this.#now() + this.#holdMs);
		return true;
	}

	/** True while a tap on tile `id` (or, without an id, on any tile) would be ignored. */
	held(id?: string): boolean {
		const now = this.#now();
		if (now < this.#allHeldUntil) return true;
		return id !== undefined && now < (this.#heldUntil.get(id) ?? Number.NEGATIVE_INFINITY);
	}

	/** The screen changed under a finger: every tile ignores taps for the next 0.4 s. */
	holdAll() {
		this.#allHeldUntil = Math.max(this.#allHeldUntil, this.#now() + this.#holdMs);
	}

	/** Forgets every hold (e.g. when a screen is shown afresh). */
	clear() {
		this.#heldUntil.clear();
		this.#allHeldUntil = Number.NEGATIVE_INFINITY;
	}
}
