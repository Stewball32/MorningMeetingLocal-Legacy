// The class's settings (pure, so they can be tested): what the one `settings` record means for the
// slides, the Settings page's form, and the Home tile's summary.
//
// - The record: see the migrations 1795344910_settings.js and 1795344912_videos.js (the welcome
//   song is a video of the Videos list), and SettingsRecord in #lib/pb/types.ts.
// - Loading it and following it live for the slides: follow.ts. PocketBase access:
//   #lib/pb/settings.ts.
// - What the slides use: `appSettings` in app-settings.svelte.ts.
//
// The welcome song's link box (VideoValues, withVideoText & co. below) is what the Settings page
// used before the Videos list; the Videos list's "New video" form can use it (VideoFormValues in
// #lib/videos.ts has the same `video`, `start` and `end`).
import { plural } from '#lib/editor/list.ts';
import type { FieldErrors } from '#lib/editor/form.ts';
import type { SettingsRecord } from '#lib/pb/types.ts';
import { MAX_SECONDS, formatTime, parseTime, parseYouTube } from '#lib/people/youtube.ts';
import type { VideoClip } from '#lib/slides/attendance/video.ts';
import { clipOf } from '#lib/videos.ts';
import {
	DEFAULT_WELCOME_CLIP,
	DEFAULT_WEEK_START,
	type AppSettings,
	type SoundName,
	type WeekStart
} from './app-settings.svelte.ts';

/** The settings record's key: there is only ever this one. */
export const SETTINGS_KEY = 'class';

// --- The sounds ----------------------------------------------------------------------------

export interface SoundInfo {
	name: SoundName;
	/** The row's title on the Settings page. */
	label: string;
	/** Where the slides play it. */
	description: string;
}

/** The sounds, in the Settings page's order (see where updateSound is called). */
export const SOUNDS: readonly SoundInfo[] = [
	{
		name: 'present',
		label: 'When someone is marked here (yay)',
		description:
			'On the attendance pages, when a student or a teacher is marked here. Every open presenter screen plays it.'
	},
	{
		name: 'absent',
		label: 'When someone is marked absent (aww)',
		description: 'On the attendance pages, when a student or a teacher is marked absent.'
	},
	{
		name: 'correct',
		label: 'Right answer',
		description:
			'When the class picks the right answer: how many students, how many people, and finding the date on the calendar.'
	},
	{
		name: 'incorrect',
		label: 'Wrong answer',
		description: 'When the class picks a wrong answer on those same pages.'
	},
	{
		name: 'bonk',
		label: 'Bonk',
		description:
			'No slide plays this one at the moment. It is kept here in case a slide uses it later.'
	}
];

export const SOUND_NAMES: readonly SoundName[] = SOUNDS.map((sound) => sound.name);

/** The record's file field for a sound, e.g. 'sound_present'. */
export const soundField = (name: SoundName) => `sound_${name}` as const;
/** The record's off switch for a sound, e.g. 'sound_present_off'. */
export const offField = (name: SoundName) => `sound_${name}_off` as const;

/** The biggest sound file PocketBase takes (the migration's maxSize). */
export const MAX_SOUND_BYTES = 5 * 1024 * 1024;

/** For the file chooser: sound files the browsers can play. */
export const SOUND_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac,.webm';
const SOUND_EXTENSIONS = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i;

/**
 * "1.2 MB", "340 KB". Rounded up, so a file over the 5 MB limit never reads as "5.0 MB" (it is
 * "5.1 MB"), and every file that fits reads as 5.0 MB or less.
 */
export function fileSize(bytes: number): string {
	const kb = Math.ceil(bytes / 1024);
	if (kb >= 1024) return `${(Math.ceil((bytes * 10) / (1024 * 1024)) / 10).toFixed(1)} MB`;
	return `${Math.max(1, kb)} KB`;
}

/**
 * A saved sound file's name as the teacher knows it: without the random part PocketBase adds to
 * it ("tune_o8hz8pfkf3.mp3" is "tune.mp3"). PocketBase also writes the name in lower case with _
 * between words ("My Yay Sound!.mp3" is stored as "my_yay_sound_c65bfh3n6h.mp3").
 */
