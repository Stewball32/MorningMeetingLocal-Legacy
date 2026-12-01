// Helper mode in a page (jsdom), with the saves faked: the bar (everyone invited, guests last in
// check-in order; checks before Show, picks or one "A lot of Feelings!" badge after), Next →
// (the next without an answer, guests too, wrapping round; a double tap moves once; the faces wait
// 0.4 s after it), and "No one else left to ask" / "No one left to ask".
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnswerQueue, type SaveAnswer } from '../answers.ts';
import { FEELINGS_QUESTION } from '../feelings.ts';
import { LiveAnswers } from '../liveAnswers.svelte.ts';
import { qotdQuestion } from '../qotd.ts';
import {
	answererKey,
	invitedAnswerers,
	type Answerer,
	type AnswerRecord,
	type PadQuestion
} from '../protocol.ts';
import {
	answerRow,
	dailyMapOf,
	DAILIES,
	danIn,
	ICONS,
	nextStamp,
	PEOPLE,
	picks,
	roseIn,
	TODAY
} from '../testFixtures.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const HelperPad = (await import('./HelperPad.svelte')).default;

const Q: PadQuestion = {
	...FEELINGS_QUESTION,
	round: 0,
	screen: 'screen000001',
	at: '2026-11-30T09:00:00.000Z'
};
const peopleById = new Map(PEOPLE.map((p) => [p.id, p]));
/** Ann, Bo, Cy, Ms. Kay, Mr. Lee, then Grandma Rose and Dan (check-in order; loaded newest first) */
const INVITED = invitedAnswerers('present', PEOPLE, dailyMapOf(DAILIES), [danIn, roseIn]);
const afterDoubleTap = () => new Promise((done) => setTimeout(done, 450));

const rowFor = (answerer: Answerer, value: ReturnType<typeof picks> | null) =>
	answerRow({
		...(answerer.guest
			? { person: '', guest: answerer.guest.id }
			: { person: answerer.person!.id }),
		value,
		updated: nextStamp()
	});

function setup(
	options: {
		rows?: AnswerRecord[];
		question?: PadQuestion | null;
		/** today's answers come in only when this resolves (a busy Pi, a slow Wi-Fi) */
		loadAfter?: Promise<void>;
	} = {}
) {
	const saves: SaveAnswer[] = [];
	const queue = new AnswerQueue({
		save: async (save) => {
			saves.push(save);
			return rowFor(save.answerer, save.value);
		},
		visible: () => true
	});
	const answers = new LiveAnswers({
		date: TODAY,
		queue,
		load: async () => {
			await options.loadAfter;
			return options.rows ?? [];
		},
		watch: (async () => async () => {}) as never,
		today: () => TODAY
	});
	answers.start();
	const leave = vi.fn();
	const view = render(HelperPad, {
		question: options.question === undefined ? Q : options.question,
		invited: INVITED,
		revealed: false,
		answers,
		status: 'live',
		peopleById,
		icons: ICONS,
		today: TODAY,
		onLeave: leave
	});
	const root = view.container;
	const q = (selector: string) => root.querySelector<HTMLElement>(selector);
	const click = async (element: HTMLElement | null) => {
		await fireEvent.click(element!);
		await tick();
	};
	return {
		root,
		saves,
		view,
		bar: () =>
			[...root.querySelectorAll('[data-helper-bar] [data-person]')].map((b) => ({
				name: b.querySelector('.name')?.textContent?.trim(),
				mark: b.getAttribute('data-mark'),
				current: b.getAttribute('aria-current') === 'true'
			})),
		current: () =>
			root.querySelector('[data-helper-bar] [aria-current="true"] .name')?.textContent?.trim(),
		prompt: () => q('[data-prompt]')?.textContent?.trim(),
		next: () => q('[data-next]'),
		count: () => q('[data-answered-count]')?.textContent?.trim(),
		face: (id: string) => q(`[data-choice="${id}"]`),
		picked: () =>
			[...root.querySelectorAll('[data-choice][aria-pressed="true"]')].map((b) =>
				b.getAttribute('data-choice')
			),
		click,
		jump: (name: string) =>
			click(
				[...root.querySelectorAll<HTMLElement>('[data-helper-bar] [data-person]')].find(
					(b) => b.querySelector('.name')?.textContent?.trim() === name
				)!
			),
		settle: async () => {
			for (let i = 0; i < 10; i++) await Promise.resolve();
			await tick();
		}
	};
}

