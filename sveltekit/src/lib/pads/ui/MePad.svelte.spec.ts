// Me mode in a page (jsdom), with the saves faked: picking and taking off, the 0.4 s rule, what
// the line under the faces says, the "not here" card, "Look at the board!" with today's picks, and
// the flash on Show. Sizes and real taps are checked in the browsers.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnswerQueue, type SaveAnswer } from '../answers.ts';
import { FEELINGS, FEELINGS_QUESTION } from '../feelings.ts';
import { LiveAnswers } from '../liveAnswers.svelte.ts';
import type { Answerer, AnswerRecord, PadQuestion } from '../protocol.ts';
import { qotdQuestion } from '../qotd.ts';
import { ann, answerRow, danIn, ICONS, nextStamp, PEOPLE, picks, TODAY } from '../testFixtures.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const MePad = (await import('./MePad.svelte')).default;

const Q: PadQuestion = {
	...FEELINGS_QUESTION,
	round: 0,
	screen: 'screen000001',
	at: '2026-11-30T09:00:00.000Z'
};
const peopleById = new Map(PEOPLE.map((p) => [p.id, p]));
/** longer than a double tap (0.4 s) */
const afterDoubleTap = () => new Promise((done) => setTimeout(done, 450));

function setup(
	options: {
		answerer?: Answerer;
		question?: PadQuestion | null;
		here?: boolean;
		rows?: AnswerRecord[];
		hold?: boolean;
		missing?: boolean;
		/** today's answers come in only when this resolves (a busy Pi, a slow Wi-Fi) */
		loadAfter?: Promise<void>;
	} = {}
) {
	const answerer = options.answerer ?? { person: ann };
	const saves: SaveAnswer[] = [];
	const waiting: (() => void)[] = [];
	const queue = new AnswerQueue({
		save: async (save) => {
			saves.push(save);
			if (options.hold) await new Promise<void>((done) => waiting.push(done));
			return answerRow({
				...('guest' in answerer && answerer.guest
					? { person: '', guest: answerer.guest.id }
					: { person: answerer.person!.id }),
				value: save.value,
				by: save.by,
				updated: nextStamp()
			});
		},
		visible: () => true
	});
	const answers = new LiveAnswers({
		date: TODAY,
		queue,
		load: async () => {
			if (options.missing) throw Object.assign(new Error('404'), { status: 404 });
			await options.loadAfter;
			return options.rows ?? [];
		},
		watch: (async () => async () => {}) as never,
		today: () => TODAY
	});
	answers.start();
	const notMe = vi.fn();
	const view = render(MePad, {
		answerer,
		question: options.question === undefined ? Q : options.question,
		invited: [answerer],
		here: options.here ?? true,
		revealed: false,
		answers,
		status: 'live',
		peopleById,
		icons: ICONS,
		today: TODAY,
		onNotMe: notMe
	});
	const root = view.container;
	const face = (id: string) => root.querySelector<HTMLButtonElement>(`[data-choice="${id}"]`)!;
	return {
		root,
		saves,
		release: () => waiting.splice(0).forEach((done) => done()),
		answers,
		notMe,
		view,
		face,
		tap: async (id: string) => {
			await fireEvent.click(face(id));
			await tick();
		},
		picked: () =>
			[...root.querySelectorAll('[data-choice][aria-pressed="true"]')].map((b) =>
				b.getAttribute('data-choice')
			),
		line: () => root.querySelector('[data-line]')?.textContent?.trim() ?? '',
		text: () => root.textContent!.replace(/\s+/g, ' ').trim(),
		settle: async () => {
			for (let i = 0; i < 10; i++) await Promise.resolve();
			await tick();
		}
	};
}

