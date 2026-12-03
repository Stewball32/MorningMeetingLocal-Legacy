// keepScrollbarPlace (jsdom): the window's scrollbar keeps its place while a page is open
// (scrollbar-gutter: stable on <html>), and whatever <html> had before comes back afterwards. The
// tiles that don't move are checked in the browsers (with real scrollbars).
import { afterEach, describe, expect, it } from 'vitest';
import { keepScrollbarPlace } from './scrollbar.ts';

const gutter = () => document.documentElement.style.getPropertyValue('scrollbar-gutter');

afterEach(() => {
	document.documentElement.removeAttribute('style');
});

describe('keepScrollbarPlace', () => {
	it('keeps the place on <html> until undone', () => {
		expect(gutter()).toBe('');
		const undo = keepScrollbarPlace();
		expect(gutter()).toBe('stable');
		undo();
		expect(gutter()).toBe('');
		expect(document.documentElement.getAttribute('style') ?? '').not.toContain('scrollbar');
	});

	it('puts back what <html> had, and leaves the rest of its style alone', () => {
		const root = document.documentElement;
		root.style.setProperty('scrollbar-gutter', 'stable both-edges');
		root.style.setProperty('color', 'red');
		const undo = keepScrollbarPlace();
		expect(gutter()).toBe('stable');
		expect(root.style.getPropertyValue('color')).toBe('red');
		undo();
		expect(gutter()).toBe('stable both-edges');
		expect(root.style.getPropertyValue('color')).toBe('red');
	});

	it('works on another element too', () => {
		const div = document.createElement('div');
		const undo = keepScrollbarPlace(div);
		expect(div.style.getPropertyValue('scrollbar-gutter')).toBe('stable');
		expect(gutter()).toBe('');
		undo();
		expect(div.style.getPropertyValue('scrollbar-gutter')).toBe('');
	});
});
