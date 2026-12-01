// The VideoPicker in a page (jsdom): the chosen video (thumbnail, name, times; a plain icon until
// a thumbnail loads, and when it can't), Change (the lookup: search, the list, a tap picks),
// Remove, a video that was deleted, "New video" inside the form (the suggested name, saved and
// picked; Enter never sends the form it sits in), and Escape. PocketBase is mocked; the real
// saves, sizes and taps are checked in the browsers.
import { fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VideoRecord } from '#lib/pb/types.ts';
import { VIDEO_DELETED } from './editor.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));
vi.mock('#lib/pb/live.ts', () => ({ watchCollection: vi.fn(async () => async () => {}) }));
const pb = vi.hoisted(() => ({
	listVideos: vi.fn(),
	createVideo: vi.fn(),
	updateVideo: vi.fn()
}));
vi.mock('#lib/pb/videos.ts', () => pb);

// (jsdom lays nothing out, and has no scrollIntoView: what just opened is "brought into view")
Element.prototype.scrollIntoView ??= vi.fn();

const VideoPicker = (await import('./VideoPicker.svelte')).default;

const video = (id: string, name: string, youtube_id = 'dQw4w9WgXcQ', start = 0, end = 0) =>
	({
		id,
		collectionId: 'pbc_v',
		collectionName: 'videos',
		name,
		youtube_id,
		start,
		end
	}) as VideoRecord;

const bluey = video('vid000000000001', "Bluey's video", '8nv1m-aTCZI', 0, 24);
const song = video('vid000000000002', 'Welcome song', 'batjBLqr8ck', 201, 223);
const odd = video('vid000000000003', "Arthur's video", 'xyz987', 0, 10);

/** Lets the list load (and the picker's tick-based focus run). */
const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
	await new Promise((resolve) => setTimeout(resolve, 0));
	await tick();
};

function setup(
	value: string,
	options: { suggest?: string; removeLabel?: string; error?: string } = {}
) {
	const changes: string[] = [];
	const view = render(VideoPicker, {
		value,
		onChange: (id: string) => {
			changes.push(id);
			view.rerender({ value: id });
		},
		label: 'Welcome video',
		noneText: 'No welcome video: their picture shows instead.',
		removeLabel: options.removeLabel,
		suggestName: () => options.suggest ?? "Bluey's video",
		error: options.error
	});
	const q = <T extends Element = HTMLElement>(selector: string) =>
		document.querySelector<T & HTMLElement>(selector);
	const click = async (selector: string) => {
		const element = q(selector);
		if (!element) throw new Error(`no ${selector}`);
		await fireEvent.click(element);
		await settle();
	};
	/** The picker's exports, as the form it sits in calls them. */
	const picker = () =>
		view.component as unknown as {
			canClose: () => boolean;
			hasUnsavedNew: () => boolean;
			saveNew: () => Promise<boolean>;
			close: () => void;
			showProblem: () => Promise<void>;
		};
	return { view, changes, q, click, picker };
}

beforeEach(() => {
	document.body.innerHTML = '';
	pb.listVideos.mockResolvedValue([song, odd, bluey]);
	pb.createVideo.mockReset();
});

