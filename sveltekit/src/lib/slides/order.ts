// The presenter's order: its slides, and the screens of the first one (Attendance).
//
// The meeting starts with the students (who is here, and how many), then the teachers, then the
// guests ("Any guests today?" Yes / No, and on Yes the guests to tap), then (only when a guest is
// checked in) the Welcome song, then how many people in all, then how they feel (Feelings, the
// last Attendance screen; answering never holds →), the Calendar, and the Question of the Day
// (its question, then "Do more people say Yes or No?").
//
// Where a screen was left is saved by name (`class_dailies.attendance.screen`), not by number, so
// changing the order never sends a saved day to the wrong screen. Older days saved a number
// (`attendance.page`, from before the screens had names): it no longer fits, and those days start
// on the first screen.

/**
 * The presenter's slides, in order (`class_dailies.slide` is the index: a new slide goes at the
 * end, so the days already saved keep theirs).
 */
export const SLIDES = ['attendance', 'calendar', 'question'] as const;

/**
 * The slide a screen starts on: the saved one if it is a slide that exists, else the first one.
 * (Anything else, e.g. a number from a newer version or a broken record, would show nothing.)
 */
export const startSlide = (saved: unknown, count: number = SLIDES.length): number =>
	Number.isInteger(saved) && (saved as number) >= 0 && (saved as number) < count
		? (saved as number)
		: 0;

/** The Attendance slide's screens, in order. */
export const ATTENDANCE_SCREENS = [
	'students', // which students are here
	'studentMath', // how many students
	'teachers', // which teachers are here
	'guests', // the guest screen: "Any guests today?", then tap each guest who is here
	'welcome', // "Let's welcome ...!" and the welcome song (only with guests)
	'peopleMath', // how many people (students + teachers + guests)
	'feelings' // how everyone feels: the board and the answer pads (#lib/pads)
] as const;

export type AttendanceScreen = (typeof ATTENDANCE_SCREENS)[number];

export const isAttendanceScreen = (value: unknown): value is AttendanceScreen =>
	(ATTENDANCE_SCREENS as readonly unknown[]).includes(value);

// `guestsCheckedIn`: at least one guest is checked in today. (Not the answer to "Any guests
// today?", `attendance.hasGuests`: that only changes what the guest screen shows. → after "No", or
// with no answer, goes on to How many people all the same, and Welcome needs a guest checked in.)

/** Whether a screen is shown today: Welcome only when at least one guest is checked in. */
export const isShown = (screen: AttendanceScreen, guestsCheckedIn: boolean) =>
	screen !== 'welcome' || guestsCheckedIn;

/** The screens shown today, in order. */
export const shownScreens = (guestsCheckedIn: boolean): AttendanceScreen[] =>
	ATTENDANCE_SCREENS.filter((screen) => isShown(screen, guestsCheckedIn));

const step = (screen: AttendanceScreen, guestsCheckedIn: boolean, by: 1 | -1) => {
	for (
		let at = ATTENDANCE_SCREENS.indexOf(screen) + by;
		at >= 0 && at < ATTENDANCE_SCREENS.length;
		at += by
	) {
		if (isShown(ATTENDANCE_SCREENS[at], guestsCheckedIn)) return ATTENDANCE_SCREENS[at];
	}
	return undefined;
};

/** The screen → goes to, or undefined after the last one (→ then goes to the next slide). */
export const nextScreen = (screen: AttendanceScreen, guestsCheckedIn: boolean) =>
	step(screen, guestsCheckedIn, 1);

/** The screen ← goes to, or undefined before the first one (← then goes to the previous slide). */
export const previousScreen = (screen: AttendanceScreen, guestsCheckedIn: boolean) =>
	step(screen, guestsCheckedIn, -1);

/**
 * The screen to show for `screen` now: Welcome without guests (the last one was just removed, e.g.
 * on another screen) goes on to the next screen shown (How many people); every other screen stays.
 */
export const screenToShow = (
	screen: AttendanceScreen,
	guestsCheckedIn: boolean
): AttendanceScreen =>
	isShown(screen, guestsCheckedIn)
		? screen
		: (nextScreen(screen, guestsCheckedIn) ?? previousScreen(screen, guestsCheckedIn) ?? screen);

/**
 * The screen the Attendance slide starts on, from the saved `attendance.screen` (Welcome saved,
 * with nobody checked in now: How many people). A day saved before the screens had names has only
 * an old page number, which now means another screen, and starts on the first screen (the
 * students), like a new day; so does anything else that isn't a screen's name.
 */
export const startScreen = (saved: unknown, guestsCheckedIn: boolean): AttendanceScreen =>
	isAttendanceScreen(saved) ? screenToShow(saved, guestsCheckedIn) : ATTENDANCE_SCREENS[0];
