import { describe, expect, it } from 'vitest';
import type { SettingsRecord, VideoRecord } from '#lib/pb/types.ts';
import { DEFAULT_WELCOME_CLIP, defaultSettings, type AppSettings } from './app-settings.svelte.ts';
import {
	applySettings,
	changedParts,
	clipFromRecord,
	clipFromValues,
	copyForm,
	fieldsFromForm,
	fileChanges,
	fileSize,
	formFromRecord,
	isOriginalSong,
	mergeSaved,
	oddVideo,
	originalSong,
	partName,
	REFUSED_SOUND,
	sameForm,
	savedFileName,
	settingsFromRecord,
	settingsSummary,
	SOUND_NAMES,
	soundFileProblem,
	SOUNDS,
	timesOwner,
	timesState,
	validateSettings,
	validateVideoValues,
	videoIdOf,
	weekdayOrder,
	weekStartOf,
	withTypedTime,
	withVideoText,
	type SettingsForm,
	type TimesState,
	type VideoValues
} from './settings.ts';

const VIDEO = 'dQw4w9WgXcQ';
const WELCOME_ID = 'vidwelcome00001';

/** A video of the Videos list. */
const video = (youtube_id: string, start: number, end: number, id = 'vid000000000001') =>
	({
		id,
		collectionId: 'pbc_1795344912',
		collectionName: 'videos',
		name: 'A video',
		youtube_id,
		start,
		end
	}) as VideoRecord;

/** The welcome song the migrations made (the settings migration's, moved to the Videos list). */
const welcomeSong = () => video('batjBLqr8ck', 201, 223, WELCOME_ID);

/** The settings' welcome song is `clip` (a video of the Videos list, as findSettings expands it). */
const withSong = (clip: VideoRecord): Partial<SettingsRecord> => ({
	welcome_video: clip.id,
	expand: { welcome_video: clip }
});

/**
 * A settings record as PocketBase sends it (with its welcome song expanded, as findSettings asks):
 * the migrations' defaults unless overridden.
 */
const record = (fields: Partial<SettingsRecord> = {}): SettingsRecord =>
	({
		id: 'set000000000001',
		collectionId: 'pbc_1795344910',
		collectionName: 'settings',
		key: 'class',
		...withSong(welcomeSong()),
		week_start: 'sunday',
		sound_present: '',
		sound_present_off: false,
		sound_absent: '',
		sound_absent_off: false,
		sound_bonk: '',
		sound_bonk_off: false,
		sound_correct: '',
		sound_correct_off: false,
		sound_incorrect: '',
		sound_incorrect_off: false,
		...fields
	}) as SettingsRecord;

/** A record from before the videos migration: the welcome song in three fields of its own. */
const legacy = (fields: Record<string, unknown> = {}): SettingsRecord => {
	const old: Record<string, unknown> = {
		...record(),
		welcome_video_id: 'batjBLqr8ck',
		welcome_start: 201,
		welcome_end: 223,
		...fields
	};
	delete old.welcome_video;
	delete old.expand;
	return old as SettingsRecord;
};

const fileUrl = (r: SettingsRecord, file: string) =>
	`http://pb/api/files/${r.collectionId}/${r.id}/${file}`;

