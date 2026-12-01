// The questions the Question of the Day slide picks from, loaded and followed live (a question
// added or changed on the Questions page shows up at once), and whether PocketBase has them at all.
import { LiveList } from '#lib/editor/live-list.svelte.ts';
import { listQuestions, QuestionsMissingError, QUESTIONS_WATCH } from '#lib/pb/questions.ts';
import type { QuestionRecord } from '#lib/pb/types.ts';
import { QUESTIONS } from '#lib/questions.ts';

/** What the slide reads (a test passes its own). */
export interface QuestionsSource {
	/** every question (by text, each with expand.video) */
	readonly items: readonly QuestionRecord[];
	/** loaded once */
	readonly ready: boolean;
	/** PocketBase has no questions collection (the migration isn't applied) */
	readonly missing: boolean;
	start(): void;
	stop(): void;
}

/** The questions, live: a LiveList (retries, reconnects) that says when the collection is missing. */
export class LiveQuestions implements QuestionsSource {
	missing = $state(false);
	readonly #list: LiveList<QuestionRecord>;

	constructor(load: () => Promise<QuestionRecord[]> = listQuestions) {
		this.#list = new LiveList<QuestionRecord>({
			collection: QUESTIONS,
			load: async () => {
				try {
					return await load();
				} catch (error) {
					// no retries: the collection won't appear until the server is updated (and the
					// page reloaded)
					if (error instanceof QuestionsMissingError) {
						this.missing = true;
						this.#list.stop();
					}
					throw error;
				}
			},
			watch: QUESTIONS_WATCH,
			doing: 'load the questions'
		});
	}

	get items() {
		return this.#list.items;
	}

	get ready() {
		return this.#list.status === 'ready';
	}

	start() {
		this.#list.start();
	}

	stop() {
		this.#list.stop();
	}
}