export function savedFileName(stored: string): string {
	return stored.replace(/^(.+)_[a-z0-9]{10}(\.[^.]*)?$/, '$1$2');
}

/** PocketBase refused a sound file by what is in it (the browser could play it). */
export const REFUSED_SOUND =
	"PocketBase couldn't tell that this file is a sound, so it wasn't saved. MP3 and WAV files always work: please convert it to one of those and choose it again.";

/**
 * Why a chosen file can't be used as a sound ('' when it can): empty, more than 5 MB, or not a
 * sound file by its type or name. (PocketBase checks the file's bytes as well.)
 */
export function soundFileProblem(file: Pick<File, 'name' | 'size' | 'type'>): string {
	if (file.size === 0) return 'That file is empty. Please choose another one.';
	if (file.size > MAX_SOUND_BYTES)
		return `That file is ${fileSize(file.size)}; a sound can be at most 5 MB. A short clip works best.`;
	const type = file.type.toLowerCase();
	if (!type.startsWith('audio/') && !(type === 'video/webm' || SOUND_EXTENSIONS.test(file.name)))
		return "That isn't a sound file. Please choose an MP3, WAV, OGG, M4A or FLAC file.";
	return '';
}

// --- From the record to the slides ---------------------------------------------------------

/** A saved time in whole seconds, or 0 when it is missing or can't be used. */
const savedSeconds = (value: unknown): number =>
	typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_SECONDS
		? value
		: 0;

/**
 * The fields the settings had for the welcome song before the videos migration. A server without
 * it still has them; the slides read them then (see clipFromRecord).
 */
export interface LegacyWelcomeFields {
	welcome_video_id?: string;
	welcome_start?: number;
	welcome_end?: number;
}

/**
 * The welcome song the slides play: the settings' video (`welcome_video`, with
 * `expand.welcome_video` as findSettings loads it), played as clipOf (#lib/videos.ts) plays any
 * video. No video (as an empty one before), a video that is gone, or one that isn't a YouTube
 * video, plays the original song. Before the videos migration (no `welcome_video` field at all)
 * the old welcome_video_id / welcome_start / welcome_end are read the same way: a whole link typed
 * in the dashboard works too, an end that isn't after the start is left out (it plays on).
 */
export function clipFromRecord(
	record: (Partial<SettingsRecord> & LegacyWelcomeFields) | null | undefined
): VideoClip {
	if (!record) return { ...DEFAULT_WELCOME_CLIP };
	const clip =
		record.welcome_video !== undefined
			? record.welcome_video
				? clipOf(record.expand?.welcome_video)
				: null
			: clipOf({
					youtube_id: String(record.welcome_video_id ?? ''),
					start: record.welcome_start ?? 0,
					end: record.welcome_end ?? 0
				});
	return clip ?? { ...DEFAULT_WELCOME_CLIP };
}

/** Anything but 'monday' (e.g. never set) is Sunday, as before the Settings page. */
export const weekStartOf = (value: unknown): WeekStart =>
	value === 'monday' ? 'monday' : value === 'sunday' ? 'sunday' : DEFAULT_WEEK_START;

/**
 * What the slides use for a settings record (null: there is none, so the defaults). `fileUrl`
 * gives the address of a sound file stored on the record.
 */
export function settingsFromRecord(
	record: SettingsRecord | null | undefined,
	fileUrl: (record: SettingsRecord, file: string) => string
): AppSettings {
	const sounds: AppSettings['sounds'] = {};
	if (record) {
		for (const name of SOUND_NAMES) {
			const file = record[soundField(name)];
			if (record[offField(name)]) sounds[name] = null;
			else if (file) sounds[name] = fileUrl(record, file);
		}
	}
	return {
		welcomeClip: clipFromRecord(record),
		weekStartsOn: weekStartOf(record?.week_start),
		sounds
	};
}

export const sameClip = (a: VideoClip, b: VideoClip) =>
	a.id === b.id && (a.start || 0) === (b.start || 0) && (a.end || 0) === (b.end || 0);

const sameSounds = (a: AppSettings['sounds'], b: AppSettings['sounds']) =>
	SOUND_NAMES.every((name) => a[name] === b[name] && name in a === name in b);