describe('VideoPicker: the chosen video', () => {
	it('shows its name and times, with Preview, Change and Remove', async () => {
		const { q } = setup(bluey.id);
		await settle();
		expect(q('[data-video-name]')?.textContent).toBe("Bluey's video");
		expect(q('[data-video-times]')?.textContent).toBe('0:00 to 0:24 (0:24)');
		expect(q('[data-video-change]')).not.toBeNull();
		expect(q('[data-video-remove]')?.textContent?.trim()).toBe('Remove');
		expect(q('[data-video-preview-toggle]')).not.toBeNull();
		expect(q('[data-video-odd]')).toBeNull();
	});

	it('shows a plain video icon until the thumbnail loads, and when it fails', async () => {
		const { q } = setup(bluey.id);
		await settle();
		const thumb = q('[data-video-chosen] [data-video-thumb]')!;
		const img = thumb.querySelector('img')!;
		expect(img.getAttribute('src')).toBe('https://i.ytimg.com/vi/8nv1m-aTCZI/mqdefault.jpg');
		expect(thumb.dataset.videoThumb).toBe('icon');
		expect(img.classList.contains('invisible')).toBe(true);
		await fireEvent.load(img);
		expect(thumb.dataset.videoThumb).toBe('picture');
		await fireEvent.error(img);
		expect(thumb.dataset.videoThumb).toBe('icon');
		expect(thumb.querySelector('img')).toBeNull();
	});

	it('marks a video that is not a YouTube video, with no preview', async () => {
		const { q } = setup(odd.id);
		await settle();
		expect(q('[data-video-odd]')?.textContent).toBe('Not a YouTube video');
		expect(q('[data-video-preview-toggle]')).toBeNull();
		expect(q('[data-video-chosen] [data-video-thumb]')?.dataset.videoThumb).toBe('none');
	});

	it('says when its video was deleted', async () => {
		const { q } = setup('gone00000000001');
		await settle();
		expect(q('[data-video-missing]')?.textContent).toContain('This video was deleted');
		expect(q('[data-video-change]')).not.toBeNull();
	});

	it('shows no video, with "Choose a video"', async () => {
		const { q } = setup('');
		await settle();
		expect(q('[data-video-none]')?.textContent).toBe(
			'No welcome video: their picture shows instead.'
		);
		expect(q('[data-video-choose]')).not.toBeNull();
		expect(q('[data-video-remove]')).toBeNull();
	});

	it('Preview opens the player at the clip, without autoplay', async () => {
		const { q, click } = setup(song.id);
		await settle();
		await click('[data-video-preview-toggle]');
		expect(q<HTMLIFrameElement>('[data-video-preview]')?.src).toBe(
			'https://www.youtube.com/embed/batjBLqr8ck?rel=0&enablejsapi=1&autoplay=0&start=201&end=223'
		);
	});

	it('Remove takes it off (with the button words given)', async () => {
		const { q, click, changes } = setup(song.id, { removeLabel: 'Use the original song' });
		await settle();
		expect(q('[data-video-remove]')?.textContent?.trim()).toBe('Use the original song');
		await click('[data-video-remove]');
		expect(changes).toEqual(['']);
		expect(q('[data-video-choose]')).not.toBeNull();
	});
});

describe('VideoPicker: the lookup', () => {
	it('lists every video by name, searches, and a tap picks one', async () => {
		const { q, click, changes } = setup(bluey.id);
		await settle();
		await click('[data-video-change]');
		const names = () =>
			[...document.querySelectorAll('[data-video-option-name]')].map((e) => e.textContent);
		expect(names()).toEqual(["Arthur's video", "Bluey's video", 'Welcome song']);
		expect(q(`[data-video-option="${bluey.id}"]`)?.getAttribute('aria-current')).toBe('true');
		expect(document.activeElement).toBe(q('[data-video-search]'));

		await fireEvent.input(q('[data-video-search]')!, { target: { value: 'SONG' } });
		await settle();
		expect(names()).toEqual(['Welcome song']);
		await click(`[data-video-option="${song.id}"]`);
		expect(changes).toEqual([song.id]);
		expect(q('[data-video-lookup]')).toBeNull();
		expect(q('[data-video-name]')?.textContent).toBe('Welcome song');
	});

	it('Enter in the search picks the only video found, and never sends a form', async () => {
		const { q, click, changes } = setup('');
		await settle();
		await click('[data-video-choose]');
		await fireEvent.input(q('[data-video-search]')!, { target: { value: 'arth' } });
		await settle();
		const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
		q('[data-video-search]')!.dispatchEvent(enter);
		await settle();
		expect(enter.defaultPrevented).toBe(true);
		expect(changes).toEqual([odd.id]);
	});

	it('says when nothing has the name searched for', async () => {
		const { q, click } = setup('');
		await settle();
		await click('[data-video-choose]');
		await fireEvent.input(q('[data-video-search]')!, { target: { value: 'snow day' } });
		await settle();
		expect(q('[data-video-empty]')?.textContent).toContain("No video's name has “snow day” in it");
	});

	it('Escape closes it (outside a dialog), and canClose() closes it first in one', async () => {
		const { q, click, view } = setup('');
		await settle();
		await click('[data-video-choose]');
		await fireEvent.keyDown(q('[data-video-search]')!, { key: 'Escape' });
		await settle();
		expect(q('[data-video-lookup]')).toBeNull();

		await click('[data-video-choose]');
		const picker = view.component as unknown as { canClose: () => boolean };
		expect(picker.canClose()).toBe(false);
		await settle();
		expect(q('[data-video-lookup]')).toBeNull();
		expect(picker.canClose()).toBe(true);
	});
});

