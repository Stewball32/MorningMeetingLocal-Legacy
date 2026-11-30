import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CollectionWatch, WatchOptions } from '#lib/pb/live.ts';
import type { SettingsRecord, VideoRecord } from '#lib/pb/types.ts';

// followSettings() on top of a fake watchCollection and a fake findSettings: each test decides
// what PocketBase answers.
interface Watch {
	collection: string;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- settings or videos
	watch: CollectionWatch<any>;
	options?: WatchOptions;
	stop: ReturnType<typeof vi.fn>;
}
const watches: Watch[] = [];
let watchFails = false;
vi.mock('#lib/pb/live.ts', () => ({
	watchCollection: async (
		collection: string,
		watch: CollectionWatch<SettingsRecord>,
		options?: WatchOptions
	) => {
		if (watchFails) throw new Error('Failed to establish realtime connection.');
		const stop = vi.fn(async () => {});
		watches.push({ collection, watch, options, stop });
		return stop;
	}
}));
/** The watch of one collection (the settings are watched first, then the videos). */
const watchOf = (collection: string) => watches.find((w) => w.collection === collection)!;

class SettingsMissingError extends Error {}
/** The answers findSettings gives, one per call (the last one repeats). */
let answers: (() => Promise<SettingsRecord | null>)[] = [];
const findSettings = vi.fn(() => (answers.length > 1 ? answers.shift()! : answers[0])());
vi.mock('#lib/pb/settings.ts', () => ({
	SETTINGS: 'settings',
	SETTINGS_WATCH: { expand: 'welcome_video' },
	SettingsMissingError,
	findSettings: () => findSettings(),
	soundFileUrl: (record: SettingsRecord, file: string) => `http://pb/${record.id}/${file}`
}));

const { followSettings, FOLLOW_RETRY_MS } = await import('./follow.ts');
const { defaultSettings } = await import('./app-settings.svelte.ts');

/** A video of the Videos list. */
const video = (id: string, youtube_id: string, start: number, end: number) =>
	({
		id,
		collectionId: 'pbc_1795344912',
		collectionName: 'videos',
		name: 'Welcome song',
		youtube_id,
		start,
		end
	}) as VideoRecord;
const WELCOME = video('vidwelcome00001', 'batjBLqr8ck', 201, 223);
/** The settings' welcome song is `clip`, expanded as findSettings and the live watch ask. */
const withSong = (clip: VideoRecord): Partial<SettingsRecord> => ({
	welcome_video: clip.id,
	expand: { welcome_video: clip }
});
const record = (fields: Partial<SettingsRecord> = {}) =>
	({
		id: 'set1',
		collectionId: 'pbc_1795344910',
		collectionName: 'settings',
		key: 'class',
		...withSong(WELCOME),
		week_start: 'sunday',
		...fields
	}) as SettingsRecord;