describe('Helper mode', () => {
	let errors: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		errors = vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => errors.mockRestore());

	it('lists everyone invited: students, teachers, then guests in check-in order', async () => {
		const pad = setup();
		await pad.settle();
		expect(pad.bar().map((b) => b.name)).toEqual([
			'Ann',
			'Bo',
			'Cy',
			'Ms. Kay',
			'Mr. Lee',
			'Grandma Rose',
			'Dan'
		]);
		expect(pad.count()).toBe('0 answered');
		expect(pad.current()).toBe('Ann');
		expect(pad.prompt()).toBe('How does Ann feel today?');
	});

	it('starts at the first person without an answer', async () => {
		const pad = setup({ rows: [rowFor(INVITED[0], picks('happy'))] });
		await vi.waitFor(() => expect(pad.current()).toBe('Bo'));
		expect(pad.count()).toBe('1 answered');
	});

	it('taps each feeling the person says, then Next; their picks are ringed', async () => {
		const pad = setup();
		await pad.settle();
		await pad.click(pad.face('happy'));
		await pad.click(pad.face('tired'));
		await pad.settle();
		expect(pad.picked()).toEqual(['happy', 'tired']);
		expect(pad.saves.at(-1)).toMatchObject({ by: 'helper', value: picks('happy', 'tired') });
		expect(pad.saves.at(-1)!.answerer).toBe(INVITED[0]);
		expect(pad.count()).toBe('1 answered');
		expect(pad.next()?.textContent).toContain('Next: Bo');
		await pad.click(pad.next());
		expect(pad.current()).toBe('Bo');
		expect(pad.picked()).toEqual([]);
	});

	it('a double tap on Next moves once, and the faces wait 0.4 s after it', async () => {
		const pad = setup();
		await pad.settle();
		const next = pad.next()!;
		await fireEvent.click(next);
		await fireEvent.click(pad.next()!);
		await tick();
		expect(pad.current()).toBe('Bo');
		// a tap aimed at Ann's faces lands after the screen changed: ignored
		await pad.click(pad.face('sad'));
		expect(pad.picked()).toEqual([]);
		expect(pad.saves).toHaveLength(0);
		await afterDoubleTap();
		await pad.click(pad.face('sad'));
		expect(pad.picked()).toEqual(['sad']);
	});

	it('Next with nothing picked just moves on; the person stays without an answer', async () => {
		const pad = setup();
		await pad.settle();
		await pad.click(pad.next());
		await afterDoubleTap();
		await pad.click(pad.next());
		expect(pad.current()).toBe('Cy');
		expect(pad.count()).toBe('0 answered');
		expect(pad.bar()[0].mark).toBe('none');
	});

	it('Next goes to guests too, skips those who answered, and wraps round', async () => {
		const answered = INVITED.filter((a) => !['p:ann', `g:${danIn.id}`].includes(answererKey(a)));
		const pad = setup({ rows: answered.map((a) => rowFor(a, picks('calm'))) });
		await vi.waitFor(() => expect(pad.count()).toBe('5 answered'));
		expect(pad.current()).toBe('Ann');
		expect(pad.next()?.textContent).toContain('Next: Dan');
		await pad.click(pad.next());
		expect(pad.current()).toBe('Dan');
		expect(pad.prompt()).toBe('How does Dan feel today?');
		expect(pad.next()?.textContent).toContain('Next: Ann');
	});

	it('says "No one else left to ask" while the person on screen has no answer, "No one left to ask" once they have', async () => {
		const pad = setup({ rows: INVITED.slice(1).map((a) => rowFor(a, picks('happy'))) });
		await vi.waitFor(() => expect(pad.count()).toBe('6 answered'));
		expect(pad.current()).toBe('Ann');
		expect(pad.next()).toBeNull();
		// Ann still has to be asked: it doesn't read as if she had been
		expect(pad.root.querySelector('[data-nobody-left]')?.textContent?.trim()).toBe(
			'No one else left to ask.'
		);
		expect(pad.root.textContent).not.toContain('No one left to ask');
		await pad.click(pad.face('calm'));
		await pad.settle();
		expect(pad.count()).toBe('7 answered');
		expect(pad.root.querySelector('[data-nobody-left]')?.textContent?.trim()).toBe(
			'No one left to ask. Tap a face to change an answer.'
		);
		// taking her pick off again: back to "No one else"
		await afterDoubleTap();
		await pad.click(pad.face('calm'));
		await pad.settle();
		expect(pad.root.querySelector('[data-nobody-left]')?.textContent?.trim()).toBe(
			'No one else left to ask.'
		);
	});

	it('jumps to anyone tapped in the bar, to change an answer', async () => {
		const pad = setup({ rows: [rowFor(INVITED[2], picks('mad', 'sick'))] });
		await vi.waitFor(() => expect(pad.count()).toBe('1 answered'));
		await pad.jump('Cy');
		expect(pad.current()).toBe('Cy');
		expect(pad.picked()).toEqual(['sick', 'mad']);
		await afterDoubleTap();
		await pad.click(pad.face('mad'));
		await pad.settle();
		expect(pad.picked()).toEqual(['sick']);
	});

	it('shows only checks before Show; the picks after it, and one badge for 4 or more', async () => {
		const pad = setup({
			rows: [
				rowFor(INVITED[0], picks('happy', 'sad')),
				rowFor(INVITED[1], picks('happy', 'calm', 'sad', 'mad')),
				rowFor(INVITED[6], picks('silly'))
			]
		});
		await vi.waitFor(() => expect(pad.count()).toBe('3 answered'));
		expect(pad.bar().map((b) => b.mark)).toEqual([
			'check',
			'check',
			'none',
			'none',
			'none',
			'none',
			'check'
		]);
		expect(pad.root.querySelector('[data-picks]')).toBeNull();
		// (Feelings' checks are green, as before)
		expect(
			[...pad.root.querySelectorAll<HTMLElement>('.check')].map((c) => c.style.backgroundColor)
		).toEqual(['', '', '']);
		await pad.view.rerender({ revealed: true });
		expect(pad.bar().map((b) => b.mark)).toEqual([
			'picks',
			'lots',
			'none',
			'none',
			'none',
			'none',
			'picks'
		]);
		expect(pad.root.querySelector('[data-picks]')?.getAttribute('data-picks')).toBe('happy sad');
		expect(pad.root.querySelector('[data-lots-badge] img')?.getAttribute('alt')).toBe(
			'A lot of Feelings!'
		);
		// the person it's on still has every pick ringed
		await afterDoubleTap();
		await pad.jump('Bo');
		expect(pad.picked()).toEqual(['happy', 'calm', 'sad', 'mad']);
	});

	it('moves on when its person leaves the bar (marked absent, a check-in taken back)', async () => {
		const pad = setup();
		await pad.settle();
		await pad.jump('Grandma Rose');
		expect(pad.current()).toBe('Grandma Rose');
		await pad.view.rerender({ invited: INVITED.filter((a) => a.guest?.id !== roseIn.id) });
		await tick();
		expect(pad.current()).toBe('Dan');
		expect(pad.bar().map((b) => b.name)).not.toContain('Grandma Rose');
	});

	it('a tap on a face right after its person left the bar waits 0.4 s (not saved for the next)', async () => {
		const pad = setup();
		await pad.settle();
		await pad.jump('Grandma Rose');
		await afterDoubleTap();
		// marked away on the board as the Helper's finger comes down
		await pad.view.rerender({ invited: INVITED.filter((a) => a.guest?.id !== roseIn.id) });
		await tick();
		expect(pad.current()).toBe('Dan');
		await pad.click(pad.face('happy'));
		await pad.settle();
		expect(pad.picked()).toEqual([]);
		expect(pad.saves).toHaveLength(0);
		await afterDoubleTap();
		await pad.click(pad.face('happy'));
		await pad.settle();
		expect(pad.saves.map((s) => [answererKey(s.answerer), s.value])).toEqual([
			[`g:${danIn.id}`, picks('happy')]
		]);
	});

	it("chooses nobody and shows no faces until today's answers are in", async () => {
		let answersIn = () => {};
		const pad = setup({
			rows: [rowFor(INVITED[0], picks('happy', 'sad'))],
			loadAfter: new Promise<void>((done) => (answersIn = done))
		});
		await pad.settle();
		expect(pad.bar()).toHaveLength(7);
		expect(pad.current()).toBeUndefined();
		expect(pad.root.querySelector('[data-answers-loading]')).not.toBeNull();
		expect(pad.face('happy')).toBeNull();
		answersIn();
		// then it starts on the first without an answer, never on Ann, who answered
		await vi.waitFor(() => expect(pad.current()).toBe('Bo'));
		expect(pad.prompt()).toBe('How does Bo feel today?');
		expect(pad.root.querySelector('[data-answers-loading]')).toBeNull();
		// and a tap for Ann adds to her saved picks
		await pad.jump('Ann');
		expect(pad.picked()).toEqual(['happy', 'sad']);
		await afterDoubleTap();
		await pad.click(pad.face('calm'));
		await pad.settle();
		expect(pad.saves.at(-1)?.value).toEqual(picks('happy', 'sad', 'calm'));
	});

	it('keeps a person jumped to before the answers are in', async () => {
		let answersIn = () => {};
		const pad = setup({ loadAfter: new Promise<void>((done) => (answersIn = done)) });
		await pad.settle();
		await pad.jump('Cy');
		expect(pad.current()).toBe('Cy');
		expect(pad.face('happy')).toBeNull();
		answersIn();
		await vi.waitFor(() => expect(pad.face('happy')).not.toBeNull());
		expect(pad.current()).toBe('Cy');
		expect(pad.prompt()).toBe('How does Cy feel today?');
	});

	it('keeps the bar and says "Waiting for the board…" with no question', async () => {
		const pad = setup({ question: null });
		await pad.settle();
		expect(pad.bar()).toHaveLength(7);
		expect(pad.root.textContent).toContain('Waiting for the board…');
		expect(pad.face('happy')).toBeNull();
	});
});

