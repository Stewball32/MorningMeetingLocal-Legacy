// The presenter's order: its slides, and the screens of the first one (Attendance).
//
// The meeting starts with the guests ("Any guests today?" Yes / No, and on Yes the guests to tap),
// then (only when a guest is checked in) the Welcome song, then the students, the teachers, the
// counting, and the Calendar.
//
// Where a screen was left is saved by name (`class_dailies.attendance.screen`), not by number, so
// changing the order never sends a saved day to the wrong screen. Older days saved a number
// (`attendance.page`, from before the guests came first): it no longer fits, and those days start
// on the first screen.

/** The presenter's slides, in order (`class_dailies.slide` is the index). */
export const SLIDES = ['attendance', 'calendar'] as const;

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
	'guests', // the guest screen: "Any guests today?", then tap each guest who is here
	'welcome', // "Let's welcome ...!" and the welcome song (only with guests)
	'students', // which students are here
	'studentMath', // how many students
	'teachers', // which teachers are here
	'peopleMath' // how many people (students + teachers + guests)
] as const;

export type AttendanceScreen = (typeof ATTENDANCE_SCREENS)[number];

export const isAttendanceScreen = (value: unknown): value is AttendanceScreen =>
	(ATTENDANCE_SCREENS as readonly unknown[]).includes(value);

// `guestsCheckedIn`: at least one guest is checked in today. (Not the answer to "Any guests
// today?", `attendance.hasGuests`: that only changes what the guest screen shows. → after "No", or
// with no answer, goes on to the students all the same, and Welcome needs a guest checked in.)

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
 * on another screen) goes on to the students; every other screen stays.
 */
export const screenToShow = (
	screen: AttendanceScreen,
	guestsCheckedIn: boolean
): AttendanceScreen => (isShown(screen, guestsCheckedIn) ? screen : 'students');

/**
 * The screen the Attendance slide starts on, from the saved `attendance.screen`. A day saved
 * before the guests came first has no screen name (only an old page number, which now means
 * another screen), and starts on the first screen, like a new day; so does anything else that
 * isn't a screen's name.
 */
export const startScreen = (saved: unknown, guestsCheckedIn: boolean): AttendanceScreen =>
	isAttendanceScreen(saved) ? screenToShow(saved, guestsCheckedIn) : ATTENDANCE_SCREENS[0];
