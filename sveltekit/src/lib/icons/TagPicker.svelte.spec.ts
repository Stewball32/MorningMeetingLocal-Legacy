// Finding a tag to pick (jsdom): the list follows the typing (sub-tags as "Animals › Birds", word
// starts first), the arrows and Enter pick, the chosen ones are left out, "New tag "…"" asks where
// it goes and makes it, a refused name says why, dismiss() closes the list or the questions, and
// "Remove tag…"'s list of the icons' own tags with a note each. The browsers check the rest.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { IconTag } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/index.ts', () => ({ pb: {}, isNotFound: () => false }));

const TagPicker = (await import('./TagPicker.svelte')).default;

const tag = (id: string, name: string, fields: Partial<IconTag> = {}) =>
	({ id, name, parent: '', key: '', sort: 0, ...fields }) as IconTag;
const animals = tag('taganimals00001', 'Animals', { key: 'animals', sort: 10 });
const birds = tag('tagbirds0000001', 'Birds', {
	parent: animals.id,
	key: 'animals/birds',
	sort: 11
});
const bugs = tag('tagbugs00000001', 'Bugs', { parent: animals.id, key: 'animals/bugs', sort: 12 });
const winter = tag('tagwinter000001', 'Winter');
const tags = [winter, bugs, animals, birds];

const settle = async () => {
	for (let i = 0; i < 3; i++) await tick();
};

function setup(props: Record<string, unknown> = {}) {
	const onPick = vi.fn();
	const view = render(TagPicker, { tags, onPick, label: 'Add tag', ...props });
	const input = view.container.querySelector<HTMLInputElement>('[data-tag-search]')!;
	const options = () =>
		[...view.container.querySelectorAll<HTMLElement>('[data-tag-option]')].map((option) =>
			option.textContent?.replace(/\s+/g, ' ').trim()
		);
	const type = async (text: string) => {
		await fireEvent.input(input, { target: { value: text } });
		await settle();
	};
	const key = async (key: string) => {
		await fireEvent.keyDown(input, { key });
		await settle();
	};
	return { view, input, options, type, key, onPick };
}

