// The Videos list (pure, so it can be tested): YouTube clips that people (their welcome video),
// the settings (the guests' welcome song) and questions point at. See the migration
// 1795344912_videos.js and VideoRecord in #lib/pb/types.ts; PocketBase access is in
// #lib/pb/videos.ts, and the overview for the editors and the slides in
// #lib/videos-and-questions.md.
//
// - What the slides play: clipOf (a video), personClip (a person's), and the settings' welcome song
//   (clipFromRecord in #lib/settings/settings.ts).
// - Names: unique, not counting upper and lower case or spaces around them (nameKey). clipName
//   and uniqueName suggest one ("Bluey's video", "Bluey's video 2"), as the migration names them.
// - Usage: what points at a video ("Used by Bluey, Ms. Kay, the welcome song and 2 questions").
// - The "New video" / edit form: its values, checks and the fields it saves.
import { plural } from '#lib/editor/list.ts';
import type { FieldErrors } from '#lib/editor/form.ts';
import { joinWords } from '#lib/icons/icons.ts';
import type { Person, QuestionRecord, SettingsRecord, VideoRecord } from '#lib/pb/types.ts';
import { displayName } from '#lib/people/people.ts';
import { MAX_SECONDS, formatTime, parseTypedTime, parseYouTube } from '#lib/people/youtube.ts';
import { searchByText } from '#lib/search.ts';
import type { VideoClip } from '#lib/slides/attendance/video.ts';

/** The collection. */
export const VIDEOS = 'videos';

/** The longest name a video can have (the migration's limit). */
export const MAX_VIDEO_NAME = 100;

/** The Settings page's suggested name for the welcome song (the migration's name for it). */
export const WELCOME_SONG_NAME = 'Welcome song';

// --- What plays ----------------------------------------------------------------------------

/** A saved time in whole seconds, or 0 when it is missing or can't be used (as the slides read it). */
const savedSeconds = (value: unknown): number =>
	typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_SECONDS
		? value
		: 0;

/**
 * The YouTube video id a video plays: its `youtube_id` when it is one (a whole YouTube link, e.g.
 * typed in the dashboard, works too), else '' (an odd id moved by the migration: "Not a YouTube
 * video").
 */
export function youtubeIdOf(video: Pick<VideoRecord, 'youtube_id'> | null | undefined): string {
	const parsed = parseYouTube(String(video?.youtube_id ?? ''));
	return parsed.kind === 'video' ? parsed.id : '';
}

/** Whether the video is a YouTube video the slides can play (the Videos page marks the others). */
export const isYouTubeVideo = (video: Pick<VideoRecord, 'youtube_id'> | null | undefined) =>
	youtubeIdOf(video) !== '';

/**
 * What the slides play for a video, or null when there is nothing to play (no video, or an id that
 * isn't a YouTube video). Times that are 0, not whole seconds, or more than 24 hours are left out,
 * and so is an end that isn't after the start (it plays on to the end), as the welcome song always
 * did.
 */
export function clipOf(
	video: Pick<VideoRecord, 'youtube_id' | 'start' | 'end'> | null | undefined
): VideoClip | null {
	const id = youtubeIdOf(video);
	if (!id || !video) return null;
	const start = savedSeconds(video.start);
	const end = savedSeconds(video.end);
	const clip: VideoClip = { id };
	if (start) clip.start = start;
	if (end > start) clip.end = end;
	return clip;
}

/**
 * The fields a person had before the videos migration. A server without it still has them; the
 * slides read them then (see personClip).
 */
export interface LegacyVideoFields {
	video_id?: string;
	video_start?: number;
	video_end?: number;
}

/**
 * What the attendance pages play for a person, or null for none: their `video`, looked up in
 * `videos` (the presenter's live map of the Videos list; or `person.expand.video`). A link to a
 * video that isn't in the map (just deleted) is none. Before the videos migration (no `video`
 * field at all), their old video_id / video_start / video_end.
 */
export function personClip(
	person: (Pick<Person, 'video' | 'expand'> & LegacyVideoFields) | null | undefined,
	videos: ReadonlyMap<string, VideoRecord>
): VideoClip | null {
	if (!person) return null;
	if (person.video !== undefined) {
		if (!person.video) return null;
		return clipOf(videos.get(person.video) ?? person.expand?.video);
	}
	if (!person.video_id) return null;
	return clipOf({
		youtube_id: person.video_id,
		start: person.video_start ?? 0,
		end: person.video_end ?? 0
	});
}