describe('Me mode', () => {
	let errors: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		errors = vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		errors.mockRestore();
	});

	it('shows the prompt, the hint and the nine faces in order, with no number anywhere', async () => {
		const pad = setup();
		await pad.settle();
		expect(pad.text()).toContain('How do you feel today?');
		expect(pad.text()).toContain('Tap every feeling you feel.');
		expect(
			[...pad.root.querySelectorAll('[data-choice]')].map((b) => b.textContent?.trim())
		).toEqual(FEELINGS.map((f) => f.label));
		expect(pad.root.querySelector('[data-me-name]')?.textContent).toBe('Ann');
		expect(pad.text()).not.toMatch(/\d/);
	});

	it('a tap picks ("Mine!"), a quick double tap picks once, a later tap takes it off', async () => {
		const pad = setup();
		await pad.settle();
		await fireEvent.click(pad.face('happy'));
		await fireEvent.click(pad.face('happy'));
		await pad.settle();
		expect(pad.picked()).toEqual(['happy']);
		expect(pad.face('happy').textContent).toContain('Mine!');
		expect(pad.saves.map((s) => s.value)).toEqual([picks('happy')]);
		expect(pad.saves[0]).toMatchObject({ by: 'self', question: 'feelings', date: TODAY });
		await afterDoubleTap();
		await pad.tap('happy');
		await pad.settle();
		expect(pad.picked()).toEqual([]);
		expect(pad.saves.at(-1)!.value).toBeNull();
	});

	it('different faces never wait for each other', async () => {
		const pad = setup();
		await pad.settle();
		for (const id of ['happy', 'calm', 'sad']) await fireEvent.click(pad.face(id));
		await pad.settle();
		expect(pad.picked()).toEqual(['happy', 'calm', 'sad']);
	});

	it('says "Saved!" at 3 picks and "A lot of Feelings!" at 4; nothing with none', async () => {
		const pad = setup();
		await pad.settle();
		expect(pad.line()).toBe('');
		for (const id of ['happy', 'calm', 'sad']) await pad.tap(id);
		await pad.settle();
		expect(pad.line()).toBe('Saved! Now look at the board.');
		await pad.tap('mad');
		await pad.settle();
		expect(pad.line()).toBe('A lot of Feelings!');
		// every pick stays ringed
		expect(pad.picked()).toEqual(['happy', 'calm', 'sad', 'mad']);
		await afterDoubleTap();
		for (const id of ['happy', 'calm', 'sad', 'mad']) await pad.tap(id);
		await pad.settle();
		expect(pad.picked()).toEqual([]);
		expect(pad.line()).toBe('');
	});

	it('all nine can be picked', async () => {
		const pad = setup();
		await pad.settle();
		for (const { id } of FEELINGS) await pad.tap(id);
		await pad.settle();
		expect(pad.picked()).toEqual(FEELINGS.map((f) => f.id));
		expect(pad.saves.at(-1)!.value?.choices).toEqual(FEELINGS.map((f) => f.id));
		expect(pad.line()).toBe('A lot of Feelings!');
	});

	it('shows a pick at once, with a dot until it is saved', async () => {
		const pad = setup({ hold: true });
		await pad.settle();
		await pad.tap('excited');
		expect(pad.picked()).toEqual(['excited']);
		expect(pad.root.querySelector('[data-line="sending"]')).not.toBeNull();
		pad.release();
		await pad.settle();
		expect(pad.line()).toBe('Saved! Now look at the board.');
	});

	it("rings today's saved picks when it opens", async () => {
		const pad = setup({ rows: [answerRow({ value: picks('tired', 'sick') })] });
		await vi.waitFor(() => expect(pad.picked()).toEqual(['tired', 'sick']));
	});

	it("shows no faces, and saves nothing, until today's answers are in", async () => {
		let answersIn = () => {};
		const pad = setup({
			rows: [answerRow({ value: picks('happy', 'sad', 'tired') })],
			loadAfter: new Promise<void>((done) => (answersIn = done))
		});
		await pad.settle();
		expect(pad.text()).toContain('How do you feel today?');
		expect(pad.root.querySelector('[data-answers-loading]')).not.toBeNull();
		expect(pad.root.querySelector('[data-choice]')).toBeNull();
		expect(pad.root.querySelector('[data-line]')).toBeNull();
		answersIn();
		await vi.waitFor(() => expect(pad.picked()).toEqual(['happy', 'tired', 'sad']));
		expect(pad.root.querySelector('[data-answers-loading]')).toBeNull();
		// a tap now adds to the saved picks, never replaces them
		await pad.tap('calm');
		await pad.settle();
		expect(pad.saves.map((s) => s.value)).toEqual([picks('happy', 'sad', 'tired', 'calm')]);
	});

	it('a guest answers as their check-in', async () => {
		const pad = setup({ answerer: { guest: danIn } });
		await pad.settle();
		expect(pad.root.querySelector('[data-me-name]')?.textContent).toBe('Dan');
		await pad.tap('silly');
		await pad.settle();
		expect(pad.saves[0].answerer).toEqual({ guest: danIn });
		expect(pad.face('silly').textContent).toContain('Mine!');
	});

	it('someone not on today\'s list gets the "not here" card and no faces', async () => {
		const pad = setup({ here: false });
		await pad.settle();
		expect(pad.text()).toContain(
			"Hi Ann! You're marked not here today. If you're here, tell your teacher!"
		);
		expect(pad.root.querySelector('[data-choice]')).toBeNull();
		// marked here on the board: the question shows by itself
		await pad.view.rerender({ here: true });
		expect(pad.root.querySelector('[data-choice]')).not.toBeNull();
	});

	it('says "Look at the board!" with no question, and what they said today', async () => {
		const pad = setup({ question: null, rows: [answerRow({ value: picks('sad', 'happy') })] });
		await vi.waitFor(() => expect(pad.root.querySelector('[data-today-said]')).not.toBeNull());
		expect(pad.text()).toContain('Look at the board!');
		expect(
			pad.root.querySelector('[data-today-said]')!.textContent!.replace(/\s+/g, ' ')
		).toContain('Today you said: Happy Sad');
		expect(pad.root.querySelector('[data-pad-date]')?.textContent).toBe('Mon, Nov 30');
	});

	it('says nothing about today with no answer', async () => {
		const pad = setup({ question: null });
		await pad.settle();
		expect(pad.root.querySelector('[data-today-said]')).toBeNull();
	});

	it('flashes "Look at the board!" for 3 s when the board taps Show', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			const pad = setup();
			await pad.settle();
			expect(pad.root.querySelector('[data-flash]')).toBeNull();
			await pad.view.rerender({ revealed: true });
			expect(pad.root.querySelector('[data-flash]')?.textContent).toBe('Look at the board!');
			await vi.advanceTimersByTimeAsync(3000);
			await tick();
			expect(pad.root.querySelector('[data-flash]')).toBeNull();
			// Hide, then a reload while shown: no flash
			await pad.view.rerender({ revealed: false });
			expect(pad.root.querySelector('[data-flash]')).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('does not flash when it opens on a question already shown', async () => {
		const pad = setup();
		await pad.view.rerender({ question: null });
		await pad.view.rerender({ question: Q, revealed: true });
		expect(pad.root.querySelector('[data-flash]')).toBeNull();
	});

	it('taps wait 0.4 s when Show changes the screen under the finger', async () => {
		const pad = setup();
		await pad.settle();
		await pad.view.rerender({ revealed: true });
		await pad.view.rerender({ revealed: false });
		await pad.tap('happy');
		expect(pad.picked()).toEqual([]);
		await afterDoubleTap();
		await pad.tap('happy');
		expect(pad.picked()).toEqual(['happy']);
	});

	it('says Feelings is not set up on a server without the migration', async () => {
		const pad = setup({ missing: true });
		await vi.waitFor(() => expect(pad.root.querySelector('[data-not-set-up]')).not.toBeNull());
		expect(pad.root.querySelector('[data-choice]')).toBeNull();
	});
});

