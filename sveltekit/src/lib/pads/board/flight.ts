// The avatars' flights on the board's Feelings screen: on Show each avatar flies into its pocket
// from the person's picture in the row; after Show, an avatar added to a pocket flies in from
// where that person was drawn (an avatar leaving another pocket, e.g. 3 → 4 picks into "A lot of
// Feelings!", or else their picture), and one taken off shrinks away. Under
// prefers-reduced-motion every flight is a fade.
//
// The stage is scaled with a CSS transform, so screen distances (getBoundingClientRect) are
// divided by that scale before they go into the avatar's own transform.

import { cubicInOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

export interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** How long a flight takes (ms), and a fade. */
export const FLIGHT_MS = 650;
export const FADE_MS = 220;

/**
 * Where an element drawn at `to` starts, to look as if it were at `from` (both on screen, in
 * screen px): the translation in its own px (`scale`: screen px per px of the element, the
 * stage's scale) and the size it starts at, as a factor.
 */
export const flightStart = (to: Box, from: Box, scale: number) => {
	const s = scale > 0 ? scale : 1;
	return {
		x: (from.left + from.width / 2 - (to.left + to.width / 2)) / s,
		y: (from.top + from.height / 2 - (to.top + to.height / 2)) / s,
		size: to.width > 0 ? from.width / to.width : 1
	};
};

export interface FlyInOptions {
	/** where it flies from, read when the flight starts (undefined: it fades in) */
	from: () => Box | undefined;
	delay?: number;
	/** prefers-reduced-motion: a fade */
	reduced?: boolean;
}

/** An avatar arriving in a pocket (Svelte `in:` transition). */
export function flyIn(node: HTMLElement, { from, delay = 0, reduced = false }: FlyInOptions) {
	const fade = (): TransitionConfig => ({
		delay: reduced ? 0 : delay,
		duration: FADE_MS,
		css: (t) => `opacity: ${t}`
	});
	if (reduced) return fade();
	const source = from();
	const target = node.getBoundingClientRect();
	if (!source || !(source.width > 0) || !(target.width > 0) || !(node.offsetWidth > 0))
		return fade();
	const start = flightStart(target, source, target.width / node.offsetWidth);
	return {
		delay,
		duration: FLIGHT_MS,
		easing: cubicInOut,
		// (above the cards it passes over: nothing between them makes a stacking context)
		css: (t: number, u: number) =>
			`z-index: 40; transform: translate(${start.x * u}px, ${start.y * u}px) scale(${start.size + (1 - start.size) * t});`
	} satisfies TransitionConfig;
}

/** An avatar leaving a pocket (Svelte `out:` transition): it shrinks away, or fades. */
export function shrinkOut(_node: HTMLElement, { reduced = false }: { reduced?: boolean } = {}) {
	return {
		duration: FADE_MS,
		css: (t: number) =>
			reduced ? `opacity: ${t}` : `opacity: ${t}; transform: scale(${0.4 + 0.6 * t});`
	} satisfies TransitionConfig;
}
