import { describe, expect, it } from 'vitest';
import {
	ATTENDANCE_SCREENS,
	isAttendanceScreen,
	nextScreen,
	previousScreen,
	screenToShow,
	shownScreens,
	SLIDES,
	startScreen,
	startSlide,
	type AttendanceScreen
} from './order.ts';

/** Every screen → goes to from `from`, to the end of the slide (undefined: the next slide). */
const forwardFrom = (from: AttendanceScreen, guestsCheckedIn: boolean) => {
	const screens: (AttendanceScreen | undefined)[] = [];
	for (let s: AttendanceScreen | undefined = from; s;)
		screens.push((s = nextScreen(s, guestsCheckedIn)));
	return screens;
};
/** Every screen ← goes to from `from`, to the start of the slide (undefined: the previous slide). */
const backFrom = (from: AttendanceScreen, guestsCheckedIn: boolean) => {
	const screens: (AttendanceScreen | undefined)[] = [];
	for (let s: AttendanceScreen | undefined = from; s;)
		screens.push((s = previousScreen(s, guestsCheckedIn)));
	return screens;
};

describe('the presenter order', () => {
	it('starts with the students, then the teachers, then the guests and their welcome, and ends with Feelings', () => {
		expect(ATTENDANCE_SCREENS).toEqual([
			'students',
			'studentMath',
			'teachers',
			'guests',
			'welcome',
			'peopleMath',
			'feelings'
		]);
		// (the Question of the Day after the Calendar: indexes 0 and 1 don't move)
		expect(SLIDES).toEqual(['attendance', 'calendar', 'question']);
	});

	it('shows Welcome only when a guest is checked in', () => {
		const guestsCheckedIn = true;
		expect(shownScreens(guestsCheckedIn)).toEqual(ATTENDANCE_SCREENS);
		expect(shownScreens(!guestsCheckedIn)).toEqual([
			'students',
			'studentMath',
			'teachers',
			'guests',
			'peopleMath',
			'feelings'
		]);
	});

	it('goes through every screen with guests, both ways', () => {
		expect(forwardFrom('students', true)).toEqual([
			'studentMath',
			'teachers',
			'guests',
			'welcome',
			'peopleMath',
			'feelings',
			undefined
		]);
		expect(backFrom('feelings', true)).toEqual([
			'peopleMath',
			'welcome',
			'guests',
			'teachers',
			'studentMath',
			'students',
			undefined
		]);
	});

	it('skips Welcome both ways without guests', () => {
		expect(forwardFrom('students', false)).toEqual([
			'studentMath',
			'teachers',
			'guests',
			'peopleMath',
			'feelings',
			undefined
		]);
		expect(backFrom('feelings', false)).toEqual([
			'peopleMath',
			'guests',
			'teachers',
			'studentMath',
			'students',
			undefined
		]);
		expect(nextScreen('guests', false)).toBe('peopleMath');
		expect(previousScreen('peopleMath', false)).toBe('guests');
		expect(previousScreen('peopleMath', true)).toBe('welcome');
	});

	it('goes from the teachers to the guests, and back', () => {
		for (const guestsCheckedIn of [true, false]) {
			expect(nextScreen('teachers', guestsCheckedIn)).toBe('guests');
			expect(previousScreen('guests', guestsCheckedIn)).toBe('teachers');
		}
	});

	it('goes on from the guest screen by who is checked in, not by the Yes / No answer', () => {
		// "No", no answer, or "Yes" with nobody tapped yet: nobody is checked in, → skips Welcome;
		// a guest checked in (whatever the answer says): → goes to Welcome
		expect(nextScreen('guests', false)).toBe('peopleMath');
		expect(nextScreen('guests', true)).toBe('welcome');
		expect(screenToShow('guests', false)).toBe('guests');
		expect(startScreen('guests', false)).toBe('guests');
		expect(startScreen('welcome', true)).toBe('welcome');
	});

	it('goes from How many people to Feelings, and back, with or without guests', () => {
		for (const guestsCheckedIn of [true, false]) {
			expect(nextScreen('peopleMath', guestsCheckedIn)).toBe('feelings');
			expect(previousScreen('feelings', guestsCheckedIn)).toBe('peopleMath');
		}
	});

	it('leaves the slide at the ends (→ after Feelings to the Calendar, ← before the students)', () => {
		expect(nextScreen('feelings', true)).toBeUndefined();
		expect(nextScreen('feelings', false)).toBeUndefined();
		expect(previousScreen('students', true)).toBeUndefined();
		expect(previousScreen('students', false)).toBeUndefined();
	});

	it('steps on from Welcome even when the guests just left', () => {
		expect(nextScreen('welcome', false)).toBe('peopleMath');
		expect(previousScreen('welcome', false)).toBe('guests');
	});

	it('moves on from Welcome to How many people once the last guest is removed', () => {
		expect(screenToShow('welcome', false)).toBe('peopleMath');
		expect(screenToShow('welcome', true)).toBe('welcome');
		for (const screen of ATTENDANCE_SCREENS.filter((s) => s !== 'welcome')) {
			expect(screenToShow(screen, false)).toBe(screen);
			expect(screenToShow(screen, true)).toBe(screen);
		}
	});
});

describe('where a screen starts', () => {
	it('starts on the saved screen', () => {
		for (const screen of ATTENDANCE_SCREENS) expect(startScreen(screen, true)).toBe(screen);
		expect(startScreen('teachers', false)).toBe('teachers');
		expect(startScreen('guests', true)).toBe('guests');
		expect(startScreen('peopleMath', false)).toBe('peopleMath');
		expect(SLIDES.indexOf('calendar')).toBe(1); // saved slide numbers don't shift
		expect(SLIDES.indexOf('question')).toBe(2);
	});

	it('starts on How many people when Welcome was saved but nobody is checked in', () => {
		expect(startScreen('welcome', false)).toBe('peopleMath');
		expect(screenToShow('welcome', false)).toBe('peopleMath');
	});

	it('starts on Feelings when it was saved (← from the Calendar comes back to it)', () => {
		expect(startScreen('feelings', true)).toBe('feelings');
		expect(startScreen('feelings', false)).toBe('feelings');
		expect(isAttendanceScreen('feelings')).toBe(true);
	});

	it('starts on the students for a new day, a day saved before the update or a broken value', () => {
		// before the update: attendance.page numbers and no screen name
		for (const saved of [
			undefined,
			null,
			0,
			3,
			4,
			7,
			-1,
			1.5,
			NaN,
			'',
			'GuestCheck',
			'page',
			{},
			[]
		]) {
			expect(startScreen(saved, true)).toBe('students');
			expect(startScreen(saved, false)).toBe('students');
		}
		expect(isAttendanceScreen('Guests')).toBe(false);
		expect(isAttendanceScreen('toString')).toBe(false);
	});

	it('starts on the saved slide if it exists, else the first one', () => {
		expect(startSlide(0)).toBe(0);
		expect(startSlide(1)).toBe(1);
		expect(startSlide(2)).toBe(2);
		for (const saved of [3, -1, 0.5, NaN, Infinity, '1', null, undefined, {}])
			expect(startSlide(saved)).toBe(0);
		// (an older build, with two slides, starts a day saved on the Question of the Day on the first)
		expect(startSlide(2, 2)).toBe(0);
	});
});
