// The Icons page's bar for the selected icons (jsdom): the count, Select all shown and Clear, an
// on and an off button per use, Add tag… and Remove tag… (only with icon tags), Delete… (by Clear), the progress of a
// change (nothing else can start meanwhile), what it did, what failed, and Done.
import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const BulkBar = (await import('./BulkBar.svelte')).default;

function setup(props: Record<string, unknown> = {}) {
	const handlers = {
		onSelectAll: vi.fn(),
		onClear: vi.fn(),
		onSwitch: vi.fn(),
		onTag: vi.fn(),
		onDelete: vi.fn(),
		onDismissFailures: vi.fn(),
		onDone: vi.fn()
	};
	const view = render(BulkBar, { count: 3, shown: 312, ...handlers, ...props });
	const q = (selector: string) => view.container.querySelector<HTMLElement>(selector);
	const button = (text: string) =>
		[...view.container.querySelectorAll<HTMLButtonElement>('button')].find(
			(each) => each.textContent?.replace(/\s+/g, ' ').trim() === text
		);
	return { view, q, button, ...handlers };
}

describe('BulkBar', () => {
	it('says how many are selected (and how many of them the view hides)', async () => {
		const { view, q } = setup();
		expect(q('[data-bulk-count]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('3 selected');
		await view.rerender({ hidden: 2 });
		expect(q('[data-bulk-count]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
			'3 selected · 2 not shown'
		);
		expect(q('section')?.getAttribute('aria-label')).toBe('Selected icons');
	});

	it('has an on and an off button per use, then Add tag… and Remove tag…; Delete… by Clear', async () => {
		const { view, button, onSwitch, onTag, onDelete } = setup({ tagsOn: true });
		const actions = [
			...view.container.querySelectorAll<HTMLButtonElement>('[role="group"] button')
		].map((each) => each.textContent?.trim());
		expect(actions).toEqual([
			'Guests on',
			'Guests off',
			'Calendar on',
			'Calendar off',
			'Add tag…',
			'Remove tag…'
		]);
		expect(button('Delete…')?.closest('[role="group"]')).toBeNull();
		await fireEvent.click(button('Guests on')!);
		await fireEvent.click(button('Calendar off')!);
		await fireEvent.click(button('Add tag…')!);
		await fireEvent.click(button('Remove tag…')!);
		await fireEvent.click(button('Delete…')!);
		expect(onSwitch.mock.calls).toEqual([
			['for_guests', true],
			['for_calendar', false]
		]);
		expect(onTag.mock.calls).toEqual([['add'], ['remove']]);
		expect(onDelete).toHaveBeenCalledTimes(1);
	});

	it('has no Add tag… or Remove tag… without icon tags', () => {
		const { button } = setup({ tagsOn: false });
		expect(button('Add tag…')).toBeUndefined();
		expect(button('Remove tag…')).toBeUndefined();
	});

	it('selects all shown, clears, and is done', async () => {
		const { button, onSelectAll, onClear, onDone } = setup({ shown: 2550 });
		await fireEvent.click(button('Select all shown (2,550)')!);
		await fireEvent.click(button('Clear')!);
		await fireEvent.click(button('Done')!);
		expect(onSelectAll).toHaveBeenCalledTimes(1);
		expect(onClear).toHaveBeenCalledTimes(1);
		expect(onDone).toHaveBeenCalledTimes(1);
	});

	it('offers no change while nothing is selected', () => {
		const { button } = setup({ count: 0 });
		for (const text of ['Guests on', 'Calendar off', 'Delete…', 'Clear'])
			expect(button(text)?.disabled, text).toBe(true);
		expect(button('Select all shown (312)')?.disabled).toBe(false);
		expect(button('Done')?.disabled).toBe(false);
	});

	it('shows the progress, and starts nothing else meanwhile (Done still works)', () => {
		const { q, button } = setup({ progress: 'Guests on: 12 of 48…', tagsOn: true });
		expect(q('[data-bulk-progress]')?.textContent).toBe('Guests on: 12 of 48…');
		for (const text of ['Guests on', 'Guests off', 'Add tag…', 'Remove tag…', 'Delete…', 'Clear'])
			expect(button(text)?.disabled, text).toBe(true);
		expect(button('Done')?.disabled).toBe(false);
		expect(q('[data-bulk-status]')?.getAttribute('aria-live')).toBe('polite');
	});

	it('says what the change did, and lists what failed (5, then a count)', async () => {
		const failures = Array.from({ length: 7 }, (_, index) => ({
			id: `id${index}`,
			message: `Couldn't change Icon ${index}: no.`
		}));
		const { q, onDismissFailures, button } = setup({
			result: 'Guests on for 10 icons. 2 skipped: they have no picture.',
			failures
		});
		expect(q('[data-bulk-result]')?.textContent).toBe(
			'Guests on for 10 icons. 2 skipped: they have no picture.'
		);
		const list = q('[data-bulk-failures]');
		expect(list?.textContent).toContain("7 icons couldn't be changed:");
		expect(list?.querySelectorAll('li')).toHaveLength(5);
		expect(list?.textContent).toContain("Couldn't change Icon 4: no.");
		expect(list?.textContent).not.toContain('Icon 5:');
		expect(list?.textContent).toContain('and 2 more.');
		await fireEvent.click(q('[aria-label="Dismiss the list"]')!);
		expect(onDismissFailures).toHaveBeenCalledTimes(1);
		expect(button('Guests on')?.disabled).toBe(false);
	});
});
