// The Questions page's Add / Edit dialog (jsdom): a new question is in random picks and asks
// "Picture or video?" (Picture / Video / Neither, nothing chosen yet), Neither saves just the
// text, "Choose from Icons" copies an icon's picture into the question, Video uses the
// VideoPicker, and an edit sends only what changed (a picture is removed when Neither is chosen).
// PocketBase and the picture's preparation are mocked; the browsers check the real thing.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IconRecord, QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
import { NEW_VIDEO_NOT_SAVED, VIDEO_DELETED } from '#lib/videos/editor.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/live.ts', () => ({ watchCollection: vi.fn(async () => async () => {}) }));
const pb = vi.hoisted(() => ({
	createQuestion: vi.fn(),
	updateQuestion: vi.fn(),
	iconPicture: vi.fn(),
	questionPictureUrl: (q: { id: string; image: string }) =>
		q.image ? `http://pocketbase.invalid/api/files/pbc_q/${q.id}/${q.image}` : '',
	listIcons: vi.fn(),
	listVideos: vi.fn(),
	createVideo: vi.fn(),
	updateVideo: vi.fn()
}));
vi.mock('#lib/pb/questions.ts', () => ({
	createQuestion: pb.createQuestion,
	updateQuestion: pb.updateQuestion,
	iconPicture: pb.iconPicture,
	questionPictureUrl: pb.questionPictureUrl
}));
vi.mock('#lib/pb/icons.ts', () => ({
	ICONS: 'icons',
	listIcons: pb.listIcons,
	iconPictureUrl: (icon: IconRecord, thumb?: string) =>
		icon.image
			? `http://pocketbase.invalid/api/files/pbc_i/${icon.id}/${icon.image}${thumb ? `?thumb=${thumb}` : ''}`
			: ''
}));
vi.mock('#lib/pb/videos.ts', () => ({
	listVideos: pb.listVideos,
	createVideo: pb.createVideo,
	updateVideo: pb.updateVideo
}));
// jsdom can't decode pictures: a chosen one is used as it is
vi.mock('#lib/editor/picture.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/editor/picture.ts')>()),
	preparePicture: async (file: File) => ({ file })
}));
// (jsdom has no scrollIntoView: what just opened is "brought into view")
Element.prototype.scrollIntoView ??= vi.fn();

const QuestionFormDialog = (await import('./QuestionFormDialog.svelte')).default;

const icon = (id: string, name: string, image: string) =>
	({
		id,
		collectionId: 'pbc_i',
		collectionName: 'icons',
		name,
		image,
		for_guests: true,
		for_calendar: false
	}) as IconRecord;
const dog = icon('icn000000000001', 'Dog', 'dog.png');
const cat = icon('icn000000000002', 'Cat', 'cat.png');
const blank = icon('icn000000000003', 'Blank', '');
const song = {
	id: 'vid000000000002',
	collectionId: 'pbc_v',
	collectionName: 'videos',
	name: 'Welcome song',
	youtube_id: 'batjBLqr8ck',
	start: 201,
	end: 223
} as VideoRecord;
const snow = {
	id: 'q00000000000001',
	collectionId: 'pbc_q',
	collectionName: 'questions',
	text: 'Do you like snow?',
	random: true,
	media: 'picture',
	image: 'snow.png',
	video: '',
	last_asked: ''
} as QuestionRecord;

const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

async function setup(question: QuestionRecord | null) {
	const saved: [QuestionRecord, string][] = [];
	render(QuestionFormDialog, {
		open: true,
		session: 1,
		question,
		onSaved: (record: QuestionRecord, outcome: string) => saved.push([record, outcome]),
		onClose: () => {}
	});
	await settle();
	const form = () => document.querySelector<HTMLFormElement>('[data-question-form]')!;
	const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
		form().querySelector<T>(selector);
	const click = async (selector: string) => {
		const element = q(selector);
		if (!element) throw new Error(`no ${selector}`);
		await fireEvent.click(element);
		await settle();
	};
	const choose = async (media: 'picture' | 'video' | 'none') => {
		const radio = q<HTMLInputElement>(`[data-media-choice="${media}"] input`)!;
		await fireEvent.click(radio);
		await settle();
	};
	const typeText = async (value: string) => {
		await fireEvent.input(q('[data-field="text"]')!, { target: { value } });
		await settle();
	};
	const submit = async () => {
		await fireEvent.submit(form());
		await settle();
	};
	const text = () => form().textContent!.replace(/\s+/g, ' ');
	return { saved, form, q, click, choose, typeText, submit, text };
}