/**
 * Puts `next` into `target` (appSettings): only the fields that changed are replaced, so a slide
 * that shows the welcome video doesn't reload it when only a sound changed.
 */
export function applySettings(target: AppSettings, next: AppSettings): void {
	if (!sameClip(target.welcomeClip, next.welcomeClip)) target.welcomeClip = { ...next.welcomeClip };
	if (target.weekStartsOn !== next.weekStartsOn) target.weekStartsOn = next.weekStartsOn;
	if (!sameSounds(target.sounds, next.sounds)) target.sounds = { ...next.sounds };
}

/** Whether the clip is the original welcome song. */
export const isOriginalClip = (clip: VideoClip) => sameClip(clip, DEFAULT_WELCOME_CLIP);

/** The Home tile: "Welcome song 0:22 · Weeks start on Sunday · 1 sound changed". */
export function settingsSummary(settings: AppSettings): string {
	const { start = 0, end = 0 } = settings.welcomeClip;
	const song =
		end > start
			? `Welcome song ${formatTime(end - start)}`
			: start
				? `Welcome song from ${formatTime(start)}`
				: 'Welcome song: the whole video';
	const week = `Weeks start on ${settings.weekStartsOn === 'monday' ? 'Monday' : 'Sunday'}`;
	const changed = SOUND_NAMES.filter((name) => name in settings.sounds).length;
	const sounds = changed === 0 ? 'Built-in sounds' : `${plural(changed, 'sound')} changed`;
	return [song, week, sounds].join(' · ');
}

// --- The Settings page's form --------------------------------------------------------------

/** What a sound plays: the built-in sound, the class's own file, or nothing. */
export type SoundChoice = 'default' | 'file' | 'off';

export interface SoundValue {
	choice: SoundChoice;
	/** The saved file's name ('' for none). It stays while the sound is off. */
	file: string;
	/** A file chosen on the page and not saved yet: a key for it ('' for none; the page keeps the File). */
	upload: string;
}

/**
 * A video link box with its times, text exactly as typed: what the welcome song's part of the
 * form was before the Videos list (now the "New video" form's; see VideoFormValues in
 * #lib/videos.ts).
 */
export interface VideoValues {
	/** A YouTube link or a bare video id. */
	video: string;
	/** m:ss (or seconds); '' from the start. */
	start: string;
	/** m:ss (or seconds); '' to the end of the video. */
	end: string;
}

export interface SettingsForm {
	/** The welcome song: a video of the Videos list (its id); '' plays the original song. */
	welcomeVideo: string;
	weekStart: WeekStart;
	sounds: Record<SoundName, SoundValue>;
}

export type SettingsField = 'welcomeVideo' | 'weekStart' | ReturnType<typeof soundField>;
export type SettingsErrors = FieldErrors<SettingsField>;

/** A saved time as the form shows it: m:ss, '' for none. */
const timeText = (seconds: unknown) => {
	const value = savedSeconds(seconds);
	return value ? formatTime(value) : '';
};

/** The original song, as a link box shows it. */
export function originalSong(): VideoValues {
	return {
		video: DEFAULT_WELCOME_CLIP.id,
		start: timeText(DEFAULT_WELCOME_CLIP.start),
		end: timeText(DEFAULT_WELCOME_CLIP.end)
	};
}

/** The form for a record (null: there is none, so the defaults). */
export function formFromRecord(record: SettingsRecord | null | undefined): SettingsForm {
	const sounds = {} as Record<SoundName, SoundValue>;
	for (const name of SOUND_NAMES) {
		const file = (record?.[soundField(name)] ?? '').trim();
		const choice: SoundChoice = record?.[offField(name)] ? 'off' : file ? 'file' : 'default';
		sounds[name] = { choice, file, upload: '' };
	}
	return {
		// '' (none, or a server without the videos migration): the original song plays
		welcomeVideo: record?.welcome_video ?? '',
		weekStart: weekStartOf(record?.week_start),
		sounds
	};
}

/** A deep copy (the page keeps the saved form and the edited one apart). */
export const copyForm = (form: SettingsForm): SettingsForm => ({
	...form,
	sounds: Object.fromEntries(SOUND_NAMES.map((name) => [name, { ...form.sounds[name] }])) as Record<
		SoundName,
		SoundValue
	>
});

