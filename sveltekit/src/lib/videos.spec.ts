import { describe, expect, it } from 'vitest';
import type { Person, VideoRecord } from '#lib/pb/types.ts';
import {
	applyVideoEvent,
	clipFromForm,
	clipLength,
	clipName,
	clipOf,
	clipTimes,
	emptyVideoForm,
	hasVideo,
	isYouTubeVideo,
	MAX_VIDEO_NAME,
	nameKey,
	numberedName,
	personClip,
	questionVideoName,
	searchVideos,
	thumbnailUrl,
	uniqueName,
	usageCount,
	usageParts,
	usageText,
	validateVideoForm,
	VIDEO_FIELD_OF,
	videoFieldsFromForm,
	videoFormFrom,
	videoNamed,
	videoUses,
	youtubeIdOf,
	type VideoUsage
} from './videos.ts';

const ID = 'dQw4w9WgXcQ';

const video = (fields: Partial<VideoRecord> = {}): VideoRecord =>
	({
		id: 'vid000000000001',
		collectionId: 'pbc_1795344912',
		collectionName: 'videos',
		name: "Bluey's video",
		youtube_id: ID,
		start: 0,
		end: 24,
		...fields
	}) as VideoRecord;

const person = (fields: Partial<Person> & Record<string, unknown> = {}): Person =>
	({
		id: 'per000000000001',
		collectionId: 'pbc_1795321340',
		collectionName: 'people',
		name: 'Bluey',
		role: 'student',
		title: '',
		is_guest: false,
		active: true,
		video: '',
		...fields
	}) as Person;

describe('what a video plays', () => {
	it('plays its YouTube id with its times', () => {
		expect(clipOf(video({ start: 14, end: 30 }))).toEqual({ id: ID, start: 14, end: 30 });
		expect(clipOf(video({ start: 0, end: 0 }))).toEqual({ id: ID });
		expect(clipOf(video({ start: 30, end: 0 }))).toEqual({ id: ID, start: 30 });
	});

	it('plays a whole YouTube link saved as the id (its own times are not used)', () => {
		expect(clipOf(video({ youtube_id: `https://youtu.be/${ID}?t=90`, start: 5, end: 0 }))).toEqual({
			id: ID,
			start: 5
		});
		expect(youtubeIdOf(video({ youtube_id: ` ${ID} ` }))).toBe(ID);
	});

	it('plays nothing for an odd id (moved by the migration) or no video', () => {
		for (const id of ['xyz987', 'qwerty', 'abcABC123', '', '   ', 'https://vimeo.com/1'])
			expect(clipOf(video({ youtube_id: id })), id).toBeNull();
		expect(clipOf(null)).toBeNull();
		expect(clipOf(undefined)).toBeNull();
		expect(isYouTubeVideo(video({ youtube_id: 'xyz987' }))).toBe(false);
		expect(isYouTubeVideo(video())).toBe(true);
	});

	it('leaves out times that are 0, odd, or more than a day, and an end not after the start', () => {
		const clip = (start: unknown, end: unknown) =>
			clipOf(video({ start: start as number, end: end as number }));
		expect(clip(50, 40)).toEqual({ id: ID, start: 50 });
		expect(clip(50, 50)).toEqual({ id: ID, start: 50 });
		expect(clip(-5, 1.5)).toEqual({ id: ID });
		expect(clip(null, '30')).toEqual({ id: ID });
		expect(clip(90_000, 0)).toEqual({ id: ID });
		expect(clip(0, 86_400)).toEqual({ id: ID, end: 86_400 });
	});

	it('says the times as the lists show them', () => {
		expect(clipTimes(video({ start: 14, end: 30 }))).toBe('0:14 to 0:30');
		expect(clipTimes(video({ start: 0, end: 24 }))).toBe('0:00 to 0:24');
		expect(clipTimes(video({ start: 80, end: 0 }))).toBe('from 1:20');
		expect(clipTimes(video({ start: 0, end: 0 }))).toBe('the whole video');
		expect(clipTimes(video({ start: 40, end: 30 }))).toBe('from 0:40');
		expect(clipLength(video({ start: 201, end: 223 }))).toBe('0:22');
		expect(clipLength(video({ start: 30, end: 0 }))).toBe('');
	});

	it("gives YouTube's thumbnail, or none for an odd id", () => {
		expect(thumbnailUrl(video())).toBe(`https://i.ytimg.com/vi/${ID}/mqdefault.jpg`);
		expect(thumbnailUrl(video({ youtube_id: 'xyz987' }))).toBe('');
		expect(thumbnailUrl(null)).toBe('');
	});
});