beforeEach(() => {
	document.body.innerHTML = '';
	for (const fn of [pb.createQuestion, pb.updateQuestion, pb.iconPicture]) fn.mockReset();
	pb.listIcons.mockResolvedValue([cat, dog, blank]);
	pb.listVideos.mockResolvedValue([song]);
	pb.createQuestion.mockImplementation(async (fields: object) => ({
		...snow,
		...fields,
		id: 'q00000000000009'
	}));
	pb.updateQuestion.mockImplementation(async (id: string, fields: object) => ({
		...snow,
		...fields,
		id
	}));
});

describe('QuestionForm: a new question', () => {
	it('is in random picks, and asks "Picture or video?" with nothing chosen yet', async () => {
		const { q, text } = await setup(null);
		expect(text()).toContain('Add a question');
		expect(q<HTMLInputElement>('input[name="random"]')?.checked ?? true).toBe(true);
		expect(text()).toContain('Use for random picks');
		const radios = [...document.querySelectorAll<HTMLInputElement>('[data-media-choice] input')];
		expect(radios.map((radio) => radio.value)).toEqual(['picture', 'video', 'none']);
		expect(radios.some((radio) => radio.checked)).toBe(false);
		expect(document.querySelector('[data-media-choice="none"]')?.textContent).toContain('Neither');
	});

	it('asks for the text and the choice before saving', async () => {
		const { submit, text } = await setup(null);
		await submit();
		expect(text()).toContain('Please type the question.');
		expect(text()).toContain('Please choose Picture, Video or Neither.');
		expect(pb.createQuestion).not.toHaveBeenCalled();
	});

	it('Neither saves the text (on one line) and random', async () => {
		const { typeText, choose, submit, saved } = await setup(null);
		await typeText('  Is it   cold\noutside? ');
		await choose('none');
		await submit();
		expect(pb.createQuestion).toHaveBeenCalledWith(
			{ text: 'Is it cold outside?', random: true, media: 'none', video: '' },
			undefined
		);
		expect(saved[0][1]).toBe('created');
	});

	it('counts the characters, up to 200', async () => {
		const { typeText, q, submit, choose, text } = await setup(null);
		await typeText('a'.repeat(205));
		expect(q('[data-text-count]')?.textContent?.trim()).toBe('205/200');
		await choose('none');
		await submit();
		expect(text()).toContain('A question can be at most 200 characters.');
		expect(pb.createQuestion).not.toHaveBeenCalled();
	});

	it('Picture asks for one; "Choose from Icons" copies an icon\'s picture into it', async () => {
		const copy = new File(['png'], 'dog.png', { type: 'image/png' });
		pb.iconPicture.mockResolvedValue(copy);
		const { typeText, choose, click, submit, q, text } = await setup(null);
		await typeText('Do you have a dog?');
		await choose('picture');
		await submit();
		expect(text()).toContain('Upload a picture or choose one from Icons, or choose Neither');
		expect(pb.createQuestion).not.toHaveBeenCalled();

		await click('[data-from-icons]');
		// the cursor is in its search, as in the video lookup
		await vi.waitFor(() => expect(document.activeElement).toBe(q('[data-icon-search]')));
		const options = [...document.querySelectorAll<HTMLElement>('[data-icon-option]')];
		// only icons with a picture: there is nothing to copy from the others
		expect(options.map((option) => option.textContent?.trim())).toEqual(['Cat', 'Dog']);
		await fireEvent.input(q('[data-icon-search]')!, { target: { value: 'do' } });
		await settle();
		await click(`[data-icon-option="${dog.id}"]`);
		expect(pb.iconPicture).toHaveBeenCalledWith(dog);
		await vi.waitFor(() => expect(q('[data-icon-lookup]')).toBeNull());
		expect(q('[data-copied-from]')?.textContent).toContain(
			'The picture of Dog, copied from Icons.'
		);
		expect(q<HTMLImageElement>('[data-picture-preview]')?.src).toMatch(/^blob:/);
		await submit();
		expect(pb.createQuestion).toHaveBeenCalledWith(
			{ text: 'Do you have a dog?', random: true, media: 'picture', video: '' },
			copy
		);
	});

	it("says so when an icon's picture can't be copied", async () => {
		pb.iconPicture.mockResolvedValue(undefined);
		const { typeText, choose, click, text, q } = await setup(null);
		await typeText('Cats?');
		await choose('picture');
		await click('[data-from-icons]');
		await click(`[data-icon-option="${cat.id}"]`);
		expect(text()).toContain("Couldn't copy the picture of Cat just now.");
		expect(q('[data-icon-lookup]')).not.toBeNull();
	});

	it('Video uses the VideoPicker (a video of the Videos list)', async () => {
		const { typeText, choose, submit, text } = await setup(null);
		await typeText('Do you like to dance?');
		await choose('video');
		await submit();
		expect(text()).toContain('Choose a video, or choose Neither');
		const choose_ = document.querySelector<HTMLElement>('[data-video-choose]')!;
		await fireEvent.click(choose_);
		await settle();
		await fireEvent.click(document.querySelector<HTMLElement>(`[data-video-option="${song.id}"]`)!);
		await settle();
		await submit();
		expect(pb.createQuestion).toHaveBeenCalledWith(
			{ text: 'Do you like to dance?', random: true, media: 'video', video: song.id },
			undefined
		);
	});

	it('suggests the question as the name of a new video', async () => {
		const { typeText, choose } = await setup(null);
		await typeText('Do you like to dance?');
		await choose('video');
		await fireEvent.click(document.querySelector<HTMLElement>('[data-video-choose]')!);
		await settle();
		await fireEvent.click(document.querySelector<HTMLElement>('[data-video-new]')!);
		await settle();
		expect(
			document.querySelector<HTMLInputElement>('[data-video-form] [data-field="name"]')!.value
		).toBe('Do you like to dance?');
	});
});

