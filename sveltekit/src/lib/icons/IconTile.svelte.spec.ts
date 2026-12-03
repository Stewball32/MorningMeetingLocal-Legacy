// An icon's tile on the Icons page (jsdom): its picture (small, lazy), its name, a pill per use
// (pressed when on, named "Guests: Fox", busy while saving), a click that opens or selects, and
// the marks (doesn't match, no picture, deleted elsewhere) that never add or take away anything
// that takes space. The real sizes and positions are checked in the browsers.
import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { IconRecord } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/index.ts', () => ({
	pb: {},
	getPbImageUrl: (collectionId: string, id: string, file: string) =>
		`http://pb/api/files/${collectionId}/${id}/${file}`
}));

const IconTile = (await import('./IconTile.svelte')).default;

const fox = {
	id: 'fox000000000001',
	collectionId: 'pbc_423132189',
	collectionName: 'icons',
	name: 'Fox',
	image: 'fox.png',
	for_guests: true,
	for_calendar: false,
	tags: ['tagfox000000001']
} as IconRecord;

function setup(props: Record<string, unknown> = {}) {
	const onToggle = vi.fn();
	const onOpen = vi.fn();
	const onSelect = vi.fn();
	const view = render(IconTile, {
		icon: fox,
		id: fox.id,
		onToggle,
		onOpen,
		onSelect,
		...props
	});
	const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
		view.container.querySelector<T>(selector);
	return { view, q, onToggle, onOpen, onSelect };
}

describe('IconTile', () => {
	it('shows the small picture (lazy), the name with the full name as a tooltip', () => {
		const { q } = setup();
		const img = q<HTMLImageElement>('img');
		expect(img?.getAttribute('src')).toBe(
			'http://pb/api/files/pbc_423132189/fox000000000001/fox.png?thumb=100x100'
		);
		expect(img?.getAttribute('loading')).toBe('lazy');
		expect(img?.getAttribute('decoding')).toBe('async');
		expect(img?.getAttribute('alt')).toBe('');
		const button = q('[data-edit]');
		expect(button?.textContent?.trim()).toBe('Fox');
		expect(button?.getAttribute('title')).toBe('Fox');
		expect(button?.getAttribute('aria-label')).toBe('Edit Fox');
		expect(q('li')?.dataset.icon).toBe(fox.id);
	});

	it('has a pill per use: pressed when on, named "<use>: <icon>", flipping it', async () => {
		const { q, onToggle } = setup();
		const guests = q('[data-use="for_guests"]');
		const calendar = q('[data-use="for_calendar"]');
		expect(guests?.textContent?.trim()).toBe('Guest');
		expect(calendar?.textContent?.trim()).toBe('Calendar');
		expect(guests?.getAttribute('aria-pressed')).toBe('true');
		expect(calendar?.getAttribute('aria-pressed')).toBe('false');
		expect(guests?.getAttribute('aria-label')).toBe('Guests: Fox');
		expect(calendar?.getAttribute('aria-label')).toBe('Calendar: Fox');
		await fireEvent.click(guests!);
		await fireEvent.click(calendar!);
		expect(onToggle.mock.calls).toEqual([
			['for_guests', false],
			['for_calendar', true]
		]);
	});

	it('looks the same size whatever the pills say (only colours change)', async () => {
		const { view, q } = setup();
		const shape = () => ({
			li: q('li')?.className.match(/\bh-\S+/g),
			pills: [...view.container.querySelectorAll('[data-use]')].map((pill) =>
				pill.className
					.split(' ')
					.filter((c) => /^(h-|w-|px-|py-|text-|border-2|truncate|flex-|min-w-)/.test(c))
					.join(' ')
			),
			count: view.container.querySelectorAll('*').length
		});
		const before = shape();
		await view.rerender({ icon: { ...fox, for_guests: false, for_calendar: true } });
		expect(shape()).toEqual(before);
		expect(before.li).toEqual(['h-44']);
		// each pill as wide as its word needs, sharing what is left ("Calendar" isn't cut short)
		expect(before.pills).toEqual([
			'h-7 min-w-0 flex-auto truncate border-2 px-1.5 text-xs',
			'h-7 min-w-0 flex-auto truncate border-2 px-1.5 text-xs'
		]);
	});

	it("ignores a busy pill's clicks, and says it is busy", async () => {
		const { q, onToggle } = setup({ busy: ['for_guests'] });
		const guests = q('[data-use="for_guests"]');
		expect(guests?.getAttribute('aria-busy')).toBe('true');
		await fireEvent.click(guests!);
		expect(onToggle).not.toHaveBeenCalled();
		expect(q('[data-use="for_calendar"]')?.hasAttribute('aria-busy')).toBe(false);
	});

	it('opens the dialog on a click, or selects while selecting (Shift for a range)', async () => {
		const { view, q, onOpen, onSelect } = setup();
		await fireEvent.click(q('[data-edit]')!);
		expect(onOpen).toHaveBeenCalledTimes(1);
		expect(q('[data-check]')).toBeNull();

		await view.rerender({ selecting: true, selected: false });
		const button = q('[data-edit]');
		expect(button?.getAttribute('role')).toBe('checkbox');
		expect(button?.getAttribute('aria-checked')).toBe('false');
		expect(button?.getAttribute('aria-label')).toBe('Select Fox');
		expect(q('[data-check]')).not.toBeNull();
		await fireEvent.click(button!);
		await fireEvent.click(button!, { shiftKey: true });
		expect(onSelect.mock.calls).toEqual([[false], [true]]);
		expect(onOpen).toHaveBeenCalledTimes(1);

		await view.rerender({ selecting: true, selected: true });
		expect(q('[data-edit]')?.getAttribute('aria-checked')).toBe('true');
	});

	it('marks an icon that no longer matches the filter', async () => {
		const { view, q } = setup();
		expect(q('[data-stale-tag]')).toBeNull();
		await view.rerender({ stale: true });
		expect(q('li')?.hasAttribute('data-stale')).toBe(true);
		expect(q('[data-stale-tag]')?.textContent?.trim()).toBe("Doesn't match");
		expect(q('[data-edit]')?.getAttribute('aria-label')).toBe(
			'Edit Fox (changed: it no longer matches the filter)'
		);
	});

	it('says when guests need a picture', () => {
		const { q } = setup({ icon: { ...fox, image: '' } });
		expect(q('img')).toBeNull();
		expect(q('[title="No picture: guests need one"]')).not.toBeNull();
		expect(q('[data-edit]')?.getAttribute('aria-label')).toBe(
			'Edit Fox (no picture: guests need one)'
		);
		const { q: plain } = setup({ icon: { ...fox, image: '', for_guests: false } });
		expect(plain('[title="No picture: guests need one"]')).toBeNull();
		expect(plain('[data-edit]')?.getAttribute('aria-label')).toBe('Edit Fox (no picture)');
	});

	it('keeps an empty place for an icon deleted elsewhere: nothing to press', () => {
		const { q } = setup({ icon: null });
		const li = q('li');
		expect(li?.hasAttribute('data-gone')).toBe(true);
		expect(li?.getAttribute('aria-hidden')).toBe('true');
		expect(li?.textContent?.trim()).toBe('Deleted');
		expect(q('button')).toBeNull();
		expect(li?.className).toContain('h-44');
	});
});