const answer = (value: SettingsRecord | null) => () => Promise.resolve(value);
const offline = () => Promise.reject(Object.assign(new Error('offline'), { status: 0 }));

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	watches.length = 0;
	watchFails = false;
	answers = [answer(record())];
	findSettings.mockClear();
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('followSettings', () => {
	it('loads the settings into the target and follows the settings and the videos', async () => {
		answers = [answer(record({ week_start: 'monday', sound_correct_off: true }))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		expect(target.weekStartsOn).toBe('monday');
		expect(target.sounds).toEqual({ correct: null });
		expect(watches.map((w) => w.collection)).toEqual(['settings', 'videos']);
		// the settings' live events come with the welcome song's video
		expect(watchOf('settings').options).toEqual({ expand: 'welcome_video' });
		stop();
		expect(watches.every((w) => w.stop.mock.calls.length === 1)).toBe(true);
	});

	it('applies live changes, and the defaults when the record is deleted', async () => {
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		const { watch } = watches[0];
		watch.onChange({
			action: 'update',
			record: record({
				...withSong(video('vid000000000002', 'dQw4w9WgXcQ', 0, 30)),
				sound_present: 'a.mp3'
			})
		});
		expect(target.welcomeClip).toEqual({ id: 'dQw4w9WgXcQ', end: 30 });
		expect(target.sounds).toEqual({ present: 'http://pb/set1/a.mp3' });
		watch.onChange({ action: 'delete', record: record() });
		expect(target).toEqual(defaultSettings());
		stop();
	});

	it("follows the welcome song's video: its changes come in live, other videos' don't", async () => {
		const song = video('vid000000000002', 'dQw4w9WgXcQ', 10, 40);
		answers = [answer(record(withSong(song)))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		expect(target.welcomeClip).toEqual({ id: 'dQw4w9WgXcQ', start: 10, end: 40 });
		const videos = watchOf('videos').watch;

		// new times on the Videos page
		videos.onChange({ action: 'update', record: { ...song, start: 15, end: 45 } });
		expect(target.welcomeClip).toEqual({ id: 'dQw4w9WgXcQ', start: 15, end: 45 });
		// another video: nothing changes
		const clip = target.welcomeClip;
		videos.onChange({ action: 'update', record: video('vid000000000003', 'batjBLqr8ck', 1, 2) });
		videos.onChange({ action: 'create', record: video('vid000000000004', 'batjBLqr8ck', 1, 2) });
		expect(target.welcomeClip).toBe(clip);
		// a settings event brings its own copy of the video
		watchOf('settings').watch.onChange({
			action: 'update',
			record: record({ ...withSong({ ...song, youtube_id: 'batjBLqr8ck', start: 0, end: 22 }) })
		});
		expect(target.welcomeClip).toEqual({ id: 'batjBLqr8ck', end: 22 });
		stop();
	});

	it('plays the original song once the welcome video is deleted, whichever event comes first', async () => {
		const song = video('vid000000000002', 'dQw4w9WgXcQ', 10, 40);
		answers = [answer(record(withSong(song)))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		// the settings' update (no video), then the video's delete (PocketBase sends them in either order)
		watchOf('settings').watch.onChange({
			action: 'update',
			record: record({ welcome_video: '', expand: {} })
		});
		expect(target.welcomeClip).toEqual(defaultSettings().welcomeClip);
		watchOf('videos').watch.onChange({ action: 'delete', record: song });
		expect(target.welcomeClip).toEqual(defaultSettings().welcomeClip);

		// and the delete alone (the settings' update missed) plays it too
		watchOf('settings').watch.onChange({ action: 'update', record: record(withSong(song)) });
		expect(target.welcomeClip.id).toBe('dQw4w9WgXcQ');
		watchOf('videos').watch.onChange({ action: 'delete', record: song });
		expect(target.welcomeClip).toEqual(defaultSettings().welcomeClip);
		stop();
	});

	it("loads again once the videos are followed: a change to the song's video before that isn't missed", async () => {
		// the first load answers with the song as it was; the video changes before the videos
		// watch is in place (no event for it); the load after it is set up has the new times
		const song = video('vid000000000002', 'dQw4w9WgXcQ', 10, 40);
		answers = [answer(record(withSong(song))), answer(record(withSong({ ...song, end: 50 })))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		expect(findSettings.mock.calls.length).toBe(3); // the first load, and one per watch set up
		expect(target.welcomeClip).toEqual({ id: 'dQw4w9WgXcQ', start: 10, end: 50 });
		stop();
	});

	it('lets a video change win over a load that was already on its way', async () => {
		const song = video('vid000000000002', 'dQw4w9WgXcQ', 10, 40);
		answers = [answer(record(withSong(song)))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		let resolve: (value: SettingsRecord | null) => void = () => {};
		answers = [() => new Promise((r) => (resolve = r))];
		watchOf('settings').watch.onDisconnect();
		watchOf('settings').watch.onConnect(); // reloads
		await vi.advanceTimersByTimeAsync(0);
		watchOf('videos').watch.onChange({ action: 'update', record: { ...song, end: 50 } });
		resolve(record(withSong(song))); // older than the event
		await vi.advanceTimersByTimeAsync(0);
		expect(target.welcomeClip).toEqual({ id: 'dQw4w9WgXcQ', start: 10, end: 50 });
		stop();
	});

	it('reads the old welcome song fields on a server without the videos migration', async () => {
		const old = {
			...record(),
			welcome_video_id: 'dQw4w9WgXcQ',
			welcome_start: 5,
			welcome_end: 25
		} as Record<string, unknown>;
		delete old.welcome_video;
		delete old.expand;
		answers = [answer(old as SettingsRecord)];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		expect(target.welcomeClip).toEqual({ id: 'dQw4w9WgXcQ', start: 5, end: 25 });
		stop();
	});

	it('ignores a record with another key', async () => {
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		watches[0].watch.onChange({
			action: 'create',
			record: record({ key: 'other', week_start: 'monday' })
		});
		expect(target.weekStartsOn).toBe('sunday');
		stop();
	});

	it('keeps the defaults while PocketBase is down, and loads once the connection is back', async () => {
		answers = [offline];
		watchFails = true;
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(FOLLOW_RETRY_MS * 2);
		expect(target).toEqual(defaultSettings());
		expect(watches).toHaveLength(0);

		answers = [answer(record({ week_start: 'monday' }))];
		watchFails = false;
		await vi.advanceTimersByTimeAsync(FOLLOW_RETRY_MS);
		expect(watches.map((w) => w.collection)).toEqual(['settings', 'videos']);
		expect(target.weekStartsOn).toBe('monday');
		stop();
	});

	it('keeps what it has when a reload fails, and reloads after the connection drops and comes back', async () => {
		answers = [answer(record({ week_start: 'monday' }))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		const { watch } = watches[0];
		const loads = findSettings.mock.calls.length;

		watch.onConnect(); // the first connect: nothing was missed
		await vi.advanceTimersByTimeAsync(0);
		expect(findSettings.mock.calls.length).toBe(loads);

		watch.onDisconnect();
		answers = [offline];
		watch.onConnect();
		await vi.advanceTimersByTimeAsync(0);
		expect(findSettings.mock.calls.length).toBe(loads + 1);
		expect(target.weekStartsOn).toBe('monday'); // not back to the defaults

		watch.onDisconnect();
		answers = [answer(record({ week_start: 'sunday', sound_bonk_off: true }))];
		watch.onConnect();
		await vi.advanceTimersByTimeAsync(0);
		expect(target.weekStartsOn).toBe('sunday');
		expect(target.sounds).toEqual({ bonk: null });
		stop();
	});

	it('lets a live change win over a load that was already on its way', async () => {
		let resolve: (value: SettingsRecord | null) => void = () => {};
		answers = [() => new Promise((r) => (resolve = r))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		watches[0].watch.onChange({ action: 'update', record: record({ week_start: 'monday' }) });
		resolve(record({ week_start: 'sunday' })); // older than the event
		await vi.advanceTimersByTimeAsync(0);
		expect(target.weekStartsOn).toBe('monday');
		stop();
	});

	it('keeps the defaults without a settings collection (the migration not applied yet)', async () => {
		answers = [() => Promise.reject(new SettingsMissingError('no settings'))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		expect(target).toEqual(defaultSettings());
		expect(console.warn).toHaveBeenCalled();
		stop();
	});

	it('changes nothing after it is stopped', async () => {
		let resolve: (value: SettingsRecord | null) => void = () => {};
		answers = [() => new Promise((r) => (resolve = r))];
		const target = defaultSettings();
		const stop = followSettings(target);
		await vi.advanceTimersByTimeAsync(0);
		const { watch } = watches[0];
		stop();
		resolve(record({ week_start: 'monday' }));
		watch.onChange({ action: 'update', record: record({ week_start: 'monday' }) });
		await vi.advanceTimersByTimeAsync(0);
		expect(target.weekStartsOn).toBe('sunday');
	});

	it('says when the first load is done, so the calendar can wait for the week start', async () => {
		let resolve: (value: SettingsRecord | null) => void = () => {};
		answers = [() => new Promise((r) => (resolve = r))];
		const target = defaultSettings();
		const load = { done: false };
		const stop = followSettings(target, load);
		await vi.advanceTimersByTimeAsync(100);
		expect(load.done).toBe(false);
		resolve(record({ week_start: 'monday' }));
		await vi.advanceTimersByTimeAsync(0);
		// done once appSettings has the class's week start
		expect(load).toEqual({ done: true });
		expect(target.weekStartsOn).toBe('monday');
		stop();
	});

	it('says the first load is done when it failed too (the defaults stay), or a change came first', async () => {
		answers = [offline];
		watchFails = true;
		const failed = { done: false };
		const stopFailed = followSettings(defaultSettings(), failed);
		await vi.advanceTimersByTimeAsync(0);
		expect(failed.done).toBe(true);
		stopFailed();

		watchFails = false;
		answers = [() => new Promise(() => {})]; // never answers
		const live = { done: false };
		const target = defaultSettings();
		const stopLive = followSettings(target, live);
		await vi.advanceTimersByTimeAsync(0);
		expect(live.done).toBe(false);
		watches[0].watch.onChange({ action: 'update', record: record({ week_start: 'monday' }) });
		expect(live.done).toBe(true);
		expect(target.weekStartsOn).toBe('monday');
		stopLive();
	});

	it('stops trying again once it is stopped', async () => {
		watchFails = true;
		const stop = followSettings(defaultSettings());
		await vi.advanceTimersByTimeAsync(0);
		stop();
		watchFails = false;
		await vi.advanceTimersByTimeAsync(FOLLOW_RETRY_MS * 3);
		expect(watches).toHaveLength(0);
	});
});