describe('QuestionForm: editing', () => {
	it('starts from the saved question', async () => {
		const { q, text } = await setup(snow);
		expect(text()).toContain('Edit the question');
		expect(q<HTMLTextAreaElement>('[data-field="text"]')!.value).toBe('Do you like snow?');
		expect(q<HTMLInputElement>('[data-media-choice="picture"] input')!.checked).toBe(true);
		expect(q<HTMLImageElement>('[data-picture-preview]')?.src).toBe(
			'http://pocketbase.invalid/api/files/pbc_q/q00000000000001/snow.png'
		);
	});

	it('saves nothing when nothing changed', async () => {
		const { submit, saved } = await setup(snow);
		await submit();
		expect(pb.updateQuestion).not.toHaveBeenCalled();
		expect(saved).toEqual([[snow, 'unchanged']]);
	});

	it('sends only what changed', async () => {
		const { submit, typeText } = await setup(snow);
		await typeText('Do you like snow days?');
		await submit();
		expect(pb.updateQuestion).toHaveBeenCalledWith(
			snow.id,
			{ text: 'Do you like snow days?' },
			undefined
		);
	});

	it('Neither removes the saved picture', async () => {
		const { choose, submit } = await setup(snow);
		await choose('none');
		await submit();
		expect(pb.updateQuestion).toHaveBeenCalledWith(snow.id, { media: 'none' }, null);
	});

	it('Escape closes the icon lookup first, then asks before throwing changes away', async () => {
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
		const { click, q, typeText, form } = await setup(snow);
		const escape = async () => {
			await fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
			await settle();
		};
		await click('[data-from-icons]');
		expect(q('[data-icon-lookup]')).not.toBeNull();
		await escape();
		expect(q('[data-icon-lookup]')).toBeNull();
		expect(confirm).not.toHaveBeenCalled();
		expect(form()).not.toBeNull();

		await typeText('Do you like snowmen?');
		await escape();
		expect(confirm).toHaveBeenCalledWith('Discard your changes?');
		expect(document.querySelector('[data-question-form]')).not.toBeNull();
		confirm.mockRestore();
	});
});