/**
 * Whether a person has a welcome video set (the People list's "video" / "no video"): their `video`,
 * or before the videos migration their old video_id.
 */
export function hasVideo(person: Pick<Person, 'video'> & LegacyVideoFields): boolean {
	return person.video !== undefined ? !!person.video : !!person.video_id?.trim();
}

/** Where a video's thumbnail is (YouTube's; it needs the internet), or '' for an odd id. */
export function thumbnailUrl(video: Pick<VideoRecord, 'youtube_id'> | null | undefined): string {
	const id = youtubeIdOf(video);
	return id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg` : '';
}

/**
 * The clip's times as the lists show them: "0:15 to 0:45", "from 1:20", "0:00 to 0:24", or "the
 * whole video", read as the slides play them (see clipOf).
 */
export function clipTimes(video: Pick<VideoRecord, 'start' | 'end'>): string {
	const start = savedSeconds(video.start);
	const end = savedSeconds(video.end);
	if (end > start) return `${formatTime(start)} to ${formatTime(end)}`;
	return start ? `from ${formatTime(start)}` : 'the whole video';
}

/** How long the clip plays ("0:22"), or '' when it plays to the end of the video. */
export function clipLength(video: Pick<VideoRecord, 'start' | 'end'>): string {
	const start = savedSeconds(video.start);
	const end = savedSeconds(video.end);
	return end > start ? formatTime(end - start) : '';
}

// --- Names ---------------------------------------------------------------------------------

/** A name as the unique index compares it: no spaces around it, any case. */
export const nameKey = (name: string) => name.trim().toLowerCase();

/** The first `length` characters of a text (counted as PocketBase counts them), no space after. */
const cut = (text: string, length: number) => Array.from(text).slice(0, length).join('').trimEnd();

/**
 * "<owner>'s video", within MAX_VIDEO_NAME characters (a long name is shortened), or "Video" for
 * an empty one. The People editor's suggestion for a person: clipName(displayName(person)); the
 * migration names each person's clip the same way.
 */
export function clipName(owner: string): string {
	const shown = owner.trim();
	return shown ? `${cut(shown, MAX_VIDEO_NAME - "'s video".length)}'s video` : 'Video';
}

/** The Questions editor's suggestion: the question's text, shortened to fit ("Video" for none). */
export const questionVideoName = (text: string) => cut(text.trim(), MAX_VIDEO_NAME) || 'Video';

/** "<name> <number>", shortened to leave room for the number within MAX_VIDEO_NAME characters. */
export function numberedName(name: string, number: number): string {
	const suffix = ` ${number}`;
	return `${cut(name.trim(), MAX_VIDEO_NAME - suffix.length) || 'Video'}${suffix}`;
}

/**
 * `name` if no name in `taken` is the same (not counting case and spaces around it), else the
 * first free "<name> 2", "<name> 3"... as the migration numbers them. For suggestions: pass every
 * video's name (except the one being edited).
 */
export function uniqueName(name: string, taken: Iterable<string>): string {
	const keys = new Set(Array.from(taken, nameKey));
	const base = cut(name.trim(), MAX_VIDEO_NAME) || 'Video';
	if (!keys.has(nameKey(base))) return base;
	let number = 2;
	while (keys.has(nameKey(numberedName(base, number)))) number++;
	return numberedName(base, number);
}

/** The video (other than `exceptId`) that already has this name, if any. */
export function videoNamed(
	videos: readonly Pick<VideoRecord, 'id' | 'name'>[],
	name: string,
	exceptId = ''
) {
	const key = nameKey(name);
	return videos.find((video) => video.id !== exceptId && nameKey(video.name) === key);
}

// --- The list ------------------------------------------------------------------------------

/** The videos whose name has `text` in it (see searchByText), in the order given. */
export const searchVideos = <T extends Pick<VideoRecord, 'name'>>(
	videos: readonly T[],
	text: string
) => searchByText(videos, text, (video) => video.name);

/**
 * A realtime event on `videos`, applied to a map of the Videos list by id (the presenter keeps
 * one live): a new Map, the old one is left as it is.
 */