describe('Me mode: a Question of the Day (Yes or No)', () => {
	const YES_NO: PadQuestion = {
		...qotdQuestion(
			{ id: 'q12345678901234', text: 'Do you like snow?' },
			'http://pocketbase.invalid/api/files/questions/q12345678901234/snow.png?thumb=100x100'
		),
		round: 0,
		screen: 'screen000001',
		at: '2026-11-30T09:00:00.000Z'
	};
	let errors: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		errors = vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => errors.mockRestore());

	it('shows the question with its small picture and two huge buttons, Yes then No', async () => {
		const pad = setup({ question: YES_NO });
		await pad.settle();
		expect(pad.root.querySelector('[data-prompt]')?.textContent?.trim()).toBe('Do you like snow?');
		expect(pad.root.querySelector('[data-prompt-picture]')?.getAttribute('src')).toContain(
			'snow.png'
		);
		expect(pad.root.querySelector('[data-yesno-buttons]')).not.toBeNull();
		expect(pad.root.querySelector('[data-choice-grid]')).toBeNull();
		expect(
			[...pad.root.querySelectorAll('[data-choice]')].map((b) => b.getAttribute('data-choice'))
		).toEqual(['yes', 'no']);
		expect(pad.face('yes').querySelector('[data-mark="yes"]')).not.toBeNull();
		expect(pad.face('no').querySelector('[data-mark="no"]')).not.toBeNull();
	});

	it('one pick: the other switches, the same again takes it off; saved under the qotd key', async () => {
		const pad = setup({ question: YES_NO });
		await pad.settle();
		await pad.tap('yes');
		await pad.settle();
		expect(pad.picked()).toEqual(['yes']);
		expect(pad.face('yes').textContent).toContain('Mine!');
		expect(pad.line()).toBe('Saved! Now look at the board.');
		await afterDoubleTap();
		await pad.tap('no');
		await pad.settle();
		expect(pad.picked()).toEqual(['no']);
		await afterDoubleTap();
		await pad.tap('no');
		await pad.settle();
		expect(pad.picked()).toEqual([]);
		expect(pad.saves.map((s) => s.value)).toEqual([picks('yes'), picks('no'), null]);
		expect(pad.saves[0]).toMatchObject({ question: 'qotd:q12345678901234', by: 'self' });
	});

	it('a quick double tap picks once', async () => {
		const pad = setup({ question: YES_NO });
		await pad.settle();
		await fireEvent.click(pad.face('yes'));
		await fireEvent.click(pad.face('yes'));
		await pad.settle();
		expect(pad.picked()).toEqual(['yes']);
		expect(pad.saves).toHaveLength(1);
	});

	it('no picture: just the question; a picture that fails to load is left out', async () => {
		const pad = setup({ question: { ...YES_NO, picture: undefined } });
		await pad.settle();
		expect(pad.root.querySelector('[data-prompt-picture]')).toBeNull();
		await pad.view.rerender({ question: YES_NO });
		const img = pad.root.querySelector('[data-prompt-picture]')!;
		await fireEvent.error(img);
		expect(pad.root.querySelector('[data-prompt-picture]')).toBeNull();
	});
});
