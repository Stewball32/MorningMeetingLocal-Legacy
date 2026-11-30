// Loading the class's settings for the slides and following them live: what is saved on the
// Settings page shows up on every open presenter screen straight away.
import type { RecordSubscription } from 'pocketbase';
import { watchCollection, type WatchOptions } from '#lib/pb/live.ts';
import {
	findSettings,
	SettingsMissingError,
	SETTINGS,
	SETTINGS_WATCH,
	soundFileUrl
} from '#lib/pb/settings.ts';
import type { SettingsRecord, VideoRecord } from '#lib/pb/types.ts';
import { VIDEOS } from '#lib/videos.ts';
import { appSettings, type AppSettings } from './app-settings.svelte.ts';
import { settingsLoad } from './loaded.svelte.ts';
import { applySettings, SETTINGS_KEY, settingsFromRecord } from './settings.ts';

/** While the live updates can't be set up (PocketBase down), they are tried again this often. */
export const FOLLOW_RETRY_MS = 5000;

const fromRecord = (record: SettingsRecord | null) => settingsFromRecord(record, soundFileUrl);

/**
 * Loads the settings into `target` (appSettings) and keeps them up to date until the returned
 * function is called (call it in onMount, and the function it returns when the page goes).
 *
 * - A change saved anywhere comes in live; a deleted record means the defaults again.
 * - The welcome song is a video of the Videos list: a change to that video (its link or times, on
 *   the Videos page) comes in live too. Deleting it takes it off the settings (PocketBase does):
 *   the settings' update or the video's delete, whichever comes first, plays the original song.
 * - When PocketBase can't be reached, `target` keeps what it has: the defaults until the settings
 *   could be loaded once. When the live connection comes back, the settings are loaded again.
 * - Without a settings collection (the migration isn't applied yet), the defaults stay; without
 *   the Videos list, the old welcome song fields are read (clipFromRecord).
 * - `load.done` (settingsLoad) is set once the first load is done or has failed, or a change came
 *   in: the calendar waits for it.
 */
export function followSettings(
	target: AppSettings = appSettings,
	load: { done: boolean } = settingsLoad
): () => void {
	let stopped = false;
	/** Counts loads and live events: a load only counts when nothing newer came in meanwhile. */
	let latest = 0;
	/** The record `target` shows (with its welcome song's video), for a change to that video. */
	let current: SettingsRecord | null = null;
	const retryTimers = new Set<ReturnType<typeof setTimeout>>();
	const stops: (() => Promise<void>)[] = [];

	const show = (record: SettingsRecord | null) => {
		current = record;
		applySettings(target, fromRecord(record));
		if (!load.done) load.done = true;
	};

	const reload = async () => {
		const request = ++latest;
		try {
			const record = await findSettings();
			if (!stopped && request === latest) show(record);
		} catch (error) {
			if (stopped) return;
			if (error instanceof SettingsMissingError) console.warn(error.message);
			else console.error("Couldn't load the settings; the slides keep the ones they have", error);
		}
		if (!stopped && !load.done) load.done = true;
	};

	const onSettings = (event: RecordSubscription<SettingsRecord>) => {
		if (stopped || event.record.key !== SETTINGS_KEY) return;
		latest++; // a load still on its way is older than this
		show(event.action === 'delete' ? null : event.record);
	};

	const onVideo = (event: RecordSubscription<VideoRecord>) => {
		const record = current;
		if (stopped || !record?.welcome_video || record.welcome_video !== event.record.id) return;
		latest++;
		const expand = { ...record.expand };
		if (event.action === 'delete') delete expand.welcome_video;
		else expand.welcome_video = event.record;
		show({ ...record, expand });
	};

	/**
	 * Follows one collection live, trying again every FOLLOW_RETRY_MS until it works. Once it is
	 * set up, the settings are loaded again: a change made while the first load was on its way
	 * (or before this watch was in place) is then not missed. `reloadOnReconnect`: load them again
	 * when the live connection comes back (one watch is enough for that; both share it).
	 */
	const watch = <T extends SettingsRecord | VideoRecord>(
		collection: string,
		onChange: (event: RecordSubscription<T>) => void,
		reloadOnReconnect: boolean,
		options?: WatchOptions
	) => {
		let offline = false;
		watchCollection<T>(
			collection,
			{
				onChange,
				onConnect: () => {
					if (reloadOnReconnect && offline) reload();
					offline = false;
				},
				onDisconnect: () => {
					offline = true;
				}
			},
			options
		).then(
			(stop) => {
				if (stopped) {
					stop();
					return;
				}
				stops.push(stop);
				// whatever changed while the first load was on its way (or while it failed)
				reload();
			},
			(error) => {
				if (stopped) return;
				console.error(`Couldn't follow ${collection} live; trying again`, error);
				const timer = setTimeout(() => {
					retryTimers.delete(timer);
					if (!stopped) watch(collection, onChange, reloadOnReconnect, options);
				}, FOLLOW_RETRY_MS);
				retryTimers.add(timer);
			}
		);
	};

	reload();
	watch<SettingsRecord>(SETTINGS, onSettings, true, SETTINGS_WATCH);
	// (before the videos migration nothing comes: PocketBase takes the subscription all the same)
	watch<VideoRecord>(VIDEOS, onVideo, false);

	return () => {
		stopped = true;
		for (const timer of retryTimers) clearTimeout(timer);
		retryTimers.clear();
		for (const stop of stops.splice(0)) stop();
	};
}
