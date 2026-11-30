// "Who are you?" in a page (jsdom): the groups and their order ("Guests today" after the
// teachers, in check-in order, earlier visitors too; "Not here today" last), "Are you …?", the
// 0.4 s rule on it, and "I'm helping". Plus Not me's hold.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { guestAnswerers, listedPeople } from '../protocol.ts';
import { bo, dailyMapOf, DAILIES, danIn, ICONS, PEOPLE, roseIn } from '../testFixtures.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const WhoAreYou = (await import('./WhoAreYou.svelte')).default;
const HoldButton = (await import('./HoldButton.svelte')).default;

const peopleById = new Map(PEOPLE.map((p) => [p.id, p]));
const afterDoubleTap = () => new Promise((done) => setTimeout(done, 450));

function setup() {
	const listed = listedPeople(PEOPLE, dailyMapOf(DAILIES));
	const chosen: unknown[] = [];
	const helper = vi.fn();
	const view = render(WhoAreYou, {
		students: listed.students,
		teachers: listed.teachers,
		// newest first, as loaded: guestAnswerers puts them in check-in order
		guests: guestAnswerers([danIn, roseIn], peopleById),
		away: listed.away,
		peopleById,
		icons: ICONS,
		onChoose: (answerer) => chosen.push(answerer),
		onHelper: helper
	});
	const root = view.container;
	const person = (name: string) =>
		[...root.querySelectorAll<HTMLElement>('[data-person]')].find(
			(b) => b.textContent?.trim() === name
		)!;
	return {
		root,
		chosen,
		helper,
		person,
		groups: () =>
			[...root.querySelectorAll('[data-group]')].map((g) => ({
				group: g.getAttribute('data-group'),
				title: g.querySelector('h2')?.textContent?.trim() ?? '',
				names: [...g.querySelectorAll('[data-person]')].map((b) => b.textContent?.trim())
			})),
		dialog: () => document.querySelector<HTMLElement>('[data-confirm-me]'),
		click: async (element: Element | null) => {
			await fireEvent.click(element!);
			await tick();
		}
	};
}

describe('Who are you?', () => {
	it('lists the students, the teachers, "Guests today" in check-in order, then "Not here today"', () => {
		const who = setup();
		expect(who.groups()).toEqual([
			{ group: 'students', title: '', names: ['Ann', 'Bo', 'Cy'] },
			{ group: 'teachers', title: 'Teachers', names: ['Ms. Kay', 'Mr. Lee'] },
			{ group: 'guests', title: 'Guests today', names: ['Grandma Rose', 'Dan'] },
			{ group: 'away', title: 'Not here today', names: ['Dee'] }
		]);
		// an earlier visitor: the icon picked at check-in
		expect(who.person('Dan').querySelector('img')?.getAttribute('src')).toBe(
			'http://pocketbase.invalid/api/files/pbc_icons/frog/frog.png?thumb=100x100'
		);
		expect(who.root.textContent).toContain("I'm helping: answer for others");
	});

	it('asks "Are you …?" with the big picture; Yes chooses, No closes', async () => {
		const who = setup();
		await who.click(who.person('Bo'));
		expect(who.dialog()?.textContent).toContain('Are you Bo?');
		expect(who.dialog()?.getAttribute('aria-modal')).toBe('true');
		await afterDoubleTap();
		await who.click(document.querySelector('[data-confirm-no]'));
		expect(who.dialog()).toBeNull();
		expect(who.chosen).toEqual([]);
		await afterDoubleTap();
		await who.click(who.person('Bo'));
		await afterDoubleTap();
		await who.click(document.querySelector('[data-confirm-yes]'));
		expect(who.chosen).toEqual([{ person: bo }]);
		expect(who.dialog()).toBeNull();
	});

	it('a double tap on a picture can\'t answer "Are you …?"', async () => {
		const who = setup();
		await who.click(who.person('Grandma Rose'));
		await who.click(document.querySelector('[data-confirm-yes]'));
		expect(who.chosen).toEqual([]);
		expect(who.dialog()?.textContent).toContain('Are you Grandma Rose?');
		await afterDoubleTap();
		await who.click(document.querySelector('[data-confirm-yes]'));
		expect(who.chosen).toEqual([{ guest: roseIn }]);
	});

	it('picks the Helper', async () => {
		const who = setup();
		await who.click(who.root.querySelector('[data-helper-button]'));
		expect(who.helper).toHaveBeenCalledOnce();
	});
});

describe('Not me (held for a second)', () => {
	it('acts after a second held, never on a tap or an early release', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
		try {
			const onHold = vi.fn();
			const view = render(HoldButton, { label: 'Not me', onHold });
			const button = view.container.querySelector('[data-hold-button]')!;
			await fireEvent.click(button);
			await fireEvent.pointerDown(button);
			vi.advanceTimersByTime(600);
			await fireEvent.pointerUp(button);
			vi.advanceTimersByTime(1000);
			expect(onHold).not.toHaveBeenCalled();
			await fireEvent.pointerDown(button);
			vi.advanceTimersByTime(1000);
			expect(onHold).toHaveBeenCalledOnce();
			await fireEvent.pointerUp(button);
			expect(onHold).toHaveBeenCalledOnce();
			// cancelled by the browser (a scroll, a call): nothing
			await fireEvent.pointerDown(button);
			vi.advanceTimersByTime(500);
			await fireEvent.pointerCancel(button);
			vi.advanceTimersByTime(1000);
			expect(onHold).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});
});
