// Publishing a question to the pads, from a presenter screen (the board's Feelings screen; later
// the play-along quizzes). The question the pads show is class_dailies.pads.now: one at a time,
// for the day, written only by presenters. Each presenter tab has its own screen id, so with two
// presenters (the TV and the laptop) the pads follow whichever most recently opened a question.
//
// The rules, for a screen that calls padQuestion():
// 1. Claim on arrival: when a person navigated onto the screen (`arrived`), or taps "Show on
//    pads", it publishes its question.
// 2. Adopt on load: mounted from a load or reload (no navigation), it publishes only if the pads
//    have no question, or already have this one. A reload never takes the pads from another
//    question.
// 3. Release only your own: when the screen goes, it takes the question off the pads only if it
//    is the one it published (this screen, this key).
// 4. Re-claim on null: a screen showing its question, in a visible tab, that sees the pads with no
//    question publishes again after 0.8-1.5 s. It reacts only to "no question", never to another
//    screen's, so two screens can't take it from each other back and forth.
// 5. Derived state (the round, later the choices or `found`) is republished only by the owner,
//    300 ms after it changed, and only when it differs.
// 6. Human state (`revealed`, the eye) is written by whichever screen is tapped; every screen
//    follows it.
// 7. Nothing is published before `ready`: the answers have loaded once and the answers collection
//    exists. A server without the migration never gets `pads` written.

import { createSubscriber } from 'svelte/reactivity';
import { sameContent } from '#lib/present/classDaily.ts';
import {
	isRevealed,
	padsColumn,
	roundOf,
	type PadQuestion,
	type PadQuestionSpec,
	type PadsColumn
} from './protocol.ts';

/** Where a tab keeps its screen id (sessionStorage: a reload keeps it, a new tab gets its own). */
export const SCREEN_KEY = 'mm.screen';
export const SCREEN_ID = /^[a-z0-9]{12}$/;
/** Rule 4: a re-claim waits this long, plus up to RECLAIM_JITTER_MS. */
export const RECLAIM_MS = 800;
export const RECLAIM_JITTER_MS = 700;
/** Rule 5: the owner republishes derived state this long after it changed. */
export const REPUBLISH_MS = 300;

const randomId = () => {
	const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
};

let fallbackId: string | undefined;

/**
 * This tab's screen id: 12 [a-z0-9] characters, kept in sessionStorage (so a reload keeps it;
 * "Duplicate tab" copies it, and rule 4 heals that within a second). crypto.randomUUID isn't
 * available over plain http, so getRandomValues makes it.
 */
export const screenId = (storage?: Pick<Storage, 'getItem' | 'setItem'>): string => {
	try {
		const store = storage ?? globalThis.sessionStorage;
		if (!store) return (fallbackId ??= randomId());
		const saved = store.getItem(SCREEN_KEY);
		if (saved && SCREEN_ID.test(saved)) return saved;
		const id = randomId();
		store.setItem(SCREEN_KEY, id);
		return id;
	} catch {
		// no sessionStorage (a privacy setting): one id for this page load
		return (fallbackId ??= randomId());
	}
};

/** Who the pads are following, from this screen's point of view. */
export type PadOwner = 'me' | 'other' | 'none';

/** What the publisher looks at, every time any of it changes. */
export interface PublisherInput {
	/** the screen's question */
	spec: PadQuestionSpec;
	/** class_dailies.pads as this presenter has it now */
	pads: unknown;
	/** rule 7 */
	ready: boolean;
	/** a person navigated onto the screen (rule 1); false when it was loaded here (rule 2) */
	arrived: boolean;
	/** the tab is visible (rule 4) */
	visible: boolean;
}

export interface PublisherOptions {
	/** this tab's screen id */
	screen: string;
	/** writes one key of class_dailies.pads (updateClassDailySlide('pads', partial)) */
	write: (pads: Partial<PadsColumn>) => unknown;
	random?: () => number;
	now?: () => Date;
}

