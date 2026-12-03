// "Manage tags" (jsdom, in its dialog): the two-level list with how many icons each tag shows, a
// new tag or sub-tag, a rename (a taken name refused), and a delete that asks first ("Remove
// “Winter” from 2 icons? Its sub-tag goes too."). The page's callbacks are mocked; the browsers
// check the rest against PocketBase.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IconRecord, IconTag } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/index.ts', () => ({ pb: {}, isNotFound: () => false }));

const ManageTagsDialog = (await import('./ManageTagsDialog.svelte')).default;

const tag = (id: string, name: string, fields: Partial<IconTag> = {}) =>
	({ id, name, parent: '', key: '', sort: 0, ...fields }) as IconTag;
const animals = tag('taganimals00001', 'Animals', { key: 'animals', sort: 10 });
const birds = tag('tagbirds0000001', 'Birds', {
	parent: animals.id,
	key: 'animals/birds',
	sort: 11
});
const winter = tag('tagwinter000001', 'Winter');
const snow = tag('tagsnow00000001', 'Snow days', { parent: winter.id });
const icon = (id: string, tags: string[]) => ({ id, name: id, tags }) as unknown as IconRecord;
const icons = [
	icon('owl', [birds.id]),
	icon('fox', [animals.id, winter.id]),
	icon('sled', [snow.id]),
	icon('cup', [])
];

const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

async function setup(list = [winter, birds, animals, snow]) {
	const handlers = {
		onCreate: vi.fn(async (name: string, parent: string) =>
			tag('tagnew000000001', name, { parent })
		),
		onRename: vi.fn(async (t: IconTag, name: string) => ({ ...t, name })),
		onDelete: vi.fn(async () => {}),
		onClose: vi.fn()
	};
	render(ManageTagsDialog, { open: true, session: 1, tags: list, icons, ...handlers });
	await settle();
	const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
		document.querySelector<T>(`[data-manage-tags] ${selector}`);
	const rows = () =>
		[...document.querySelectorAll<HTMLElement>('[data-manage-tags] [data-tag-row]')].map((row) =>
			[
				row.querySelector('[data-tag-name]')?.textContent?.trim(),
				row.querySelector('[data-tag-count]')?.textContent?.trim()
			].join(': ')
		);
	const row = (t: IconTag) => `[data-tag-row="${t.id}"]`;
	return { ...handlers, q, rows, row };
}

beforeEach(() => {
	document.body.innerHTML = '';
});