describe('TagPicker', () => {
	it('is a combobox; its list opens with typing, sub-tags with their parent, word starts first', async () => {
		const { input, options, type, view } = setup();
		expect(input.getAttribute('role')).toBe('combobox');
		expect(input.getAttribute('aria-label')).toBe('Add tag');
		expect(input.getAttribute('aria-expanded')).toBe('false');
		expect(options()).toEqual([]);
		await type('b');
		expect(input.getAttribute('aria-expanded')).toBe('true');
		expect(options()).toEqual(['Animals › Birds', 'Animals › Bugs']);
		await type('ANIM');
		expect(options()).toEqual(['Animals', 'Animals › Birds', 'Animals › Bugs']);
		// the active option, for screen readers
		const active = input.getAttribute('aria-activedescendant');
		expect(view.container.querySelector(`#${active}`)?.textContent?.trim()).toBe('Animals');
		await type('zebra');
		expect(options()).toEqual([]);
		expect(view.container.querySelector('[data-tag-options]')?.textContent).toContain(
			'No tag has “zebra” in its name.'
		);
	});

	it('picks with the arrows and Enter, or a click; then empties the box', async () => {
		const { input, key, type, onPick, view } = setup();
		await type('anim');
		await key('ArrowDown');
		await key('ArrowDown');
		await key('Enter');
		expect(onPick).toHaveBeenLastCalledWith(bugs);
		expect(input.value).toBe('');
		await type('win');
		await fireEvent.click(view.container.querySelector('[data-tag-option]')!);
		expect(onPick).toHaveBeenLastCalledWith(winter);
	});

	it('leaves out the tags already chosen, and says so for a name typed in full', async () => {
		const { options, type, view } = setup({ exclude: [winter.id, birds.id] });
		await type('i');
		expect(options()).toEqual(['Animals', 'Animals › Bugs']);
		await type('winter');
		expect(options()).toEqual([]);
		expect(view.container.querySelector('[data-tag-options]')?.textContent).toContain(
			'“Winter” is already there.'
		);
	});

	it('offers a new tag for a name no tag has, asks where it goes, and makes it', async () => {
		const made = tag('tagspring000001', 'Spring', { parent: animals.id });
		const onCreate = vi.fn(async () => made);
		const { options, type, key, onPick, view } = setup({ onCreate });
		await type('winter'); // taken: nothing new to offer
		expect(options()).toEqual(['Winter']);
		await type(' Spring ');
		expect(options()).toEqual(['New tag “Spring”']);
		await key('Enter');
		const panel = view.container.querySelector('[data-tag-create]');
		expect(panel?.textContent).toContain('New tag “Spring”');
		// only top-level tags can be parents (one level deep)
		const select = view.container.querySelector<HTMLSelectElement>('[data-tag-create-parent]')!;
		expect([...select.options].map((option) => option.textContent?.trim())).toEqual([
			'Nothing: a tag of its own',
			'Animals',
			'Winter'
		]);
		expect(document.activeElement?.hasAttribute('data-tag-create-save')).toBe(true);
		await fireEvent.change(select, { target: { value: animals.id } });
		await fireEvent.click(view.container.querySelector('[data-tag-create-save]')!);
		await settle();
		expect(onCreate).toHaveBeenCalledWith('Spring', animals.id);
		expect(onPick).toHaveBeenCalledWith(made);
		expect(view.container.querySelector('[data-tag-create]')).toBeNull();
	});

	it('after making a tag, gives the focus back to the box, unless the pick moved it on', async () => {
		const made = tag('tagspring000001', 'Spring');
		const onCreate = vi.fn(async () => made);
		// the edit dialog: the tag joins the chips, the box takes the next one
		const first = setup({ onCreate });
		await first.type('Spring');
		await first.key('Enter');
		first.view.container.querySelector<HTMLButtonElement>('[data-tag-create-save]')!.focus();
		await fireEvent.click(first.view.container.querySelector('[data-tag-create-save]')!);
		await settle();
		expect(first.onPick).toHaveBeenCalledWith(made);
		expect(document.activeElement).toBe(first.input);
		first.view.unmount();

		// bulk Add tag…: the pick moves on to its Add button (after a tick), where it stays
		const button = document.body.appendChild(document.createElement('button'));
		const onPick = vi.fn(async () => {
			await tick();
			button.focus();
		});
		const second = setup({ onCreate, onPick });
		await second.type('Spring');
		await second.key('Enter');
		second.view.container.querySelector<HTMLButtonElement>('[data-tag-create-save]')!.focus();
		await fireEvent.click(second.view.container.querySelector('[data-tag-create-save]')!);
		await settle();
		await settle();
		expect(onPick).toHaveBeenCalledWith(made);
		expect(document.activeElement).toBe(button);
		button.remove();
	});

	it("says why PocketBase refused a new tag, and won't make one too long", async () => {
		const taken = Object.assign(new Error('taken'), {
			status: 400,
			response: {
				data: { name: { code: 'validation_not_unique', message: 'Value must be unique.' } }
			}
		});
		const onCreate = vi.fn(async () => {
			throw taken;
		});
		const { type, key, view, onPick } = setup({ onCreate });
		await type('Spring');
		await key('Enter');
		await fireEvent.click(view.container.querySelector('[data-tag-create-save]')!);
		await settle();
		expect(view.container.querySelector('[data-tag-create] [role="alert"]')?.textContent).toContain(
			"There's already a tag called “Spring”"
		);
		expect(onPick).not.toHaveBeenCalled();
		await type('x'.repeat(41));
		await key('Escape'); // the questions go first
		await type('x'.repeat(41));
		await key('Enter');
		expect(view.container.querySelector('[data-tag-create] [role="alert"]')?.textContent).toContain(
			'40 letters long at most'
		);
		expect(
			view.container.querySelector<HTMLButtonElement>('[data-tag-create-save]')?.disabled
		).toBe(true);
	});

	it('closes the list (or the questions) with dismiss(), true only when something closed', async () => {
		const { type, view, input } = setup({ onCreate: vi.fn() });
		const picker = view.component as unknown as { dismiss: () => boolean };
		await type('anim');
		expect(picker.dismiss()).toBe(true);
		await settle();
		expect(input.getAttribute('aria-expanded')).toBe('false');
		expect(picker.dismiss()).toBe(false);
		await type('Spring');
		await fireEvent.keyDown(input, { key: 'Enter' });
		await settle();
		expect(picker.dismiss()).toBe(true);
		await settle();
		expect(view.container.querySelector('[data-tag-create]')).toBeNull();
	});

	it('lists only the tags offered, with a note each, as soon as it has focus', async () => {
		const { input, options } = setup({
			offer: [winter.id, bugs.id],
			note: (id: string) => (id === winter.id ? 'on 3 of 5' : 'on 1 of 5'),
			listOnFocus: true
		});
		await fireEvent.focus(input);
		await settle();
		expect(options()).toEqual(['Animals › Bugs on 1 of 5', 'Winter on 3 of 5']);
	});
});