describe('VideoPicker: New video', () => {
	it('starts with the suggested name (numbered when taken), saves, and picks it', async () => {
		const made = video('vid000000000009', "Bluey's video 2", 'dQw4w9WgXcQ', 90, 0);
		pb.createVideo.mockResolvedValue(made);
		const { q, click, changes } = setup('');
		await settle();
		await click('[data-video-choose]');
		await click('[data-video-new]');
		const form = q('[data-video-form="inline"]')!;
		expect(form).not.toBeNull();
		expect(form.closest('form')).toBeNull();
		const name = form.querySelector<HTMLInputElement>('[data-field="name"]')!;
		expect(name.value).toBe("Bluey's video 2");
		const link = form.querySelector<HTMLInputElement>('[data-field="video"]')!;
		expect(document.activeElement).toBe(link);

		await fireEvent.input(link, { target: { value: 'https://youtu.be/dQw4w9WgXcQ?t=90' } });
		await settle();
		expect(form.querySelector<HTMLInputElement>('[data-field="start"]')!.value).toBe('1:30');
		// Enter saves the video, never the form the picker sits in
		const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
		link.dispatchEvent(enter);
		await settle();
		expect(enter.defaultPrevented).toBe(true);
		expect(pb.createVideo).toHaveBeenCalledWith({
			name: "Bluey's video 2",
			youtube_id: 'dQw4w9WgXcQ',
			start: 90,
			end: 0
		});
		expect(changes).toEqual([made.id]);
		expect(q('[data-video-form]')).toBeNull();
		expect(q('[data-video-name]')?.textContent).toBe("Bluey's video 2");
	});

	it('takes the name searched for when no video has it', async () => {
		const { q, click } = setup('');
		await settle();
		await click('[data-video-choose]');
		await fireEvent.input(q('[data-video-search]')!, { target: { value: 'Snow dance' } });
		await settle();
		await click('[data-video-new]');
		expect(q<HTMLInputElement>('[data-video-form] [data-field="name"]')!.value).toBe('Snow dance');
	});

	it('checks the link and the name before saving', async () => {
		const { q, click } = setup('', { suggest: 'Welcome song' });
		await settle();
		await click('[data-video-choose]');
		await click('[data-video-new]');
		const form = q('[data-video-form]')!;
		await click('[data-video-save]');
		expect(pb.createVideo).not.toHaveBeenCalled();
		expect(form.textContent).toContain('Please paste a YouTube link or video ID.');
		await fireEvent.input(form.querySelector('[data-field="video"]')!, {
			target: { value: 'not a link' }
		});
		await fireEvent.input(form.querySelector('[data-field="name"]')!, {
			target: { value: ' welcome SONG ' }
		});
		await click('[data-video-save]');
		expect(form.textContent).toContain("That doesn't look like a YouTube link or video ID.");
		expect(form.textContent).toContain('There is already a video called “Welcome song”.');
		expect(pb.createVideo).not.toHaveBeenCalled();
	});

	it('Cancel goes back to the lookup; Escape asks before throwing a typed video away', async () => {
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
		const { q, click, view } = setup('');
		await settle();
		await click('[data-video-choose]');
		await click('[data-video-new]');
		await click('[data-video-cancel]');
		expect(q('[data-video-lookup]')).not.toBeNull();
		expect(confirm).not.toHaveBeenCalled();

		await click('[data-video-new]');
		await fireEvent.input(q('[data-video-form] [data-field="video"]')!, {
			target: { value: 'dQw4w9WgXcQ' }
		});
		const picker = view.component as unknown as { canClose: () => boolean };
		expect(picker.canClose()).toBe(false);
		expect(confirm).toHaveBeenCalledWith('Discard this new video?');
		expect(q('[data-video-form]')).not.toBeNull();
		confirm.mockReturnValue(true);
		expect(picker.canClose()).toBe(false);
		await settle();
		expect(q('[data-video-form]')).toBeNull();
		confirm.mockRestore();
	});
});