describe('Manage tags', () => {
	it("lists the tool's tags in order, then the own ones, each sub-tag under its tag, with counts", async () => {
		const { rows, q } = await setup();
		// a top-level tag counts its sub-tags' icons, each icon once
		expect(rows()).toEqual([
			'Animals: 2 icons',
			'Birds: 1 icon',
			'Winter: 2 icons',
			'Snow days: 1 icon'
		]);
		expect(q('[data-tag-row="tagbirds0000001"]')?.classList.contains('pl-8')).toBe(true);
		expect(document.querySelector('[role="dialog"]')?.textContent).toContain('4 tags.');
	});

	it('adds a tag or a sub-tag (only under a top-level tag), and refuses a taken name', async () => {
		const { q, onCreate } = await setup();
		const parents = [...q<HTMLSelectElement>('[data-new-tag-parent]')!.options].map((o) =>
			o.textContent?.trim()
		);
		expect(parents).toEqual(['Nothing: a tag of its own', 'Animals', 'Winter']);
		await fireEvent.input(q('[data-new-tag-name]')!, { target: { value: ' winter ' } });
		await fireEvent.submit(q('[data-new-tag]')!);
		await settle();
		expect(q('[data-new-tag] [role="alert"]')?.textContent).toContain(
			"There's already a tag called “Winter”."
		);
		expect(onCreate).not.toHaveBeenCalled();
		await fireEvent.input(q('[data-new-tag-name]')!, { target: { value: ' Spring ' } });
		await fireEvent.change(q('[data-new-tag-parent]')!, { target: { value: animals.id } });
		await fireEvent.submit(q('[data-new-tag]')!);
		await settle();
		expect(onCreate).toHaveBeenCalledWith('Spring', animals.id);
		expect(q('[data-manage-status]')?.textContent).toBe('Added “Spring” under Animals.');
		expect(q<HTMLInputElement>('[data-new-tag-name]')?.value).toBe('');
	});

	it('keeps the focus in the New tag box after adding (Enter or the button), for the next name', async () => {
		const { q, onCreate } = await setup();
		let finish = () => {};
		onCreate.mockImplementation(
			(name: string, parent: string) =>
				new Promise<IconTag>((resolve) => {
					finish = () => resolve(tag('tagnew000000001', name, { parent }));
				})
		);
		const box = q<HTMLInputElement>('[data-new-tag-name]')!;
		box.focus();
		await fireEvent.input(box, { target: { value: 'Spring fun' } });
		await fireEvent.submit(q('[data-new-tag]')!);
		await settle();
		// on its way: the box can't change, but it isn't disabled (that would drop the focus)
		expect(box.readOnly).toBe(true);
		expect(box.disabled).toBe(false);
		expect(document.activeElement).toBe(box);
		finish();
		await settle();
		expect(q('[data-manage-status]')?.textContent).toBe('Added “Spring fun”.');
		expect(box.readOnly).toBe(false);
		expect(document.activeElement).toBe(box);

		// the Add tag button (disabled while adding): the focus comes back to the box
		await fireEvent.input(box, { target: { value: 'Picnic' } });
		const add = q<HTMLButtonElement>('[data-new-tag-add]')!;
		add.focus();
		await fireEvent.click(add);
		await settle();
		expect(add.disabled).toBe(true);
		add.blur(); // what a browser does with a focused button it disables
		finish();
		await settle();
		expect(q('[data-manage-status]')?.textContent).toBe('Added “Picnic”.');
		expect(document.activeElement).toBe(box);

		// moved on elsewhere meanwhile (a rename): the focus stays there
		await fireEvent.input(box, { target: { value: 'Zoo trip' } });
		await fireEvent.submit(q('[data-new-tag]')!);
		await settle();
		const rename = q<HTMLButtonElement>('[data-tag-row="tagwinter000001"] [data-rename]')!;
		rename.focus();
		finish();
		await settle();
		expect(document.activeElement).toBe(rename);
	});

	it('renames in place; a taken name is refused; the same name changes nothing', async () => {
		const { q, row, onRename } = await setup();
		await fireEvent.click(q(`${row(birds)} [data-rename]`)!);
		await settle();
		const input = q<HTMLInputElement>(`${row(birds)} [data-rename-input]`)!;
		expect(input.value).toBe('Birds');
		expect(document.activeElement).toBe(input);
		await fireEvent.input(input, { target: { value: 'ANIMALS' } });
		await fireEvent.submit(input.form!);
		await settle();
		expect(q(`${row(birds)} [role="alert"]`)?.textContent).toContain(
			"There's already a tag called “Animals”."
		);
		await fireEvent.input(input, { target: { value: 'Birds ' } });
		await fireEvent.submit(input.form!);
		await settle();
		expect(onRename).not.toHaveBeenCalled();
		expect(q(`${row(birds)} [data-rename-input]`)).toBeNull();
		await fireEvent.click(q(`${row(birds)} [data-rename]`)!);
		await settle();
		const again = q<HTMLInputElement>(`${row(birds)} [data-rename-input]`)!;
		await fireEvent.input(again, { target: { value: 'Feathered friends' } });
		await fireEvent.submit(again.form!);
		await settle();
		expect(onRename).toHaveBeenCalledWith(birds, 'Feathered friends');
		expect(q('[data-manage-status]')?.textContent).toBe('Renamed “Birds” to “Feathered friends”.');
	});

	it('asks before deleting: how many icons lose it, and that its sub-tags go too', async () => {
		const { q, row, onDelete } = await setup();
		await fireEvent.click(q(`${row(winter)} [data-delete]`)!);
		await settle();
		expect(q(`${row(winter)} [data-delete-question]`)?.textContent?.trim()).toBe(
			'Remove “Winter” from 2 icons? Its sub-tag goes too.'
		);
		await fireEvent.click(q(`${row(winter)} [data-delete-cancel]`)!);
		await settle();
		expect(q('[data-delete-confirm]')).toBeNull();
		expect(onDelete).not.toHaveBeenCalled();
		await fireEvent.click(q(`${row(birds)} [data-delete]`)!);
		await settle();
		expect(q(`${row(birds)} [data-delete-question]`)?.textContent?.trim()).toBe(
			'Remove “Birds” from 1 icon?'
		);
		await fireEvent.click(q(`${row(birds)} [data-delete-ok]`)!);
		await settle();
		expect(onDelete).toHaveBeenCalledWith(birds);
		expect(q('[data-manage-status]')?.textContent).toBe('Deleted “Birds”, and took it off 1 icon.');
	});

	it('asks without icons, and says when there are no tags yet', async () => {
		const lonely = tag('taglonely000001', 'Lonely');
		const { q, row } = await setup([lonely]);
		await fireEvent.click(q(`${row(lonely)} [data-delete]`)!);
		await settle();
		expect(q(`${row(lonely)} [data-delete-question]`)?.textContent?.trim()).toBe(
			'Delete “Lonely”? No icon has it.'
		);
		document.body.innerHTML = '';
		const empty = await setup([]);
		expect(empty.q('[data-no-tags]')?.textContent).toContain('No tags yet.');
	});
});
