import { describe, expect, it } from 'vitest';
import type { GuestDaily, IconRecord, Person, PersonDaily } from '#lib/pb/types.ts';
import { FEELINGS, FEELINGS_QUESTION, LOTS_OF_FEELINGS_FROM } from './feelings.ts';
import {
	answererKey,
	answererLook,
	askFor,
	checkQuestion,
	currentAnswers,
	drawnLayout,
	findAnswerer,
	guestAnswerers,
	hasPicks,
	identityOf,
	inLots,
	invitedAnswerers,
	isRevealed,
	listedPeople,
	LOTS_POCKET,
	newest,
	notAnswered,
	openQuestion,
	padsColumn,
	pocketsOf,
	roundOf,
	rowKey,
	tally,
	togglePick,
	validQuestion,
	type Answerer,
	type AnswererKey,
	type AnswerRecord,
	type AnswerValue,
	type PadQuestion
} from './protocol.ts';

// --- fixtures ----------------------------------------------------------------------------------

const person = (id: string, fields: Partial<Person> = {}): Person =>
	({
		id,
		collectionId: 'pbc_1795321340',
		collectionName: 'people',
		name: id,
		role: 'student',
		is_guest: false,
		active: true,
		...fields
	}) as Person;
const teacher = (id: string, fields: Partial<Person> = {}) =>
	person(id, { role: 'teacher', ...fields });
const daily = (id: string, here: PersonDaily['here']) => [id, { here } as PersonDaily] as const;
const checkIn = (id: string, created: string, fields: Partial<GuestDaily> = {}): GuestDaily =>
	({
		id,
		collectionId: 'pbc_4221468678',
		collectionName: 'guest_dailies',
		date: '2026-11-30',
		name: `Guest ${id}`,
		avatar: '',
		here: '',
		person: '',
		created,
		...fields
	}) as GuestDaily;

const ann = person('ann');
const bo = person('bo');
const cy = person('cy');
const gone = person('gone', { active: false });
const kay = teacher('kay', { title: 'Ms.' });
const lee = teacher('lee');
const lopez = teacher('lopez', { is_guest: true, title: 'Mr.' });
const nana = teacher('nana', { is_guest: true, active: false });
const people = [ann, bo, cy, gone, kay, lee, lopez, nana];
const peopleById = new Map(people.map((p) => [p.id, p]));

const keys = (answerers: Answerer[]) => answerers.map(answererKey);
const one = (a: Answerer) => ({ ...a }) as Answerer;

const row = (fields: Partial<AnswerRecord>): AnswerRecord =>
	({
		id: fields.id ?? Math.random().toString(36).slice(2),
		collectionId: 'pbc_1795344911',
		collectionName: 'answers',
		date: '2026-11-30',
		question: 'feelings',
		person: '',
		guest: '',
		value: null,
		round: 0,
		by: 'board',
		updated: '2026-11-30 08:00:00.000Z',
		...fields
	}) as AnswerRecord;

const question = (fields: Partial<PadQuestion> = {}): PadQuestion => ({
	...FEELINGS_QUESTION,
	round: 0,
	screen: 'abcdefghijkl',
	at: '2026-11-30T16:00:00.000Z',
	...fields
});
const Q = question();
const picks = (...choices: string[]): AnswerValue => ({ choices });

// --- answerers -----------------------------------------------------------------------------------

describe('answererKey, rowKey and identityOf', () => {
	it('keeps a person and a check-in with the same id apart', () => {
		const sameId = checkIn('ann', '2026-11-30 08:00:00.000Z');
		expect(answererKey({ person: ann })).toBe('p:ann');
		expect(answererKey({ guest: sameId })).toBe('g:ann');
		expect(answererKey({ person: ann })).not.toBe(answererKey({ guest: sameId }));
	});

	it('sets exactly one of person and guest', () => {
		expect(identityOf({ person: ann })).toEqual({ person: 'ann', guest: '' });
		const rose = checkIn('rose', '2026-11-30 08:00:00.000Z');
		expect(identityOf({ guest: rose })).toEqual({ person: '', guest: 'rose' });
	});

	it('gives a row the key of the answerer it was saved for', () => {
		const rose = checkIn('rose', '2026-11-30 08:00:00.000Z', { person: 'lopez' });
		for (const answerer of [{ person: ann }, { guest: rose }] as Answerer[])
			expect(rowKey(row(identityOf(answerer)))).toBe(answererKey(answerer));
	});
});