/** The parts of the form that are saved and followed live on their own. */
export type FormPart = 'video' | 'weekStart' | SoundName;
export const FORM_PARTS: readonly FormPart[] = ['video', 'weekStart', ...SOUND_NAMES];

/** A part of the form, to compare (text without the spaces around it). */
function partOf(form: SettingsForm, part: FormPart): string {
	if (part === 'video') return form.welcomeVideo;
	if (part === 'weekStart') return form.weekStart;
	const { choice, file, upload } = form.sounds[part];
	// A saved file only counts while it is used (an unused one is removed when saving).
	return JSON.stringify([
		choice,
		choice === 'default' ? '' : file,
		choice === 'default' ? '' : upload
	]);
}

/** The parts that differ between two forms. */
export const changedParts = (a: SettingsForm, b: SettingsForm): FormPart[] =>
	FORM_PARTS.filter((part) => partOf(a, part) !== partOf(b, part));

/** Whether two forms are the same (ignoring spaces around text): nothing to save or discard. */
export const sameForm = (a: SettingsForm, b: SettingsForm) => changedParts(a, b).length === 0;

/** What a part is called in a message: "the welcome song", "the Right answer sound". */
export function partName(part: FormPart): string {
	if (part === 'video') return 'the welcome song';
	if (part === 'weekStart') return 'the first day of the week';
	const label = SOUNDS.find((sound) => sound.name === part)?.label ?? part;
	return `the “${label}” sound`;
}

/**
 * Settings saved in another window, while this page has its own changes: each part that wasn't
 * changed here takes the saved value (`updated` lists the ones that differ); a part changed here
 * keeps its value (`kept` lists those that were changed there too, to something else). A sound
 * changed here learns the saved file's name, so the page always knows what is stored.
 */
export function mergeSaved(
	saved: SettingsForm,
	values: SettingsForm,
	remote: SettingsForm
): { values: SettingsForm; updated: FormPart[]; kept: FormPart[] } {
	const next = copyForm(values);
	const updated: FormPart[] = [];
	const kept: FormPart[] = [];
	for (const part of FORM_PARTS) {
		const changedHere = partOf(values, part) !== partOf(saved, part);
		const changedThere = partOf(remote, part) !== partOf(saved, part);
		if (!changedHere) {
			if (changedThere) updated.push(part);
			if (part === 'video') next.welcomeVideo = remote.welcomeVideo;
			else if (part === 'weekStart') next.weekStart = remote.weekStart;
			else next.sounds[part] = { ...remote.sounds[part] };
		} else {
			// Both changed it, differently (the same change in both is nothing to keep).
			if (changedThere && partOf(values, part) !== partOf(remote, part)) kept.push(part);
			if (part !== 'video' && part !== 'weekStart')
				next.sounds[part].file = remote.sounds[part].file;
		}
	}
	return { values: next, updated, kept };
}

const pickVideo = ({ video, start, end }: VideoValues): VideoValues => ({ video, start, end });

/** What the hint under the link box says about the start and end. */
export type TimesNote =
	/** nothing to say */
	| ''
	/** they come from the link (its t=, start= or end=) */
	| 'link'
	/** they were cleared: they were for another video */
	| 'reset'
	/** both: the old ones were cleared and the link gave new ones */
	| 'reset-link'
	/** the link has a time, but a time set before stays (the box wasn't empty) */
	| 'unused'
	/** the time the link gave was taken out of the box: the link has none now */
	| 'removed';

/**
 * Where the start and end came from, for the link box:
 * - `timesFor`: the video they belong to ('' when none). A link to another video clears them.
 * - `start`, `end`: what the link put in that box ('' where it put nothing, or where the time was
 *   typed by hand since). A time the link put there keeps following the link, so typing
 *   `?t=45` key by key ends on 0:45, not on the 0:04 of `?t=4`.
 * - `note`: what the hint says about them.
 */
export interface TimesState {
	timesFor: string;
	start: string;
	end: string;
	note: TimesNote;
}

/** The times as they are loaded (or reset): they belong to the video in `video`, set by hand. */
export const timesState = (video: string): TimesState => ({
	timesFor: videoIdOf(video),
	start: '',
	end: '',
	note: ''
});