describe('personClip (the attendance pages)', () => {
	const videos = new Map([[video().id, video({ start: 3, end: 13 })]]);

	it("plays the person's video from the Videos list", () => {
		expect(personClip(person({ video: 'vid000000000001' }), videos)).toEqual({
			id: ID,
			start: 3,
			end: 13
		});
	});

	it('plays nothing without a video, for a video just deleted, or an odd one', () => {
		expect(personClip(person({ video: '' }), videos)).toBeNull();
		expect(personClip(person({ video: 'vidgone00000001' }), videos)).toBeNull();
		const odd = new Map([[video().id, video({ youtube_id: 'xyz987' })]]);
		expect(personClip(person({ video: 'vid000000000001' }), odd)).toBeNull();
		expect(personClip(undefined, videos)).toBeNull();
	});

	it('falls back to the expanded video when the map has none', () => {
		expect(
			personClip(person({ video: 'vid000000000009', expand: { video: video({ end: 9 }) } }), videos)
		).toEqual({ id: ID, end: 9 });
	});

	it('reads the old fields on a server without the videos migration (no `video` at all)', () => {
		const old = person({ video: undefined, video_id: ID, video_start: 4, video_end: 14 });
		delete (old as Partial<Person>).video;
		expect(personClip(old, new Map())).toEqual({ id: ID, start: 4, end: 14 });
		expect(hasVideo(old)).toBe(true);
		const none = person({ video_id: '' });
		delete (none as Partial<Person>).video;
		expect(personClip(none, new Map())).toBeNull();
		expect(hasVideo(none)).toBe(false);
	});

	it('says whether someone has a video set (the People list)', () => {
		expect(hasVideo(person({ video: 'vid000000000001' }))).toBe(true);
		expect(hasVideo(person({ video: '' }))).toBe(false);
	});
});

describe('names', () => {
	it('suggests "<name>\'s video", shortened to fit, as the migration names them', () => {
		expect(clipName('Bluey')).toBe("Bluey's video");
		expect(clipName(' Ms. Kay ')).toBe("Ms. Kay's video");
		expect(clipName('  ')).toBe('Video');
		const long = clipName('x'.repeat(150));
		expect(Array.from(long)).toHaveLength(MAX_VIDEO_NAME);
		expect(long.endsWith("'s video")).toBe(true);
		// counted as PocketBase counts them (code points)
		expect(Array.from(clipName('🚀'.repeat(120)))).toHaveLength(MAX_VIDEO_NAME);
	});

	it("suggests a question's text for its video, shortened to fit", () => {
		expect(questionVideoName(' Do you like snow? ')).toBe('Do you like snow?');
		expect(Array.from(questionVideoName('y'.repeat(200)))).toHaveLength(MAX_VIDEO_NAME);
		expect(questionVideoName('')).toBe('Video');
	});

	it('numbers a name: "Dog 2", shortened to leave room for the number', () => {
		expect(numberedName("Sam's video", 2)).toBe("Sam's video 2");
		expect(numberedName('  ', 3)).toBe('Video 3');
		const long = numberedName('z'.repeat(100), 12);
		expect(Array.from(long)).toHaveLength(MAX_VIDEO_NAME);
		expect(long.endsWith('z 12')).toBe(true);
	});

	it('takes the first free name, not counting case or spaces around it', () => {
		expect(uniqueName("Bluey's video", [])).toBe("Bluey's video");
		expect(uniqueName("Bluey's video", ["bluey's VIDEO "])).toBe("Bluey's video 2");
		expect(uniqueName("Bluey's video", ["Bluey's video", "Bluey's video 2"])).toBe(
			"Bluey's video 3"
		);
		expect(uniqueName('Welcome song', ["Bluey's video 2"])).toBe('Welcome song');
		expect(uniqueName(' Song ', ['song 2'])).toBe('Song');
	});

	it('finds a name taken by another video', () => {
		const videos = [video(), video({ id: 'vid000000000002', name: 'Welcome song' })];
		expect(videoNamed(videos, ' WELCOME SONG ')?.id).toBe('vid000000000002');
		expect(videoNamed(videos, 'Welcome song', 'vid000000000002')).toBeUndefined();
		expect(videoNamed(videos, 'Other')).toBeUndefined();
		expect(nameKey(' Ab C ')).toBe('ab c');
	});
});