describe('invitedAnswerers', () => {
	it('invites the present students, then the present teachers', () => {
		const dailyMap = new Map([
			daily('ann', 'present'),
			daily('cy', 'present'),
			daily('kay', 'present')
		]);
		expect(keys(invitedAnswerers('present', people, dailyMap))).toEqual(['p:ann', 'p:cy', 'p:kay']);
	});

	it('falls back to everyone not marked absent, group by group, while nobody is marked present', () => {
		const dailyMap = new Map([daily('bo', 'absent'), daily('lee', 'present')]);
		expect(keys(invitedAnswerers('present', people, dailyMap))).toEqual(['p:ann', 'p:cy', 'p:lee']);
		expect(keys(invitedAnswerers('present', people, new Map()))).toEqual([
			'p:ann',
			'p:bo',
			'p:cy',
			'p:kay',
			'p:lee'
		]);
	});

	it('never invites the absent, the inactive, or regular guests as people', () => {
		const dailyMap = new Map([
			daily('ann', 'present'),
			daily('bo', 'absent'),
			daily('gone', 'present'),
			daily('lopez', 'present'),
			daily('kay', 'absent')
		]);
		expect(keys(invitedAnswerers('present', people, dailyMap))).toEqual(['p:ann', 'p:lee']);
	});

	it('invites every guest checked in today after the teachers, in check-in order', () => {
		// the presenter loads them newest first, and appends live check-ins
		const guests = [
			checkIn('g2', '2026-11-30 08:05:00.000Z', { person: 'lopez' }),
			checkIn('g1', '2026-11-30 08:01:00.000Z'),
			checkIn('g4', '2026-11-30 08:20:00.000Z'),
			checkIn('g3', '2026-11-30 08:10:00.000Z')
		];
		const invited = invitedAnswerers('present', people, new Map([daily('ann', 'present')]), guests);
		expect(keys(invited)).toEqual(['p:ann', 'p:kay', 'p:lee', 'g:g1', 'g:g2', 'g:g3', 'g:g4']);
		// each check-in as itself, the earlier visitor (no person) too
		expect(invited[3]).toEqual({ guest: guests[1] });
		expect(invited[4]).toEqual({ guest: guests[0] });
	});

	it('skips the check-ins of people switched off or no longer guests, and those taken back', () => {
		const guests = [
			checkIn('g1', '2026-11-30 08:01:00.000Z', { person: 'nana' }), // inactive
			checkIn('g2', '2026-11-30 08:02:00.000Z', { person: 'kay' }), // a teacher again
			checkIn('g3', '2026-11-30 08:03:00.000Z', { person: 'lopez' }),
			checkIn('g4', '2026-11-30 08:04:00.000Z', { person: 'deleted' }) // the person is gone
		];
		expect(keys(guestAnswerers(guests, peopleById))).toEqual(['g:g3', 'g:g4']);
		const takenBack = guests.filter((guest) => guest.id !== 'g3');
		expect(keys(guestAnswerers(takenBack, peopleById))).toEqual(['g:g4']);
	});

	it("invites no guests for 'presentStudents'", () => {
		const guests = [checkIn('g1', '2026-11-30 08:01:00.000Z')];
		expect(keys(invitedAnswerers('presentStudents', people, new Map(), guests))).toEqual([
			'p:ann',
			'p:bo',
			'p:cy'
		]);
	});

	it('finds an invited answerer by key', () => {
		const invited = invitedAnswerers('present', people, new Map(), [
			checkIn('g1', '2026-11-30 08:01:00.000Z')
		]);
		expect(findAnswerer(invited, 'g:g1')).toEqual({ guest: expect.objectContaining({ id: 'g1' }) });
		expect(findAnswerer(invited, 'p:kay')).toEqual({ person: kay });
		expect(findAnswerer(invited, 'p:gone')).toBeUndefined();
	});
});

