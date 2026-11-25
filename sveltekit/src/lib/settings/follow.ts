// Loading the class's settings for the slides and following them live: what is saved on the
// Settings page shows up on every open presenter screen straight away.
import type { RecordSubscription } from 'pocketbase';
import { watchCollection } from '#lib/pb/live.ts';
import { findSettings, SettingsMissingError, SETTINGS, soundFileUrl } from '#lib/pb/settings.ts';
import type { SettingsRecord } from '#lib/pb/types.ts';
import { appSettings, defaultSettings, type AppSettings } from './app-settings.svelte.ts';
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
 * - When PocketBase can't be reached, `target` keeps what it has: the defaults until the settings
 *   could be loaded once. When the live connection comes back, the settings are loaded again.
 * - Without a settings collection (the migration isn't applied yet), the defaults stay.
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
	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	let stopWatching: (() => Promise<void>) | undefined;

	const reload = async () => {
		const request = ++latest;
		try {
			const record = await findSettings();
			if (!stopped && request === latest) applySettings(target, fromRecord(record));
		} catch (error) {
			if (stopped) return;
			if (error instanceof SettingsMissingError) console.warn(error.message);
			else console.error("Couldn't load the settings; the slides keep the ones they have", error);
		}
		if (!stopped && !load.done) load.done = true;
	};

	const onChange = (event: RecordSubscription<SettingsRecord>) => {
		if (stopped || event.record.key !== SETTINGS_KEY) return;
		latest++; // a load still on its way is older than this
		applySettings(target, event.action === 'delete' ? defaultSettings() : fromRecord(event.record));
		if (!load.done) load.done = true;
	};

	const watch = () => {
		let offline = false;
		watchCollection<SettingsRecord>(SETTINGS, {
			onChange,
			onConnect: () => {
				if (offline) reload();
				offline = false;
			},
			onDisconnect: () => {
				offline = true;
			}
		}).then(
			(stop) => {
				if (stopped) {
					stop();
					return;
				}
				stopWatching = stop;
				// whatever changed while the first load was on its way (or while it failed)
				reload();
			},
			(error) => {
				if (stopped) return;
				console.error("Couldn't follow the settings live; trying again", error);
				retryTimer = setTimeout(() => {
					if (!stopped) watch();
				}, FOLLOW_RETRY_MS);
			}
		);
	};

	reload();
	watch();

	return () => {
		stopped = true;
		clearTimeout(retryTimer);
		stopWatching?.();
	};
}