describe('the sounds', () => {
	it('lists the five sounds the slides play, with plain labels', () => {
		expect([...SOUND_NAMES].sort()).toEqual(['absent', 'bonk', 'correct', 'incorrect', 'present']);
		expect(SOUNDS.map((sound) => sound.label)).toEqual([
			'When someone is marked here (yay)',
			'When someone is marked absent (aww)',
			'Right answer',
			'Wrong answer',
			'Bonk'
		]);
		// No slide calls updateSound(…, 'bonk'): the row says so.
		expect(SOUNDS.find((sound) => sound.name === 'bonk')?.description).toMatch(/No slide plays/);
	});

	it('takes sound files up to 5 MB, by type or by name', () => {
		const file = (name: string, size: number, type = '') => ({ name, size, type });
		expect(soundFileProblem(file('yay.mp3', 20_000, 'audio/mpeg'))).toBe('');
		expect(soundFileProblem(file('clip.m4a', 20_000, ''))).toBe('');
		expect(soundFileProblem(file('clip.webm', 20_000, 'video/webm'))).toBe('');
		expect(soundFileProblem(file('song.wav', 5 * 1024 * 1024, 'audio/wav'))).toBe('');
		// a file over the limit never reads as 5.0 MB (as the biggest that fit do)
		expect(soundFileProblem(file('song.wav', 5 * 1024 * 1024 + 1, 'audio/wav'))).toMatch(
			/5\.1 MB; a sound can be at most 5 MB/
		);
		expect(soundFileProblem(file('over5mb.wav', 5_247_978, 'audio/wav'))).toMatch(
			/^That file is 5\.1 MB;/
		);
		expect(soundFileProblem(file('cat.png', 2000, 'image/png'))).toMatch(/isn't a sound file/);
		expect(soundFileProblem(file('notes.txt', 2000, 'text/plain'))).toMatch(/isn't a sound file/);
		expect(soundFileProblem(file('empty.mp3', 0, 'audio/mpeg'))).toMatch(/empty/);
	});

	it('says file sizes in KB or MB, rounded up', () => {
		expect(fileSize(300)).toBe('1 KB');
		expect(fileSize(1024)).toBe('1 KB');
		expect(fileSize(1025)).toBe('2 KB');
		expect(fileSize(52_998)).toBe('52 KB');
		expect(fileSize(1024 * 1024 - 1)).toBe('1.0 MB');
		expect(fileSize(8_820_078)).toBe('8.5 MB');
		// at the 5 MB limit: what fits reads 5.0 MB at most, what doesn't reads 5.1 MB or more
		expect(fileSize(5_203_878)).toBe('5.0 MB');
		expect(fileSize(5 * 1024 * 1024)).toBe('5.0 MB');
		expect(fileSize(5 * 1024 * 1024 + 1)).toBe('5.1 MB');
	});

	it('shows a saved file by the name it was chosen with, without PocketBase’s random part', () => {
		expect(savedFileName('tune_o8hz8pfkf3.mp3')).toBe('tune.mp3');
		expect(savedFileName('my_yay_sound_c65bfh3n6h.mp3')).toBe('my_yay_sound.mp3');
		expect(savedFileName('android_like_5ofx1lcvm8.m4a')).toBe('android_like.m4a');
		expect(savedFileName('noext_abcdefghij')).toBe('noext');
		// not PocketBase's pattern: as it is
		expect(savedFileName('tune.mp3')).toBe('tune.mp3');
		expect(savedFileName('song_2024.mp3')).toBe('song_2024.mp3');
		expect(savedFileName('_o8hz8pfkf3.mp3')).toBe('_o8hz8pfkf3.mp3');
	});

	it('says plainly what to do when PocketBase refuses a file the browser plays', () => {
		// not "choose an M4A", which may be just what was chosen
		expect(REFUSED_SOUND).not.toMatch(/M4A/);
		expect(REFUSED_SOUND).toMatch(/MP3 and WAV/);
	});
});

describe('settingsFromRecord (what the slides use)', () => {
	it('gives the defaults when there is no record', () => {
		expect(settingsFromRecord(null, fileUrl)).toEqual(defaultSettings());
		expect(settingsFromRecord(undefined, fileUrl)).toEqual(defaultSettings());
	});

	it("gives the defaults for the migration's record", () => {
		expect(settingsFromRecord(record(), fileUrl)).toEqual(defaultSettings());
	});

	it('reads the clip, the week start and the sounds', () => {
		const settings = settingsFromRecord(
			record({
				...withSong(video(VIDEO, 30, 60)),
				week_start: 'monday',
				sound_present: 'cheer_abc.mp3',
				sound_absent_off: true,
				sound_bonk: 'bonk_x.wav',
				sound_bonk_off: true
			}),
			fileUrl
		);
		expect(settings).toEqual({
			welcomeClip: { id: VIDEO, start: 30, end: 60 },
			weekStartsOn: 'monday',
			sounds: {
				present: 'http://pb/api/files/pbc_1795344910/set000000000001/cheer_abc.mp3',
				absent: null,
				// off wins over the file, which stays for later
				bonk: null
			}
		});
	});

	it('plays the original song without a video, for a video that is gone, or one that isn’t a YouTube video', () => {
		expect(clipFromRecord(record({ welcome_video: '', expand: {} }))).toEqual(DEFAULT_WELCOME_CLIP);
		// still pointing at a video, but it isn't there (just deleted)
		expect(clipFromRecord(record({ welcome_video: 'vidgone00000001', expand: {} }))).toEqual(
			DEFAULT_WELCOME_CLIP
		);
		expect(clipFromRecord(record(withSong(video('not a video', 0, 0))))).toEqual(
			DEFAULT_WELCOME_CLIP
		);
		// a whole link saved as the video's id plays (its own times aren't used)
		expect(
			clipFromRecord(record(withSong(video(`https://youtu.be/${VIDEO}?t=5`, 0, 223))))
		).toEqual({ id: VIDEO, end: 223 });
	});

	it('leaves out times that are 0, odd, or an end that is not after the start', () => {
		const clip = (start: unknown, end: unknown) =>
			clipFromRecord(record(withSong(video(VIDEO, start as number, end as number))));
		expect(clip(0, 0)).toEqual({ id: VIDEO });
		expect(clip(10, 0)).toEqual({ id: VIDEO, start: 10 });
		expect(clip(0, 40)).toEqual({ id: VIDEO, end: 40 });
		expect(clip(50, 40)).toEqual({ id: VIDEO, start: 50 });
		expect(clip(50, 50)).toEqual({ id: VIDEO, start: 50 });
		expect(clip(-5, 1.5)).toEqual({ id: VIDEO });
		expect(clip(null, '30')).toEqual({ id: VIDEO });
		expect(clip(90_000, 0)).toEqual({ id: VIDEO });
	});

	it('reads the old fields on a server without the videos migration', () => {
		expect(clipFromRecord(legacy())).toEqual(DEFAULT_WELCOME_CLIP);
		expect(clipFromRecord(legacy({ welcome_video_id: VIDEO, welcome_start: 30 }))).toEqual({
			id: VIDEO,
			start: 30,
			end: 223
		});
		expect(clipFromRecord(legacy({ welcome_video_id: '' }))).toEqual(DEFAULT_WELCOME_CLIP);
		expect(clipFromRecord(legacy({ welcome_video_id: 'not a video' }))).toEqual(
			DEFAULT_WELCOME_CLIP
		);
		expect(
			clipFromRecord(legacy({ welcome_video_id: `https://youtu.be/${VIDEO}`, welcome_start: 0 }))
		).toEqual({ id: VIDEO, end: 223 });
		expect(
			clipFromRecord(legacy({ welcome_video_id: VIDEO, welcome_end: 100, welcome_start: 150 }))
		).toEqual({ id: VIDEO, start: 150 });
		expect(settingsFromRecord(legacy({ week_start: 'monday' }), fileUrl)).toEqual({
			...defaultSettings(),
			weekStartsOn: 'monday'
		});
	});

	it('reads anything but monday as Sunday', () => {
		expect(weekStartOf('monday')).toBe('monday');
		expect(weekStartOf('sunday')).toBe('sunday');
		expect(weekStartOf('')).toBe('sunday');
		expect(weekStartOf(undefined)).toBe('sunday');
		expect(weekStartOf('Tuesday')).toBe('sunday');
	});
});

describe('applySettings', () => {
	it('changes only what changed, so a playing welcome video is not reloaded', () => {
		const target: AppSettings = defaultSettings();
		const clip = target.welcomeClip;
		applySettings(target, { ...defaultSettings(), sounds: { correct: null } });
		expect(target.welcomeClip).toBe(clip);
		expect(target.sounds).toEqual({ correct: null });

		const sounds = target.sounds;
		applySettings(target, {
			welcomeClip: { id: VIDEO, start: 5 },
			weekStartsOn: 'monday',
			sounds: { correct: null }
		});
		expect(target.sounds).toBe(sounds);
		expect(target.welcomeClip).toEqual({ id: VIDEO, start: 5 });
		expect(target.weekStartsOn).toBe('monday');
	});

	it('takes a removed override out (back to the built-in sound)', () => {
		const target: AppSettings = { ...defaultSettings(), sounds: { present: 'http://x/a.mp3' } };
		applySettings(target, defaultSettings());
		expect(target.sounds).toEqual({});
		expect('present' in target.sounds).toBe(false);
	});

	it('copies the clip (the target never shares an object with the source)', () => {
		const target = defaultSettings();
		const next = { ...defaultSettings(), welcomeClip: { id: VIDEO } };
		applySettings(target, next);
		next.welcomeClip.id = 'changed';
		expect(target.welcomeClip.id).toBe(VIDEO);
	});
});

describe('settingsSummary (the Home tile)', () => {
	it('sums up the defaults', () => {
		expect(settingsSummary(defaultSettings())).toBe(
			'Welcome song 0:22 · Weeks start on Sunday · Built-in sounds'
		);
	});

	it('counts the sounds changed (own files and sounds turned off)', () => {
		expect(
			settingsSummary({ ...defaultSettings(), weekStartsOn: 'monday', sounds: { present: 'x' } })
		).toBe('Welcome song 0:22 · Weeks start on Monday · 1 sound changed');
		expect(
			settingsSummary({ ...defaultSettings(), sounds: { present: 'x', absent: null, bonk: null } })
		).toBe('Welcome song 0:22 · Weeks start on Sunday · 3 sounds changed');
	});

	it('says how much of the song plays', () => {
		const summary = (welcomeClip: AppSettings['welcomeClip']) =>
			settingsSummary({ ...defaultSettings(), welcomeClip }).split(' · ')[0];
		expect(summary({ id: VIDEO, start: 60, end: 150 })).toBe('Welcome song 1:30');
		expect(summary({ id: VIDEO, start: 75 })).toBe('Welcome song from 1:15');
		expect(summary({ id: VIDEO })).toBe('Welcome song: the whole video');
		expect(summary({ id: VIDEO, end: 30 })).toBe('Welcome song 0:30');
	});
});

describe('the form', () => {
	it('shows no video (the original song), Sunday and the built-in sounds without a record', () => {
		expect(formFromRecord(null)).toEqual({
			welcomeVideo: '',
			weekStart: 'sunday',
			sounds: Object.fromEntries(
				SOUND_NAMES.map((name) => [name, { choice: 'default', file: '', upload: '' }])
			)
		});
		expect(formFromRecord(record())).toEqual({ ...formFromRecord(null), welcomeVideo: WELCOME_ID });
		// a server without the videos migration: nothing to show as picked
		expect(formFromRecord(legacy())).toEqual(formFromRecord(null));
	});

	it('shows the welcome video picked, and each sound as default, file or off', () => {
		const form = formFromRecord(
			record({
				...withSong(video(VIDEO, 0, 3725)),
				week_start: 'monday',
				sound_present: 'cheer.mp3',
				sound_absent: 'boo.mp3',
				sound_absent_off: true,
				sound_bonk_off: true
			})
		);
		expect(form.welcomeVideo).toBe('vid000000000001');
		expect(form.weekStart).toBe('monday');
		expect(form.sounds.present).toEqual({ choice: 'file', file: 'cheer.mp3', upload: '' });
		expect(form.sounds.absent).toEqual({ choice: 'off', file: 'boo.mp3', upload: '' });
		expect(form.sounds.bonk).toEqual({ choice: 'off', file: '', upload: '' });
		expect(form.sounds.correct).toEqual({ choice: 'default', file: '', upload: '' });
	});

	it('shows no video when none is saved (the original song plays)', () => {
		const form = formFromRecord(record({ welcome_video: '', expand: {} }));
		expect(form.welcomeVideo).toBe('');
	});

	it('round-trips: the fields of a record’s form are the record’s fields', () => {
		const saved = record({
			...withSong(video(VIDEO, 12, 99)),
			week_start: 'monday',
			sound_correct: 'ding.ogg',
			sound_incorrect_off: true
		});
		const fields = fieldsFromForm(formFromRecord(saved));
		expect(fields).toEqual({
			welcome_video: 'vid000000000001',
			week_start: 'monday',
			sound_present_off: false,
			sound_absent_off: false,
			sound_correct_off: false,
			sound_incorrect_off: true,
			sound_bonk_off: false
		});
		expect(fileChanges(formFromRecord(saved))).toEqual({});
	});

	it('saves the video picked by its id, and none as empty (the original song)', () => {
		const form: SettingsForm = { ...formFromRecord(null), welcomeVideo: 'vid000000000002' };
		expect(fieldsFromForm(form)).toMatchObject({ welcome_video: 'vid000000000002' });
		expect(fieldsFromForm({ ...form, welcomeVideo: '' })).toMatchObject({ welcome_video: '' });
		expect(Object.keys(fieldsFromForm(form))).not.toContain('welcome_video_id');
	});

	it('uploads chosen files (also while off) and removes a saved file going back to the default', () => {
		const form = formFromRecord(record({ sound_present: 'old.mp3', sound_absent: 'boo.mp3' }));
		form.sounds.present = { choice: 'default', file: 'old.mp3', upload: '' };
		form.sounds.absent = { choice: 'off', file: 'boo.mp3', upload: '' };
		form.sounds.correct = { choice: 'file', file: '', upload: '1' };
		form.sounds.incorrect = { choice: 'off', file: '', upload: '2' };
		form.sounds.bonk = { choice: 'default', file: '', upload: '3' };
		expect(fileChanges(form)).toEqual({
			present: 'remove',
			correct: 'upload',
			incorrect: 'upload'
		});
	});

	it('copies deeply', () => {
		const form = formFromRecord(null);
		const copy = copyForm(form);
		copy.sounds.present.choice = 'off';
		expect(form.sounds.present.choice).toBe('default');
	});
});

describe('change detection', () => {
	it('ignores an unused file', () => {
		const saved = formFromRecord(record({ sound_present: 'cheer.mp3' }));
		const values = copyForm(saved);
		expect(sameForm(values, saved)).toBe(true);
		values.sounds.present.choice = 'default';
		expect(changedParts(values, saved)).toEqual(['present']);
		values.sounds.present.choice = 'file';
		expect(sameForm(values, saved)).toBe(true);
	});

	it('names the parts that changed', () => {
		const saved = formFromRecord(null);
		const values = copyForm(saved);
		values.welcomeVideo = 'vid000000000001';
		values.weekStart = 'monday';
		values.sounds.bonk.choice = 'off';
		values.sounds.correct = { choice: 'file', file: '', upload: '7' };
		expect(changedParts(values, saved)).toEqual(['video', 'weekStart', 'correct', 'bonk']);
		expect(changedParts(values, saved).map(partName)).toEqual([
			'the welcome song',
			'the first day of the week',
			'the “Right answer” sound',
			'the “Bonk” sound'
		]);
	});
});

describe('mergeSaved (a save in another window)', () => {
	it('takes the saved values for the parts not changed here', () => {
		const saved = formFromRecord(null);
		const values = copyForm(saved);
		values.weekStart = 'monday'; // changed here
		const remote = formFromRecord(
			record({ ...withSong(video(VIDEO, 0, 30)), sound_bonk_off: true })
		);
		const merged = mergeSaved(saved, values, remote);
		expect(merged.values.welcomeVideo).toBe('vid000000000001');
		expect(merged.values.weekStart).toBe('monday');
		expect(merged.values.sounds.bonk.choice).toBe('off');
		expect(merged.updated).toEqual(['video', 'bonk']);
		expect(merged.kept).toEqual([]);
	});

	it('keeps what was changed here when it was changed there too, and says so', () => {
		const saved = formFromRecord(record());
		const values = copyForm(saved);
		values.weekStart = 'monday';
		values.sounds.correct = { choice: 'file', file: '', upload: '1' };
		const remote = formFromRecord(record({ week_start: 'monday', sound_correct: 'ding.mp3' }));
		const merged = mergeSaved(saved, values, remote);
		// the same week start on both sides is no clash
		expect(merged.kept).toEqual(['correct']);
		expect(merged.values.weekStart).toBe('monday');
		expect(merged.values.sounds.correct).toEqual({ choice: 'file', file: 'ding.mp3', upload: '1' });
		expect(merged.updated).toEqual([]);
	});

	it('learns that a saved file is gone, for a sound changed here', () => {
		const saved = formFromRecord(record({ sound_absent: 'boo.mp3' }));
		const values = copyForm(saved);
		values.sounds.absent.choice = 'off';
		const merged = mergeSaved(saved, values, formFromRecord(null));
		expect(merged.values.sounds.absent).toEqual({ choice: 'off', file: '', upload: '' });
	});

	it('shows the defaults for the parts not changed here when the record was deleted', () => {
		const saved = formFromRecord(record({ week_start: 'monday', sound_present_off: true }));
		const values = copyForm(saved);
		values.welcomeVideo = 'vid000000000002';
		const merged = mergeSaved(saved, values, formFromRecord(null));
		expect(merged.values.weekStart).toBe('sunday');
		expect(merged.values.sounds.present.choice).toBe('default');
		expect(merged.values.welcomeVideo).toBe('vid000000000002');
		expect(merged.updated).toEqual(['weekStart', 'present']);
	});

	it('does not change the forms it is given', () => {
		const saved = formFromRecord(null);
		const values = copyForm(saved);
		const remote = formFromRecord(record({ sound_bonk_off: true }));
		mergeSaved(saved, values, remote);
		expect(values.sounds.bonk.choice).toBe('default');
	});
});

describe('withVideoText (typing or pasting a link)', () => {
	const original = originalSong();
	const empty: VideoValues = { video: '', start: '', end: '' };
	/** Types `text` into the link box key by key, after what is in it. */
	function typeKeys(values: VideoValues, state: TimesState, text: string) {
		let result = { values, state };
		for (const key of text)
			result = withVideoText(result.values, result.values.video + key, result.state);
		return result;
	}

	it('takes the start from t= when no start is set', () => {
		const result = withVideoText(empty, `https://youtu.be/${VIDEO}?t=95`, timesState(''));
		expect(result.values).toEqual({
			video: `https://youtu.be/${VIDEO}?t=95`,
			start: '1:35',
			end: ''
		});
		expect(result.state).toEqual({ timesFor: VIDEO, start: '1:35', end: '', note: 'link' });
	});

	it('keeps a start that is set for the same video, and says the link’s time isn’t used', () => {
		const result = withVideoText(
			{ video: VIDEO, start: '0:10', end: '' },
			`https://www.youtube.com/watch?v=${VIDEO}&t=1m5s`,
			timesState(VIDEO)
		);
		expect(result.values.start).toBe('0:10');
		expect(result.state).toMatchObject({ start: '', note: 'unused' });
	});

	it('clears the times of another video, then takes the link’s', () => {
		const reset = withVideoText(
			original,
			`https://www.youtube.com/shorts/${VIDEO}`,
			timesState(original.video)
		);
		expect(reset.values).toMatchObject({ start: '', end: '' });
		expect(reset.state).toEqual({ timesFor: VIDEO, start: '', end: '', note: 'reset' });

		const withTime = withVideoText(
			original,
			`https://www.youtube.com/embed/${VIDEO}?start=30&end=45`,
			timesState(original.video)
		);
		expect(withTime.values).toMatchObject({ start: '0:30', end: '0:45' });
		expect(withTime.state.note).toBe('reset-link');
	});

	it('accepts watch, youtu.be, shorts, embed links and a bare id', () => {
		for (const link of [
			`https://www.youtube.com/watch?v=${VIDEO}`,
			`youtube.com/watch?v=${VIDEO}&list=PL1`,
			`https://youtu.be/${VIDEO}`,
			`https://www.youtube.com/shorts/${VIDEO}`,
			`https://www.youtube.com/embed/${VIDEO}`,
			`https://m.youtube.com/watch?v=${VIDEO}#t=20`,
			VIDEO
		])
			expect(withVideoText(empty, link, timesState('')).state.timesFor).toBe(VIDEO);
	});

	it('leaves the times alone while the link is half typed', () => {
		const state = timesState(original.video);
		const result = withVideoText(original, 'https://youtu', state);
		expect(result.values).toEqual({ ...original, video: 'https://youtu' });
		expect(result.state).toBe(state);
	});

	it('follows a t= typed key by key to its last digit', () => {
		// the board's on-screen keyboard: t=4 is 0:04 for a moment, t=45 is 0:45
		const typed = typeKeys(empty, timesState(''), `https://youtu.be/${VIDEO}?t=45`);
		expect(typed.values.start).toBe('0:45');
		expect(typed.state).toMatchObject({ start: '0:45', note: 'link' });

		expect(typeKeys(empty, timesState(''), 'youtu.be/9bZkp7q19f0?t=125').values.start).toBe('2:05');

		// over the original song: its times are cleared, then the link's come
		const over = typeKeys(
			{ ...original, video: '' },
			timesState(original.video),
			`https://youtu.be/${VIDEO}?t=30`
		);
		expect(over.values).toMatchObject({ start: '0:30', end: '' });
		expect(over.state.note).toBe('reset-link');

		// a link pasted, then ?t=45 typed at its end
		const pasted = withVideoText(
			original,
			'https://youtu.be/kJQP7kiw5Fk',
			timesState(original.video)
		);
		const added = typeKeys(pasted.values, pasted.state, '?t=45');
		expect(added.values.start).toBe('0:45');
		expect(added.state.note).toBe('reset-link');
	});

	it('changes the start the link put there when the link’s time is changed, or taken out', () => {
		const pasted = withVideoText(
			original,
			`https://youtu.be/${VIDEO}?t=45`,
			timesState(original.video)
		);
		expect(pasted.values.start).toBe('0:45');
		const later = withVideoText(pasted.values, `https://youtu.be/${VIDEO}?t=50`, pasted.state);
		expect(later.values.start).toBe('0:50');
		const shorter = withVideoText(later.values, `https://youtu.be/${VIDEO}?t=4`, later.state);
		expect(shorter.values.start).toBe('0:04');
		// pasting the same video with another time
		const again = withVideoText(shorter.values, `https://youtu.be/${VIDEO}?t=90`, shorter.state);
		expect(again.values.start).toBe('1:30');
		expect(again.state.note).toBe('reset-link');
		// the time taken out of the link: out of the box too; the old times stay cleared
		const none = withVideoText(again.values, `https://youtu.be/${VIDEO}`, again.state);
		expect(none.values.start).toBe('');
		expect(none.state).toMatchObject({ start: '', note: 'removed' });
		// and it stays said while the link is edited on
		expect(
			withVideoText(none.values, `https://youtu.be/${VIDEO}?si=x`, none.state).state.note
		).toBe('removed');
		// backspacing t=45 out of a link key by key: the box doesn't keep the 0:04 of t=4
		let typed = withVideoText(empty, `https://youtu.be/${VIDEO}?t=45`, timesState(''));
		for (const text of [`https://youtu.be/${VIDEO}?t=4`, `https://youtu.be/${VIDEO}?t=`])
			typed = withVideoText(typed.values, text, typed.state);
		expect(typed.values.start).toBe('');
		// and an end from the link follows it the same way
		const end = withVideoText(
			empty,
			`https://www.youtube.com/embed/${VIDEO}?end=40`,
			timesState('')
		);
		const end2 = withVideoText(
			end.values,
			`https://www.youtube.com/embed/${VIDEO}?end=48`,
			end.state
		);
		expect(end2.values).toMatchObject({ start: '', end: '0:48' });
	});

	it('keeps a time typed by hand when the link’s time changes, and says so', () => {
		const pasted = withVideoText(empty, `https://youtu.be/${VIDEO}?t=45`, timesState(''));
		const values = { ...pasted.values, start: '1:00' };
		const state = withTypedTime(pasted.state, 'start', values.video);
		expect(state).toEqual({ timesFor: VIDEO, start: '', end: '', note: '' });
		const edited = withVideoText(values, `https://youtu.be/${VIDEO}?t=50`, state);
		expect(edited.values.start).toBe('1:00');
		expect(edited.state.note).toBe('unused');
		// without a time in the link there is nothing to say
		const plain = withVideoText(edited.values, `https://youtu.be/${VIDEO}`, edited.state);
		expect(plain.values.start).toBe('1:00');
		expect(plain.state.note).toBe('');
		// emptied by hand: the link's time is taken again
		const emptied = withTypedTime(plain.state, 'start', plain.values.video);
		const taken = withVideoText(
			{ ...plain.values, start: '' },
			`https://youtu.be/${VIDEO}?t=50`,
			emptied
		);
		expect(taken.values.start).toBe('0:50');
		expect(taken.state.note).toBe('link');
	});

	it('gives times typed by hand to the video in the box', () => {
		expect(timesOwner(`https://youtu.be/${VIDEO}`, 'batjBLqr8ck')).toBe(VIDEO);
		expect(timesOwner('', 'batjBLqr8ck')).toBe('');
		expect(timesOwner('https://youtu', 'batjBLqr8ck')).toBe('batjBLqr8ck');
		expect(withTypedTime(timesState('batjBLqr8ck'), 'end', '').timesFor).toBe('');
		// times typed with no video belong to whatever is pasted next: nothing is cleared
		const next = withVideoText(
			{ video: '', start: '0:05', end: '' },
			VIDEO,
			withTypedTime(timesState(''), 'start', '')
		);
		expect(next.values.start).toBe('0:05');
		expect(next.state.note).toBe('');
	});

	it('starts with the times belonging to the shown video, none of them from a link', () => {
		expect(timesState(`https://youtu.be/${VIDEO}?t=3`)).toEqual({
			timesFor: VIDEO,
			start: '',
			end: '',
			note: ''
		});
		expect(timesState('')).toMatchObject({ timesFor: '' });
	});

	it('tells the video of a link, and an unreadable saved one', () => {
		expect(videoIdOf(`https://youtu.be/${VIDEO}?t=3`)).toBe(VIDEO);
		expect(videoIdOf(' odd ')).toBe('odd');
		expect(oddVideo('not a video')).toBe('not a video');
		expect(oddVideo(VIDEO)).toBe('');
		expect(oddVideo('  ')).toBe('');
	});
});

describe('clipFromValues (the preview) and the original song', () => {
	it('plays the clip the form describes', () => {
		expect(clipFromValues({ video: VIDEO, start: '1:00', end: '1:30' })).toEqual({
			id: VIDEO,
			start: 60,
			end: 90
		});
		expect(clipFromValues({ video: VIDEO, start: '', end: '' })).toEqual({ id: VIDEO });
		expect(clipFromValues({ video: VIDEO, start: '0:00', end: '45' })).toEqual({
			id: VIDEO,
			end: 45
		});
	});

	it('plays an end of 0:00 to the end of the video, and the check takes it the same way', () => {
		const values = (start: string, end: string): VideoValues => ({ video: VIDEO, start, end });
		expect(clipFromValues(values('', '0:00'))).toEqual({ id: VIDEO });
		expect(validateVideoValues(values('', '0:00'))).toEqual({});
		expect(clipFromValues(values('1:00', '0'))).toEqual({ id: VIDEO, start: 60 });
		expect(validateVideoValues(values('1:00', '0'))).toEqual({});
		// an end before the start: no preview, and the check says why
		expect(clipFromValues(values('1:00', '0:30'))).toBeNull();
		expect(validateVideoValues(values('1:00', '0:30')).end).toMatch(/after the start \(1:00\)/);
	});

	it('has none while the link or a time can’t be used', () => {
		expect(clipFromValues({ video: 'nope', start: '', end: '' })).toBeNull();
		expect(clipFromValues({ video: VIDEO, start: 'soon', end: '' })).toBeNull();
		expect(clipFromValues({ video: VIDEO, start: '1:00', end: '0:30' })).toBeNull();
		expect(clipFromValues({ video: VIDEO, start: '25:00:00', end: '' })).toBeNull();
	});

	it('knows the original song, however its times are typed', () => {
		expect(isOriginalSong(originalSong())).toBe(true);
		expect(
			isOriginalSong({ video: 'https://youtu.be/batjBLqr8ck', start: '201', end: '3:43' })
		).toBe(true);
		expect(isOriginalSong({ ...originalSong(), end: '3:44' })).toBe(false);
	});
});

describe('validateSettings', () => {
	const form = (changes: Partial<SettingsForm> = {}): SettingsForm => ({
		...formFromRecord(null),
		...changes
	});

	it('takes the defaults, and any video picked (or none)', () => {
		expect(validateSettings(form())).toEqual({});
		expect(validateSettings(form({ welcomeVideo: 'vid000000000001' }))).toEqual({});
	});

	it('checks a link box: a video, and a readable one', () => {
		const song = originalSong();
		expect(validateVideoValues(song)).toEqual({});
		expect(validateVideoValues({ ...song, video: '' }).video).toMatch(/paste a YouTube link/);
		expect(validateVideoValues({ ...song, video: 'https://vimeo.com/123' }).video).toBe(
			"That doesn't look like a YouTube link or video ID."
		);
	});

	it('checks a link box: m:ss and seconds, and an end after the start', () => {
		const box = (start: string, end: string) => validateVideoValues({ video: VIDEO, start, end });
		expect(box('1:5x', '').start).toMatch(/like 3:21/);
		expect(box('', '-4').end).toMatch(/like 3:21/);
		expect(box('25:00:00', '').start).toMatch(/24 hours/);
		expect(box('3:21', '3:00').end).toBe('The end must be after the start (3:21).');
		// 0 is no end: to the end of the video
		expect(box('', '0')).toEqual({});
		expect(box('90', '2:00')).toEqual({});
		expect(box('', '')).toEqual({});
	});

	it('keeps an odd saved link as it is until it is changed', () => {
		const saved: VideoValues = { video: 'odd value', start: '50', end: '40' };
		expect(validateVideoValues(saved, saved)).toEqual({});
		expect(validateVideoValues({ ...saved, end: '0:45' }, saved).end).toMatch(/after the start/);
		expect(validateVideoValues({ ...saved, video: 'odd value!' }, saved).video).toMatch(
			/doesn't look/
		);
	});

	it('asks for a file when "My own file" has none', () => {
		const values = form();
		values.sounds.correct = { choice: 'file', file: '', upload: '' };
		expect(validateSettings(values)).toEqual({
			sound_correct: 'Please choose a sound file, or pick Default or Off.'
		});
		values.sounds.correct.upload = '1';
		expect(validateSettings(values)).toEqual({});
	});

	it('asks for Sunday or Monday', () => {
		expect(validateSettings(form({ weekStart: 'friday' as never })).weekStart).toMatch(/Sunday/);
	});
});

describe('weekdayOrder', () => {
	it('starts the week on Sunday or Monday', () => {
		expect(weekdayOrder('sunday')).toEqual([
			'Sunday',
			'Monday',
			'Tuesday',
			'Wednesday',
			'Thursday',
			'Friday',
			'Saturday'
		]);
		expect(weekdayOrder('monday')[0]).toBe('Monday');
		expect(weekdayOrder('monday').at(-1)).toBe('Sunday');
	});
});