describe('listedPeople', () => {
	it('lists every active student and teacher, never guests, with the absent ones apart', () => {
		const dailyMap = new Map([
			daily('bo', 'absent'),
			daily('lee', 'absent'),
			daily('ann', 'present')
		]);
		expect(listedPeople(people, dailyMap)).toEqual({
			students: [ann, cy],
			teachers: [kay],
			away: [bo, lee]
		});
		expect(listedPeople(people, new Map())).toEqual({
			students: [ann, bo, cy],
			teachers: [kay, lee],
			away: []
		});
	});
});

describe('answererLook', () => {
	const icon = { id: 'cat', collectionId: 'icons', name: 'Cat', image: 'cat.png' } as IconRecord;
	const icons = new Map([[icon.id, icon]]);

	it('draws a person with their name (and title) and their picture, or the default', () => {
		const withPicture = teacher('kay', { title: 'Ms.', avatar: 'kay.png' });
		const look = answererLook({ person: withPicture }, peopleById, icons);
		expect(look).toMatchObject({ key: 'p:kay', name: 'Ms. kay', kind: 'teacher' });
		expect(look.picture).toMatch(/\/api\/files\/pbc_1795321340\/kay\/kay\.png$/);
		expect(answererLook({ person: withPicture }, peopleById, icons, '100x100').picture).toMatch(
			/kay\.png\?thumb=100x100$/
		);
		expect(answererLook({ person: ann }, peopleById, icons)).toMatchObject({
			name: 'ann',
			picture: '/defaults/avatar.png',
			kind: 'student'
		});
	});

	it('draws a guest as the guest screen does', () => {
		const visitor = checkIn('g1', '2026-11-30 08:01:00.000Z', {
			name: 'Grandma Rose',
			avatar: 'cat'
		});
		expect(answererLook({ guest: visitor }, peopleById, icons)).toMatchObject({
			key: 'g:g1',
			name: 'Grandma Rose',
			kind: 'guest'
		});
		expect(answererLook({ guest: visitor }, peopleById, icons).picture).toMatch(/cat\.png$/);
		const regular = checkIn('g2', '2026-11-30 08:02:00.000Z', { name: 'Lopez', person: 'lopez' });
		expect(answererLook({ guest: regular }, peopleById, icons)).toMatchObject({
			name: 'Mr. lopez',
			picture: '/defaults/avatar.png'
		});
	});

	it('asks about someone by name', () => {
		expect(askFor(Q, 'Arthur')).toBe('How does Arthur feel today?');
	});
});

// --- answers -------------------------------------------------------------------------------------

describe('newest', () => {
	it('takes the larger `updated`, and the incoming one on a tie', () => {
		const old = row({ id: 'a', updated: '2026-11-30 08:00:00.000Z' });
		const fresh = row({ id: 'a', updated: '2026-11-30 08:00:01.000Z' });
		expect(newest(old, fresh)).toBe(fresh);
		expect(newest(fresh, old)).toBe(fresh);
		const tie = row({ id: 'a', updated: old.updated, value: picks('sad') });
		expect(newest(old, tie)).toBe(tie);
		expect(newest(undefined, old)).toBe(old);
	});
});

