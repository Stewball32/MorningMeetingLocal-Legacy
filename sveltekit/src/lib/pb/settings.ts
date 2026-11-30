// PocketBase access for the class's settings: the one `settings` record (key 'class'), read by the
// slides (#lib/settings/follow.ts), the Home tile and the Settings page (/settings), which saves
// it. The request options are explained in requests.ts.
import { isNotFound, isNotUnique, pb } from '#lib/pb/index.ts';
import { recordFileUrl, writeOptions } from './requests.ts';
import type { SettingsRecord } from './types.ts';
import { SETTINGS_KEY, type SettingsFields } from '#lib/settings/settings.ts';
import type { SoundName } from '#lib/settings/app-settings.svelte.ts';

export const SETTINGS = 'settings';

/** A read gives up after this long (the slides then keep what they have). */
const READ_TIMEOUT_MS = 10_000;

/**
 * The welcome song comes with the record (`expand.welcome_video`), so the slides and the Home tile
 * know what it plays. Also for live updates: `watchCollection(SETTINGS, ..., SETTINGS_WATCH)`.
 * (Before the videos migration there is no such field; PocketBase then expands nothing.)
 */
export const SETTINGS_WATCH = { expand: 'welcome_video' } as const;

/**
 * The settings record, with its welcome song's video (SETTINGS_WATCH), or null when there is none
 * (deleted in the dashboard: the slides then use the defaults). Throws when PocketBase can't be
 * reached, and SettingsMissingError when it has no settings collection (the migration
 * 1795344910_settings.js isn't applied).
 */
export async function findSettings(signal?: AbortSignal): Promise<SettingsRecord | null> {
	try {
		const records = await pb.collection(SETTINGS).getFullList<SettingsRecord>({
			filter: pb.filter('key = {:key}', { key: SETTINGS_KEY }),
			...SETTINGS_WATCH,
			requestKey: null,
			signal: signal ?? AbortSignal.timeout(READ_TIMEOUT_MS)
		});
		return records[0] ?? null;
	} catch (error) {
		if (isNotFound(error)) throw new SettingsMissingError(error);
		throw error;
	}
}

/** For LiveList: the settings record as a list (empty when there is none). */
export async function listSettings(): Promise<SettingsRecord[]> {
	const record = await findSettings();
	return record ? [record] : [];
}

/** PocketBase has no settings collection: the update's migration 6 isn't applied. */
export class SettingsMissingError extends Error {
	constructor(cause: unknown) {
		super(
			"PocketBase has no settings yet: the migration 1795344910_settings.js isn't applied (see DEPLOY.md, step B4)",
			{ cause }
		);
		this.name = 'SettingsMissingError';
	}
}

/** The address of a sound file stored on the settings record. */
export function soundFileUrl(record: Pick<SettingsRecord, 'collectionId' | 'id'>, file: string) {
	return recordFileUrl(record, file);
}

/** The sound files to send: a new file, or null to remove the saved one. */
export type SoundFiles = Partial<Record<`sound_${SoundName}`, File | null>>;

export interface SettingsSave {
	/** The fields that changed (sent to an existing record). */
	changes: Partial<SettingsFields>;
	/** Every field, for when the record has to be made again. */
	all: SettingsFields;
	files: SoundFiles;
}

/**
 * Saves the settings: the changes to `current`, or a new record with everything when there is none
 * (or it was deleted meanwhile). If another window makes it at the same moment, the unique key
 * lets only one through and this one saves its changes to that one.
 */
export async function saveSettings(
	current: SettingsRecord | null,
	{ changes, all, files }: SettingsSave
): Promise<SettingsRecord> {
	const collection = pb.collection(SETTINGS);
	// the answer comes with the welcome song's video, like findSettings
	const options = () => ({ ...writeOptions(), ...SETTINGS_WATCH });
	const update = (id: string) =>
		collection.update<SettingsRecord>(id, { ...changes, ...files }, options());
	if (current) {
		try {
			return await update(current.id);
		} catch (error) {
			if (!isNotFound(error)) throw error; // deleted in the meantime: make it again
		}
	}
	const added = Object.fromEntries(Object.entries(files).filter(([, file]) => file !== null));
	try {
		return await collection.create<SettingsRecord>(
			{ key: SETTINGS_KEY, ...all, ...added },
			options()
		);
	} catch (error) {
		if (!isNotUnique(error)) throw error;
		const made = await findSettings();
		if (!made) throw error;
		return await update(made.id);
	}
}
