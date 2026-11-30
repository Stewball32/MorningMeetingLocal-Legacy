/**
 * `class_dailies.attendance`. Days saved before the screens had names may also have `page` (the
 * old order's page number) and the old guest page's `welcomeGuests`; they are no longer used, and
 * are left as they are.
 */
export interface ClassProps {
	/** the screen last shown (an AttendanceScreen of #lib/slides/order.ts) */
	screen?: string;
	/**
	 * The answer to "Any guests today?" on the guest screen: true (Yes), false (No), or none. The
	 * old guest page saved it the same way, so an old day's answer still counts.
	 */
	hasGuests?: boolean;
	currentPerson?: string; // Person.id
	studentMath?: MathClassProps;
	peopleMath?: MathClassProps;
}

export interface MathClassProps {
	showHintOne?: boolean;
	showHintTwo?: boolean;
	showHintResult?: boolean;
	oneOptDist?: number; // between 0 - 1
	twoOptDist?: number; // between 0 - 1
	resultOptDist?: number; // between 0 - 1
	oneGuesses?: number[];
	twoGuesses?: number[];
	resultGuesses?: number[];
}

type HereGuess = 'present' | 'absent' | '';
export interface PersonProps {
	hereGuess?: {
		[key: string]: HereGuess;
	};
}

export interface MathPersonProps {
	oneGuess?: number;
	twoGuess?: number;
	resultGuess?: number;
}

export interface StudentProps extends PersonProps {}

export interface TeacherProps extends PersonProps {}
