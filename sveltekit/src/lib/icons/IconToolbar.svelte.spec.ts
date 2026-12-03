// The Icons page's results line (jsdom): "n icons" and Clear filters, then, once icons changed
// since the view was made, "147 icons changed since" (read in full by screen readers on wide
// screens, in the tooltip, and by the browser suites) and Update view. On narrow screens it reads
// "147 changed", and only that text can be cut short, never the buttons. The real widths
// are checked in the browsers (480 to 1920 wide).
import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { IconRecord } from '#lib/pb/types.ts';
import { countFacets, NO_FILTER } from './browse.ts';
import { NO_TAG_INDEX } from './tags.ts';

const IconToolbar = (await import('./IconToolbar.svelte')).default;

const icons = [
	{ id: 'fox', name: 'Fox', for_guests: true, for_calendar: false, tags: [] },
	{ id: 'owl', name: 'Owl', for_guests: false, for_calendar: true, tags: [] }
] as unknown as IconRecord[];

function setup(props: Record<string, unknown> = {}) {
	const onClear = vi.fn();
	const onUpdate = vi.fn();
	const view = render(IconToolbar, {
		filter: NO_FILTER,
		facets: countFacets(icons, NO_FILTER),
		tagsOn: false,
		tags: NO_TAG_INDEX,
		subRowOf: null,
		shown: 2,
		changed: 0,
		filtered: false,
		selecting: false,
		onFilter: vi.fn(),
		onClear,
		onUpdate,
		onSelect: vi.fn(),
		onManageTags: vi.fn(),
		...props
	});
	const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
		view.container.querySelector<T>(selector);
	return { view, q, onClear, onUpdate };
}

describe('the results line', () => {
	it('says how many icons, without "changed since" while nothing changed', () => {
		const { q } = setup();
		expect(q('[data-results-count]')?.textContent?.trim()).toBe('2 icons');
		expect(q('[data-changed]')).toBeNull();
		expect(q('[data-update-view]')).toBeNull();
	});

	it('says "147 icons changed since" in full, with the words narrow screens leave out', async () => {
		const { q, onUpdate, onClear } = setup({ changed: 1470, filtered: true, shown: 4 });
		const changed = q('[data-changed]')!;
		expect(changed.textContent?.trim()).toBe('1,470 icons changed since');
		expect(changed.title).toBe('1,470 icons changed since');
		// on narrow screens "1,470 changed": "icons" and "since" show only from sm up
		const optional = [...changed.querySelectorAll('span')];
		expect(optional.map((span) => span.textContent)).toEqual(['icons', 'since']);
		for (const span of optional) expect(span.className).toBe('hidden sm:inline');
		// only this text gives way (truncated); the buttons keep their size
		expect(changed.className).toContain('min-w-0');
		expect(changed.className).toContain('truncate');
		for (const button of [q('[data-update-view]')!, q('[data-clear-filters]')!])
			expect(button.className).toContain('shrink-0');
		await fireEvent.click(q('[data-update-view]')!);
		await fireEvent.click(q('[data-clear-filters]')!);
		expect(onUpdate).toHaveBeenCalledTimes(1);
		expect(onClear).toHaveBeenCalledTimes(1);
	});

	it('says "1 icon changed since" for one', () => {
		const { q } = setup({ changed: 1 });
		expect(q('[data-changed]')?.textContent?.trim()).toBe('1 icon changed since');
		expect(q('[data-changed]')?.title).toBe('1 icon changed since');
	});
});
