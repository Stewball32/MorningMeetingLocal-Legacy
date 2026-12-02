// FocusReturn (jsdom): where focus goes when an editor dialog closes. The button that opened it
// when it is still there and can take focus; otherwise the record's row (or a neighbour's), the
// group's Add button, the fallback. An opener inside a closing dialog (inert) is passed over:
// Firefox can still have it in the page (the edit dialog's Delete, which opens the delete dialog).
import { afterEach, describe, expect, it } from 'vitest';
import { FocusReturn } from './focus.ts';

const targets = {
	row: (id: string) => `li[data-icon="${id}"] [data-edit]`,
	group: () => '[data-add-icon]',
	fallback: '[data-add-icon]'
};

afterEach(() => {
	document.body.innerHTML = '';
});

function page() {
	document.body.innerHTML = `
		<button data-add-icon>Add icon</button>
		<ul>
			<li data-icon="a"><button data-edit>Edit A</button></li>
			<li data-icon="b"><button data-edit>Edit B</button></li>
		</ul>
		<div role="dialog"><button data-opener>Delete…</button></div>`;
	const q = (selector: string) => document.querySelector<HTMLElement>(selector)!;
	return { q };
}

describe('FocusReturn', () => {
	it('gives focus back to the opener while it is there', () => {
		const { q } = page();
		const focus = new FocusReturn(targets);
		q('li[data-icon="a"] [data-edit]').focus();
		focus.remember(['a', 'b'], null);
		expect(focus.target()).toBe(q('li[data-icon="a"] [data-edit]'));
	});

	it("passes over an opener in a dialog that is closing (inert), to the record's row", () => {
		const { q } = page();
		const focus = new FocusReturn(targets);
		q('[data-opener]').focus();
		focus.remember(['a', 'b'], null);
		q('[role="dialog"]').setAttribute('inert', '');
		expect(focus.target()).toBe(q('li[data-icon="a"] [data-edit]'));
		// the record deleted: its neighbour
		q('li[data-icon="a"]').remove();
		expect(focus.target()).toBe(q('li[data-icon="b"] [data-edit]'));
	});

	it('falls back when the opener and the rows are gone', () => {
		const { q } = page();
		const focus = new FocusReturn(targets);
		q('[data-opener]').focus();
		focus.remember(['zzz'], null);
		q('[role="dialog"]').remove();
		expect(focus.target()).toBe(q('[data-add-icon]'));
	});
});
