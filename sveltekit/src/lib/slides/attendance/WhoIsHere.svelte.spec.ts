// The attendance page's welcome video (jsdom): a person's video comes from the Videos list (the
// presenter's live map), follows a change to it, and goes when it is deleted; a server without the
// videos migration still plays the old fields. The rest of the page is checked in the browsers.
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { Person, PersonDaily, VideoRecord } from '#lib/pb/types.ts';

vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL: 'http://pocketbase.invalid' }));

const WhoIsHere = (await import('./WhoIsHere.svelte')).default;

const person = (id: string, name: string, extra: Record<string, unknown> = {}) =>
	({
		id,
		collectionId: 'pbc_1795321340',
		collectionName: 'people',
		name,
		role: 'student',
		title: '',
		pronoun: 'she',
		avatar: `${id}_pic.png`,
		is_guest: false,
		active: true,
		video: '',
		...extra
	}) as Person;
const video = (id: string, youtube_id: string, start: number, end: number) =>
	({
		id,
		collectionId: 'pbc_1795344912',
		collectionName: 'videos',
		name: `${id} video`,
		youtube_id,
		start,
		end
	}) as VideoRecord;

const bluey = person('bluey0000000001', 'Bluey', { video: 'vid000000000001' });
const dora = person('dora00000000001', 'Dora');
const clip = video('vid000000000001', '8nv1m-aTCZI', 0, 24);

function setup(people: Person[], videos: Map<string, VideoRecord>, current: Person) {
	return render(WhoIsHere, {
		props: {
			people,
			dailyMap: new Map<string, PersonDaily>(),
			videos,
			updateAttendance: async () => {},
			currentPerson: current,
			updateClassDailySlide: async () => {}
		}
	});
}

const player = () => document.querySelector<HTMLIFrameElement>('iframe');
const youtubeLink = () => document.querySelector<HTMLAnchorElement>('a[href*="youtube.com/watch"]');

describe('WhoIsHere: the welcome video', () => {
	it("plays the person's video from the Videos list, with its times", () => {
		setup([bluey, dora], new Map([[clip.id, clip]]), bluey);
		expect(player()?.src).toBe(
			'https://www.youtube.com/embed/8nv1m-aTCZI?rel=0&enablejsapi=1&autoplay=0&end=24'
		);
		expect(youtubeLink()?.href).toBe('https://www.youtube.com/watch?v=8nv1m-aTCZI');
	});

	it('shows their picture without a video, or for a video just deleted', async () => {
		setup([bluey, dora], new Map([[clip.id, clip]]), dora);
		expect(player()).toBeNull();
		expect(youtubeLink()).toBeNull();
		expect(document.querySelector('img[src*="dora00000000001_pic.png"]')).not.toBeNull();
		document.body.innerHTML = '';

		setup([bluey], new Map(), bluey);
		expect(player()).toBeNull();
		expect(document.querySelector('img[src*="bluey0000000001_pic.png"]')).not.toBeNull();
	});

	it('follows the Videos list live: new times, then the video deleted', async () => {
		const screen = setup([bluey], new Map([[clip.id, clip]]), bluey);
		await screen.rerender({
			videos: new Map([[clip.id, { ...clip, start: 5, end: 20 }]])
		});
		await tick();
		expect(player()?.src).toContain('start=5');
		expect(player()?.src).toContain('end=20');
		await screen.rerender({ videos: new Map() });
		await tick();
		expect(player()).toBeNull();
	});

	it("shows the picture for a video that isn't a YouTube video (moved as it was)", () => {
		const odd = video('vid000000000001', 'xyz987', 0, 40);
		setup([bluey], new Map([[odd.id, odd]]), bluey);
		expect(player()).toBeNull();
	});

	it('plays the old fields on a server without the videos migration', () => {
		const old = person('arthur000000001', 'Arthur', {
			video_id: 'dQw4w9WgXcQ',
			video_start: 0,
			video_end: 10
		});
		delete (old as Partial<Person>).video;
		setup([old], new Map(), old);
		expect(player()?.src).toBe(
			'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&enablejsapi=1&autoplay=0&end=10'
		);
	});
});
