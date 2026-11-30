// A pocket's avatars (jsdom: nothing is laid out, so a pocket given a name size has room for
// names): names under the avatars, or, without names, the initials of those with no picture.
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AVATAR } from '#lib/slides/people.ts';

// (jsdom has no dev server to hand out the env: the address is never asked for)
vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
// jsdom has no getAnimations (animate:flip asks a leaving avatar for its animations)
if (!Element.prototype.getAnimations) Element.prototype.getAnimations = () => [];

const AvatarPocket = (await import('./AvatarPocket.svelte')).default;

const avatars = [
	{ key: 'p:ann', name: 'Ann', picture: '/pictures/ann.png' },
	{ key: 'p:nora', name: 'Nora', picture: DEFAULT_AVATAR },
	{ key: 'g:dan', name: 'Officer Dan', picture: '' }
];
const props = (nameFont?: number) => ({
	id: 'sad',
	avatars,
	max: 52,
	onpick: vi.fn(),
	label: 'Sad: 3',
	nameFont
});

const initials = () =>
	[...document.querySelectorAll('[data-avatar-initials]')].map((e) => [
		e.closest('[data-avatar-key]')?.getAttribute('data-avatar-key'),
		e.textContent?.trim()
	]);
const names = () =>
	[...document.querySelectorAll('[data-avatar-name]')].map((e) => e.textContent?.trim());

afterEach(() => {
	document.body.innerHTML = '';
});

describe('AvatarPocket', () => {
	it('with room for names: each avatar has its name under it, and its picture (or the grey "?")', () => {
		render(AvatarPocket, { props: props(12) });
		expect(document.querySelector('[data-pocket="sad"]')?.getAttribute('data-named')).toBe('true');
		expect(names()).toEqual(['Ann', 'Nora', 'Officer Dan']);
		expect(initials()).toEqual([]);
		const pictures = [...document.querySelectorAll('[data-avatar-key] img')].map((img) =>
			img.getAttribute('src')
		);
		expect(pictures).toEqual(['/pictures/ann.png', DEFAULT_AVATAR, DEFAULT_AVATAR]);
	});

	it('without names: those with no picture show their initials instead of the grey "?"', () => {
		render(AvatarPocket, { props: props() });
		expect(names()).toEqual([]);
		expect(initials()).toEqual([
			['p:nora', 'N'],
			['g:dan', 'OD']
		]);
		expect(document.querySelector('[data-avatar-key="p:ann"] img')?.getAttribute('src')).toBe(
			'/pictures/ann.png'
		);
		// still told apart for screen readers and on hover
		expect(document.querySelector('[data-avatar-key="g:dan"]')?.getAttribute('aria-label')).toBe(
			'Officer Dan'
		);
	});

	it('a picture that doesn\'t load: the grey "?" with the name, or the initials', async () => {
		const view = render(AvatarPocket, { props: props(12) });
		await fireEvent.error(document.querySelector('[data-avatar-key="p:ann"] img')!);
		expect(document.querySelector('[data-avatar-key="p:ann"] img')?.getAttribute('src')).toBe(
			DEFAULT_AVATAR
		);
		await view.rerender({ nameFont: undefined });
		expect(initials()).toEqual([
			['p:ann', 'A'],
			['p:nora', 'N'],
			['g:dan', 'OD']
		]);
	});

	it('a long name goes on to a second line, at the name size (never smaller); short ones too keep it', () => {
		render(AvatarPocket, {
			props: {
				...props(12.3),
				avatars: [
					{ key: 'p:ann', name: 'Ann', picture: '/pictures/ann.png' },
					{ key: 'g:rose', name: 'Grandma Rose', picture: '' }
				]
			}
		});
		const pocket = document.querySelector('[data-pocket="sad"]');
		expect(pocket?.getAttribute('data-name-lines')).toBe('2');
		const sizes = [...document.querySelectorAll<HTMLElement>('[data-avatar-name]')].map(
			(e) => e.style.fontSize
		);
		expect(sizes).toEqual(['12.3px', '12.3px']);
		expect(
			document.querySelector('[data-avatar-key="g:rose"] [data-avatar-name]')?.classList
		).toContain('line-clamp-2');
	});

	it('short names only: one line', () => {
		render(AvatarPocket, {
			props: {
				...props(12.3),
				avatars: [
					{ key: 'p:ann', name: 'Ann', picture: '/pictures/ann.png' },
					{ key: 'p:ava', name: 'Ava', picture: '' }
				]
			}
		});
		expect(document.querySelector('[data-pocket="sad"]')?.getAttribute('data-name-lines')).toBe(
			'1'
		);
		expect(document.querySelector('[data-avatar-name]')?.classList).toContain('truncate');
	});

	it('a tap on an avatar, or on its name, opens their sheet', async () => {
		const p = props(12);
		render(AvatarPocket, { props: p });
		await fireEvent.click(document.querySelector('[data-avatar-key="p:nora"]')!);
		await fireEvent.click(document.querySelector('[data-avatar-key="g:dan"] [data-avatar-name]')!);
		expect(p.onpick.mock.calls).toEqual([['p:nora'], ['g:dan']]);
	});
});