describe('Helper mode: a Question of the Day (Yes or No)', () => {
	const YES_NO: PadQuestion = {
		...qotdQuestion({ id: 'q12345678901234', text: 'Do you like snow?' }),
		round: 0,
		screen: 'screen000001',
		at: '2026-11-30T09:00:00.000Z'
	};
	let errors: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		errors = vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => errors.mockRestore());

	it('asks "Ann: Do you like snow?" with Yes and No; a tap saves, Next goes on', async () => {
		const pad = setup({ question: YES_NO });
		await pad.settle();
		expect(pad.prompt()).toBe('Ann: Do you like snow?');
		expect(pad.root.querySelector('[data-yesno-buttons]')).not.toBeNull();
		await pad.click(pad.face('no'));
		await pad.settle();
		expect(pad.picked()).toEqual(['no']);
		expect(pad.saves.at(-1)).toMatchObject({ question: 'qotd:q12345678901234', by: 'helper' });
		await afterDoubleTap();
		await pad.click(pad.next());
		expect(pad.current()).toBe('Bo');
		expect(pad.prompt()).toBe('Bo: Do you like snow?');
	});

	it('the bar: blue checks before Show; after it, a Yes or No mark in its colour', async () => {
		const pad = setup({
			question: YES_NO,
			rows: [
				{ ...rowFor(INVITED[0], picks('yes')), question: YES_NO.key },
				{ ...rowFor(INVITED[6], picks('no')), question: YES_NO.key }
			]
		});
		await vi.waitFor(() => expect(pad.count()).toBe('2 answered'));
		expect(pad.bar().map((b) => b.mark)).toEqual([
			'check',
			'none',
			'none',
			'none',
			'none',
			'none',
			'check'
		]);
		// blue, not the green of Yes: a No before Show doesn't look like a Yes
		expect(
			[...pad.root.querySelectorAll<HTMLElement>('[data-check="answered"]')].map(
				(c) => c.style.backgroundColor
			)
		).toEqual(['rgb(59, 127, 212)', 'rgb(59, 127, 212)']);
		await pad.view.rerender({ revealed: true });
		expect(pad.root.querySelector('[data-check]')).toBeNull();
		expect(
			[...pad.root.querySelectorAll('[data-pick-mark]')].map((m) =>
				m.getAttribute('data-pick-mark')
			)
		).toEqual(['yes', 'no']);
		expect(pad.root.querySelector('[data-pick-mark="yes"] [data-mark="yes"]')).not.toBeNull();
	});
});
