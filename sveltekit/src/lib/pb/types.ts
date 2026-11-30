import type { RecordModel } from 'pocketbase';
import type {
	ClassProps as ClassAttendanceProps,
	TeacherProps as TeacherAttendanceProps,
	StudentProps as StudentAttendanceProps
} from '#lib/slides/attendance/_types.ts';
import type { ClassProps as ClassCalendarProps } from '#lib/slides/calendar/_types.ts';
import type { SoundName, WeekStart } from '#lib/settings/app-settings.svelte.ts';
import type { PadsColumn } from '#lib/pads/protocol.ts';

export interface ClassDaily extends RecordModel {
	date: string; // YYYY-MM-DD
	slide: number;
	attendance: ClassAttendanceProps;
	calendar: ClassCalendarProps;
	/**
	 * The answer pads: the question the pads show (`now`) and whether the board shows the answers
	 * (`revealed`), written only by presenters (see #lib/pads/padQuestion.svelte.ts). Missing
	 * before the answer pads migration, and null on a day nothing was published. Read it through
	 * padsColumn / openQuestion (#lib/pads/protocol.ts), which drop anything malformed.
	 */
	pads?: PadsColumn | null;
}

/** A row of the `people` collection: every student and teacher, including regular guests. */
export interface Person extends RecordModel {
	name: string;
	role: 'student' | 'teacher';
	title?: string; // e.g. "Mr."; shown in front of a teacher's name
	pronoun?: 'he' | 'she' | '';
	video_id?: string; // YouTube video ID for the welcome video
	video_start?: number; // seconds
	video_end?: number; // seconds
	avatar?: string; // file name in this record's storage
	is_guest: boolean; // only on the guest screen (a picture each), never on the student/teacher pages
	active: boolean; // false hides the person everywhere on the slides
	/** 'MM-DD' (no year), shown on the calendar every year while active; '' for none. */
	birthday?: string;
}

export interface DailyRecord extends RecordModel {
	date: string;
	here: 'present' | 'absent' | '';
	// feelings: string[];
	// weather: string[];
}

/** A row of `people_dailies`: one person's attendance on one date (unique per date + person). */
export interface PersonDaily extends DailyRecord {
	person: string; // Person.id
	attendance?: StudentAttendanceProps | TeacherAttendanceProps | null;
	feelings?: string[];
}

/**
 * A row of `icons`: a picture with a name. Names are unique, not counting upper and lower case
 * (the icons_without_emoji migration). The `for_*` switches say where it is offered.
 */
export interface IconRecord extends RecordModel {
	name: string; // shown with the picture in Add New Guest's pictures and the Calendar's icon picker
	image: string; // file name in this record's storage; '' when it has no picture
	for_guests: boolean; // offered to new guests (Add New Guest, on the guest screen)
	for_calendar: boolean; // offered to calendar observances
}

export interface GuestDaily extends DailyRecord {
	name: string; // as saved at check-in; a regular guest is shown with their current name
	avatar: string; // IconRecord.id, or '' when the guest is a person with their own picture
	pronoun?: 'he' | 'she' | '';
	// Person.id when a regular guest (is_guest) was checked in, '' otherwise. A person checks in at
	// most once a day, and deleting them deletes their check-ins.
	person?: string;
}

/**
 * A row of `calendar_observances`. Two kinds:
 * - no `dates`: settings for the built-in (date-holidays, US) holiday of the same `name`;
 * - with `dates`: the class's own observance on those days.
 */
export interface CalendarObservance extends RecordModel {
	name: string;
	description: string; // notes for the teacher; not shown on the slides
	is_active: boolean; // false: the record is ignored (PocketBase's default)
	/**
	 * date-holidays rules: 'YYYY-MM-DD' (that year only), 'MM-DD' (every year), or another rule
	 * (e.g. '3rd Monday in January', 'easter -2', '15 Nisan'; see #lib/observances/rules.ts).
	 * Empty for a built-in holiday's settings; PocketBase returns null for a record whose dates
	 * were never set.
	 */
	dates: string[];
	image: string; // file name of its own picture in this record's storage; '' for none
	icon?: string; // IconRecord.id, the picture to show when it has none of its own; '' for none
	hidden?: boolean; // on a built-in holiday's settings: hide that holiday from the calendar
	/** On a built-in holiday's settings: the name the calendar shows instead; '' for its own. */
	display_name?: string;
	exceptions?: unknown; // an unused JSON field (null)
	/** The school day: 'none' (No School!), 'short' (Short Day!), 'full'; '' when never set. */
	school: 'full' | 'short' | 'none' | '';
	expand?: { icon?: IconRecord }; // with `expand: 'icon'`
}

/**
 * The one record of `settings` (key 'class'): what the Settings page (/settings) saves. See the
 * migration 1795344910_settings.js and #lib/settings/settings.ts.
 */
export type SettingsRecord = RecordModel & {
	key: string; // always 'class'
	welcome_video_id: string; // the guests' welcome song: a YouTube video id
	welcome_start: number; // whole seconds; 0: from the start
	welcome_end: number; // whole seconds; 0: to the end of the video
	week_start: WeekStart | ''; // '' reads as Sunday
} & {
	/** A file uploaded to play instead of the built-in sound; '' for none. */
	[Name in SoundName as `sound_${Name}`]: string;
} & {
	/** The sound is turned off (this wins over the file, which is kept). */
	[Name in SoundName as `sound_${Name}_off`]: boolean;
};
