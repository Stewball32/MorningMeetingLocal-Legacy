// #lib/pb/videos.ts and #lib/pb/questions.ts on a fake PocketBase: the requests they send (filters,
// expand, timeouts), and what they do when a collection is missing (a server without the
// migrations). Deleting a video in use was checked on a real PocketBase 0.26.6 (the data
// builder's rehearsal): it clears the links itself.
import { ClientResponseError } from 'pocketbase';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Call {
	collection: string;
	method: string;
	args: unknown[];
}
const calls: Call[] = [];
/** Collections that don't exist (404 for every request). */
const missing = new Set<string>();
/** Collections PocketBase can't be reached for (status 0). */
const down = new Set<string>();
/** What getFullList / getList answer, by collection. */
const lists: Record<string, unknown[]> = {};
const notFound = () =>
	new ClientResponseError({ status: 404, response: { message: 'Missing collection context.' } });

vi.mock('#lib/pb/index.ts', async () => {
	const { ClientResponseError } = await import('pocketbase');
	const collection = (name: string) => {
		const call =
			(method: string, answer: (...args: unknown[]) => unknown) =>
			async (...args: unknown[]) => {
				calls.push({ collection: name, method, args });
				if (missing.has(name)) throw notFound();
				if (down.has(name)) throw new ClientResponseError({ status: 0 });
				return answer(...args);
			};
		return {
			getFullList: call('getFullList', () => lists[name] ?? []),
			getList: call('getList', () => ({
				totalItems: (lists[name] ?? []).length,
				items: (lists[name] ?? []).slice(0, 1)
			})),
			getOne: call('getOne', (id) => ({ id })),
			create: call('create', (body) => ({ id: 'new', ...(body as object) })),
			update: call('update', (id, body) => ({ id, ...(body as object) })),
			delete: call('delete', () => true)
		};
	};
	return {
		pb: {
			collection,
			filter: (expression: string, params: Record<string, string>) =>
				expression.replace(/\{:(\w+)\}/g, (_, key) => `'${params[key]}'`)
		},
		getPbImageUrl: (collectionId: string, id: string, file: string) =>
			`http://pb/api/files/${collectionId}/${id}/${file}`,
		isNotFound: (error: unknown) => error instanceof ClientResponseError && error.status === 404
	};
});

const videos = await import('./videos.ts');
const questions = await import('./questions.ts');

beforeEach(() => {
	calls.length = 0;
	missing.clear();
	down.clear();
	for (const key of Object.keys(lists)) delete lists[key];
	vi.unstubAllGlobals();
});

const optionsOf = (call: Call) => call.args.at(-1) as Record<string, unknown>;