describe('the list', () => {
	it('searches by name: a word that starts with the text first, any case or accent', () => {
		const videos = [
			video({ name: 'Clean-up song (chorus)' }),
			video({ name: 'Welcome song' }),
			video({ name: "Zoë's video" }),
			video({ name: 'Songbird' })
		];
		expect(searchVideos(videos, 'song').map((v) => v.name)).toEqual([
			'Clean-up song (chorus)',
			'Welcome song',
			'Songbird'
		]);
		expect(searchVideos(videos, 'zoe').map((v) => v.name)).toEqual(["Zoë's video"]);
		expect(searchVideos(videos, 'ird').map((v) => v.name)).toEqual(['Songbird']);
		expect(searchVideos(videos, '  ')).toHaveLength(4);
	});

	it('applies live events to a map without changing the old one', () => {
		const one = video();
		const map = new Map([[one.id, one]]);
		const added = applyVideoEvent(map, 'create', video({ id: 'vid000000000002' }));
		expect([...added.keys()]).toEqual(['vid000000000001', 'vid000000000002']);
		expect(map.size).toBe(1);
		const changed = applyVideoEvent(added, 'update', video({ end: 99 }));
		expect(changed.get('vid000000000001')?.end).toBe(99);
		const gone = applyVideoEvent(changed, 'delete', one);
		expect(gone.has('vid000000000001')).toBe(false);
		expect(applyVideoEvent(map, 'other', one)).toEqual(map);
	});
});

describe('usage', () => {
	const usage = (fields: Partial<VideoUsage>): VideoUsage => ({
		people: [],
		welcome: false,
		questions: [],
		...fields
	});

	it('says what uses a video', () => {
		expect(
			usageText(
				usage({
					people: [
						{ id: 'a', name: 'Bluey', title: '' },
						{ id: 'b', name: 'Kay', title: 'Ms.' }
					],
					welcome: true,
					questions: [
						{ id: 'q1', text: 'Snow?' },
						{ id: 'q2', text: 'Rain?' }
					]
				})
			)
		).toBe('Used by Bluey, Ms. Kay, the welcome song and 2 questions');
		expect(usageText(usage({ welcome: true }))).toBe('Used by the welcome song');
		expect(usageText(usage({ questions: [{ id: 'q', text: 'x' }] }))).toBe('Used by 1 question');
		expect(usageText(usage({}))).toBe('');
		expect(usageCount(usage({ welcome: true, questions: [{ id: 'q', text: 'x' }] }))).toBe(2);
	});

	it('names at most four people, and counts the others', () => {
		const people = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ id: name, name, title: '' }));
		expect(usageParts(usage({ people }))).toEqual(['A', 'B', 'C', 'D', '2 other people']);
		expect(usageParts(usage({ people: people.slice(0, 5) }))).toEqual([
			'A',
			'B',
			'C',
			'D',
			'1 other person'
		]);
	});

	it("works every video's usage out from the lists a page has", () => {
		const uses = videoUses(
			[
				person({ id: 'p1', name: 'Arthur', video: 'v1' }),
				person({ id: 'p2', name: 'Zoë', video: 'v1' }),
				person({ id: 'p3', name: 'Dora', video: '' })
			],
			{ welcome_video: 'v2' },
			[
				{ id: 'q1', text: 'Snow?', video: 'v2' },
				{ id: 'q2', text: 'Rain?', video: '' }
			]
		);
		expect(uses.get('v1')).toEqual({
			people: [
				{ id: 'p1', name: 'Arthur', title: '' },
				{ id: 'p2', name: 'Zoë', title: '' }
			],
			welcome: false,
			questions: []
		});
		expect(uses.get('v2')).toEqual({
			people: [],
			welcome: true,
			questions: [{ id: 'q1', text: 'Snow?' }]
		});
		expect(uses.has('')).toBe(false);
		expect(videoUses([], null).size).toBe(0);
	});
});