/** The question as this screen publishes it (for comparing: no `at`). */
const published = (spec: PadQuestionSpec, pads: unknown, screen: string) => ({
	...spec,
	round: roundOf(pads, spec.key),
	screen
});
const withoutAt = (question: PadQuestion) => {
	const rest: Partial<PadQuestion> = { ...question };
	delete rest.at;
	return rest;
};

/**
 * The rules above, without Svelte: padQuestion() feeds it, a test drives it directly. Call
 * `update` whenever the input changes, `destroy` when the screen goes.
 */
export class PadPublisher {
	readonly #screen: string;
	readonly #write: (pads: Partial<PadsColumn>) => unknown;
	readonly #random: () => number;
	readonly #now: () => Date;
	#input: PublisherInput | undefined;
	/** rules 1 and 2 were applied (once ready) */
	#decided = false;
	#destroyed = false;
	#reclaimTimer: ReturnType<typeof setTimeout> | undefined;
	#republishTimer: ReturnType<typeof setTimeout> | undefined;

	constructor({
		screen,
		write,
		random = Math.random,
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a timestamp, not state
		now = () => new Date()
	}: PublisherOptions) {
		this.#screen = screen;
		this.#write = write;
		this.#random = random;
		this.#now = now;
	}

	get screen() {
		return this.#screen;
	}

