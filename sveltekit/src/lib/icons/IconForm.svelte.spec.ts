// The edit dialog's Tags (jsdom): the icon's tags as chips ("Animals › Birds"), × takes one off,
// "Add tag" adds one, and Save sends only the tags added and taken off ("tags+" / "tags-", so a
// tag another window gave the icon meanwhile stays); none of it without migration 11. PocketBase
// is mocked; the browsers check the rest.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IconRecord, IconTag } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/index.ts', () => ({ pb: {}, isNotFound: () => false }));
const pb = vi.hoisted(() => ({
	countIconUses: vi.fn(async () => ({ guests: 0, calendar: 0 })),
	createIcon: vi.fn(),
	updateIcon: vi.fn(),
	iconPictureUrl: () => 'http://pb/owl.png'
}));
vi.mock('#lib/pb/icons.ts', () => pb);

const IconFormDialog = (await import('./IconFormDialog.svelte')).default;

const tag = (id: string, name: string, fields: Partial<IconTag> = {}) =>
	({ id, name, parent: '', key: '', sort: 0, ...fields }) as IconTag;
const animals = tag('taganimals00001', 'Animals', { key: 'animals', sort: 10 });
const birds = tag('tagbirds0000001', 'Birds', {
	parent: animals.id,
	key: 'animals/birds',
	sort: 11
});
const winter = tag('tagwinter000001', 'Winter');
const night = tag('tagnight0000001', 'Night');
const tags = [animals, birds, winter, night];

const owl = {
	id: 'owl000000000001',
	collectionId: 'pbc_423132189',
	collectionName: 'icons',
	name: 'Owl',
	image: 'owl.png',
	for_guests: false,
	for_calendar: false,
	tags: [birds.id, night.id]
} as IconRecord;

const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

async function setup(props: Record<string, unknown> = {}) {
	const saved: [IconRecord, string][] = [];
	render(IconFormDialog, {
		open: true,
		session: 1,
		icon: owl,
		icons: [owl],
		tagsOn: true,
		tags,
		onCreateTag: vi.fn(),
		onSaved: (record: IconRecord, outcome: string) => saved.push([record, outcome]),
		onClose: () => {},
		...props
	});
	await settle();
	const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
		document.querySelector<T>(`[data-icon-form] ${selector}`);
	const chips = () =>
		[...document.querySelectorAll('[data-icon-form] [data-tag-chip]')].map((chip) =>
			chip.textContent?.trim()
		);
	const submit = async () => {
		await fireEvent.submit(document.querySelector('[data-icon-form]')!);
		await settle();
	};
	return { saved, q, chips, submit };
}

beforeEach(() => {
	document.body.innerHTML = '';
	pb.updateIcon.mockReset();
	pb.updateIcon.mockImplementation(async (id: string, changes: object) => ({
		...owl,
		id,
		...changes
	}));
});

describe("the icon form's Tags", () => {
	it("shows the icon's tags as chips, a sub-tag with its parent, each with a ×", async () => {
		const { chips, q } = await setup();
		expect(chips()).toEqual(['Animals › Birds', 'Night']);
		expect(q('[data-tag-remove]')?.getAttribute('aria-label')).toBe(
			'Remove the tag Animals › Birds'
		);
		expect(q('[data-tag-search]')?.getAttribute('aria-label')).toBe('Add tag');
	});

	it('sends only the tags added and taken off', async () => {
		const { chips, q, submit, saved } = await setup();
		await fireEvent.click(q('[data-tag-remove]')!);
		await settle();
		expect(chips()).toEqual(['Night']);
		// focus moves to the next chip's ×
		expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove the tag Night');
		await fireEvent.input(q('[data-tag-search]')!, { target: { value: 'wint' } });
		await settle();
		await fireEvent.keyDown(q('[data-tag-search]')!, { key: 'Enter' });
		await settle();
		expect(chips()).toEqual(['Night', 'Winter']);
		await submit();
		expect(pb.updateIcon).toHaveBeenCalledWith(
			owl.id,
			{ 'tags+': [winter.id], 'tags-': [birds.id] },
			undefined
		);
		expect(saved[0][1]).toBe('saved');
	});

	it('saves nothing when the tags end as they were, in any order', async () => {
		const { q, submit, saved } = await setup();
		await fireEvent.click(q('[data-tag-remove]')!);
		await settle();
		await fireEvent.input(q('[data-tag-search]')!, { target: { value: 'birds' } });
		await settle();
		await fireEvent.keyDown(q('[data-tag-search]')!, { key: 'Enter' });
		await settle();
		await submit();
		expect(pb.updateIcon).not.toHaveBeenCalled();
		expect(saved[0][1]).toBe('unchanged');
	});

	it('has no Tags, and sends none, without migration 11', async () => {
		const old = { ...owl } as Partial<IconRecord>;
		delete old.tags;
		const { q, submit } = await setup({ icon: old, icons: [old], tagsOn: false, tags: [] });
		expect(q('[data-icon-tags]')).toBeNull();
		await fireEvent.input(q('[data-initial-focus]')!, { target: { value: 'Barn Owl' } });
		await submit();
		expect(pb.updateIcon).toHaveBeenCalledWith(owl.id, { name: 'Barn Owl' }, undefined);
	});
});