describe('currentAnswers', () => {
	it('keys person rows and guest rows apart', () => {
		const answers = currentAnswers(
			[row({ person: 'ann', value: picks('happy') }), row({ guest: 'ann', value: picks('sad') })],
			'feelings',
			0
		);
		expect(answers.get('p:ann')).toEqual(picks('happy'));
		expect(answers.get('g:ann')).toEqual(picks('sad'));
	});

	it('skips no answer (null, {choices: []}), other questions and other rounds', () => {
		const answers = currentAnswers(
			[
				row({ person: 'ann', value: null }),
				row({ person: 'bo', value: picks() }),
				row({ person: 'cy', value: picks('happy'), round: 1 }),
				row({ person: 'kay', value: picks('happy'), question: 'calendar.month' }),
				row({ person: 'lee', value: picks('calm') })
			],
			'feelings',
			0
		);
		expect([...answers.keys()]).toEqual(['p:lee']);
		expect(
			currentAnswers([row({ person: 'cy', value: picks('happy'), round: 1 })], 'feelings', 1).size
		).toBe(1);
	});

	it('takes the newest row of an answerer, and drops repeats and junk from the picks', () => {
		const answers = currentAnswers(
			[
				row({ id: 'b', person: 'ann', value: picks('sad'), updated: '2026-11-30 08:00:02.000Z' }),
				row({ id: 'a', person: 'ann', value: picks('happy'), updated: '2026-11-30 08:00:01.000Z' }),
				row({
					person: 'bo',
					value: { choices: ['happy', 'happy', 3 as unknown as string, 'calm'] }
				})
			],
			'feelings',
			0
		);
		expect(answers.get('p:ann')).toEqual(picks('sad'));
		expect(answers.get('p:bo')).toEqual(picks('happy', 'calm'));
	});
});

describe('togglePick', () => {
	it('adds a pick, and takes a picked one off', () => {
		expect(togglePick(null, 'happy', Q)).toEqual(picks('happy'));
		expect(togglePick(picks('happy'), 'tired', Q)).toEqual(picks('happy', 'tired'));
		expect(togglePick(picks('happy', 'tired'), 'happy', Q)).toEqual(picks('tired'));
	});

	it('gives null when the last pick comes off', () => {
		expect(togglePick(picks('happy'), 'happy', Q)).toBeNull();
		expect(hasPicks(togglePick(picks('happy'), 'happy', Q))).toBe(false);
	});

	it("adds with no limit for 'many', up to all nine, in the order picked, never twice", () => {
		let value: AnswerValue | null = null;
		const order = ['mad', 'happy', 'sick', 'calm', 'sad', 'silly', 'tired', 'scared', 'excited'];
		for (const id of order) value = togglePick(value, id, Q);
		expect(value).toEqual(picks(...order));
		expect(togglePick(picks('happy', 'happy', 'sad'), 'calm', Q)).toEqual(
			picks('happy', 'sad', 'calm')
		);
	});

	it("replaces the pick for 'one'", () => {
		const oneQ = question({ kind: 'one' });
		expect(togglePick(picks('happy'), 'sad', oneQ)).toEqual(picks('sad'));
		expect(togglePick(picks('sad'), 'sad', oneQ)).toBeNull();
	});

	it('drops colours with their id', () => {
		const value: AnswerValue = { choices: ['happy', 'sad'], colors: { happy: 'red', sad: 'blue' } };
		expect(togglePick(value, 'happy', Q)).toEqual({ choices: ['sad'], colors: { sad: 'blue' } });
		expect(
			togglePick(
				{ choices: ['happy'], colors: { happy: 'red' } },
				'calm',
				question({ kind: 'one' })
			)
		).toEqual(picks('calm'));
	});

	it("changes nothing for an id that isn't a choice", () => {
		expect(togglePick(picks('happy'), 'grumpy', Q)).toEqual(picks('happy'));
		expect(togglePick(null, 'grumpy', Q)).toBeNull();
	});
});

describe('pocketsOf and LOTS_OF_FEELINGS_FROM', () => {
	it('is 4: "more than 3"', () => {
		expect(LOTS_OF_FEELINGS_FROM).toBe(4);
		expect(Q.lots).toEqual({ from: 4, label: 'A lot of Feelings!' });
	});

	it('puts 3 picks on their 3 faces, in the faces order', () => {
		expect(pocketsOf(picks('sad', 'happy', 'tired'), Q)).toEqual(['happy', 'tired', 'sad']);
		expect(inLots(picks('sad', 'happy', 'tired'), Q)).toBe(false);
	});

	it('puts 4 picks (and all nine) only in LOTS_POCKET', () => {
		expect(pocketsOf(picks('sad', 'happy', 'tired', 'mad'), Q)).toEqual([LOTS_POCKET]);
		expect(pocketsOf(picks(...FEELINGS.map((f) => f.id)), Q)).toEqual([LOTS_POCKET]);
		expect(inLots(picks('sad', 'happy', 'tired', 'mad'), Q)).toBe(true);
	});

	it("doesn't count ids that aren't choices", () => {
		expect(pocketsOf(picks('sad', 'happy', 'tired', 'grumpy'), Q)).toEqual([
			'happy',
			'tired',
			'sad'
		]);
	});

	it('gives nothing for no answer, and never LOTS_POCKET without `lots`', () => {
		expect(pocketsOf(null, Q)).toEqual([]);
		expect(pocketsOf(undefined, Q)).toEqual([]);
		const noLots = question({ lots: undefined });
		expect(pocketsOf(picks(...FEELINGS.map((f) => f.id)), noLots)).toHaveLength(9);
	});
});