/**
 * Typing or pasting into the link box. A link to another video than the one the times belong to
 * clears them (`reset`). Then a time in the link (t= or start=, and end=) goes into a box that is
 * empty or still holds what the link put there; a time set any other way stays (the note says
 * the link's isn't used). A time the link put there goes again when it is taken out of the link.
 * While the text isn't a link (half typed), nothing else changes.
 */
export function withVideoText(
	values: VideoValues,
	text: string,
	state: TimesState
): { values: VideoValues; state: TimesState } {
	const next = { ...pickVideo(values), video: text };
	const parsed = parseYouTube(text);
	if (parsed.kind !== 'video') return { values: next, state };
	const link = { start: state.start, end: state.end };
	let reset = false;
	if (state.timesFor && state.timesFor !== parsed.id) {
		reset = !!(next.start.trim() || next.end.trim());
		next.start = next.end = link.start = link.end = '';
	}
	let fromLink = false;
	let unused = false;
	let removed = false;
	for (const field of ['start', 'end'] as const) {
		const seconds = parsed[field];
		const current = next[field].trim();
		const followsLink = !!current && current === link[field];
		if (seconds !== undefined) {
			if (!current || followsLink) {
				next[field] = link[field] = formatTime(seconds);
				fromLink = true;
			} else unused = true;
		} else if (followsLink) {
			next[field] = link[field] = '';
			removed = true;
		}
	}
	return {
		values: next,
		state: {
			timesFor: parsed.id,
			...link,
			note: noteAfter(state.note, reset, fromLink, unused, removed)
		}
	};
}

/** What the hint says after the link changed (a note about something earlier stays). */
function noteAfter(
	before: TimesNote,
	reset: boolean,
	fromLink: boolean,
	unused: boolean,
	removed: boolean
): TimesNote {
	const cleared = before === 'reset' || before === 'reset-link';
	if (reset) return fromLink ? 'reset-link' : 'reset';
	if (fromLink) return cleared ? 'reset-link' : 'link';
	if (unused) return 'unused';
	if (removed) return 'removed';
	if (cleared) return 'reset';
	return before === 'removed' ? 'removed' : '';
}

/**
 * Typing a time by hand: it stays when the link changes, and from now on the times belong to the
 * video in the link box (see timesOwner).
 */
export function withTypedTime(
	state: TimesState,
	field: 'start' | 'end',
	videoText: string
): TimesState {
	return { ...state, timesFor: timesOwner(videoText, state.timesFor), [field]: '', note: '' };
}

/**
 * The video that times typed by hand belong to: the one in the link box ('' when it is empty; a
 * half-typed link keeps the video they belonged to).
 */
export function timesOwner(videoText: string, timesFor: string): string {
	const parsed = parseYouTube(videoText);
	if (parsed.kind === 'video') return parsed.id;
	return parsed.kind === 'empty' ? '' : timesFor;
}

/** A saved video that can't be read as one (e.g. typed in the dashboard), else ''. */
export function oddVideo(text: string): string {
	const value = text.trim();
	return value && parseYouTube(value).kind === 'invalid' ? value : '';
}

/** The video the times in a form belong to, when it is first shown. */
export function videoIdOf(text: string): string {
	const parsed = parseYouTube(text);
	return parsed.kind === 'video' ? parsed.id : text.trim();
}

/** Whether the form's song is the original one. */
export function isOriginalSong(values: VideoValues): boolean {
	const clip = clipFromValues(values);
	return !!clip && isOriginalClip(clip);
}

/** The clip the form's welcome song plays, or null while the link or a time can't be read. */
export function clipFromValues(values: VideoValues): VideoClip | null {
	const parsed = parseYouTube(values.video);
	if (parsed.kind !== 'video') return null;
	const start = values.start.trim() ? parseTime(values.start) : 0;
	const end = values.end.trim() ? parseTime(values.end) : 0;
	if (start === undefined || end === undefined || start > MAX_SECONDS || end > MAX_SECONDS)
		return null;
	const clip: VideoClip = { id: parsed.id };
	if (start) clip.start = start;
	// an end of 0:00 is no end, as when it is saved: it plays to the end of the video
	if (end) {
		if (end <= start) return null;
		clip.end = end;
	}
	return clip;
}

