// The Add / Edit person dialog's welcome video (jsdom): the dialog's own Save (or Add person)
// with a "New video" pasted in the VideoPicker and not saved yet saves that video first and gives
// it to the person, never quietly dropping it; a new video that can't be saved stops the save
// and says so; a video deleted after it was picked is refused in plain words. PocketBase is
// mocked; the browsers check the real thing.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Person, VideoRecord } from '#lib/pb/types.ts';
import { NEW_VIDEO_NOT_SAVED, VIDEO_DELETED } from '#lib/videos/editor.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/live.ts', () => ({ watchCollection: vi.fn(async () => async () => {}) }));
const pb = vi.hoisted(() => ({
	createPerson: vi.fn(),
	updatePerson: vi.fn(),
	listVideos: vi.fn(),
	createVideo: vi.fn(),
	updateVideo: vi.fn()
}));
vi.mock('#lib/pb/people.ts', () => ({
	createPerson: pb.createPerson,
	updatePerson: pb.updatePerson,
	personAvatarUrl: () => ''
}));
vi.mock('#lib/pb/videos.ts', () => ({
	listVideos: pb.listVideos,
	createVideo: pb.createVideo,
	updateVideo: pb.updateVideo
}));
// (jsdom has no scrollIntoView: what just opened is "brought into view")
Element.prototype.scrollIntoView ??= vi.fn();

const PersonFormDialog = (await import('./PersonFormDialog.svelte')).default;

const video = (id: string, name: string, youtube_id: string, start = 0, end = 0) =>
	({
		id,
		collectionId: 'pbc_v',
		collectionName: 'videos',
		name,
		youtube_id,
		start,
		end
	}) as VideoRecord;
const blueys = video('vid000000000001', "Bluey's video", '8nv1m-aTCZI', 0, 24);
const moana = video('vid000000000002', "Ms. Moana's video", 'batjBLqr8ck');
const made = video('vid000000000009', "Bluey's video 2", 'LLYKlQ2nwqQ');
const bluey = {
	id: 'ppl000000000001',
	collectionId: 'pbc_p',
	collectionName: 'people',
	name: 'Bluey',
	role: 'student',
	title: '',
	pronoun: 'she',
	video: blueys.id,
	avatar: '',
	is_guest: false,
	active: true,
	birthday: ''
} as Person;

const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

async function setup(person: Person | null) {
	const saved: [Person, string][] = [];
	const closed: number[] = [];
	render(PersonFormDialog, {
		open: true,
		session: 1,
		person,
		onSaved: (record: Person, outcome: string) => saved.push([record, outcome]),
		onClose: () => closed.push(1)
	});
	await settle();
	const form = () => document.querySelector<HTMLFormElement>('[data-person-form]')!;
	const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
		form().querySelector<T>(selector);
	const click = async (selector: string) => {
		const element = q(selector);
		if (!element) throw new Error(`no ${selector}`);
		await fireEvent.click(element);
		await settle();
	};
	const input = async (selector: string, value: string) => {
		await fireEvent.input(q(selector)!, { target: { value } });
		await settle();
	};
	const submit = async () => {
		await fireEvent.submit(form());
		await settle();
	};
	const text = () => form().textContent!.replace(/\s+/g, ' ');
	return { saved, closed, q, click, input, submit, text };
}

beforeEach(() => {
	document.body.innerHTML = '';
	for (const fn of [pb.createPerson, pb.updatePerson, pb.createVideo]) fn.mockReset();
	pb.listVideos.mockResolvedValue([blueys, moana]);
	pb.createVideo.mockResolvedValue(made);
	pb.createPerson.mockImplementation(async (fields: object) => ({
		...bluey,
		...fields,
		id: 'ppl000000000009'
	}));
	pb.updatePerson.mockImplementation(async (id: string, fields: object) => ({
		...bluey,
		...fields,
		id
	}));
});