describe('tally', () => {
	const guestRose = checkIn('rose', '2026-11-30 08:01:00.000Z');
	const invited: Answerer[] = [
		{ person: ann },
		{ person: bo },
		{ person: cy },
		{ person: kay },
		{ guest: guestRose }
	];
	const answers = new Map<AnswererKey, AnswerValue>([
		['p:ann', picks('happy', 'calm')],
		['p:bo', picks('tired', 'sick', 'sad')],
		['p:cy', picks('happy', 'sad', 'mad', 'silly')],
		['g:rose', picks('excited')],
		['p:lee', picks('happy')], // not invited (absent)
		['g:gone', picks('happy')], // a check-in taken back
		['p:kay', picks('grumpy')] // not a face
	]);
	const pockets = tally(answers, invited, Q);
	const count = (id: string) => pockets.get(id)?.length ?? 0;

	it('has every pocket, in order, the lots one last', () => {
		expect([...pockets.keys()]).toEqual([...FEELINGS.map((f) => f.id), LOTS_POCKET]);
	});

	it('puts a person in each pocket they picked (1 to 3 picks)', () => {
		expect(keys(pockets.get('happy')!)).toEqual(['p:ann']);
		expect(keys(pockets.get('calm')!)).toEqual(['p:ann']);
		expect(count('tired') + count('sick') + count('sad')).toBe(3);
	});

	it('puts a 4-pick person only in LOTS_POCKET, counted once, and on no face', () => {
		expect(keys(pockets.get(LOTS_POCKET)!)).toEqual(['p:cy']);
		expect(count('mad')).toBe(0);
		expect(count('silly')).toBe(0);
		expect(count('sad')).toBe(1); // bo only
	});

	it('lands a guest, keyed by their check-in, with that guest', () => {
		expect(pockets.get('excited')).toEqual([{ guest: guestRose }]);
	});

	it('can add up to more than the people', () => {
		const total = [...pockets.values()].reduce((sum, list) => sum + list.length, 0);
		expect(total).toBe(7); // ann 2 + bo 3 + cy 1 + rose 1, from 4 people who answered
	});

	it("ignores answerers who aren't invited, and ids that aren't faces", () => {
		const everyone = [...pockets.values()].flat().map(answererKey);
		expect(everyone).not.toContain('p:lee');
		expect(everyone).not.toContain('g:gone');
		expect(everyone).not.toContain('p:kay');
	});

	it('keeps the board order inside a pocket', () => {
		const both = tally(
			new Map([
				['g:rose', picks('happy')],
				['p:ann', picks('happy')]
			]),
			invited,
			Q
		);
		expect(keys(both.get('happy')!)).toEqual(['p:ann', 'g:rose']);
	});
});

describe('notAnswered', () => {
	it('lists the invited without an answer, guests included, in order', () => {
		const rose = checkIn('rose', '2026-11-30 08:01:00.000Z');
		const invited: Answerer[] = [
			{ person: ann },
			{ person: bo },
			{ guest: rose },
			one({ person: kay })
		];
		expect(keys(notAnswered(invited, new Map([['p:bo', picks('happy')]])))).toEqual([
			'p:ann',
			'g:rose',
			'p:kay'
		]);
		expect(
			notAnswered(invited, new Map(invited.map((a) => [answererKey(a), picks('sad')])))
		).toEqual([]);
	});
});

// --- the open question -------------------------------------------------------------------------