describe('the "New video" and edit form', () => {
	const videos = [video(), video({ id: 'vid000000000002', name: 'Welcome song' })];

	it('takes a link, a free name and times, and saves the id and seconds', () => {
		const values = emptyVideoForm({
			video: `https://www.youtube.com/watch?v=${ID}&t=42`,
			name: '  Clean-up song (chorus) ',
			start: '0:42',
			end: '75'
		});
		expect(validateVideoForm(values, videos)).toEqual({});
		expect(videoFieldsFromForm(values)).toEqual({
			name: 'Clean-up song (chorus)',
			youtube_id: ID,
			start: 42,
			end: 75
		});
		expect(clipFromForm(values)).toEqual({ id: ID, start: 42, end: 75 });
		expect(videoFieldsFromForm({ ...values, start: '', end: '' })).toMatchObject({
			start: 0,
			end: 0
		});
	});

	it('asks for a name, a free one, of at most 100 characters', () => {
		const values = emptyVideoForm({ video: ID });
		expect(validateVideoForm(values, videos).name).toMatch(/give the video a name/);
		expect(validateVideoForm({ ...values, name: ' welcome SONG ' }, videos).name).toBe(
			'There is already a video called “Welcome song”.'
		);
		expect(validateVideoForm({ ...values, name: 'n'.repeat(101) }, videos).name).toMatch(/100/);
		// its own name, when editing
		expect(validateVideoForm({ ...values, name: 'Welcome song' }, videos, videos[1])).toEqual({});
	});

	it('asks for a readable link, and keeps an odd saved one as it is', () => {
		const values = emptyVideoForm({ name: 'X' });
		expect(validateVideoForm(values, videos).video).toMatch(/paste a YouTube link/);
		expect(validateVideoForm({ ...values, video: 'xyz987' }, videos).video).toMatch(
			/doesn't look like/
		);
		const odd = video({ id: 'vid000000000003', name: 'Odd', youtube_id: 'xyz987' });
		const form = videoFormFrom(odd);
		expect(validateVideoForm({ ...form, name: 'Odd one' }, videos, odd)).toEqual({});
		expect(videoFieldsFromForm(form).youtube_id).toBe('xyz987');
		expect(validateVideoForm({ ...form, video: 'xyz9876' }, videos, odd).video).toBeTruthy();
		expect(clipFromForm(form)).toBeNull();
	});

	it('reads m:ss and seconds, and wants an end after the start (0 is no end)', () => {
		const box = (start: string, end: string) =>
			validateVideoForm(emptyVideoForm({ name: 'X', video: ID, start, end }), videos);
		expect(box('1:5x', '').start).toMatch(/like 3:21/);
		expect(box('', '-4').end).toMatch(/like 3:21/);
		expect(box('25:00:00', '').start).toMatch(/24 hours/);
		expect(box('3:21', '3:00').end).toBe('The end must be after the start (3:21).');
		expect(box('', '0')).toEqual({});
		expect(box('90', '2:00')).toEqual({});
		expect(clipFromForm(emptyVideoForm({ video: ID, start: '1:00', end: '0:30' }))).toBeNull();
		expect(clipFromForm(emptyVideoForm({ video: ID, end: '0:00' }))).toEqual({ id: ID });
	});

	it('refuses a decimal ("1.30" would be a 1-second clip): it asks for m:ss', () => {
		const values = emptyVideoForm({ name: 'X', video: ID, start: '0:05', end: '1.30' });
		expect(validateVideoForm(values, videos).end).toMatch(/like 3:21/);
		expect(clipFromForm(values)).toBeNull();
		expect(validateVideoForm({ ...values, end: '1:30' }, videos)).toEqual({});
		expect(videoFieldsFromForm({ ...values, end: '1:30' })).toMatchObject({ start: 5, end: 90 });
	});

	it("shows a saved video's times as m:ss, and maps PocketBase's errors to the fields", () => {
		expect(videoFormFrom(video({ start: 201, end: 223, name: 'Welcome song' }))).toEqual({
			video: ID,
			start: '3:21',
			end: '3:43',
			name: 'Welcome song'
		});
		expect(videoFormFrom(video({ start: 0, end: 0 }))).toMatchObject({ start: '', end: '' });
		expect(VIDEO_FIELD_OF.youtube_id).toBe('video');
		expect(VIDEO_FIELD_OF.name).toBe('name');
	});
});