describe('the Videos list', () => {
	it('lists the videos by name, and says when there is no Videos list', async () => {
		lists.videos = [{ id: 'v1' }];
		expect(await videos.listVideos()).toEqual([{ id: 'v1' }]);
		expect(optionsOf(calls[0])).toMatchObject({ sort: 'name', requestKey: null });
		missing.add('videos');
		const error = await videos.listVideos().catch((e) => e);
		expect(error).toBeInstanceOf(videos.VideosMissingError);
		expect(error.message).toMatch(/1795344912_videos\.js/);
	});

	it('gives the presenter a map by id, and an empty one without the migration (it still opens)', async () => {
		lists.videos = [
			{ id: 'v1', name: 'A' },
			{ id: 'v2', name: 'B' }
		];
		expect([...(await videos.getVideoMap()).keys()]).toEqual(['v1', 'v2']);
		expect(optionsOf(calls[0]).signal).toBeInstanceOf(AbortSignal);
		missing.add('videos');
		expect((await videos.getVideoMap()).size).toBe(0);
	});

	it('passes on other errors (PocketBase down)', async () => {
		down.add('videos');
		await expect(videos.getVideoMap()).rejects.toMatchObject({ status: 0 });
		await expect(videos.listVideos()).rejects.toMatchObject({ status: 0 });
		down.add('questions');
		await expect(videos.videoUsage('v1')).rejects.toMatchObject({ status: 0 });
		await expect(questions.listQuestions()).rejects.toMatchObject({ status: 0 });
		await expect(questions.getQuestion('q1')).rejects.toMatchObject({ status: 0 });
	});

	it('creates, updates and deletes with a timeout', async () => {
		const fields = { name: 'Song', youtube_id: 'dQw4w9WgXcQ', start: 0, end: 30 };
		await videos.createVideo(fields);
		await videos.updateVideo('v1', { name: 'Song 2' });
		await videos.deleteVideo('v1');
		expect(calls.map((c) => [c.collection, c.method])).toEqual([
			['videos', 'create'],
			['videos', 'update'],
			['videos', 'delete']
		]);
		for (const call of calls) expect(optionsOf(call).signal).toBeInstanceOf(AbortSignal);
		expect(calls[0].args[0]).toEqual(fields);
	});

	it('finds what uses a video: people by name, the settings, the questions', async () => {
		lists.people = [
			{ id: 'p1', name: 'Bluey', title: '' },
			{ id: 'p2', name: 'Kay', title: 'Ms.' }
		];
		lists.settings = [{ id: 's1' }];
		lists.questions = [{ id: 'q1', text: 'Snow?' }];
		const usage = await videos.videoUsage('v1');
		expect(usage).toEqual({
			people: lists.people,
			welcome: true,
			questions: [{ id: 'q1', text: 'Snow?' }]
		});
		const byCollection = Object.fromEntries(calls.map((c) => [c.collection, optionsOf(c)]));
		expect(byCollection.people).toMatchObject({
			filter: "video = 'v1'",
			fields: 'id,name,title',
			sort: 'name'
		});
		expect(byCollection.settings).toMatchObject({ filter: "welcome_video = 'v1'", fields: 'id' });
		expect(byCollection.questions).toMatchObject({ filter: "video = 'v1'", fields: 'id,text' });
	});

	it('counts no questions before the questions migration', async () => {
		missing.add('questions');
		lists.settings = [];
		expect(await videos.videoUsage('v1')).toEqual({ people: [], welcome: false, questions: [] });
	});
});