const TIME_HELP = 'Use minutes and seconds, like 3:21 (or just seconds, like 201).';
const TOO_LONG = `Times can be up to 24 hours (${formatTime(MAX_SECONDS)}).`;

/**
 * Checks a video link box (`saved`: as saved; it is only checked once it is changed, so an odd
 * value saved long ago doesn't stop the rest from being saved: it is kept as it is). The "New
 * video" form checks its own (validateVideoForm in #lib/videos.ts).
 */
export function validateVideoValues(
	values: VideoValues,
	saved?: VideoValues
): FieldErrors<keyof VideoValues> {
	const errors: FieldErrors<keyof VideoValues> = {};
	const edited = (field: keyof VideoValues) =>
		!saved || values[field].trim() !== saved[field].trim();

	if (edited('video')) {
		const parsed = parseYouTube(values.video);
		if (parsed.kind === 'empty')
			errors.video = 'Please paste a YouTube link, or choose “Use the original song”.';
		else if (parsed.kind === 'invalid')
			errors.video = "That doesn't look like a YouTube link or video ID.";
	}

	if (edited('start') || edited('end')) {
		const from = parseTime(values.start);
		const to = parseTime(values.end);
		if (values.start.trim() && from === undefined) errors.start = TIME_HELP;
		else if (from !== undefined && from > MAX_SECONDS) errors.start = TOO_LONG;
		if (values.end.trim() && to === undefined) errors.end = TIME_HELP;
		else if (to !== undefined && to > MAX_SECONDS) errors.end = TOO_LONG;
		// 0:00 is no end (to the end of the video), as the preview and the slides play it
		else if (to && from !== undefined && to <= from)
			errors.end = `The end must be after the start (${formatTime(from)}).`;
	}
	return errors;
}

/** Checks the form. (The welcome song is a video picked from the Videos list: nothing to check.) */
export function validateSettings(values: SettingsForm): SettingsErrors {
	const errors: SettingsErrors = {};

	if (values.weekStart !== 'sunday' && values.weekStart !== 'monday')
		errors.weekStart = 'Please choose Sunday or Monday.';

	for (const name of SOUND_NAMES) {
		const sound = values.sounds[name];
		if (sound.choice === 'file' && !sound.file && !sound.upload)
			errors[soundField(name)] = 'Please choose a sound file, or pick Default or Off.';
	}
	return errors;
}

/** The record's fields the form saves (not the files: see fileChanges). */
export type SettingsFields = Required<Pick<SettingsRecord, 'welcome_video' | 'week_start'>> &
	Record<ReturnType<typeof offField>, boolean>;

/** The record fields for valid form values (run validateSettings first). */
export function fieldsFromForm(values: SettingsForm): SettingsFields {
	const fields = {
		welcome_video: values.welcomeVideo,
		week_start: values.weekStart
	} as SettingsFields;
	for (const name of SOUND_NAMES) fields[offField(name)] = values.sounds[name].choice === 'off';
	return fields;
}

/**
 * The sound files to send: 'upload' the file chosen on the page (also while the sound is off, so
 * it is there to turn back on), 'remove' the saved one (the sound is back to the default).
 */
export function fileChanges(values: SettingsForm): Partial<Record<SoundName, 'upload' | 'remove'>> {
	const changes: Partial<Record<SoundName, 'upload' | 'remove'>> = {};
	for (const name of SOUND_NAMES) {
		const { choice, file, upload } = values.sounds[name];
		if (choice !== 'default' && upload) changes[name] = 'upload';
		else if (choice === 'default' && file) changes[name] = 'remove';
	}
	return changes;
}

/** PocketBase field names -> form fields, for its validation errors. */
export const SETTINGS_FIELD_OF: Record<string, SettingsField> = {
	welcome_video: 'welcomeVideo',
	week_start: 'weekStart',
	...Object.fromEntries(SOUND_NAMES.map((name) => [soundField(name), soundField(name)]))
};

/** The weekday names the calendar shows, in its order. */
export function weekdayOrder(weekStart: WeekStart): string[] {
	const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
	return weekStart === 'monday' ? [...days.slice(1), days[0]] : days;
}
