// For tests only (the pad's specs): a small class and today's guests, as PocketBase gives them.
//
// Students Ann, Bo and Cy, and Dee (marked absent today); teachers Ms. Kay and Mr. Lee; Old, an
// inactive student; Rose, a regular guest (a People guest). Today's check-ins: Rose, then Dan (an
// earlier visitor: no People record, the frog icon picked at check-in). One check-in is from
// yesterday.

import type { GuestDaily, IconRecord, Person, PersonDaily } from '#lib/pb/types.ts';
import type { AnswerRecord, AnswerValue } from './protocol.ts';

export const TODAY = '2026-11-30';
export const YESTERDAY = '2026-11-29';

export const person = (id: string, fields: Partial<Person> = {}): Person =>
	({
		id,
		collectionId: 'pbc_1795321340',
		collectionName: 'people',
		name: id[0].toUpperCase() + id.slice(1),
		title: '',
		role: 'student',
		pronoun: '',
		avatar: '',
		is_guest: false,
		active: true,
		updated: '2026-11-01 08:00:00.000Z',
		...fields
	}) as Person;

export const ann = person('ann', { avatar: 'ann.png' });
export const bo = person('bo');
export const cy = person('cy');
export const dee = person('dee');
export const kay = person('kay', { role: 'teacher', title: 'Ms.' });
export const lee = person('lee', { role: 'teacher', title: 'Mr.' });
export const old = person('old', { active: false });
export const rose = person('rose', { role: 'teacher', is_guest: true, name: 'Grandma Rose' });
export const PEOPLE = [ann, bo, cy, dee, kay, lee, old, rose];

export const daily = (personId: string, here: PersonDaily['here'], fields = {}): PersonDaily =>
	({
		id: `d${personId}`,
		collectionId: 'pbc_people_dailies',
		collectionName: 'people_dailies',
		date: TODAY,
		person: personId,
		here,
		updated: '2026-11-30 08:01:00.000Z',
		...fields
	}) as PersonDaily;

/** Ann, Bo, Cy and both teachers here; Dee absent. */
export const DAILIES = [
	daily('ann', 'present'),
	daily('bo', 'present'),
	daily('cy', 'present'),
	daily('dee', 'absent'),
	daily('kay', 'present'),
	daily('lee', 'present')
];
export const dailyMapOf = (dailies: PersonDaily[]) => new Map(dailies.map((d) => [d.person, d]));

export const checkIn = (id: string, fields: Partial<GuestDaily> = {}): GuestDaily =>
	({
		id,
		collectionId: 'pbc_4221468678',
		collectionName: 'guest_dailies',
		date: TODAY,
		here: '',
		name: '',
		avatar: '',
		pronoun: '',
		person: '',
		created: '2026-11-30 08:30:00.000Z',
		updated: '2026-11-30 08:30:00.000Z',
		...fields
	}) as GuestDaily;

export const frog = {
	id: 'frog',
	collectionId: 'pbc_icons',
	collectionName: 'icons',
	name: 'Frog',
	image: 'frog.png',
	for_guests: true,
	for_calendar: false
} as IconRecord;
export const ICONS = new Map([[frog.id, frog]]);

/** Rose checked in first, then Dan (newest first, as the presenter loads them). */
export const roseIn = checkIn('groseinxxxxxxx', {
	name: 'Grandma Rose',
	person: 'rose',
	created: '2026-11-30 08:30:01.000Z'
});
export const danIn = checkIn('gdaninxxxxxxxx', {
	name: 'Dan',
	avatar: 'frog',
	created: '2026-11-30 08:30:02.000Z'
});
export const yesterdaysIn = checkIn('gyesterdayxxxx', { name: 'Nana', date: YESTERDAY });
export const GUESTS = [danIn, roseIn];

export const picks = (...choices: string[]): AnswerValue => ({ choices });

let stamp = 0;
/** A later `updated` each time. */
export const nextStamp = () => {
	const n = ++stamp;
	const two = (x: number) => String(x).padStart(2, '0');
	return `2026-11-30 09:${two(Math.floor(n / 60) % 60)}:${two(n % 60)}.000Z`;
};
/** An answers row (Ann's Feelings answer unless told otherwise). */
export const answerRow = (fields: Partial<AnswerRecord> = {}): AnswerRecord =>
	({
		id: `r${fields.person || fields.guest || 'ann'}`,
		collectionId: 'pbc_1795344911',
		collectionName: 'answers',
		date: TODAY,
		question: 'feelings',
		person: 'ann',
		guest: '',
		value: null,
		round: 0,
		by: 'board',
		updated: nextStamp(),
		...fields
	}) as AnswerRecord;
