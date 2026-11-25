// Whether the slides have the class's settings yet. Until the first load is done (a moment after
// the presenter opens), appSettings holds the defaults. The calendar waits for it, so a class
// whose weeks start on Monday never sees a month that starts on Sunday first.
//
// followSettings (follow.ts) sets it once the first load is done, or has failed (then the
// defaults are what the slides use). It stays set, like appSettings, while the app is open.
export const settingsLoad: { done: boolean } = $state({ done: false });

/** How long the calendar waits for the settings at most (e.g. a slow network): then the defaults. */
export const SETTINGS_WAIT_MS = 1500;
