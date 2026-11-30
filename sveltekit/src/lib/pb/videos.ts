// PocketBase access for the Videos list (migration 1795344912_videos.js): list, create, update and
// delete videos, what uses one, and the presenter's map of them. Pure helpers (what plays, names,
// usage words, the form) are in #lib/videos.ts. The request options are explained in requests.ts.
import { isNotFound, pb } from '#lib/pb/index.ts';
import { writeOptions } from './requests.ts';
import type { Person, QuestionRecord, SettingsRecord, VideoRecord } from './types.ts';
import { VIDEOS, type VideoFields, type VideoUsage } from '#lib/videos.ts';

/** A read gives up after this long (the presenter then shows what it has). */
const READ_TIMEOUT_MS = 10_000;

/** PocketBase has no videos collection: the migration 1795344912_videos.js isn't applied. */
export class VideosMissingError extends Error {
	constructor(cause: unknown) {
		super(
			"PocketBase has no Videos list yet: the migration 1795344912_videos.js isn't applied (see DEPLOY.md)",
			{ cause }
		);
		this.name = 'VideosMissingError';
	}
}

/**
 * Every video, sorted by name like the other lists. Throws VideosMissingError without the
 * migration, and PocketBase's error when it can't be reached. For a LiveList:
 * `new LiveList({ collection: VIDEOS, load: listVideos, doing: 'load the videos' })`.
 */
export async function listVideos(): Promise<VideoRecord[]> {
	try {
		return await pb.collection(VIDEOS).getFullList<VideoRecord>({ sort: 'name', requestKey: null });
	} catch (error) {
		if (isNotFound(error)) throw new VideosMissingError(error);
		throw error;
	}
}

/**
 * Every video by id, for the presenter (it keeps the map live with applyVideoEvent from
 * #lib/videos.ts). Empty without the migration (people then still have their old video fields,
 * which personClip reads), so the presenter opens either way. Throws when PocketBase can't be
 * reached, like the presenter's other loads.
 */
export async function getVideoMap(): Promise<Map<string, VideoRecord>> {
	try {
		const videos = await pb.collection(VIDEOS).getFullList<VideoRecord>({
			sort: 'name',
			requestKey: null,
			signal: AbortSignal.timeout(READ_TIMEOUT_MS)
		});
		return new Map(videos.map((video) => [video.id, video]));
	} catch (error) {
		if (isNotFound(error)) return new Map();
		throw error;
	}
}

/**
 * Adds a video (run validateVideoForm and videoFieldsFromForm first). PocketBase refuses a name
 * another video has, not counting upper and lower case (`validation_not_unique` on `name`).
 */
export function createVideo(fields: VideoFields): Promise<VideoRecord> {
	return pb.collection(VIDEOS).create<VideoRecord>(fields, writeOptions());
}

export function updateVideo(id: string, fields: Partial<VideoFields>): Promise<VideoRecord> {
	return pb.collection(VIDEOS).update<VideoRecord>(id, fields, writeOptions());
}

/**
 * Permanent. PocketBase takes the video off whatever used it (people's `video`, the settings'
 * `welcome_video`, questions' `video` are cleared, none of them required; checked on 0.26.6),
 * and every open screen gets those records' updates and the video's delete live, in no set order
 * (so a screen must cope with either first: look a video up, and take one it can't find as none).
 * A person then has no welcome video, the guests hear the original song again, and a question
 * shows nothing. Say what uses it first (videoUsage, usageText).
 */
export function deleteVideo(id: string): Promise<boolean> {
	return pb.collection(VIDEOS).delete(id, writeOptions());
}

/**
 * The records of `collection` that match `filter` (only `fields`, sorted by `sort`), or [] when the
 * collection doesn't exist.
 */
async function using<T>(
	collection: string,
	filter: string,
	fields: string,
	sort?: string
): Promise<T[]> {
	try {
		return await pb
			.collection(collection)
			.getFullList<T>({ filter, fields, ...(sort && { sort }), ...writeOptions() });
	} catch (error) {
		if (isNotFound(error)) return []; // e.g. no questions before the questions migration
		throw error;
	}
}

/**
 * What uses a video right now (the delete confirm: "Used by Bluey, Ms. Kay, the welcome song and
 * 2 questions"; see usageText). Gives up like a save; throws when PocketBase can't be reached.
 */
export async function videoUsage(id: string): Promise<VideoUsage> {
	const [people, settings, questions] = await Promise.all([
		using<Pick<Person, 'id' | 'name' | 'title'>>(
			'people',
			pb.filter('video = {:id}', { id }),
			'id,name,title',
			'name'
		),
		using<Pick<SettingsRecord, 'id'>>('settings', pb.filter('welcome_video = {:id}', { id }), 'id'),
		using<Pick<QuestionRecord, 'id' | 'text'>>(
			'questions',
			pb.filter('video = {:id}', { id }),
			'id,text',
			'text'
		)
	]);
	return { people, welcome: settings.length > 0, questions };
}
