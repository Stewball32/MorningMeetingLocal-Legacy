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
	startSlide
} from './order.ts';

describe('the presenter order', () => {
	it('starts with the guests and their welcome, before the students', () => {
		expect(ATTENDANCE_SCREENS).toEqual([
			'guests',
			'welcome',
			'students',
			'studentMath',
			'teachers',
			'peopleMath'
		]);
		expect(SLIDES).toEqual(['attendance', 'calendar']);
	});

	it('shows Welcome only when a guest is checked in', () => {
		const guestsCheckedIn = true;
		expect(shownScreens(guestsCheckedIn)).toEqual(ATTENDANCE_SCREENS);
		expect(shownScreens(!guestsCheckedIn)).toEqual([
			'guests',
			'students',
			'studentMath',
			'teachers',
			'peopleMath'
		]);
	});

	it('goes through every screen with guests', () => {
		const forward = [];
		for (let s: (typeof ATTENDANCE_SCREENS)[number] | undefined = 'guests'; s;)
			forward.push((s = nextScreen(s, true)));
		expect(forward).toEqual([
			'welcome',
			'students',
			'studentMath',
			'teachers',
			'peopleMath',
			undefined
		]);
		expect(previousScreen('students', true)).toBe('welcome');
		expect(previousScreen('welcome', true)).toBe('guests');
	});

	it('skips Welcome both ways without guests', () => {
		expect(nextScreen('guests', false)).toBe('students');
		expect(previousScreen('students', false)).toBe('guests');
	});

	it('goes on from the guest screen by who is checked in, not by the Yes / No answer', () => {
		// "No", no answer, or "Yes" with nobody tapped yet: nobody is checked in, → skips Welcome;
		// a guest checked in (whatever the answer says): → goes to Welcome
		expect(nextScreen('guests', false)).toBe('students');
		expect(nextScreen('guests', true)).toBe('welcome');
		expect(screenToShow('guests', false)).toBe('guests');
		expect(startScreen('guests', false)).toBe('guests');
		expect(startScreen('welcome', true)).toBe('welcome');
	});

	it('leaves the slide at the ends (→ after How many people, ← before Guests)', () => {
		expect(nextScreen('peopleMath', true)).toBeUndefined();
		expect(nextScreen('peopleMath', false)).toBeUndefined();
		expect(previousScreen('guests', true)).toBeUndefined();
		expect(previousScreen('guests', false)).toBeUndefined();
	});

	it('steps on from Welcome even when the guests just left', () => {
		expect(nextScreen('welcome', false)).toBe('students');
		expect(previousScreen('welcome', false)).toBe('guests');
	});

	it('moves on from Welcome to the students once the last guest is removed', () => {
		expect(screenToShow('welcome', false)).toBe('students');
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
	});

	it('starts on the students when Welcome was saved but nobody is checked in', () => {
		expect(startScreen('welcome', false)).toBe('students');
	});

	it('starts on the guests for a day saved before the update, a new day or a broken value', () => {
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
		])
			expect(startScreen(saved, true)).toBe('guests');
		expect(isAttendanceScreen('Guests')).toBe(false);
		expect(isAttendanceScreen('toString')).toBe(false);
	});

	it('starts on the saved slide if it exists, else the first one', () => {
		expect(startSlide(0)).toBe(0);
		expect(startSlide(1)).toBe(1);
		for (const saved of [2, -1, 0.5, NaN, Infinity, '1', null, undefined, {}])
			expect(startSlide(saved)).toBe(0);
		expect(startSlide(2, 3)).toBe(2);
	});
});