export function applyVideoEvent(
	videos: ReadonlyMap<string, VideoRecord>,
	action: string,
	record: VideoRecord
): Map<string, VideoRecord> {
	const next = new Map(videos);
	if (action === 'delete') next.delete(record.id);
	else if (action === 'create' || action === 'update') next.set(record.id, record);
	return next;
}

// --- What uses a video ---------------------------------------------------------------------

/** What points at one video. */
export interface VideoUsage {
	/** the people whose welcome video it is, by name */
	people: Pick<Person, 'id' | 'name' | 'title'>[];
	/** it is the guests' welcome song (the settings) */
	welcome: boolean;
	/** the questions that show it */
	questions: Pick<QuestionRecord, 'id' | 'text'>[];
}

export const NO_USAGE: Readonly<VideoUsage> = Object.freeze({
	people: [],
	welcome: false,
	questions: []
});

/** How many things use the video. */
export const usageCount = (usage: VideoUsage) =>
	usage.people.length + (usage.welcome ? 1 : 0) + usage.questions.length;

/** The most people a usage line names; the others are counted ("and 3 other people"). */
export const NAMED_PEOPLE = 4;

/**
 * What uses a video, in words: ["Bluey", "Ms. Kay", "the welcome song", "2 questions"]. At most
 * NAMED_PEOPLE people are named ("3 other people" for the rest); nothing for an unused video.
 */
export function usageParts(usage: VideoUsage): string[] {
	const names = usage.people.map((person) => displayName(person));
	const parts = names.slice(0, NAMED_PEOPLE);
	const others = names.length - parts.length;
	if (others > 0) parts.push(plural(others, 'other person', 'other people'));
	if (usage.welcome) parts.push('the welcome song');
	if (usage.questions.length > 0) parts.push(plural(usage.questions.length, 'question'));
	return parts;
}

/**
 * "Used by Bluey, Ms. Kay, the welcome song and 2 questions", or '' when nothing uses it. The
 * delete confirm says it, then that deleting takes the video off them.
 */
export function usageText(usage: VideoUsage): string {
	const parts = usageParts(usage);
	return parts.length ? `Used by ${joinWords(parts)}` : '';
}

/**
 * Every video's usage, from the lists a page already has (people, the settings record, the
 * questions), by video id. Videos nothing uses aren't in the map (use NO_USAGE). People are in the
 * order given (the app lists them by name).
 */
export function videoUses(
	people: readonly Pick<Person, 'id' | 'name' | 'title' | 'video'>[],
	settings: Pick<SettingsRecord, 'welcome_video'> | null | undefined,
	questions: readonly Pick<QuestionRecord, 'id' | 'text' | 'video'>[] = []
): Map<string, VideoUsage> {
	const uses = new Map<string, VideoUsage>();
	const of = (id: string) => {
		let usage = uses.get(id);
		if (!usage) uses.set(id, (usage = { people: [], welcome: false, questions: [] }));
		return usage;
	};
	for (const person of people)
		if (person.video)
			of(person.video).people.push({ id: person.id, name: person.name, title: person.title });
	if (settings?.welcome_video) of(settings.welcome_video).welcome = true;
	for (const question of questions)
		if (question.video) of(question.video).questions.push({ id: question.id, text: question.text });
	return uses;
}

// --- The "New video" and edit form ---------------------------------------------------------

/**
 * The form while the teacher types: text exactly as typed. `video`, `start` and `end` are the same
 * as the Settings page's link box had (VideoValues in #lib/settings/settings.ts), so its helpers
 * (withVideoText, withTypedTime, timesState: times taken from a pasted link) work on it too.
 */
export interface VideoFormValues {
	/** a YouTube link or a bare video id */
	video: string;
	/** m:ss (or seconds); '' from the start */
	start: string;
	/** m:ss (or seconds); '' to the end of the video */
	end: string;
	name: string;
}

export type VideoFormField = keyof VideoFormValues;
export type VideoFormErrors = FieldErrors<VideoFormField>;

/** The record fields the form saves. */
export type VideoFields = Pick<VideoRecord, 'name' | 'youtube_id' | 'start' | 'end'>;

