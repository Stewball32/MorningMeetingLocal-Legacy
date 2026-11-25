// + New guest in a page (jsdom): step 3 (he / she / skip) and what step 4 says about it. No
// slide reads a guest's pronoun (the Welcome line uses names), so the dialog doesn't promise one.
// The rest of the flow (pictures, errors, the keyboard) is checked in the browsers.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { IconRecord } from '#lib/pb/types.ts';
import type { GuestCheckInFields } from '#lib/slides/people.ts';
import NewGuest from './NewGuest.svelte';

// (jsdom has no dev server to hand out the env: the address is never asked for)
vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const libra = {
	id: 'icnlibraxxxxxxx',
	collectionId: 'pbc_423132189',
	collectionName: 'icons',
	name: 'Libra Lee',
	image: 'libra.png',
	for_guests: true,
	for_calendar: false
} as IconRecord;

function setup() {
	const added: GuestCheckInFields[] = [];
	const close = vi.fn();
	render(NewGuest, {
		icons: new Map([[libra.id, libra]]),
		tiles: [],
		add: async (fields: GuestCheckInFields) => {
			added.push(fields);
			return undefined;
		},
		checkIn: async () => undefined,
		close
	});
	const dialog = () => document.querySelector<HTMLElement>('[data-new-guest]')!;
	const button = (text: string) =>
		[...dialog().querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
	const text = () => dialog().textContent!.replace(/\s+/g, ' ').trim();
	const click = async (element: HTMLElement) => {
		await fireEvent.click(element);
		await tick();
	};
	return {
		added,
		close,
		text,
		button,
		click,
		/** steps 1 and 2: the name, then the picture */
		async nameAndPicture(name: string) {
			const input = dialog().querySelector<HTMLInputElement>('#new-guest-name')!;
			await fireEvent.input(input, { target: { value: name } });
			await click(button('Next →'));
			await click(
				dialog().querySelector<HTMLElement>('[aria-label="Pictures for guests"] button')!
			);
		}
	};
}

describe('+ New guest: he / she / skip', () => {
	it('says skipping is fine, without promising what the slides say', async () => {
		const flow = setup();
		await flow.nameAndPicture('Ms. Rivera');
		expect(flow.text()).toContain('Do we say “he” or “she” for Ms. Rivera?');
		expect(flow.text()).toContain("Skip it if you're not sure.");
		expect(flow.text()).not.toMatch(/slides/i);
	});

	it('shows the pick on step 4 to check, and saves it', async () => {
		const flow = setup();
		await flow.nameAndPicture('Ms. Rivera');
		await flow.click(flow.button('She'));
		expect(flow.text()).toContain('Ready to add Ms. Rivera?');
		expect(document.querySelector('[data-new-guest-pronoun]')?.textContent).toBe('she / her');
		expect(flow.text()).not.toMatch(/slides/i);
		await flow.click(flow.button('Add Ms. Rivera'));
		await vi.waitFor(() => expect(flow.close).toHaveBeenCalled());
		expect(flow.added).toEqual([
			{ name: 'Ms. Rivera', pronoun: 'she', avatar: libra.id, person: '' }
		]);
	});

	it('says nothing about it on step 4 when it was skipped (they are saved without one)', async () => {
		const flow = setup();
		await flow.nameAndPicture('Aunt Lily');
		await flow.click(flow.button('Skip'));
		expect(flow.text()).toContain('Ready to add Aunt Lily?');
		expect(document.querySelector('[data-new-guest-pronoun]')).toBeNull();
		expect(flow.text()).not.toMatch(/slides|“they”/i);
		await flow.click(flow.button('Add Aunt Lily'));
		await vi.waitFor(() => expect(flow.close).toHaveBeenCalled());
		expect(flow.added).toEqual([{ name: 'Aunt Lily', pronoun: '', avatar: libra.id, person: '' }]);
	});
});
