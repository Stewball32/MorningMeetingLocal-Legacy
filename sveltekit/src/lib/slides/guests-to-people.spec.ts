// The guests-to-people migration's plan (pocketbase/pb_migrations/1795344914_guests_to_people.js),
// run in Node against the app's own rules: the guest board's earlier visitors, Add New Guest's
// titles and name limit, and how the board shows a regular guest. The migration itself (the
// database, the pictures, the rollback) is rehearsed on copies of real data with PocketBase.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
import { displayName } from '#lib/people/people.ts';
import {
	GUEST_NAME_MAX,
	GUEST_TITLES,
	cleanGuestName,
	guestBoardTiles,
	guestDisplayName,
	guestOrder,
	guestPictureUrl
} from './people.ts';

interface Visitor {
	id: string;
	date: string;
	name: string;
	avatar: string;
	pronoun: string;
	created: string;
}
interface CheckIn {
	id: string;
	date: string;
	person: string;
	created: string;
}
interface Answer {
	id: string;
	guest: string;
	question: string;
	created: string;
	empty?: boolean;
}
interface PlainPerson {
	id: string;
	name: string;
	title: string;
	role: string;
	is_guest: boolean;
	active: boolean;
	created: string;
}
interface Entry {
	key: string;
	spellings: string[];
	rows: Visitor[];
	match: string;
	matchName: string;
	fields: {
		name: string;
		title: string;
		role: string;
		pronoun: string;
		is_guest: boolean;
		active: boolean;
	} | null;
	name: {
		title: string;
		name: string;
		full: string;
		titleSplit: boolean;
		cut: boolean;
		letters: number;
	};
	icons: string[];
	icon: string;
	notes: string[];
	merges: { date: string; keep: string; drop: string[]; icons: string[] }[];
	moves: { id: string; from: string; to: string }[];
	drops: { id: string; from: string; keep: string; empty?: boolean }[];
	links: string[];
	last: string;
}
interface Plan {
	visitors: number;
	checkIns: number;
	unnamed: string[];
	people: Entry[];
}
interface LogEntry {
	kind: string;
	person: string;
	data: Record<string, unknown>;
}
interface Helpers {
	TITLES: string[];
	NAME_MAX: number;
	cleanName: (text: unknown) => string;
	nameKey: (text: string) => string;
	shownName: (person: { title?: string; name: string }) => string;
	splitTitle: (name: string) => { title: string; name: string };
	personName: (raw: string) => Entry['name'];
	newestFirst: <T>(rows: T[]) => T[];
	choosePronoun: (rows: { pronoun: string }[]) => string;
	chooseIcon: (rows: { avatar: string }[], icons: Record<string, { image: string }>) => string;
	chooseIcons: (rows: { avatar: string }[], icons: Record<string, { image: string }>) => string[];
	personKey: (text: string) => string;
	pictureType: (contentType: string, fileName: string) => string;
	planConversion: (input: {
		visitors?: Visitor[];
		guests?: PlainPerson[];
		checkIns?: CheckIn[];
		answers?: Answer[];
		icons?: Record<string, { name: string; image: string }>;
		people?: PlainPerson[];
	}) => Plan;
	personLine: (entry: Entry, picture: string) => string;
	summaryLines: (plan: Plan, counts: Record<string, number>) => string[];
	rollbackProblems: (
		entries: LogEntry[],
		now: {
			people: Record<string, Record<string, unknown> | null>;
			checkIns: Record<string, Record<string, unknown> | null>;
			answers: Record<string, Record<string, unknown> | null>;
			laterCheckIns: Record<string, number>;
			ownHistory: Record<string, number>;
			answersOn: Record<string, Record<string, string>>;
		}
	) => { what: string; n: number }[];
}

// The migration calls PocketBase's migrate(up, down) when it loads: catch it.
const registered: unknown[][] = [];
(globalThis as { migrate?: unknown }).migrate = (...args: unknown[]) => registered.push(args);
const G = createRequire(import.meta.url)(
	fileURLToPath(
		new URL('../../../../pocketbase/pb_migrations/1795344914_guests_to_people.js', import.meta.url)
	)
) as Helpers;
delete (globalThis as { migrate?: unknown }).migrate;

// The board counts days in the classroom's time zone (see people.spec.ts).
const ownTimeZone = process.env.TZ;
beforeAll(() => (process.env.TZ = 'America/Los_Angeles'));
afterAll(() => {
	if (ownTimeZone === undefined) delete process.env.TZ;
	else process.env.TZ = ownTimeZone;
});

