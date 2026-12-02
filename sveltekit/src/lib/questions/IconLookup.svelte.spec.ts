// "Choose from Icons" with many icons (jsdom): only the first ones are shown, "Show more" adds
// more, the search and a tag narrow the list (by name, word starts first; a top-level tag takes
// in its sub-tags), and icons without a picture are never offered. PocketBase is mocked.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { IconRecord, IconTag } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/live.ts', () => ({ watchCollection: vi.fn(async () => async () => {}) }));
const pb = vi.hoisted(() => ({ list: [] as unknown[], tags: [] as unknown[] }));
const listIconTags = vi.hoisted(() => vi.fn(async () => pb.tags));
vi.mock('#lib/pb/icon-tags.ts', () => ({ ICON_TAGS: 'icon_tags', listIconTags }));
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
		tags: [],
		...fields
	}) as IconRecord;

const tag = (id: string, name: string, fields: Partial<IconTag> = {}) =>
	({ id, name, parent: '', key: '', sort: 0, ...fields }) as IconTag;
const animals = tag('taganimals00001', 'Animals', { key: 'animals', sort: 10 });
const canines = tag('tagcanines00001', 'Dogs & foxes', {
	parent: animals.id,
	key: 'animals/dogs',
	sort: 11
});
const winter = tag('tagwinter000001', 'Winter');

const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

async function setup(list: IconRecord[]) {
	pb.list = list;
	pb.tags = [winter, canines, animals];
	listIconTags.mockClear();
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
		icon(200, { name: 'Fox', tags: [canines.id] }),
		icon(201, { name: 'Firefox', tags: [animals.id] }),
		icon(202, { name: 'Fox Bare', image: '', tags: [animals.id] }),
		icon(203, { name: 'Our Fox', tags: [winter.id] })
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

	it('narrows by search (word starts first) and by tag; never one without a picture', async () => {
		const { q, options } = await setup(many);
		await fireEvent.input(q('[data-icon-search]')!, { target: { value: 'fox' } });
		await settle();
		expect(options()).toEqual(['Fox', 'Our Fox', 'Firefox']);
		const select = q<HTMLSelectElement>('[data-icon-tag]');
		// the tags with pictures that match the search (none without tags: not listed)
		expect([...(select?.options ?? [])].map((option) => option.textContent?.trim())).toEqual([
			'All tags (3)',
			'Animals (2)',
			'Animals › Dogs & foxes (1)',
			'Winter (1)'
		]);
		await fireEvent.change(select!, { target: { value: animals.id } });
		await settle();
		// Animals takes in its sub-tag
		expect(options()).toEqual(['Fox', 'Firefox']);
		await fireEvent.change(select!, { target: { value: canines.id } });
		await settle();
		expect(options()).toEqual(['Fox']);
		await fireEvent.input(q('[data-icon-search]')!, { target: { value: 'zebra' } });
		await settle();
		expect(q('[data-icon-lookup]')?.textContent?.replace(/\s+/g, ' ')).toContain(
			"No icon's name has “zebra” in it with this tag."
		);
		await fireEvent.input(q('[data-icon-search]')!, { target: { value: '' } });
		await fireEvent.change(select!, { target: { value: '' } });
		await settle();
		// "No tags": the 120 things
		expect(options()).toHaveLength(48);
		expect(options()[0]).toBe('Thing 1');
	});

	it('has no tag choice before migration 11 (no icon has the field), and asks for no tags', async () => {
		const old = many.map((each) => {
			const copy: Partial<IconRecord> = { ...each };
			delete copy.tags;
			return copy as IconRecord;
		});
		const { q, options } = await setup(old);
		expect(q('[data-icon-tag]')).toBeNull();
		expect(listIconTags).not.toHaveBeenCalled();
		expect(options()).toHaveLength(48);
	});
});