	/** The question on the pads now, if any (a valid one). */
	#current(input = this.#input) {
		return input ? (padsColumn(input.pads).now ?? null) : null;
	}

	/** Whether the pads show this screen's question, published by this screen. */
	#mine(input = this.#input) {
		const now = this.#current(input);
		return !!input && !!now && now.screen === this.#screen && now.key === input.spec.key;
	}

	#publish() {
		const input = this.#input;
		if (!input || this.#destroyed || !input.ready) return;
		const question: PadQuestion = {
			...published(input.spec, input.pads, this.#screen),
			at: this.#now().toISOString()
		};
		this.#write({ now: question });
	}

	update(input: PublisherInput) {
		this.#input = input;
		if (this.#destroyed || !input.ready) return;
		const now = this.#current(input);
		if (!this.#decided) {
			this.#decided = true;
			// rule 1, and rule 2: a reload adopts only "no question" or its own key
			if (input.arrived || !now || now.key === input.spec.key) this.#publish();
			return;
		}
		// rule 4: only "no question" is re-claimed, only while visible
		if (!now && input.visible) {
			this.#reclaimTimer ??= setTimeout(
				() => {
					this.#reclaimTimer = undefined;
					const current = this.#input;
					if (current && current.visible && !this.#current(current)) this.#publish();
				},
				RECLAIM_MS + Math.round(this.#random() * RECLAIM_JITTER_MS)
			);
		} else if (now || !input.visible) {
			clearTimeout(this.#reclaimTimer);
			this.#reclaimTimer = undefined;
		}
		// rule 5: the owner keeps what it published up to date
		if (now && this.#mine(input)) {
			const wanted = published(input.spec, input.pads, this.#screen);
			if (!sameContent(withoutAt(now), wanted)) {
				clearTimeout(this.#republishTimer);
				this.#republishTimer = setTimeout(() => {
					this.#republishTimer = undefined;
					const current = this.#input;
					const latest = this.#current(current);
					if (
						current &&
						latest &&
						this.#mine(current) &&
						!sameContent(withoutAt(latest), published(current.spec, current.pads, this.#screen))
					)
						this.#publish();
				}, REPUBLISH_MS);
			}
		}
	}

	/** "Show on pads": this screen takes the pads (rule 1). */
	showOnPads() {
		this.#publish();
	}

	/** The eye: shows (true) or hides the answers on every presenter (rule 6). */
	setRevealed(on: boolean) {
		const input = this.#input;
		if (!input || this.#destroyed || !input.ready) return;
		const revealed = padsColumn(input.pads).revealed ?? {};
		this.#write({ revealed: { ...revealed, [input.spec.key]: on } });
	}

	/** The screen is gone: rule 3, and no more timers. */
	destroy() {
		if (this.#destroyed) return;
		clearTimeout(this.#reclaimTimer);
		clearTimeout(this.#republishTimer);
		if (this.#mine()) this.#write({ now: null });
		this.#destroyed = true;
	}
}

export interface PadQuestionOptions {
	/** the screen's question, read reactively (e.g. () => FEELINGS_QUESTION) */
	spec: () => PadQuestionSpec;
	/** the presenter's live class_dailies record (pads.now, pads.revealed) */
	classDaily: () => { pads?: unknown } | null | undefined;
	/** writes one key of class_dailies.pads: (pads) => updateClassDailySlide('pads', pads) */
	write: (pads: Partial<PadsColumn>) => unknown;
	/** true if a person navigated onto the screen (the Attendance slide's `arrived`) */
	arrived: () => boolean;
	/** rule 7: () => answers.ready (LiveAnswers: loaded once, and the collection exists) */
	ready: () => boolean;
}

/** What a screen gets back from padQuestion(). Every getter is reactive. */
export interface PadQuestionControl {
	/** rule 7: false until the answers have loaded (and while there is no answers collection) */
	readonly ready: boolean;
	/**
	 * 'me': the pads show this screen's question, published here; 'other': they show another
	 * screen's question (this one's on another presenter, or another question); 'none': none.
	 */
	readonly owner: PadOwner;
	/** the pads show this question (from this presenter or another): the rail's green dot */
	readonly onPads: boolean;
	/** the question the pads show when it isn't this one ("Pads are on: …"), else null */
	readonly other: PadQuestion | null;
	/** its key */
	readonly otherKey: string | null;
	/** the board shows the answers (the eye is on Show), on every presenter */
	readonly revealed: boolean;
	/** this tab's screen id */
	readonly screen: string;
	/** the eye: Show (true) or Hide; does nothing before `ready` */
	setRevealed(on: boolean): void;
	/** "Show on pads": take the pads for this question; does nothing before `ready` */
	showOnPads(): void;
}

const tabVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

/**
 * Opts a presenter screen in to the pads. Call it while the component is set up (in its
 * <script>): it follows the inputs with $effects, and releases the pads when the component goes.
 *
 * ```ts
 * const answers = liveAnswers({ date: classDaily.date });
 * const pad = padQuestion({
 * 	spec: () => FEELINGS_QUESTION,
 * 	classDaily: () => classDaily,
 * 	write: (pads) => updateClassDailySlide('pads', pads),
 * 	arrived: () => arrived,
 * 	ready: () => answers.ready
 * });
 * // pad.owner, pad.onPads, pad.other, pad.revealed, pad.setRevealed(on), pad.showOnPads()
 * ```
 */
export function padQuestion(options: PadQuestionOptions): PadQuestionControl {
	const publisher = new PadPublisher({ screen: screenId(), write: (pads) => options.write(pads) });
	// read in an effect, it follows the tab's visibility
	const followVisibility = createSubscriber((update) => {
		document.addEventListener('visibilitychange', update);
		return () => document.removeEventListener('visibilitychange', update);
	});
	const pads = $derived(options.classDaily()?.pads);
	const spec = $derived(options.spec());
	const now = $derived(padsColumn(pads).now ?? null);

	// the rules follow the record, the answers, the navigation and the tab (writing to the pads
	// through the presenter's save is this effect's job)
	$effect(() => {
		followVisibility();
		publisher.update({
			spec,
			pads,
			ready: options.ready(),
			arrived: options.arrived(),
			visible: tabVisible()
		});
	});
	// rule 3, when the component goes
	$effect(() => () => publisher.destroy());

	return {
		get ready() {
			return options.ready();
		},
		get owner() {
			if (!now) return 'none';
			return now.screen === publisher.screen && now.key === spec.key ? 'me' : 'other';
		},
		get onPads() {
			return now?.key === spec.key;
		},
		get other() {
			return now && now.key !== spec.key ? now : null;
		},
		get otherKey() {
			return now && now.key !== spec.key ? now.key : null;
		},
		get revealed() {
			return isRevealed(pads, spec.key);
		},
		get screen() {
			return publisher.screen;
		},
		setRevealed: (on) => publisher.setRevealed(on),
		showOnPads: () => publisher.showOnPads()
	};
}