let serial = 0;
const visitor = (name: string, date: string, extra: Partial<Visitor> = {}): Visitor => {
	serial++;
	return {
		id: `v${String(serial).padStart(14, '0')}`,
		date,
		name,
		avatar: '',
		pronoun: '',
		created: `${date} 15:${String(serial % 60).padStart(2, '0')}:00.000Z`,
		...extra
	};
};
const someone = (id: string, name: string, extra: Partial<PlainPerson> = {}): PlainPerson => ({
	id,
	name,
	title: '',
	role: 'teacher',
	is_guest: true,
	active: true,
	created: '2026-09-01 12:00:00.000Z',
	...extra
});
const ICONS = {
	fox: { name: 'Fox', image: 'fox_abc.png' },
	owl: { name: 'Owl', image: 'owl_abc.png' },
	blank: { name: 'Blank', image: '' }
};

describe('the migration file', () => {
	it('registers one up and one down with PocketBase', () => {
		expect(registered).toHaveLength(1);
		expect(registered[0].map((fn) => typeof fn)).toEqual(['function', 'function']);
	});

	it("uses Add New Guest's titles and name limit", () => {
		expect(G.TITLES).toEqual([...GUEST_TITLES]);
		expect(G.NAME_MAX).toBe(GUEST_NAME_MAX);
	});

	it('avoids \\p{...} in its regular expressions (PocketBase ignores them without a word)', async () => {
		const fs = await import('node:fs');
		const source = fs.readFileSync(
			fileURLToPath(
				new URL(
					'../../../../pocketbase/pb_migrations/1795344914_guests_to_people.js',
					import.meta.url
				)
			),
			'utf8'
		);
		const code = source.replace(/^\s*\/\/.*$/gm, '');
		expect(code).not.toMatch(/\\p\{/);
	});
});

describe('names', () => {
	it('cleans a name as Add New Guest saves it', () => {
		for (const text of [
			'  Ann   Lee ',
			'Ann\tLee',
			'Ann  Lee',
			'﻿Ann Lee\n',
			'',
			'   ',
			'Zoë  Núñez'
		])
			expect(G.cleanName(text)).toBe(cleanGuestName(text));
		expect(G.cleanName(null)).toBe('');
	});

	it('tells visitors apart like the guest board: any case and spaces, but accents count', () => {
		expect(G.nameKey('  MOM ')).toBe(G.nameKey('mom'));
		expect(G.nameKey('Grandpa  Joe')).toBe(G.nameKey('grandpa joe'));
		expect(G.nameKey('José')).not.toBe(G.nameKey('Jose'));
	});

	it.each([
		['Mr. Lopez', 'Mr.', 'Lopez'],
		['mr lopez', 'Mr.', 'lopez'],
		['MRS. Smith', 'Mrs.', 'Smith'],
		['mrs smith', 'Mrs.', 'smith'],
		['Ms Frizzle', 'Ms.', 'Frizzle'],
		['Miss Honey', 'Miss', 'Honey'],
		['miss. honey', 'Miss', 'honey'],
		['Dr Kay', 'Dr.', 'Kay'],
		['Dr.Kay', 'Dr.', 'Kay'],
		['Mr. José Núñez', 'Mr.', 'José Núñez'],
		['Dr. 李', 'Dr.', '李']
	])('splits the title off %j', (name, title, rest) => {
		expect(G.splitTitle(name)).toEqual({ title, name: rest });
	});

	it.each([
		'Missy Elliott',
		'Drew',
		'Mrsmith',
		'Dr.',
		'Mr',
		'Mr. & Mrs. Garcia',
		'Coach Carter',
		'Grandma Rose',
		'Professor Plum',
		'Mx. Lee'
	])('leaves %j without a title', (name) => {
		expect(G.splitTitle(name)).toEqual({ title: '', name });
	});

	it('cuts a name to 60 letters, an emoji counting as one, without a space at the end', () => {
		const long = `${'Abcdefghi '.repeat(5)}Abcdefghi${'🙂'.repeat(5)}more`;
		const made = G.personName(long);
		expect(made.cut).toBe(true);
		expect(made.letters).toBe(68);
		expect([...made.name]).toHaveLength(GUEST_NAME_MAX);
		expect(made.name.endsWith('🙂')).toBe(true);
		const spaced = G.personName(`${'a'.repeat(59)} bcd`);
		expect(spaced.name).toBe('a'.repeat(59));
		expect(G.personName('Mr. ' + 'b'.repeat(60))).toMatchObject({ title: 'Mr.', cut: false });
		expect(G.personName('  Mr.   Lopez ')).toMatchObject({
			title: 'Mr.',
			name: 'Lopez',
			full: 'Mr. Lopez',
			titleSplit: true,
			cut: false
		});
	});

	it('shows a name like the app', () => {
		for (const person of [
			{ title: 'Mr.', name: 'Lopez' },
			{ title: '', name: 'Nana' }
		])
			expect(G.shownName(person)).toBe(displayName(person));
	});
});

describe('the picture and the pronoun', () => {
	it('takes the most recent he or she', () => {
		const rows = G.newestFirst([
			visitor('Pat', '2026-01-01', { pronoun: 'she' }),
			visitor('Pat', '2026-03-01', { pronoun: '' }),
			visitor('Pat', '2026-02-01', { pronoun: 'he' })
		]);
		expect(G.choosePronoun(rows)).toBe('he');
		expect(G.choosePronoun([visitor('Pat', '2026-01-01')])).toBe('');
		expect(G.choosePronoun([visitor('Pat', '2026-01-01', { pronoun: 'they' })])).toBe('');
	});

	it('takes the most recent icon that is still there with a picture', () => {
		const rows = G.newestFirst([
			visitor('Pat', '2026-04-01', { avatar: 'gone' }),
			visitor('Pat', '2026-03-01', { avatar: 'blank' }),
			visitor('Pat', '2026-02-01', { avatar: '' }),
			visitor('Pat', '2026-01-15', { avatar: 'owl' }),
			visitor('Pat', '2026-01-01', { avatar: 'fox' })
		]);
		expect(G.chooseIcon(rows, ICONS)).toBe('owl');
		expect(G.chooseIcon(rows.slice(0, 3), ICONS)).toBe('');
	});

	it('lists every icon to try, most recent first, each once (a missing file falls back)', () => {
		const rows = G.newestFirst([
			visitor('Pat', '2026-05-01', { avatar: 'owl' }),
			visitor('Pat', '2026-04-01', { avatar: 'gone' }),
			visitor('Pat', '2026-03-01', { avatar: 'blank' }),
			visitor('Pat', '2026-02-01', { avatar: 'owl' }),
			visitor('Pat', '2026-01-01', { avatar: 'fox' })
		]);
		expect(G.chooseIcons(rows, ICONS)).toEqual(['owl', 'fox']);
		expect(G.chooseIcon(rows, ICONS)).toBe('owl');
		expect(G.chooseIcons(rows.slice(1, 3), ICONS)).toEqual([]);
		const plan = G.planConversion({ visitors: rows, icons: ICONS });
		expect(plan.people[0]).toMatchObject({ icon: 'owl', icons: ['owl', 'fox'] });
	});

	it("takes a picture's type from its .attrs file, or from its name when that says nothing", () => {
		expect(G.pictureType('image/png', 'fox.png')).toBe('image/png');
		expect(G.pictureType('image/webp', 'fox.png')).toBe('image/webp');
		expect(G.pictureType('application/octet-stream', 'fox_abc.PNG')).toBe('image/png');
		expect(G.pictureType('', 'owl.jpeg')).toBe('image/jpeg');
		expect(G.pictureType('', 'owl.jpg')).toBe('image/jpeg');
		expect(G.pictureType(undefined as unknown as string, 'star.svg')).toBe('image/svg+xml');
		expect(G.pictureType('application/octet-stream', 'notes.txt')).toBe('application/octet-stream');
		expect(G.pictureType('', 'png')).toBe('');
	});

	it('orders by date, then by when the check-in was saved', () => {
		const a = visitor('Pat', '2026-02-01', { created: '2026-02-01 16:00:00.000Z' });
		const b = visitor('Pat', '2026-02-01', { created: '2026-02-01 15:00:00.000Z' });
		const c = visitor('Pat', '2026-01-01', { created: '2026-03-01 15:00:00.000Z' });
		expect(G.newestFirst([c, b, a]).map((row) => row.id)).toEqual([a.id, b.id, c.id]);
	});
});

describe('the plan', () => {
	it('makes one person per visitor name, from the most recent check-in', () => {
		const rows = [
			visitor('Mom', '2026-11-10', { avatar: 'fox', pronoun: 'she' }),
			visitor('  mom ', '2026-08-15', { avatar: 'owl' }),
			visitor('MOM', '2026-10-01', { avatar: 'owl', pronoun: 'he' }),
			visitor('Nana', '2026-11-16', { avatar: 'gone', pronoun: '' }),
			visitor('Nana', '2026-01-16', { avatar: 'owl', pronoun: 'she' })
		];
		const plan = G.planConversion({ visitors: rows, icons: ICONS });
		expect(plan.visitors).toBe(2);
		expect(plan.checkIns).toBe(5);
		expect(plan.people.map((entry) => entry.fields)).toEqual([
			{ name: 'Nana', title: '', role: 'teacher', pronoun: 'she', is_guest: true, active: true },
			{ name: 'Mom', title: '', role: 'teacher', pronoun: 'she', is_guest: true, active: true }
		]);
		expect(plan.people.map((entry) => entry.icon)).toEqual(['owl', 'fox']);
		expect(plan.people[1].links).toHaveLength(3);
		expect(plan.people[1].last).toBe('2026-11-10');
		expect(plan.people[1].spellings).toEqual(['Mom']);
	});

	it('leaves check-ins without a name alone', () => {
		const empty = visitor('', '2026-11-01');
		const spaces = visitor('   ', '2026-11-02');
		const plan = G.planConversion({ visitors: [empty, spaces, visitor('Ann', '2026-11-03')] });
		expect(plan.unnamed.sort()).toEqual([empty.id, spaces.id].sort());
		expect(plan.people).toHaveLength(1);
		expect(plan.checkIns).toBe(1);
	});

	it('makes one person of names that only differ in how the title is written', () => {
		const plan = G.planConversion({
			visitors: [
				visitor('Mr Lopez', '2026-10-01', { pronoun: 'he' }),
				visitor('mr. lopez', '2026-11-01', { avatar: 'fox' })
			],
			icons: ICONS
		});
		expect(plan.visitors).toBe(2);
		expect(plan.people).toHaveLength(1);
		expect(plan.people[0].fields).toMatchObject({ title: 'Mr.', name: 'lopez', pronoun: 'he' });
		expect(plan.people[0].spellings).toEqual(['mr. lopez', 'Mr Lopez']);
		expect(plan.people[0].links).toHaveLength(2);
	});

	it('links a name an active regular guest has, with their title or as the board compared it', () => {
		const lopez = someone('lopez', 'Lopez', { title: 'Mr.' });
		const kay = someone('kay', 'Dr Kay');
		const plan = G.planConversion({
			visitors: [
				visitor('mr lopez', '2026-10-01'),
				visitor('Mr. Lopez', '2026-10-08'),
				visitor('Dr Kay', '2026-10-02'),
				visitor('Rose', '2026-10-03')
			],
			guests: [lopez, kay]
		});
		const byKey = Object.fromEntries(plan.people.map((entry) => [entry.key, entry]));
		expect(byKey['mr. lopez']).toMatchObject({ match: 'lopez', fields: null, icon: '' });
		expect(byKey['mr. lopez'].links).toHaveLength(2);
		expect(byKey['dr. kay']).toMatchObject({ match: 'kay' });
		expect(byKey['rose']).toMatchObject({ match: '' });
	});

	it('links to the first-added of several regular guests with the name, and says so', () => {
		const plan = G.planConversion({
			visitors: [visitor('Pat', '2026-10-01')],
			guests: [
				someone('later', 'Pat', { created: '2026-10-01 10:00:00.000Z' }),
				someone('first', 'Pat', { created: '2026-09-01 10:00:00.000Z' })
			]
		});
		expect(plan.people[0].match).toBe('first');
		expect(plan.people[0].notes[0]).toMatch(/2 regular guests are called that/);
	});

	it('adds a guest even when a student, teacher or inactive guest has the name, and says so', () => {
		const people = [
			someone('s', 'Bluey', { role: 'student', is_guest: false }),
			someone('t', 'Perry', { title: 'Mr.', is_guest: false }),
			someone('o', 'Opal', { active: false })
		];
		const plan = G.planConversion({
			visitors: [
				visitor('Bluey', '2026-10-01'),
				visitor('Mr. Perry', '2026-10-02'),
				visitor('Perry', '2026-10-03'),
				visitor('Opal', '2026-10-04')
			],
			guests: people.filter((person) => person.is_guest && person.active),
			people
		});
		expect(plan.people.every((entry) => !entry.match)).toBe(true);
		const notes = Object.fromEntries(plan.people.map((entry) => [entry.key, entry.notes]));
		expect(notes['bluey']).toEqual(['a student on the People page is also called Bluey']);
		expect(notes['mr. perry']).toEqual(['a teacher on the People page is also called Mr. Perry']);
		expect(notes['perry']).toEqual(['a teacher on the People page is also called Mr. Perry']);
		expect(notes['opal']).toEqual(['an inactive person on the People page is also called Opal']);
	});

	it('keeps the earliest check-in of a day and moves the answers it lacks', () => {
		const early = visitor('Pat', '2026-11-03', { created: '2026-11-03 15:00:00.000Z' });
		const late = visitor('pat', '2026-11-03', { created: '2026-11-03 16:00:00.000Z' });
		const later = visitor('PAT', '2026-11-03', { created: '2026-11-03 17:00:00.000Z' });
		const other = visitor('Pat', '2026-11-04');
		const answers = [
			{ id: 'a1', guest: early.id, question: 'feelings', created: '1' },
			{ id: 'a2', guest: late.id, question: 'feelings', created: '2' },
			{ id: 'a3', guest: late.id, question: 'qotd:q00000000000001', created: '3' },
			{ id: 'a4', guest: later.id, question: 'qotd:q00000000000001', created: '4' },
			{ id: 'a5', guest: other.id, question: 'feelings', created: '5' }
		];
		const plan = G.planConversion({ visitors: [later, other, early, late], answers });
		const [entry] = plan.people;
		expect(entry.merges).toEqual([
			{ date: '2026-11-03', keep: early.id, drop: [late.id, later.id], icons: [] }
		]);
		expect(entry.moves).toEqual([{ id: 'a3', from: late.id, to: early.id }]);
		expect(entry.drops).toEqual([
			{ id: 'a2', from: late.id, keep: 'a1' },
			{ id: 'a4', from: later.id, keep: 'a3' }
		]);
		expect(entry.links.sort()).toEqual([early.id, other.id].sort());
	});

	it("keeps a regular guest's own check-in of that day when it came first", () => {
		const theirs = {
			id: 'own000000000001',
			date: '2026-11-05',
			person: 'lopez',
			created: '2026-11-05 14:00:00.000Z'
		};
		const visit = visitor('Mr. Lopez', '2026-11-05', { created: '2026-11-05 15:00:00.000Z' });
		const plan = G.planConversion({
			visitors: [visit],
			guests: [someone('lopez', 'Lopez', { title: 'Mr.' })],
			checkIns: [theirs],
			answers: [{ id: 'a1', guest: visit.id, question: 'feelings', created: '1' }]
		});
		const [entry] = plan.people;
		expect(entry.merges).toEqual([
			{ date: '2026-11-05', keep: theirs.id, drop: [visit.id], icons: [] }
		]);
		expect(entry.moves).toEqual([{ id: 'a1', from: visit.id, to: theirs.id }]);
		expect(entry.links).toEqual([]);
	});

	it("deletes a regular guest's own check-in when a visitor's of that day came first", () => {
		const theirs = {
			id: 'own000000000001',
			date: '2026-11-05',
			person: 'lopez',
			created: '2026-11-05 16:00:00.000Z'
		};
		const visit = visitor('mr lopez', '2026-11-05', { created: '2026-11-05 15:00:00.000Z' });
		const plan = G.planConversion({
			visitors: [visit],
			guests: [someone('lopez', 'Lopez', { title: 'Mr.' })],
			checkIns: [theirs]
		});
		expect(plan.people[0].merges).toEqual([
			{ date: '2026-11-05', keep: visit.id, drop: [theirs.id], icons: [] }
		]);
		expect(plan.people[0].links).toEqual([visit.id]);
	});

	it('keeps two long names apart that only differ after the 60 letters kept, and says so', () => {
		const start = 'Captain Bartholomew Fitzgerald Montgomery-Smythe the Brave o';
		const alpha = visitor(`${start}f Station Alpha`, '2026-10-15', {
			created: '2026-10-15 15:00:00.000Z',
			avatar: 'fox'
		});
		const beta = visitor(`${start}f Station Beta`, '2026-10-15', {
			created: '2026-10-15 15:10:00.000Z',
			avatar: 'owl'
		});
		const answers = [
			{ id: 'a1', guest: alpha.id, question: 'feelings', created: '1' },
			{ id: 'a2', guest: beta.id, question: 'feelings', created: '2' }
		];
		const plan = G.planConversion({ visitors: [alpha, beta], answers, icons: ICONS });
		expect(plan.people).toHaveLength(2);
		expect(plan.people.map((entry) => entry.fields!.name)).toEqual([start, start]);
		for (const entry of plan.people) {
			expect(entry.merges).toEqual([]);
			expect(entry.drops).toEqual([]);
			expect(entry.links).toHaveLength(1);
			expect(entry.notes).toHaveLength(1);
			expect(entry.notes[0]).toMatch(
				/^1 other added guest has this name too, once cut to 60 letters \(from ".*Station (Alpha|Beta)"\)/
			);
		}
		expect(G.personKey(alpha.name)).not.toBe(G.personKey(beta.name));
	});

	it('notes an added name that only matches a regular guest once cut', () => {
		const start = 'Professor Maximiliana Montgomery-Wellington the Third of Wes';
		const plan = G.planConversion({
			visitors: [visitor(`${start}tminster Abbey`, '2026-10-01')],
			guests: [someone('prof', start)]
		});
		expect(plan.people[0].match).toBe('');
		expect(plan.people[0].notes).toEqual([
			`a regular guest on the People page is also called ${start} (their name is only the same once cut to 60 letters)`
		]);
	});

	it('links a title written with or without its dot to the regular guest with it', () => {
		const people = [
			someone('g1', 'Mr Lopez'),
			someone('g2', 'Kay', { title: 'Dr.' }),
			someone('t1', 'Ms Frizzle', { is_guest: false })
		];
		const plan = G.planConversion({
			visitors: [
				visitor('Mr. Lopez', '2026-10-01'),
				visitor('dr kay', '2026-10-02'),
				visitor('Ms. Frizzle', '2026-10-03')
			],
			guests: people.filter((person) => person.is_guest),
			people
		});
		const byKey = Object.fromEntries(plan.people.map((entry) => [entry.key, entry]));
		expect(byKey['mr. lopez']).toMatchObject({ match: 'g1', matchName: 'Mr Lopez', notes: [] });
		expect(byKey['dr. kay']).toMatchObject({ match: 'g2', matchName: 'Dr. Kay' });
		expect(byKey['ms. frizzle']).toMatchObject({ match: '' });
		expect(byKey['ms. frizzle'].notes).toEqual([
			'a teacher on the People page is also called Ms Frizzle'
		]);
		expect(G.personKey('Mr Lopez')).toBe(G.personKey('mr.  lopez'));
	});

	it("lets a real answer take the place of the kept check-in's empty one", () => {
		const kept = visitor('Nell', '2026-11-08', { created: '2026-11-08 15:00:00.000Z' });
		const second = visitor('nell', '2026-11-08', { created: '2026-11-08 15:05:00.000Z' });
		const third = visitor('NELL', '2026-11-08', { created: '2026-11-08 15:06:00.000Z' });
		const plan = G.planConversion({
			visitors: [kept, second, third],
			answers: [
				{ id: 'e0', guest: kept.id, question: 'feelings', created: '1', empty: true },
				{ id: 'r2', guest: second.id, question: 'feelings', created: '2' },
				{ id: 'r3', guest: third.id, question: 'feelings', created: '3' },
				{ id: 'q0', guest: kept.id, question: 'qotd:q', created: '4' },
				{ id: 'q2', guest: second.id, question: 'qotd:q', created: '5', empty: true }
			]
		});
		const [entry] = plan.people;
		expect(entry.moves).toEqual([{ id: 'r2', from: second.id, to: kept.id }]);
		expect(entry.drops).toEqual([
			{ id: 'e0', from: kept.id, keep: 'r2', empty: true },
			{ id: 'q2', from: second.id, keep: 'q0' },
			{ id: 'r3', from: third.id, keep: 'r2' }
		]);
	});

	it('replaces an empty answer moved in from an earlier merged check-in, too', () => {
		const kept = visitor('Bo', '2026-11-09', { created: '2026-11-09 15:00:00.000Z' });
		const second = visitor('bo', '2026-11-09', { created: '2026-11-09 15:05:00.000Z' });
		const third = visitor('BO', '2026-11-09', { created: '2026-11-09 15:06:00.000Z' });
		const plan = G.planConversion({
			visitors: [kept, second, third],
			answers: [
				{ id: 'e2', guest: second.id, question: 'feelings', created: '1', empty: true },
				{ id: 'r3', guest: third.id, question: 'feelings', created: '2' }
			]
		});
		const [entry] = plan.people;
		expect(entry.moves).toEqual([{ id: 'r3', from: third.id, to: kept.id }]);
		expect(entry.drops).toEqual([{ id: 'e2', from: second.id, keep: 'r3', empty: true }]);
	});

	it('says when check-ins made one had different icons (maybe two people with one name)', () => {
		const moms = [
			visitor('Mom', '2026-11-18', { created: '2026-11-18 15:00:00.000Z', avatar: 'fox' }),
			visitor('Mom', '2026-11-18', { created: '2026-11-18 15:02:00.000Z', avatar: 'owl' }),
			visitor('Mom', '2026-11-11', { created: '2026-11-11 15:00:00.000Z', avatar: 'fox' }),
			visitor('mom', '2026-11-11', { created: '2026-11-11 15:01:00.000Z', avatar: 'fox' }),
			visitor('Mom', '2026-11-04', { created: '2026-11-04 15:00:00.000Z', avatar: '' }),
			visitor('Mom', '2026-11-04', { created: '2026-11-04 15:01:00.000Z', avatar: 'owl' })
		];
		const plan = G.planConversion({ visitors: moms, icons: ICONS });
		const [entry] = plan.people;
		expect(entry.merges.map((merge) => [merge.date, merge.icons])).toEqual([
			['2026-11-04', []],
			['2026-11-11', []],
			['2026-11-18', ['fox', 'owl']]
		]);
		expect(entry.notes).toEqual([
			'check-ins with different icons on 2026-11-18 were made one (maybe two people with one name)'
		]);
		const counts = {
			linked: 3,
			merged: 3,
			moved: 0,
			dropped: 0,
			copied: 1,
			noIcon: 0,
			failed: 0,
			titles: 0,
			cut: 0,
			spellings: 0
		};
		expect(G.summaryLines(plan, counts)).toContain(
			'1 day with same-name check-ins that had different icons, made one (maybe two people with one name, like two Moms): see "different icons" below'
		);
		expect(G.summaryLines(plan, { ...counts, moved: 1, dropped: 2, replaced: 1 })[1]).toBe(
			'3 check-ins linked; 3 same-day check-ins merged into the one kept (1 answer moved, 2 answers dropped: the kept check-in already had one, 1 empty answer of the kept check-in replaced by a moved one)'
		);
	});

	it('changes nothing when there are no visitors', () => {
		expect(G.planConversion({})).toEqual({ visitors: 0, checkIns: 0, unnamed: [], people: [] });
	});
});

describe('after the migration, the app', () => {
	const asIcon = (id: string) =>
		({
			id,
			collectionId: 'pbc_icons',
			collectionName: 'icons',
			name: id,
			image: `${id}.png`,
			for_guests: true,
			for_calendar: false
		}) as IconRecord;
	const icons = new Map(['fox', 'owl'].map((id) => [id, asIcon(id)]));
	const asCheckIn = (row: Visitor, person = ''): GuestDaily =>
		({
			...row,
			collectionId: 'pbc_4221468678',
			collectionName: 'guest_dailies',
			here: '',
			person
		}) as unknown as GuestDaily;
	const rows = [
		visitor('Mom', '2026-11-10', { avatar: 'fox', pronoun: 'she' }),
		visitor('mom', '2026-08-15', { avatar: 'owl' }),
		visitor('Mr Green', '2026-11-18', { avatar: 'owl', pronoun: 'he' }),
		visitor('Nana', '2026-11-16', { avatar: 'owl', pronoun: 'she' }),
		visitor('Abuela', '2026-09-01', { avatar: 'fox' })
	];
	const plan = G.planConversion({ visitors: rows, icons: Object.fromEntries(icons) });
	// what PocketBase holds afterwards: the people, with their own copy of the icon's picture
	const people: Person[] = plan.people.map((entry, at) => ({
		id: `person${at}`,
		collectionId: 'pbc_1795321340',
		collectionName: 'people',
		...entry.fields!,
		role: 'teacher',
		pronoun: entry.fields!.pronoun as Person['pronoun'],
		avatar: entry.icon ? `${entry.icon}_copy.png` : '',
		created: '2026-12-01 21:00:00.000Z'
	})) as Person[];
	const personOf = new Map<string, string>();
	plan.people.forEach((entry, at) => entry.links.forEach((id) => personOf.set(id, `person${at}`)));
	const history = rows.map((row) => asCheckIn(row, personOf.get(row.id)));

	it('shows them on the guest board as regular guests, in the same order as before', () => {
		const input = { history, today: [], peopleById: new Map(), icons, guestPeople: [] };
		const before = guestBoardTiles({ ...input, history: rows.map((row) => asCheckIn(row)) });
		const after = guestBoardTiles({
			...input,
			history,
			guestPeople: people,
			peopleById: new Map(people.map((person) => [person.id, person]))
		});
		expect(before.map((tile) => tile.kind)).toEqual(Array(4).fill('visitor'));
		expect(after.map((tile) => tile.kind)).toEqual(Array(4).fill('regular'));
		expect(after.map((tile) => tile.label)).toEqual(['Mr. Green', 'Nana', 'Mom', 'Abuela']);
		expect(before.map((tile) => tile.label)).toEqual(['Mr Green', 'Nana', 'Mom', 'Abuela']);
		expect(after.map((tile) => tile.lastSeen)).toEqual(before.map((tile) => tile.lastSeen));
		expect(guestOrder(after)).toEqual(people.map((person) => `person:${person.id}`));
		// one board name, one person
		expect(new Set(before.map((tile) => tile.key)).size).toBe(plan.visitors);
	});

	it("shows a linked check-in with the person's name and picture, the check-in itself unchanged", () => {
		const mom = people.find((person) => person.name === 'Mom')!;
		const old = history.find((row) => row.name === 'mom')!;
		expect(old.name).toBe('mom');
		expect(old.avatar).toBe('owl');
		expect(guestDisplayName(old, mom)).toBe('Mom');
		expect(guestPictureUrl(mom, icons.get(old.avatar))).toContain(`/${mom.id}/fox_copy.png`);
	});
});

describe('what is printed', () => {
	it('says what happened to each person', () => {
		const long = `Mr. ${'Abcdefghij'.repeat(7)}`;
		const plan = G.planConversion({
			visitors: [
				visitor('mr lopez', '2026-10-01', { pronoun: 'he', avatar: 'fox' }),
				visitor('Mr. Lopez', '2026-10-08', { created: '2026-10-08 15:00:00.000Z' }),
				visitor('Mr. Lopez', '2026-10-08', { created: '2026-10-08 16:00:00.000Z' }),
				visitor(long, '2026-09-01'),
				visitor('grandma  rose', '2026-09-02')
			],
			guests: [someone('rose', 'Rose', { title: 'Grandma' })],
			people: [someone('s', 'Rose', { role: 'student', is_guest: false })],
			icons: ICONS
		});
		const lines = plan.people.map((entry) =>
			G.personLine(
				entry,
				entry.icon
					? 'picture copied from the icon "Fox"'
					: 'no picture: none of their icons has one'
			)
		);
		expect(lines).toEqual([
			'added "Mr. Lopez" (from "Mr. Lopez", "mr lopez"; 3 check-ins, the last on 2026-10-08; 1 same-day check-in merged; title Mr. split off; he; picture copied from the icon "Fox")',
			'linked "grandma rose" to the regular guest Grandma Rose (1 check-in, the last on 2026-09-02)',
			`added "Mr. ${'Abcdefghij'.repeat(6)}" (from "${long}"; 1 check-in, the last on 2026-09-01; title Mr. split off; name cut to 60 letters (it had 70); no pronoun; no picture: none of their icons has one)`
		]);
		expect(
			G.summaryLines(plan, {
				linked: 4,
				merged: 1,
				moved: 0,
				dropped: 0,
				copied: 1,
				noIcon: 1,
				failed: 0,
				titles: 2,
				cut: 1,
				spellings: 1
			})
		).toEqual([
			'4 earlier visitors (5 check-ins) became regular guests: 2 added to the People page, 1 linked to a regular guest already there',
			'4 check-ins linked; 1 same-day check-in merged into the one kept (0 answers moved, 0 answers dropped: the kept check-in already had one)',
			'pictures: 1 copied, 1 without (no icon with a picture), 0 not copied (see their lines)',
			'names: 2 titles moved to the title, 1 cut to 60 letters, 1 name written two ways made one person'
		]);
	});
});

describe('the rollback check', () => {
	const added = {
		kind: 'added',
		person: 'p1',
		data: {
			person: { id: 'p1', name: 'Nana', updated: 'u1' },
			linked: [{ id: 'g1', person: '', name: 'Nana', updated: 'x' }],
			merged: [{ row: { id: 'g2' }, into: 'g1' }],
			moved: [{ row: { id: 'a1', guest: 'g2', updated: 'y' }, to: 'g1' }],
			dropped: [{ row: { id: 'a2', guest: 'g2' }, kept: 'a0' }],
			answers: { g1: { a0: 'z', a1: 'y' } }
		}
	};
	const linked = {
		kind: 'linked',
		person: 'rose',
		data: { linked: [{ id: 'g3', person: '', name: 'Rose', updated: 'w' }] }
	};
	const untouched = () => ({
		people: { p1: { id: 'p1', name: 'Nana', updated: 'u1', extra: 'a later field' } } as Record<
			string,
			Record<string, unknown> | null
		>,
		checkIns: {
			g1: { id: 'g1', person: 'p1', name: 'Nana', updated: 'x' },
			g2: null,
			g3: { id: 'g3', person: 'rose', name: 'Rose', updated: 'w' }
		} as Record<string, Record<string, unknown> | null>,
		answers: { a1: { id: 'a1', guest: 'g1', updated: 'y' }, a2: null } as Record<
			string,
			Record<string, unknown> | null
		>,
		laterCheckIns: {} as Record<string, number>,
		ownHistory: {} as Record<string, number>,
		answersOn: { g1: { a0: 'z', a1: 'y' } } as Record<string, Record<string, string>>
	});

	it('counts each kind, in words for one or more', () => {
		const now = untouched();
		now.checkIns.g1 = null;
		now.checkIns.g3 = null;
		now.laterCheckIns.p1 = 3;
		expect(G.rollbackProblems([added, linked], now)).toEqual([
			{ what: 'added guest was checked in again', n: 1 },
			{ what: 'check-ins it linked were changed or deleted', n: 2 }
		]);
	});

	it('finds nothing when nothing was used', () => {
		expect(G.rollbackProblems([added, linked], untouched())).toEqual([]);
	});

	it.each([
		[
			'edited',
			(now: ReturnType<typeof untouched>) =>
				(now.people.p1 = { id: 'p1', name: 'Nan', updated: 'u2' }),
			'added guest was edited (name, title, picture, birthday, video ...)'
		],
		[
			'deleted',
			(now: ReturnType<typeof untouched>) => (now.people.p1 = null),
			'added guest was deleted'
		],
		[
			'checked in again',
			(now: ReturnType<typeof untouched>) => (now.laterCheckIns.p1 = 1),
			'added guest was checked in again'
		],
		[
			'given attendance',
			(now: ReturnType<typeof untouched>) => (now.ownHistory.p1 = 2),
			'added guest got attendance or answers of their own'
		],
		[
			'given an answer',
			(now: ReturnType<typeof untouched>) => (now.answersOn.g1 = { a0: 'z', a1: 'y', a9: 'n' }),
			'answer of an added guest was given or changed'
		],
		[
			'a check-in taken back',
			(now: ReturnType<typeof untouched>) => (now.checkIns.g3 = null),
			'check-in it linked was changed or deleted'
		],
		[
			'an answer moved since',
			(now: ReturnType<typeof untouched>) =>
				(now.answers.a1 = { id: 'a1', guest: 'g9', updated: 'y' }),
			'answer it moved was changed or deleted'
		],
		[
			'a deleted check-in back',
			(now: ReturnType<typeof untouched>) => (now.checkIns.g2 = { id: 'g2' }),
			'check-in it deleted is back'
		]
	])('notices a guest %s', (_, change, what) => {
		const now = untouched();
		change(now);
		expect(G.rollbackProblems([added, linked], now)).toEqual([{ what, n: 1 }]);
	});
});