describe('PersonForm: Save with a "New video" pasted and not saved', () => {
	it('Save changes saves the new video first and gives it to the person', async () => {
		const { click, input, submit, saved } = await setup(bluey);
		await click('[data-video-change]');
		await click('[data-video-new]');
		await input(
			'[data-video-form] [data-field="video"]',
			'https://www.youtube.com/watch?v=LLYKlQ2nwqQ'
		);
		await submit();
		expect(pb.createVideo).toHaveBeenCalledTimes(1);
		expect(pb.createVideo).toHaveBeenCalledWith({
			name: "Bluey's video 2",
			youtube_id: 'LLYKlQ2nwqQ',
			start: 0,
			end: 0
		});
		expect(pb.updatePerson).toHaveBeenCalledWith(bluey.id, { video: made.id }, undefined);
		expect(saved).toEqual([[expect.objectContaining({ video: made.id }), 'saved']]);
	});

	it('Add person does the same for someone new', async () => {
		pb.createVideo.mockResolvedValue(video('vid000000000010', "Zed's video", 'TfCDr6MuR7o'));
		const { click, input, submit, saved } = await setup(null);
		await input('[data-initial-focus]', 'Zed');
		await click('[data-video-choose]');
		await click('[data-video-new]');
		await input('[data-video-form] [data-field="video"]', 'https://youtu.be/TfCDr6MuR7o');
		await submit();
		expect(pb.createVideo).toHaveBeenCalledWith(
			expect.objectContaining({ name: "Zed's video", youtube_id: 'TfCDr6MuR7o' })
		);
		expect(pb.createPerson).toHaveBeenCalledWith(
			expect.objectContaining({ name: 'Zed', video: 'vid000000000010' }),
			undefined
		);
		expect(saved[0][1]).toBe('created');
	});

	it("a new video that can't be saved stops the save and says so (nothing is lost)", async () => {
		const { click, input, submit, saved, closed, q } = await setup(bluey);
		await click('[data-video-change]');
		await click('[data-video-new]');
		await input('[data-video-form] [data-field="video"]', 'LLYKlQ2nwqQ');
		await input('[data-video-form] [data-field="name"]', "bluey's VIDEO");
		await submit();
		expect(pb.createVideo).not.toHaveBeenCalled();
		expect(pb.updatePerson).not.toHaveBeenCalled();
		expect(saved).toEqual([]);
		expect(closed).toEqual([]);
		expect(q('footer [role="alert"]')?.textContent?.trim()).toBe(NEW_VIDEO_NOT_SAVED);
		const name = q('[data-video-form] [data-field="name"]');
		expect(q('[data-video-form]')?.textContent).toContain(
			"There is already a video called “Bluey's video”."
		);
		expect(document.activeElement).toBe(name);
		expect(q<HTMLInputElement>('[data-video-form] [data-field="video"]')?.value).toBe(
			'LLYKlQ2nwqQ'
		);
	});

	it('an open lookup or an untouched New video changes nothing', async () => {
		const { click, submit, saved } = await setup(bluey);
		await click('[data-video-change]');
		await click('[data-video-new]');
		await submit();
		expect(pb.createVideo).not.toHaveBeenCalled();
		expect(saved).toEqual([[bluey, 'unchanged']]);
	});
});

describe('PersonForm: a video deleted after it was picked', () => {
	it("PocketBase's refusal says so in plain words, once, and the focus goes to Change", async () => {
		pb.updatePerson.mockRejectedValue({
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
		const { click, submit, text, q } = await setup(bluey);
		await click('[data-video-change]');
		await click(`[data-video-option="${moana.id}"]`);
		await submit();
		expect(text()).toContain("Couldn't save Bluey. Please fix the highlighted fields.");
		expect(text()).toContain(VIDEO_DELETED);
		expect(text()).not.toContain('Failed to find all relation records');
		expect(document.activeElement).toBe(q('[data-video-change]'));
	});
});
