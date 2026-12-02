// "Choose from Icons" with many icons (jsdom): only the first ones are shown, "Show more" adds
// more, the search and the category narrow the list (by name, word starts first), and icons
// without a picture are never offered. PocketBase is mocked.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { IconRecord } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/live.ts', () => ({ watchCollection: vi.fn(async () => async () => {}) }));
const pb = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('#lib/pb/icons.ts', () => ({
	ICONS: 'icons',
	listIcons: vi.fn(async () => pb.list),
	iconPictureUrl: (icon: { id: string; image: string }, thumb?: string) =>
		icon.image ? `http://pb/${icon.id}/${icon.image}${thumb ? `?thumb=${thumb}` : ''}` : ''
}));

const IconLookup = (await import('./IconLookup.svelte')).default;

const icon = (index: number, fields: Partial<IconRecord> = {}) =>
	({
		id: `icon${String(index).padStart(11, '0')}`,
		collectionId: 'pbc_423132189',
		collectionName: 'icons',
		name: `Thing ${index}`,
		image: 'pic.png',
		for_guests: false,
		for_calendar: false,
		category: 'objects',
		...fields
	}) as IconRecord;

const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

async function setup(list: IconRecord[]) {
	pb.list = list;
	const onPick = vi.fn();
	const view = render(IconLookup, { onPick, onClose: vi.fn() });
	await settle();
	const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
		view.container.querySelector<T>(selector);
	const options = () =>
		[...view.container.querySelectorAll<HTMLElement>('[data-icon-option]')].map((option) =>
			option.textContent?.trim()
		);
	return { view, q, options, onPick };
}

describe('IconLookup with many icons', () => {
	const many = [
		...Array.from({ length: 120 }, (_, index) => icon(index + 1)),
		icon(200, { name: 'Fox', category: 'animals' }),
		icon(201, { name: 'Firefox', category: 'animals' }),
		icon(202, { name: 'Fox Bare', image: '' }),
		icon(203, { name: 'Our Fox', category: '' })
	];

	it('shows the first 48 by name, then more on "Show more"', async () => {
		const { q, options } = await setup(many);
		expect(options()).toHaveLength(48);
		expect(options().slice(0, 3)).toEqual(['Firefox', 'Fox', 'Our Fox']);
		// numbers by value: Thing 2 before Thing 10
		expect(options().slice(3, 6)).toEqual(['Thing 1', 'Thing 2', 'Thing 3']);
		expect(q('[data-icon-more-text]')?.textContent?.trim()).toBe(
			'Showing 48 of 123: type a name to find one.'
		);
		await fireEvent.click(q('[data-icon-more]')!);
		await settle();
		expect(options()).toHaveLength(96);
		await fireEvent.click(q('[data-icon-more]')!);
		await settle();
		expect(options()).toHaveLength(123);
		expect(q('[data-icon-more]')).toBeNull();
	});

	it('narrows by search (word starts first) and by category; never one without a picture', async () => {
		const { q, options } = await setup(many);
		await fireEvent.input(q('[data-icon-search]')!, { target: { value: 'fox' } });
		await settle();
		expect(options()).toEqual(['Fox', 'Our Fox', 'Firefox']);
		const select = q<HTMLSelectElement>('[data-icon-category]');
		expect([...(select?.options ?? [])].map((option) => option.textContent?.trim())).toEqual([
			'All categories',
			'Animals (2)',
			'My own (1)'
		]);
		await fireEvent.change(select!, { target: { value: 'animals' } });
		await settle();
		expect(options()).toEqual(['Fox', 'Firefox']);
		await fireEvent.input(q('[data-icon-search]')!, { target: { value: 'zebra' } });
		await settle();
		expect(q('[data-icon-lookup]')?.textContent?.replace(/\s+/g, ' ')).toContain(
			"No icon's name has “zebra” in it in this category."
		);
	});

	it('has no category choice before migration 11 (no icon has the field)', async () => {
		const old = many.map((each) => {
			const copy: Partial<IconRecord> = { ...each };
			delete copy.category;
			return copy as IconRecord;
		});
		const { q, options } = await setup(old);
		expect(q('[data-icon-category]')).toBeNull();
		expect(options()).toHaveLength(48);
	});
});
