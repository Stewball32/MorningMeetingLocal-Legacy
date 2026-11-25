// The class's settings (made on the Settings page), as the slides use them. Until they are loaded,
// and whenever PocketBase can't be reached, the defaults below apply, which are what the app did
// before the Settings page existed.
//
// The slides only read `appSettings`. Loading it and following changes live is the Settings code's
// job (see the rest of this folder), so the slides never wait for it.
import type { VideoClip } from '#lib/slides/attendance/video.ts';

/** The guests' welcome song: the clip the guest page always played. */
export const DEFAULT_WELCOME_CLIP: Readonly<VideoClip> = Object.freeze({
	id: 'batjBLqr8ck',
	start: 201,
	end: 223
});

export type WeekStart = 'sunday' | 'monday';
/** The calendar's month started on Sunday. */
export const DEFAULT_WEEK_START: WeekStart = 'sunday';

/** The sound effects the slides play (see soundMap in #lib/sounds.ts). */
export type SoundName = 'present' | 'absent' | 'bonk' | 'correct' | 'incorrect';

export interface AppSettings {
	welcomeClip: VideoClip;
	weekStartsOn: WeekStart;
	/**
	 * A sound's override: a URL plays that file instead, null plays nothing. A sound that isn't
	 * listed plays its default file.
	 */
	sounds: Partial<Record<SoundName, string | null>>;
}

export const defaultSettings = (): AppSettings => ({
	welcomeClip: { ...DEFAULT_WELCOME_CLIP },
	weekStartsOn: DEFAULT_WEEK_START,
	sounds: {}
});

/** What the slides use right now (mutate its fields; never replace the object). */
export const appSettings: AppSettings = $state(defaultSettings());