describe('the questions', () => {
	it('lists them by text with their video, and says when there are none set up', async () => {
		lists.questions = [{ id: 'q1' }];
		expect(await questions.listQuestions()).toEqual([{ id: 'q1' }]);
		expect(optionsOf(calls[0])).toMatchObject({ sort: 'text', expand: 'video', requestKey: null });
		expect(questions.QUESTIONS_WATCH).toEqual({ expand: 'video' });
		missing.add('questions');
		const error = await questions.listQuestions().catch((e) => e);
		expect(error).toBeInstanceOf(questions.QuestionsMissingError);
		expect(error.message).toMatch(/1795344913_questions\.js/);
	});

	it('finds one, or null when it is gone', async () => {
		expect(await questions.getQuestion('q1')).toEqual({ id: 'q1' });
		expect(optionsOf(calls[0])).toMatchObject({ expand: 'video' });
		missing.add('questions');
		expect(await questions.getQuestion('q1')).toBeNull();
	});

	it('creates and updates with the picture as a file, and the video expanded', async () => {
		const fields = { text: 'Snow?', random: true, media: 'picture' as const, video: '' };
		const file = new File(['x'], 'snow.png', { type: 'image/png' });
		await questions.createQuestion(fields, file);
		expect(calls[0].args[0]).toEqual({ ...fields, image: file });
		expect(optionsOf(calls[0])).toMatchObject({ expand: 'video' });
		await questions.createQuestion(fields);
		expect(calls[1].args[0]).toEqual(fields);
		await questions.updateQuestion('q1', { random: false }, null);
		expect(calls[2].args.slice(0, 2)).toEqual(['q1', { random: false, image: null }]);
		await questions.updateQuestion('q1', { random: false });
		expect(calls[3].args[1]).toEqual({ random: false });
	});

	it('marks one asked today', async () => {
		const saved = await questions.markAsked('q1', '2026-11-30');
		expect(saved).toMatchObject({ id: 'q1', last_asked: '2026-11-30' });
		expect(calls[0]).toMatchObject({ collection: 'questions', method: 'update' });
		expect(optionsOf(calls[0]).signal).toBeInstanceOf(AbortSignal);
	});

	it("counts the days it was asked: the day's question in the end, or answered", async () => {
		const q1 = 'q10000000000001';
		const q2 = 'q20000000000002';
		lists.class_dailies = [
			// the day's question
			{ date: '2026-11-02', question: { id: q1, asked: [q1] } },
			// changed for another after some answers
			{ date: '2026-11-03', question: { id: q2, asked: [q1, q2] } },
			// changed for another before anyone answered: not asked that day
			{ date: '2026-11-04', question: { id: q2, asked: [q1, q2] } },
			// changed, and only an answer taken off again: not asked either
			{ date: '2026-11-05', question: { id: q2, asked: [q1, q2] } }
		];
		lists.answers = [
			{ date: '2026-11-02', value: { choices: ['yes'] } },
			{ date: '2026-11-03', value: { choices: ['no'] } },
			{ date: '2026-11-05', value: null }
		];
		expect(await questions.askedDays(q1)).toBe(2);
		expect(calls[0]).toMatchObject({ collection: 'class_dailies', method: 'getFullList' });
		expect(optionsOf(calls[0])).toMatchObject({
			filter: `question ~ '${q1}'`,
			fields: 'date,question',
			requestKey: null
		});
		expect(optionsOf(calls[0]).signal).toBeInstanceOf(AbortSignal);
		expect(calls[1]).toMatchObject({ collection: 'answers', method: 'getFullList' });
		expect(optionsOf(calls[1])).toMatchObject({ filter: `question = 'qotd:${q1}'` });
	});

	it("tells whether a question is on the slide today (today's class_dailies.question)", async () => {
		const q1 = 'q10000000000001';
		lists.class_dailies = [{ question: { id: q1, asked: ['q20000000000002', q1] } }];
		expect(await questions.isTodaysQuestion(q1, '2026-11-30')).toBe(true);
		expect(optionsOf(calls[0])).toMatchObject({
			filter: "date = '2026-11-30'",
			fields: 'question'
		});
		expect(await questions.isTodaysQuestion('q20000000000002', '2026-11-30')).toBe(false);
		lists.class_dailies = [];
		expect(await questions.isTodaysQuestion(q1, '2026-11-30')).toBe(false);
	});

	it("gives a question's picture URL, and copies an icon's picture", async () => {
		expect(
			questions.questionPictureUrl(
				{ collectionId: 'pbc_q', id: 'q1', image: 'snow.png' },
				'100x100'
			)
		).toBe('http://pb/api/files/pbc_q/q1/snow.png?thumb=100x100');
		expect(questions.questionPictureUrl({ collectionId: 'pbc_q', id: 'q1', image: '' })).toBe('');

		const fetched: string[] = [];
		vi.stubGlobal('fetch', async (url: string) => {
			fetched.push(url);
			return new Response(new Blob([new Uint8Array([137, 80])], { type: 'image/png' }));
		});
		const file = await questions.iconPicture({
			collectionId: 'pbc_icons',
			id: 'cat',
			image: 'cat_a.png'
		});
		expect(fetched).toEqual(['http://pb/api/files/pbc_icons/cat/cat_a.png']);
		expect(file?.name).toBe('cat_a.png');
		expect(file?.type).toBe('image/png');
		expect(
			await questions.iconPicture({ collectionId: 'pbc_icons', id: 'x', image: '' })
		).toBeUndefined();
		expect(fetched).toHaveLength(1);
	});
});