describe('validQuestion and checkQuestion', () => {
	it('takes the Feelings question as published', () => {
		expect(validQuestion(Q)).toBe(true);
		expect(validQuestion(JSON.parse(JSON.stringify(Q)))).toBe(true);
	});

	it('refuses broken ones, never throwing', () => {
		for (const broken of [
			null,
			undefined,
			'feelings',
			[],
			{},
			{ ...Q, v: undefined },
			{ ...Q, key: 'Feelings!' },
			{ ...Q, prompt: 3 },
			{ ...Q, choices: [] },
			{ ...Q, choices: [{ id: 'happy' }] },
			{ ...Q, choices: [FEELINGS[0], FEELINGS[0]] },
			{ ...Q, choices: [{ id: '*lots', label: 'x' }] },
			{ ...Q, who: 'everyone' },
			{ ...Q, round: -1 },
			{ ...Q, round: 0.5 },
			{ ...Q, lots: { from: 0, label: 'x' } },
			{ ...Q, screen: undefined }
		])
			expect(validQuestion(broken)).toBe(false);
		expect(checkQuestion({ ...Q, who: 'everyone' })).toEqual({
			ok: false,
			newer: false,
			problem: 'bad who'
		});
	});

	it('tells a question from a newer version apart (the pad reloads once)', () => {
		expect(checkQuestion({ ...Q, v: 2 })).toMatchObject({ ok: false, newer: true });
		expect(checkQuestion({ ...Q, kind: 'ranked' })).toMatchObject({ ok: false, newer: true });
		expect(checkQuestion({ ...Q, v: 0 })).toMatchObject({ ok: false, newer: false });
	});

	it("draws a layout it doesn't know as tiles", () => {
		expect(drawnLayout(Q)).toBe('faces');
		// (the Question of the Day's Yes and No)
		expect(drawnLayout(question({ layout: 'yesno' }))).toBe('yesno');
		expect(drawnLayout(question({ layout: 'outfit' }))).toBe('tiles');
		expect(validQuestion({ ...Q, layout: 'hologram' })).toBe(true);
		expect(drawnLayout({ layout: 'hologram' as PadQuestion['layout'] })).toBe('tiles');
	});
});

describe('padsColumn, openQuestion, isRevealed and roundOf', () => {
	it("shows today's question only", () => {
		const pads = { now: Q };
		expect(openQuestion({ date: '2026-11-30', pads }, '2026-11-30')).toEqual(Q);
		expect(openQuestion({ date: '2026-11-29', pads }, '2026-11-30')).toBeNull();
		expect(openQuestion({ date: '2026-11-30', pads: { now: null } }, '2026-11-30')).toBeNull();
		expect(openQuestion({ date: '2026-11-30' }, '2026-11-30')).toBeNull();
		expect(openQuestion(null, '2026-11-30')).toBeNull();
	});

	it('drops anything malformed', () => {
		expect(padsColumn(undefined)).toEqual({ now: null, revealed: {}, rounds: {} });
		expect(padsColumn('x')).toEqual({ now: null, revealed: {}, rounds: {} });
		expect(
			padsColumn({
				now: { v: 9 },
				revealed: { feelings: true, other: 'yes' },
				rounds: { a: 2, b: -1 }
			})
		).toEqual({ now: null, revealed: { feelings: true }, rounds: { a: 2 } });
		expect(
			openQuestion({ date: '2026-11-30', pads: { now: { ...Q, choices: 'all' } } }, '2026-11-30')
		).toBeNull();
	});

	it('reads Show / Hide and the round by question', () => {
		expect(isRevealed({ revealed: { feelings: true } }, 'feelings')).toBe(true);
		expect(isRevealed({ revealed: { feelings: false } }, 'feelings')).toBe(false);
		expect(isRevealed({ revealed: { other: true } }, 'feelings')).toBe(false);
		expect(isRevealed(null, 'feelings')).toBe(false);
		expect(roundOf({ rounds: { feelings: 2 } }, 'feelings')).toBe(2);
		expect(roundOf({}, 'feelings')).toBe(0);
	});
});
