// The Videos list's editors (pure, so it can be tested): what the VideoPicker (People, Settings,
// Questions) and the Videos page (/videos) say and suggest. What a video plays, its names, its
// usage and the "New video" form's checks are in #lib/videos.ts; PocketBase access in
// #lib/pb/videos.ts.
import { validationCodes } from '#lib/editor/errors.ts';
import { compareByName, plural } from '#lib/editor/list.ts';
import { joinWords } from '#lib/icons/icons.ts';
import type { VideoRecord } from '#lib/pb/types.ts';
import { displayName } from '#lib/people/people.ts';
import { formatTime } from '#lib/people/youtube.ts';
import { clipLength, clipTimes, nameKey, uniqueName, type VideoUsage } from '#lib/videos.ts';

/** The videos in the lists' order: by name as PocketBase sorts it (listVideos), then by id. */
export const sortVideos = <T extends Pick<VideoRecord, 'id' | 'name'>>(videos: readonly T[]): T[] =>
	[...videos].sort(compareByName);

/**
 * The name the "New video" form starts with: `base` (e.g. clipName('Bluey'), "Welcome song", a
 * question's text), numbered when another video has it ("Bluey's video 2").
 */
export const suggestedName = (base: string, videos: readonly Pick<VideoRecord, 'name'>[]) =>
	uniqueName(
		base,
		videos.map((video) => video.name)
	);

/**
 * The name for "New video" from the lookup: what was searched for, when no video's name has it
 * (the teacher looked for one that isn't there yet), else the suggestion.
 */
export function newVideoName(
	search: string,
	found: number,
	suggestion: string,
	videos: readonly Pick<VideoRecord, 'name'>[]
): string {
	const typed = search.replace(/\s+/g, ' ').trim();
	return typed && found === 0 ? suggestedName(typed, videos) : suggestion;
}

/**
 * The form's Save with a "New video" typed in the picker and not saved: the form saves it first
 * and uses it. Said when it couldn't be (the new video's own message says why).
 */
export const NEW_VIDEO_NOT_SAVED =
	"The new video isn't saved yet: see what it says, then save again (or Cancel the new video).";

/** A chosen video that was deleted (on the Videos page, or in another window) before saving. */
export const VIDEO_DELETED =
	'This video was deleted (on the Videos page). Choose another one, or remove it.';

/**
 * PocketBase's error for a video field (`field`: 'video', 'welcome_video'), in a teacher's words:
 * a video deleted after it was chosen ("Failed to find all relation records with the provided
 * ids.") is VIDEO_DELETED; any other as PocketBase put it (`described`, from describeError).
 */
export function videoFieldError(
	error: unknown,
	field: string,
	described: string | undefined
): string | undefined {
	return validationCodes(error)[field] === 'validation_missing_rel_records'
		? VIDEO_DELETED
		: described;
}

/**
 * A video's name at the end of a sentence, with `mark` after it unless the name already ends a
 * sentence. A question's video is named after the question ("Can you hop like a frog?"), so a
 * name often ends in a question mark: "Delete Can you hop like a frog?", not "…frog??", and
 * "Deleted Can you hop like a frog? It was taken off …", not "…frog?. It was…".
 */
export const endSentence = (name: string, mark: '.' | '?') =>
	/[.?!…？！]$/.test(name.trim()) ? name : `${name}${mark}`;

/** Whether a video has exactly this name (any case, spaces around it don't count). */
export const hasName = (video: Pick<VideoRecord, 'name'>, name: string) =>
	nameKey(video.name) === nameKey(name);

/**
 * The clip's times for a row: "0:14 to 0:36 (0:22)", "from 1:20", "the whole video".
 */
export function clipLine(video: Pick<VideoRecord, 'start' | 'end'>): string {
	const length = clipLength(video);
	const times = clipTimes(video);
	return length ? `${times} (${length})` : times;
}

/** What "Plays for …" says under a preview, for a clip's start and end (end 0: to the end). */
export function playsFor(start = 0, end = 0): string {
	if (end > start)
		return `Plays for ${formatTime(end - start)}, from ${formatTime(start)} to ${formatTime(end)}.`;
	if (start) return `Plays from ${formatTime(start)} to the end of the video.`;
	return 'Plays the whole video.';
}

/**
 * What deleting a video does to what uses it, in words: "Bluey and Ms. Kay have no welcome video
 * any more", "the guests hear the original song again", "2 questions show no video". Empty when
 * nothing uses it.
 */
export function deleteEffects(usage: VideoUsage): string[] {
	const effects: string[] = [];
	const people = usage.people.map((person) => displayName(person));
	if (people.length === 1) effects.push(`${people[0]} has no welcome video any more`);
	else if (people.length > 1)
		effects.push(
			`${people.length <= 4 ? joinWords(people) : plural(people.length, 'person', 'people')} have no welcome video any more`
		);
	if (usage.welcome) effects.push('the guests hear the original welcome song again');
	if (usage.questions.length === 1) effects.push('1 question shows no video');
	else if (usage.questions.length > 1)
		effects.push(`${plural(usage.questions.length, 'question')} show no video`);
	return effects;
}