describe("VideoPicker: the form's own Save with a New video typed", () => {
	const typeLink = async (value: string) => {
		await fireEvent.input(document.querySelector('[data-video-form] [data-field="video"]')!, {
			target: { value }
		});
		await settle();
	};

	it('has nothing unsaved until something is typed in New video', async () => {
		const { click, picker } = setup('');
		await settle();
		expect(picker().hasUnsavedNew()).toBe(false);
		await click('[data-video-choose]');
		expect(picker().hasUnsavedNew()).toBe(false);
		await click('[data-video-new]');
		// the suggested name alone isn't something typed
		expect(picker().hasUnsavedNew()).toBe(false);
		expect(await picker().saveNew()).toBe(true);
		expect(pb.createVideo).not.toHaveBeenCalled();
		await typeLink('https://youtu.be/dQw4w9WgXcQ');
		expect(picker().hasUnsavedNew()).toBe(true);
	});

	it('saveNew() saves the typed video and picks it, as "Save and use it" does', async () => {
		const made = video('vid000000000009', "Bluey's video 2", 'LLYKlQ2nwqQ');
		pb.createVideo.mockResolvedValue(made);
		const { click, picker, changes, q } = setup(bluey.id);
		await settle();
		await click('[data-video-change]');
		await click('[data-video-new]');
		await typeLink('https://www.youtube.com/watch?v=LLYKlQ2nwqQ');
		expect(await picker().saveNew()).toBe(true);
		await settle();
		expect(pb.createVideo).toHaveBeenCalledTimes(1);
		expect(pb.createVideo).toHaveBeenCalledWith({
			name: "Bluey's video 2",
			youtube_id: 'LLYKlQ2nwqQ',
			start: 0,
			end: 0
		});
		expect(changes).toEqual([made.id]);
		expect(q('[data-video-form]')).toBeNull();
		expect(picker().hasUnsavedNew()).toBe(false);
	});

	it('saveNew() while its own Save is on its way waits for it (one video, not two)', async () => {
		const made = video('vid000000000009', "Bluey's video 2", 'LLYKlQ2nwqQ');
		let resolve: (video: VideoRecord) => void = () => {};
		pb.createVideo.mockReturnValue(new Promise<VideoRecord>((done) => (resolve = done)));
		const { click, picker, changes } = setup('');
		await settle();
		await click('[data-video-choose]');
		await click('[data-video-new]');
		await typeLink('LLYKlQ2nwqQ');
		await click('[data-video-save]');
		const second = picker().saveNew();
		resolve(made);
		expect(await second).toBe(true);
		await settle();
		expect(pb.createVideo).toHaveBeenCalledTimes(1);
		expect(changes).toEqual([made.id]);
	});

	it("saveNew() says false and leaves it open, the focus on what to fix, when it can't be saved", async () => {
		const { click, picker, q, changes } = setup('');
		await settle();
		await click('[data-video-choose]');
		await click('[data-video-new]');
		await typeLink('not a link');
		expect(await picker().saveNew()).toBe(false);
		await settle();
		expect(pb.createVideo).not.toHaveBeenCalled();
		expect(changes).toEqual([]);
		const form = q('[data-video-form]')!;
		expect(form.textContent).toContain("That doesn't look like a YouTube link or video ID.");
		expect(document.activeElement).toBe(form.querySelector('[data-field="video"]'));
		expect(picker().hasUnsavedNew()).toBe(true);
	});

	it('saveNew() puts the focus on its Save when PocketBase refused it (its message is by it)', async () => {
		pb.createVideo.mockRejectedValue(new Error('Network down'));
		const { click, picker, q } = setup('');
		await settle();
		await click('[data-video-choose]');
		await click('[data-video-new]');
		await typeLink('LLYKlQ2nwqQ');
		expect(await picker().saveNew()).toBe(false);
		await settle();
		const form = q('[data-video-form]')!;
		expect(form.querySelector('[role="alert"]')?.textContent).toContain("Couldn't add");
		expect(document.activeElement).toBe(form.querySelector('[data-video-save]'));
	});

	it('close() closes New video without asking (the form asked already)', async () => {
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
		const { click, picker, q } = setup('');
		await settle();
		await click('[data-video-choose]');
		await click('[data-video-new]');
		await typeLink('LLYKlQ2nwqQ');
		picker().close();
		await settle();
		expect(q('[data-video-form]')).toBeNull();
		expect(q('[data-video-lookup]')).toBeNull();
		expect(confirm).not.toHaveBeenCalled();
		expect(picker().hasUnsavedNew()).toBe(false);
		confirm.mockRestore();
	});
});