/** A new video's form (e.g. `{ name: clipName('Bluey') }` as the suggestion). */
export function emptyVideoForm(preset: Partial<VideoFormValues> = {}): VideoFormValues {
	return { video: '', start: '', end: '', name: '', ...preset };
}

/** A saved time as the form shows it: m:ss, '' for none. */
const timeText = (seconds: unknown) => {
	const value = savedSeconds(seconds);
	return value ? formatTime(value) : '';
};

/** The form for a saved video. */
export function videoFormFrom(video: VideoRecord): VideoFormValues {
	return {
		video: video.youtube_id ?? '',
		start: timeText(video.start),
		end: timeText(video.end),
		name: video.name ?? ''
	};
}

const TIME_HELP = 'Use minutes and seconds, like 3:21 (or just seconds, like 201).';
const TOO_LONG = `Times can be up to 24 hours (${formatTime(MAX_SECONDS)}).`;

/**
 * Checks the form. `videos`: the Videos list (a name must not be taken by another video).
 * `saved`: the video being edited, if any: its link is only checked once it is changed, so an odd
 * id moved by the migration doesn't stop a rename (it is kept as it is).
 */
export function validateVideoForm(
	values: VideoFormValues,
	videos: readonly Pick<VideoRecord, 'id' | 'name'>[],
	saved?: Pick<VideoRecord, 'id' | 'youtube_id'> | null
): VideoFormErrors {
	const errors: VideoFormErrors = {};
	const name = values.name.trim();
	if (!name) errors.name = 'Please give the video a name.';
	else if (Array.from(name).length > MAX_VIDEO_NAME)
		errors.name = `A name can be at most ${MAX_VIDEO_NAME} characters.`;
	else {
		const other = videoNamed(videos, name, saved?.id);
		if (other) errors.name = `There is already a video called “${other.name}”.`;
	}

	const keptOdd = !!saved && values.video.trim() === (saved.youtube_id ?? '').trim();
	const parsed = parseYouTube(values.video);
	if (parsed.kind === 'empty') errors.video = 'Please paste a YouTube link or video ID.';
	else if (parsed.kind === 'invalid' && !keptOdd)
		errors.video = "That doesn't look like a YouTube link or video ID.";

	const from = parseTypedTime(values.start);
	const to = parseTypedTime(values.end);
	if (values.start.trim() && from === undefined) errors.start = TIME_HELP;
	else if (from !== undefined && from > MAX_SECONDS) errors.start = TOO_LONG;
	if (values.end.trim() && to === undefined) errors.end = TIME_HELP;
	else if (to !== undefined && to > MAX_SECONDS) errors.end = TOO_LONG;
	// 0:00 is no end (to the end of the video), as the slides play it
	else if (to && from !== undefined && to <= from)
		errors.end = `The end must be after the start (${formatTime(from)}).`;
	return errors;
}

/** The record fields for valid form values (run validateVideoForm first). */
export function videoFieldsFromForm(values: VideoFormValues): VideoFields {
	const parsed = parseYouTube(values.video);
	return {
		name: values.name.trim(),
		// an odd saved id only gets past validateVideoForm unchanged: it is kept as it was
		youtube_id: parsed.kind === 'video' ? parsed.id : values.video.trim(),
		start: parseTypedTime(values.start) ?? 0,
		end: parseTypedTime(values.end) ?? 0
	};
}

/** What the form's preview plays, or null while the link or a time can't be used. */
export function clipFromForm(values: VideoFormValues): VideoClip | null {
	const parsed = parseYouTube(values.video);
	if (parsed.kind !== 'video') return null;
	const start = values.start.trim() ? parseTypedTime(values.start) : 0;
	const end = values.end.trim() ? parseTypedTime(values.end) : 0;
	if (start === undefined || end === undefined || start > MAX_SECONDS || end > MAX_SECONDS)
		return null;
	const clip: VideoClip = { id: parsed.id };
	if (start) clip.start = start;
	if (end) {
		if (end <= start) return null;
		clip.end = end;
	}
	return clip;
}

/** PocketBase field names -> form fields, for its validation errors (describeError's fieldOf). */
export const VIDEO_FIELD_OF: Record<string, VideoFormField> = {
	name: 'name',
	youtube_id: 'video',
	start: 'start',
	end: 'end'
};
