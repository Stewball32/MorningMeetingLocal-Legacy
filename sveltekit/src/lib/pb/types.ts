import type { RecordModel } from 'pocketbase';
import type {
	ClassProps as ClassAttendanceProps,
	TeacherProps as TeacherAttendanceProps,
	StudentProps as StudentAttendanceProps
} from '#lib/slides/attendance/_types.ts';
import type { ClassProps as ClassCalendarProps } from '#lib/slides/calendar/_types.ts';
import type { SoundName, WeekStart } from '#lib/settings/app-settings.svelte.ts';
import type { PadsColumn } from '#lib/pads/protocol.ts';
import type { QuestionDay } from '#lib/questions.ts';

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
	/**
	 * The day's Question of the Day: which question was picked, and the follow-up's guesses.
	 * Missing before the questions migration (1795344913_questions.js), and null on a day nothing
	 * was picked. Read it through questionDayOf (#lib/questions.ts), which drops anything malformed.
	 */
	question?: QuestionDay | null;
}

/** A row of the `people` collection: every student and teacher, including regular guests. */
export interface Person extends RecordModel {
	name: string;
	role: 'student' | 'teacher';
	title?: string; // e.g. "Mr."; shown in front of a teacher's name
	pronoun?: 'he' | 'she' | '';
	/**
	 * Their welcome video on the attendance pages: a VideoRecord's id, '' for none (it can also be
	 * the id of a video that was just deleted: look it up, never assume it exists). Missing before
	 * the videos migration, whose people have video_id / video_start / video_end instead (see
	 * personClip in #lib/videos.ts).
	 */
	video?: string;
	avatar?: string; // file name in this record's storage
	is_guest: boolean; // only on the guest screen (a picture each), never on the student/teacher pages
	active: boolean; // false hides the person everywhere on the slides
	/** 'MM-DD' (no year), shown on the calendar every year while active; '' for none. */
	birthday?: string;
	expand?: { video?: VideoRecord }; // with `expand: 'video'`
}

/**
 * A row of `videos` (the Videos list, migration 1795344912_videos.js): one YouTube clip. People
 * (`video`), the settings (`welcome_video`) and questions (`video`) point at one. Names are unique,
 * not counting upper and lower case or spaces around them.
 */
export interface VideoRecord extends RecordModel {
	name: string; // at most 100 characters; never with spaces around it
	/**
	 * The YouTube video id. One moved here by the migration is kept as it was, even when it isn't
	 * a video id (isYouTubeVideo in #lib/videos.ts says; the slides then play nothing).
	 */
	youtube_id: string;
	start: number; // whole seconds; 0: from the start of the video
	end: number; // whole seconds; 0: to the end of the video
}

/**
 * A row of `questions` (migration 1795344913_questions.js): a Question of the Day, yes or no.
 * Read what it shows with questionMedia (#lib/questions.ts).
 */
export interface QuestionRecord extends RecordModel {
	text: string; // at most 200 characters
	/** "Use for random picks" (holiday and seasonal questions are off: only Find finds them) */
	random: boolean;
	/** what the slide shows with it; '' reads as none */
	media: 'none' | 'picture' | 'video' | '';
	image: string; // file name of its picture in this record's storage; '' for none
	video: string; // VideoRecord.id, '' for none (or a video just deleted: look it up)
	/** YYYY-MM-DD: the day it was last picked on the slide; '' if never */
	last_asked: string;
	expand?: { video?: VideoRecord }; // with `expand: 'video'`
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
	/**
	 * Its tags: IconTag ids, any number ([] for none), each once. Deleting a tag takes it off every
	 * icon (PocketBase does it, and sends each icon's update live), but a live list can briefly hold
	 * the id of a tag just deleted: look tags up, never assume they exist. Missing before the icon
	 * tags migration (1795344915_icon_tags.js).
	 */
	tags?: string[];
}

/**
 * A row of `icon_tags` (migration 1795344915_icon_tags.js): a tag for icons, top-level or a
 * sub-tag ("Animals", "Birds" under Animals, the class's own "Winter"). Names are unique, not
 * counting upper and lower case or spaces around them. A save that would make a sub-tag of a
 * sub-tag is refused with a 400 whose data has the code 'validation_tag_one_level' on `parent`
 * (pocketbase/pb_hooks/icon_tags.pb.js).
 */
export interface IconTag extends RecordModel {
	name: string; // at most 40 characters; never with spaces around it
	/**
	 * The top-level tag this one is under (IconTag.id), '' for a top-level tag. One level only: a
	 * parent never has a parent of its own. Deleting a tag deletes its sub-tags.
	 */
	parent: string;
	/**
	 * The emoji tool's id for a tag it made ('animals', 'animals/birds'), which stays when a
	 * teacher renames the tag; '' for the teachers' own tags. Unique when not empty.
	 */
	key: string;
	/** The tool's order for its tags (a whole number); 0 for the teachers' own, shown after them by name. */
	sort: number;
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
	/**
	 * The guests' welcome song: a VideoRecord's id; '' plays the original song (as an empty video
	 * did before the Videos list). Missing before the videos migration, whose record has
	 * welcome_video_id / welcome_start / welcome_end instead (clipFromRecord in
	 * #lib/settings/settings.ts reads both).
	 */
	welcome_video?: string;
	week_start: WeekStart | ''; // '' reads as Sunday
	expand?: { welcome_video?: VideoRecord }; // with `expand: 'welcome_video'` (findSettings)
} & {
	/** A file uploaded to play instead of the built-in sound; '' for none. */
	[Name in SoundName as `sound_${Name}`]: string;
} & {
	/** The sound is turned off (this wins over the file, which is kept). */
	[Name in SoundName as `sound_${Name}_off`]: boolean;
};