describe('QuestionForm: Save with a "New video" typed and not saved', () => {
	const made = {
		...song,
		id: 'vid000000000009',
		name: 'Have you seen this video?',
		youtube_id: 'fn2AL39CdrE',
		start: 0,
		end: 0
	} as VideoRecord;
	const clickIn = async (selector: string) => {
		await fireEvent.click(document.querySelector<HTMLElement>(selector)!);
		await settle();
	};
	const typeLink = async (value: string) => {
		await fireEvent.input(document.querySelector('[data-video-form] [data-field="video"]')!, {
			target: { value }
		});
		await settle();
	};
	beforeEach(() => {
		pb.createVideo.mockReset();
		pb.createVideo.mockResolvedValue(made);
	});

	it('Add question saves the new video first, then the question with it', async () => {
		const { typeText, choose, submit, saved } = await setup(null);
		await typeText('Have you seen this video?');
		await choose('video');
		await clickIn('[data-video-choose]');
		await clickIn('[data-video-new]');
		await typeLink('https://youtu.be/fn2AL39CdrE');
		await submit();
		expect(pb.createVideo).toHaveBeenCalledTimes(1);
		expect(pb.createVideo).toHaveBeenCalledWith({
			name: 'Have you seen this video?',
			youtube_id: 'fn2AL39CdrE',
			start: 0,
			end: 0
		});
		expect(pb.createQuestion).toHaveBeenCalledWith(
			{ text: 'Have you seen this video?', random: true, media: 'video', video: made.id },
			undefined
		);
		expect(saved[0][1]).toBe('created');
	});

	it('an edit with another video typed uses the new one', async () => {
		const dance = { ...snow, media: 'video', image: '', video: song.id } as QuestionRecord;
		const { submit } = await setup(dance);
		await clickIn('[data-video-change]');
		await clickIn('[data-video-new]');
		await typeLink('fn2AL39CdrE');
		await submit();
		expect(pb.updateQuestion).toHaveBeenCalledWith(dance.id, { video: made.id }, undefined);
	});

	it("a new video that can't be saved stops the save, says so, and the focus goes to it", async () => {
		const { typeText, choose, submit, text, q } = await setup(null);
		await typeText('Have you seen this video?');
		await choose('video');
		await clickIn('[data-video-choose]');
		await clickIn('[data-video-new]');
		await typeLink('not a link');
		await submit();
		expect(pb.createVideo).not.toHaveBeenCalled();
		expect(pb.createQuestion).not.toHaveBeenCalled();
		expect(q('footer [role="alert"]')?.textContent?.trim()).toBe(NEW_VIDEO_NOT_SAVED);
		expect(q('[data-video-form] [role="alert"]')?.textContent).toBe(
			'Please fix the highlighted boxes.'
		);
		expect(text()).toContain("That doesn't look like a YouTube link or video ID.");
		expect(document.activeElement).toBe(q('[data-video-form] [data-field="video"]'));
		expect(q('[data-question-save]')?.hasAttribute('disabled')).toBe(false);
	});

	it('with nothing typed in New video, "Choose a video" is asked for, and the focus goes there', async () => {
		const { typeText, choose, submit, text, q } = await setup(null);
		await typeText('Have you seen this video?');
		await choose('video');
		await clickIn('[data-video-choose]');
		await submit();
		expect(text()).toContain('Choose a video, or choose Neither');
		// Choose / Change are off while the lookup is open: the search gets the focus
		expect(document.activeElement).toBe(q('[data-video-search]'));
		await clickIn('[data-video-new]');
		await submit();
		expect(document.activeElement).toBe(q('[data-video-form] [data-field="video"]'));
		expect(pb.createQuestion).not.toHaveBeenCalled();
	});

	it("a video deleted after it was chosen: PocketBase's refusal in plain words", async () => {
		pb.updateQuestion.mockRejectedValue({
			status: 400,
			response: {
				message: 'Failed to update record.',
				data: {
					video: {
						code: 'validation_missing_rel_records',
						message: 'Failed to find all relation records with the provided ids.'
					}
				}
			}
		});
		const { typeText, choose, submit, text } = await setup(snow);
		await choose('video');
		await clickIn('[data-video-choose]');
		await clickIn(`[data-video-option="${song.id}"]`);
		await typeText('Do you like to dance?');
		await submit();
		expect(text()).toContain(VIDEO_DELETED);
		expect(text()).not.toContain('Failed to find all relation records');
	});
});