describe("VideoPicker: the form's errors", () => {
	it('a save refused because the video was deleted says so once', async () => {
		const { q } = setup('gone00000000001', { error: VIDEO_DELETED });
		await settle();
		expect(document.querySelectorAll('[data-video-missing]')).toHaveLength(1);
		expect(q('[data-video-missing]')?.textContent?.trim()).toBe(VIDEO_DELETED);
		expect(q('[data-error]')).toBeNull();
		const described = q('[data-video-change]')!.getAttribute('aria-describedby')!;
		expect(document.getElementById(described)).toBe(q('[data-video-missing]'));
	});

	it("shows that error when the list doesn't know the video is gone, and any other error", async () => {
		const { q, view } = setup(bluey.id, { error: VIDEO_DELETED });
		await settle();
		expect(q('[data-error]')?.textContent?.trim()).toBe(VIDEO_DELETED);
		view.rerender({ error: 'Something else.' });
		await settle();
		expect(q('[data-error]')?.textContent?.trim()).toBe('Something else.');
		const described = q('[data-video-change]')!.getAttribute('aria-describedby')!;
		expect(document.getElementById(described)).toBe(q('[data-error]'));
	});

	it('showProblem() focuses where to fix it: New video, the lookup, or Choose', async () => {
		const { click, picker, q, view } = setup('', { error: 'Choose a video.' });
		await settle();
		const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
		await picker().showProblem();
		expect(document.activeElement).toBe(q('[data-video-choose]'));
		expect(scrolled.mock.contexts).toContain(q('[data-error]'));

		await click('[data-video-choose]');
		q<HTMLElement>('[data-video-close]')!.focus();
		await picker().showProblem();
		expect(document.activeElement).toBe(q('[data-video-search]'));

		await click('[data-video-new]');
		q<HTMLElement>('[data-video-cancel]')!.focus();
		await picker().showProblem();
		expect(document.activeElement).toBe(q('[data-video-form] [data-field="video"]'));
		scrolled.mockRestore();
		view.unmount();
	});
});
