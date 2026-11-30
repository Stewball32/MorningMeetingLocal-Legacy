// The Videos page's Add / Edit dialog (jsdom): a new video saved with what was typed, an edit that
// sends only what changed (nothing at all when nothing did), an odd id the migration moved kept
// through a rename, a name another window took meanwhile, and the preview following the link
// and times once typing stops. PocketBase is mocked; the browsers check the rest.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VideoRecord } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
const pb = vi.hoisted(() => ({ createVideo: vi.fn(), updateVideo: vi.fn() }));
vi.mock('#lib/pb/videos.ts', () => pb);

const VideoFormDialog = (await import('./VideoFormDialog.svelte')).default;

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
const song = video('vid000000000002', 'Welcome song', 'batjBLqr8ck', 201, 223);
const odd = video('vid000000000003', "Arthur's video", 'xyz987', 0, 10);

const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

async function setup(editing: VideoRecord | null) {
	const saved: [VideoRecord, string][] = [];
	render(VideoFormDialog, {
		open: true,
		session: 1,
		video: editing,
		videos: [song, odd],
		onSaved: (record: VideoRecord, outcome: string) => saved.push([record, outcome]),
		onClose: () => {}
	});
	await settle();
	const form = () => document.querySelector<HTMLFormElement>('[data-video-form="dialog"]')!;
	const field = (name: string) => form().querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;
	const type = async (name: string, value: string) => {
		await fireEvent.input(field(name), { target: { value } });
		await settle();
	};
	const submit = async () => {
		await fireEvent.submit(form());
		await settle();
	};
	return { saved, form, field, type, submit };
}

beforeEach(() => {
	document.body.innerHTML = '';
	pb.createVideo.mockReset();
	pb.updateVideo.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('VideoForm (the Videos page dialog)', () => {
	it('adds a video with the typed link, name and times', async () => {
		const made = video('vid000000000010', 'Clean-up song (chorus)', 'dQw4w9WgXcQ', 75, 102);
		pb.createVideo.mockResolvedValue(made);
		const { form, type, submit, saved } = await setup(null);
		expect(form().querySelector('h2, [id$="title"]')?.textContent ?? form().textContent).toContain(
			'New video'
		);
		await type('video', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
		await type('name', '  Clean-up song (chorus) ');
		await type('start', '1:15');
		await type('end', '102');
		await submit();
		expect(pb.createVideo).toHaveBeenCalledWith({
			name: 'Clean-up song (chorus)',
			youtube_id: 'dQw4w9WgXcQ',
			start: 75,
			end: 102
		});
		expect(saved).toEqual([[made, 'created']]);
	});

	it('refuses an end before the start, and times over 24 hours', async () => {
		const { form, type, submit } = await setup(null);
		await type('video', 'dQw4w9WgXcQ');
		await type('name', 'Snow');
		await type('start', '0:30');
		await type('end', '0:20');
		await submit();
		expect(form().textContent).toContain('The end must be after the start (0:30).');
		await type('end', '25:00:00');
		await submit();
		expect(form().textContent).toContain('Times can be up to 24 hours');
		expect(pb.createVideo).not.toHaveBeenCalled();
	});

	it('an edit with no change sends nothing', async () => {
		const { submit, saved } = await setup(song);
		await submit();
		expect(pb.updateVideo).not.toHaveBeenCalled();
		expect(saved).toEqual([[song, 'unchanged']]);
	});

	it('an edit sends only what changed', async () => {
		pb.updateVideo.mockResolvedValue({ ...song, end: 230 });
		const { field, type, submit } = await setup(song);
		expect(field('video').value).toBe('batjBLqr8ck');
		expect(field('start').value).toBe('3:21');
		expect(field('end').value).toBe('3:43');
		await type('end', '3:50');
		await submit();
		expect(pb.updateVideo).toHaveBeenCalledWith(song.id, { end: 230 });
	});

	it('keeps an odd id the migration moved through a rename', async () => {
		pb.updateVideo.mockResolvedValue({ ...odd, name: 'Arthur song' });
		const { form, type, submit } = await setup(odd);
		expect(form().textContent?.replace(/\s+/g, ' ')).toContain(
			"The saved video xyz987 isn't a YouTube video, so the slides play nothing for it."
		);
		await type('name', 'Arthur song');
		await submit();
		expect(pb.updateVideo).toHaveBeenCalledWith(odd.id, { name: 'Arthur song' });
	});

	it('says so when another window took the name meanwhile', async () => {
		pb.createVideo.mockRejectedValue({
			status: 400,
			response: {
				message: 'Failed to create record.',
				data: { name: { code: 'validation_not_unique', message: 'Value must be unique.' } }
			}
		});
		const { form, field, type, submit } = await setup(null);
		await type('video', 'dQw4w9WgXcQ');
		await type('name', 'Snow day');
		await submit();
		expect(form().textContent).toContain('There is already a video called “Snow day”.');
		expect(form().textContent).toContain(
			"Couldn't add Snow day. Please fix the highlighted boxes."
		);
		expect(field('name').getAttribute('aria-invalid')).toBe('true');
	});

	it('the preview follows the link and times once typing stops', async () => {
		const { form, field } = await setup(null);
		expect(form().querySelector('[data-preview-empty]')).not.toBeNull();
		vi.useFakeTimers();
		await fireEvent.input(field('video'), {
			target: { value: 'https://youtu.be/dQw4w9WgXcQ?t=42' }
		});
		await tick();
		expect(form().querySelector('[data-plays]')?.textContent).toBe(
			'Plays from 0:42 to the end of the video.'
		);
		expect(form().querySelector('[data-preview]')).toBeNull();
		await vi.advanceTimersByTimeAsync(800);
		await tick();
		expect(form().querySelector<HTMLIFrameElement>('[data-preview]')?.src).toBe(
			'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&enablejsapi=1&autoplay=0&start=42'
		);
	});
});
