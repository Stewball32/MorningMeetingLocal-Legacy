/// <reference path="../pb_data/types.d.ts" />

// Earlier visitors become regular guests on the People page.
//
// Before round 6 a guest was only a check-in: a `guest_dailies` row with a name, an icon and a
// pronoun. Since then Add New Guest makes a People record (a regular guest) and the check-in links
// it (`guest_dailies.person`). The old check-ins, with `person` empty, showed on the guest board
// as "earlier visitors" only, and couldn't be edited. This migration makes each of them a regular
// guest, as Add New Guest would have:
//
// 1. The visitors: every check-in with `person` empty, grouped by name the way the guest board
//    told them apart: not counting upper and lower case, spaces at the ends or doubled spaces
//    (accents do count: "José" and "Jose" are two). A check-in whose name is empty or only spaces
//    is left as it is.
// 2. One person per name (`people`, role teacher, is_guest and active on), made from the most
//    recent check-in:
//    - name: its name without the extra spaces. A title at the start that Add New Guest offers
//      ("Mr. Lopez", "mrs smith", "Dr Kay": Mr., Mrs., Ms., Miss or Dr., with or without the dot,
//      any case) goes to `title`, written as Add New Guest writes it ("Mr."), when a name follows
//      it ("Dr." alone and "Mr. & Mrs. Garcia" stay as they are). A name longer than Add New
//      Guest's 60 letters is cut to 60.
//    - pronoun: the most recent he or she among the name's check-ins, else none.
//    - avatar: a copy of the picture of the most recent check-in's icon (or, when that icon is
//      gone, has no picture, or its picture file is missing or can't be used, of the next most
//      recent one's); the person gets a file of their own, as Add New Guest's copy does. A
//      picture without the `.attrs` file PocketBase keeps beside it counts by its name's ending
//      (".png"). No picture when none of the icons has one, or when the file can't be copied (the
//      person is still added; the line says why).
//    - Two names that only differ in how the title is written ("Mr Lopez", "Mr. Lopez") are one
//      person: they would have the same name on the People page. Names are compared in full, so
//      two long names that only differ after the 60 letters kept are two people (the line says
//      they got the same name).
// 3. A name that an active regular guest already has (with their title, compared the same way,
//    "Mr Lopez" without a title too): no new person, the check-ins go to that guest (to the first
//    one added, if several have it). An inactive guest's name doesn't count (the guest board
//    showed the visitor beside them), and a name a student or teacher has still makes a guest
//    (Add New Guest allows it too); the person's line says so.
// 4. Every check-in of the name links to its person. A person checks in at most once a day (the
//    unique index on guest_dailies), so of two check-ins on one day the earliest stays and the
//    others are deleted (two visitors with one name on one day, like two Moms, become one
//    check-in: their line says so when the icons differed). Their answers (Feelings, Question of
//    the Day) move to the one that stays, unless it already has an answer to that question: then
//    that one stays. An empty answer (every pick taken off) of the one that stays makes way for a
//    real one. Each kept check-in keeps the name, icon and pronoun it was saved with; the slides
//    show a linked check-in with its person's name and picture.
// 5. What was done is kept in `legacy_guest_conversion` (only superusers can see it, like the
//    legacy_* collections of the people migration): one record per person, with the check-ins and
//    answers as they were, so that `migrate down` can put everything back exactly.
// 6. It prints what it did: the counts, and one line per person.
// With no earlier visitors left (e.g. a second run) it changes nothing (and makes no
// legacy_guest_conversion on a database that never had any).
//
// All or nothing: PocketBase runs it in one transaction with the other migrations of the same
// `migrate up`. The pictures are files, outside the transaction, so they are copied last, and
// taken back if the transaction fails: when this migration fails right away, and otherwise (a
// later migration of the same `migrate up` fails) once PocketBase reports the people it added as
// not created.
//
// Rolling back: see DEPLOY.md "Earlier visitors become regular guests", and C2 for the order
// (`pocketbase migrate down` reverts the newest migrations first, so this one goes first). Down
// unlinks the check-ins it linked, puts back the check-ins it deleted (with their answers) and the
// answers it moved or dropped, deletes the people it added (with their pictures) and the
// `legacy_guest_conversion` collection. It refuses once those people were used: edited (a new name,
// title, picture, birthday, video ...), checked in again, given answers, attendance or deleted,
// or once a check-in it linked was changed, unless MM_GUESTS_FORCE_DOWN=1 is set: then it rolls
// back anyway, and their later check-ins stay as one-off visitors (with the person's name).
// Without legacy_guest_conversion (it found no visitors, or the record was deleted once there was
// no going back) down changes nothing.
// PocketBase exits with status 0 even when a migration fails, so check that it printed
// "Applied 1795344914_guests_to_people.js" (or "Reverted 1795344914_guests_to_people.js").

// --- The plan: plain JavaScript that PocketBase's engine and Node both run --------------------
// (sveltekit/src/lib/slides/guests-to-people.spec.ts tests it against the app's own rules.
// Careful: PocketBase's engine doesn't know \p{...} in regular expressions; it fails silently.)

/** The titles Add New Guest offers, as it writes them (GUEST_TITLES in lib/slides/people.ts). */
const TITLES = ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.'];

/** Add New Guest's longest name, in characters (GUEST_NAME_MAX; an emoji counts as one). */
const NAME_MAX = 60;

/** The name as Add New Guest saves it: no spaces at the ends, one space between words. */
const cleanName = (text) =>
	String(text === null || text === undefined ? '' : text)
		.replace(/\s+/g, ' ')
		.trim();

/** How the guest board tells earlier visitors apart: no extra spaces, any case, accents count. */
const nameKey = (text) => cleanName(text).toLocaleLowerCase();

/** "Mr. Smith" for a person with a title, otherwise the name (displayName in the app). */
const shownName = ({ title, name }) => `${title || ''} ${name}`.trimStart();

const TITLE_AT_START = /^(mrs|mr|ms|miss|dr)(\.\s*|\s+)(\S.*)$/i;
const CANONICAL_TITLE = { mr: 'Mr.', mrs: 'Mrs.', ms: 'Ms.', miss: 'Miss', dr: 'Dr.' };

/** A letter, or any other character that isn't plain ASCII ("& Mrs. Smith" is not a name). */
const startsLikeAName = (text) => {
	const first = Array.from(text)[0] || '';
	return first.toLowerCase() !== first.toUpperCase() || first.charCodeAt(0) > 0x7f;
};

/**
 * A cleaned name split into the title Add New Guest offers at its start, if there is one, and the
 * rest: "mrs smith" -> { title: 'Mrs.', name: 'smith' }. Without a name after it (just "Dr.") or
 * before something that isn't a name ("Mr. & Mrs. Lee"), there is no title.
 */
const splitTitle = (name) => {
	const match = TITLE_AT_START.exec(name);
	if (!match || !startsLikeAName(match[3])) return { title: '', name };
	return { title: CANONICAL_TITLE[match[1].toLowerCase()], name: match[3] };
};

/**
 * The person a check-in's name makes: { title, name } as saved, and what was done to it:
 * `full` (the name cleaned), `titleSplit`, `cut` (the name had more than NAME_MAX characters) and
 * `letters` (how many it had).
 */
const personName = (raw) => {
	const full = cleanName(raw);
	const { title, name } = splitTitle(full);
	const letters = Array.from(name);
	const cut = letters.length > NAME_MAX;
	return {
		title,
		name: cut ? letters.slice(0, NAME_MAX).join('').trimEnd() : name,
		full,
		titleSplit: title !== '',
		cut,
		letters: letters.length
	};
};

/** Later: by date, then by when it was saved (like the guest board), then by id. */
const isLater = (a, b) => {
	if (a.date !== b.date) return a.date > b.date;
	if ((a.created || '') !== (b.created || '')) return (a.created || '') > (b.created || '');
	return a.id > b.id;
};
const newestFirst = (rows) =>
	rows.slice().sort((a, b) => (isLater(a, b) ? -1 : isLater(b, a) ? 1 : 0));
/** The order check-ins were made in: by when they were saved, then by id. */
const firstSaved = (rows) =>
	rows.slice().sort((a, b) => {
		const [x, y] = [a.created || '', b.created || ''];
		if (x !== y) return x < y ? -1 : 1;
		return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
	});

/** The most recent he or she among `rows` (newest first), else ''. */
const choosePronoun = (rows) => {
	for (const row of rows) if (row.pronoun === 'he' || row.pronoun === 'she') return row.pronoun;
	return '';
};

/**
 * The icons whose picture a person can get, most recent first (`rows` newest first): each
 * check-in's icon that still exists and has a picture, once. The migration takes the first whose
 * file is really there and can be copied.
 */
const chooseIcons = (rows, icons) => {
	const out = [];
	for (const row of rows) {
		const icon = row.avatar ? icons[row.avatar] : undefined;
		if (icon && icon.image && out.indexOf(row.avatar) === -1) out.push(row.avatar);
	}
	return out;
};
/** The most recent icon among `rows` (newest first) that still exists and has a picture, else ''. */
const chooseIcon = (rows, icons) => chooseIcons(rows, icons)[0] || '';

/** The picture types the People page and the icons take, by file name ending. */
const TYPE_OF_ENDING = {
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml'
};

/**
 * A stored picture's type: the one PocketBase saved beside it (its `.attrs` file), or, when that
 * says nothing (no `.attrs` file: "application/octet-stream"), the one its name ends in.
 */
const pictureType = (contentType, fileName) => {
	const saved = String(contentType || '').toLowerCase();
	if (saved && saved !== 'application/octet-stream') return saved;
	const name = String(fileName || '');
	const dot = name.lastIndexOf('.');
	return (dot > 0 && TYPE_OF_ENDING[name.slice(dot).toLowerCase()]) || saved;
};

/**
 * The name as one person: the title split off and written as Add New Guest writes it, not cut
 * ("Mr Lopez" and "mr. lopez" are one; two long names that only differ after 60 letters are two).
 */
const personKey = (text) => nameKey(shownName(splitTitle(cleanName(text))));

/**
 * What the migration will do, from plain lists (no database):
 * - visitors: every check-in with person '' ({ id, date, name, avatar, pronoun, created });
 * - guests: the active regular guests ({ id, name, title, created });
 * - checkIns: every check-in with a person ({ id, date, person, created });
 * - answers: every answer of a check-in ({ id, guest, question, created, empty }; `empty`: no
 *   pick left, value null);
 * - icons: every icon by id ({ name, image });
 * - people: everyone else, for the notes ({ id, name, title, role, is_guest, active }).
 *
 * Returns { visitors (names, as the board showed them), checkIns (their check-ins), unnamed
 * (ids left alone), people: [entry] }. Each entry is one person: `match` (an existing guest's id)
 * or `fields` (the person to add), `icons` (whose picture to copy, the first that can be) and
 * `icon` (the first of them), `spellings`, `rows` (the check-ins, newest first), `links` (those
 * that get the person), `merges` ({ date, keep, drop, icons: the different icons they had }),
 * `moves` ({ id, from, to }), `drops` ({ id, from, keep, empty: the kept check-in's own empty
 * answer, replaced }), `last` (the latest date), and `notes`.
 */
const planConversion = ({
	visitors = [],
	guests = [],
	checkIns = [],
	answers = [],
	icons = {},
	people = []
}) => {
	const unnamed = [];
	/** board name -> check-ins, newest first (the newest name first) */
	const byName = new Map();
	for (const row of newestFirst(visitors)) {
		const key = nameKey(row.name);
		if (!key) {
			unnamed.push(row.id);
			continue;
		}
		if (!byName.has(key)) byName.set(key, []);
		byName.get(key).push(row);
	}

	// names that make the same person ("Mr Lopez", "Mr. Lopez") are one entry (compared in full:
	// two long names that only differ after the 60 letters kept are two people)
	const entries = [];
	const byShown = new Map();
	for (const [key, rows] of byName) {
		const shownKey = personKey(rows[0].name);
		let entry = byShown.get(shownKey);
		if (!entry) {
			entry = { key: shownKey, keys: [], spellings: [], rows: [] };
			byShown.set(shownKey, entry);
			entries.push(entry);
		}
		entry.keys.push(key);
		entry.spellings.push(cleanName(rows[0].name));
		entry.rows.push(...rows);
	}

	// a person's name as shown, and with the title as Add New Guest writes it ("Mr Lopez", no
	// title, is "Mr. Lopez" too)
	const keysOf = (person) => new Set([nameKey(shownName(person)), personKey(shownName(person))]);
	const guestsByKey = new Map();
	for (const guest of firstSaved(guests)) {
		for (const key of keysOf(guest)) {
			if (!guestsByKey.has(key)) guestsByKey.set(key, []);
			guestsByKey.get(key).push(guest);
		}
	}
	const othersByKey = new Map();
	for (const person of people) {
		for (const key of new Set([...keysOf(person), nameKey(person.name)])) {
			if (!othersByKey.has(key)) othersByKey.set(key, []);
			othersByKey.get(key).push(person);
		}
	}

	// an active regular guest with the name (as it is shown, or as the board compared it)
	const out = [];
	const byMatch = new Map();
	for (const entry of entries) {
		const rows = newestFirst(entry.rows);
		const name = personName(rows[0].name);
		const found = [];
		for (const key of [entry.key, ...entry.keys])
			for (const guest of guestsByKey.get(key) || [])
				if (found.indexOf(guest) === -1) found.push(guest);
		const match = firstSaved(found)[0];
		const notes = [];
		if (found.length > 1)
			notes.push(`${found.length} regular guests are called that; the first one added gets them`);
		if (match && byMatch.has(match.id)) {
			// another spelling of a guest an earlier entry links to: the same entry
			const into = byMatch.get(match.id);
			into.spellings.push(...entry.spellings);
			into.rows = newestFirst([...into.rows, ...rows]);
			continue;
		}
		const planned = {
			key: entry.key,
			spellings: entry.spellings,
			rows,
			match: match ? match.id : '',
			matchName: match ? shownName(match) : '',
			fields: match
				? null
				: {
						name: name.name,
						title: name.title,
						role: 'teacher',
						pronoun: choosePronoun(rows),
						is_guest: true,
						active: true
					},
			name,
			icons: match ? [] : chooseIcons(rows, icons),
			icon: match ? '' : chooseIcon(rows, icons),
			notes
		};
		if (!match) {
			const others = (othersByKey.get(entry.key) || []).filter(
				(person) => !(person.is_guest && person.active)
			);
			for (const person of others) {
				const what = !person.active
					? 'an inactive person'
					: person.role === 'teacher'
						? 'a teacher'
						: 'a student';
				const note = `${what} on the People page is also called ${shownName(person)}`;
				if (notes.indexOf(note) === -1) notes.push(note);
			}
		}
		if (match) byMatch.set(match.id, planned);
		out.push(planned);
	}

	// two added guests (or an added and a regular one) whose names are the same once cut
	const cutNames = new Map();
	for (const entry of out) {
		if (entry.match) continue;
		const key = nameKey(shownName(entry.fields));
		if (!cutNames.has(key)) cutNames.set(key, []);
		cutNames.get(key).push(entry);
	}
	for (const [key, same] of cutNames) {
		const regular = (guestsByKey.get(key) || []).map((guest) => shownName(guest));
		if (same.length < 2 && regular.length === 0) continue;
		for (const entry of same) {
			const others = same.filter((other) => other !== entry);
			if (others.length)
				entry.notes.push(
					`${plural(others.length, 'other added guest')} ${others.length === 1 ? 'has' : 'have'} ` +
						`this name too, once cut to ${NAME_MAX} letters (from ${quoted(
							others.map((other) => other.spellings[0])
						)}): tell them apart on the People page`
				);
			for (const name of regular)
				entry.notes.push(
					`a regular guest on the People page is also called ${name} (their name is ` +
						`only the same once cut to ${NAME_MAX} letters)`
				);
		}
	}

	// links, and one check-in per person per day
	const answersOf = new Map();
	for (const answer of firstSaved(answers)) {
		if (!answersOf.has(answer.guest)) answersOf.set(answer.guest, []);
		answersOf.get(answer.guest).push(answer);
	}
	for (const entry of out) {
		const theirs = entry.match ? checkIns.filter((row) => row.person === entry.match) : [];
		const byDate = new Map();
		for (const row of [...entry.rows, ...theirs]) {
			if (!byDate.has(row.date)) byDate.set(row.date, []);
			byDate.get(row.date).push(row);
		}
		entry.merges = [];
		entry.moves = [];
		entry.drops = [];
		const dropped = new Set();
		for (const [date, rows] of byDate) {
			if (rows.length < 2) continue;
			const [keep, ...drop] = firstSaved(rows);
			// the icons the day's check-ins had: several may mean two people with one name
			const dayIcons = [];
			for (const row of [keep, ...drop])
				if (row.avatar && dayIcons.indexOf(row.avatar) === -1) dayIcons.push(row.avatar);
			entry.merges.push({
				date,
				keep: keep.id,
				drop: drop.map((row) => row.id),
				icons: dayIcons.length > 1 ? dayIcons : []
			});
			// question -> the answer the kept check-in has: its own, or one moved to it
			const kept = new Map();
			for (const answer of answersOf.get(keep.id) || [])
				if (!kept.has(answer.question))
					kept.set(answer.question, {
						id: answer.id,
						empty: !!answer.empty,
						from: keep.id
					});
			for (const row of drop) {
				dropped.add(row.id);
				for (const answer of answersOf.get(row.id) || []) {
					const now = kept.get(answer.question);
					if (now && !(now.empty && !answer.empty)) {
						entry.drops.push({ id: answer.id, from: row.id, keep: now.id });
						continue;
					}
					if (now) {
						// the one it has is empty (every pick taken off): this real one takes its place
						const at = entry.moves.findIndex((move) => move.id === now.id);
						if (at !== -1) entry.moves.splice(at, 1);
						entry.drops.push({
							id: now.id,
							from: now.from,
							keep: answer.id,
							empty: true
						});
					}
					entry.moves.push({ id: answer.id, from: row.id, to: keep.id });
					kept.set(answer.question, {
						id: answer.id,
						empty: !!answer.empty,
						from: row.id
					});
				}
			}
		}
		entry.merges.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
		const twoPeople = entry.merges.filter((merge) => merge.icons.length > 1);
		if (twoPeople.length)
			entry.notes.push(
				`check-ins with different icons on ${twoPeople.map((merge) => merge.date).join(', ')} ` +
					'were made one (maybe two people with one name)'
			);
		entry.links = entry.rows.filter((row) => !dropped.has(row.id)).map((row) => row.id);
		entry.last = entry.rows[0].date;
	}

	return {
		visitors: byName.size,
		checkIns: visitors.length - unnamed.length,
		unnamed,
		people: out
	};
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
const quoted = (names) => names.map((name) => `"${name}"`).join(', ');

/** The line printed for one person (`entry` from planConversion; `picture`: what happened). */
const personLine = (entry, picture) => {
	const what = [`${plural(entry.rows.length, 'check-in')}, the last on ${entry.last}`];
	const merged = entry.merges.reduce((n, merge) => n + merge.drop.length, 0);
	if (merged) what.push(`${plural(merged, 'same-day check-in')} merged`);
	if (entry.match)
		return (
			`linked ${quoted(entry.spellings)} to the regular guest ${entry.matchName} ` +
			`(${[...what, ...entry.notes].join('; ')})`
		);
	const fields = entry.fields;
	if (entry.spellings.length > 1 || entry.spellings[0] !== shownName(fields))
		what.unshift(`from ${quoted(entry.spellings)}`);
	if (fields.title) what.push(`title ${fields.title} split off`);
	if (entry.name.cut) what.push(`name cut to ${NAME_MAX} letters (it had ${entry.name.letters})`);
	what.push(fields.pronoun || 'no pronoun');
	what.push(picture);
	for (const note of entry.notes) what.push(note);
	return `added "${shownName(fields)}" (${what.join('; ')})`;
};

/** The summary lines (`counts` as the migration counted them). */
const summaryLines = (plan, counts) => {
	const added = plan.people.filter((entry) => !entry.match).length;
	const linked = plan.people.length - added;
	const replaced = counts.replaced || 0;
	const lines = [
		`${plural(plan.visitors, 'earlier visitor')} (${plural(plan.checkIns, 'check-in')}) ` +
			`became regular guests: ${added} added to the People page, ` +
			`${linked} linked to a regular guest already there`,
		`${plural(counts.linked, 'check-in')} linked; ${plural(counts.merged, 'same-day check-in')} ` +
			`merged into the one kept (${plural(counts.moved, 'answer')} moved, ` +
			`${plural(counts.dropped, 'answer')} dropped: the kept check-in already had one` +
			(replaced
				? `, ${plural(replaced, 'empty answer')} of the kept check-in replaced by a moved one`
				: '') +
			')',
		`pictures: ${counts.copied} copied, ${counts.noIcon} without (no icon with a picture), ` +
			`${counts.failed} not copied (see their lines)`,
		`names: ${plural(counts.titles, 'title')} moved to the title, ${counts.cut} cut to ` +
			`${NAME_MAX} letters, ${plural(counts.spellings, 'name')} written two ways made one person`
	];
	const twoPeople = plan.people.reduce(
		(n, entry) => n + entry.merges.filter((merge) => merge.icons.length > 1).length,
		0
	);
	if (twoPeople)
		lines.push(
			`${plural(twoPeople, 'day')} with same-name check-ins that had different icons, made one ` +
				'(maybe two people with one name, like two Moms): see "different icons" below'
		);
	if (plan.unnamed.length)
		lines.push(`${plural(plan.unnamed.length, 'check-in')} without a name left as they were`);
	return lines;
};

/**
 * What `migrate down` would lose, from what the log says it did (`entries`: { kind, person,
 * data }) and how things are now (`now`, read by the migration):
 * - people: id -> the person's row now, or null when deleted;
 * - checkIns: id -> the check-in's row now, or null;
 * - answers: id -> the answer's row now, or null;
 * - laterCheckIns: person id -> how many of their check-ins the log doesn't have;
 * - ownHistory: person id -> how many attendance days and answers of their own they have;
 * - answersOn: check-in id -> { answer id: updated } now.
 * Returns [{ what, n }] (empty: nothing would be lost).
 */
/** What rollbackProblems can find: [one, more than one]. */
const ROLLBACK_PROBLEMS = {
	deleted: ['added guest was deleted', 'added guests were deleted'],
	edited: [
		'added guest was edited (name, title, picture, birthday, video ...)',
		'added guests were edited (name, title, picture, birthday, video ...)'
	],
	checkedIn: ['added guest was checked in again', 'added guests were checked in again'],
	own: [
		'added guest got attendance or answers of their own',
		'added guests got attendance or answers of their own'
	],
	answered: [
		'answer of an added guest was given or changed',
		'answers of added guests were given or changed'
	],
	linked: [
		'check-in it linked was changed or deleted',
		'check-ins it linked were changed or deleted'
	],
	merged: ['check-in it deleted is back', 'check-ins it deleted are back'],
	moved: ['answer it moved was changed or deleted', 'answers it moved were changed or deleted'],
	dropped: ['answer it deleted is back', 'answers it deleted are back']
};

const rollbackProblems = (entries, now) => {
	const counts = {};
	const add = (what) => (counts[what] = (counts[what] || 0) + 1);
	const same = (logged, current, except) => {
		if (!current) return false;
		for (const key of Object.keys(logged))
			if (key !== except && logged[key] !== current[key]) return false;
		return true;
	};
	for (const { kind, person, data } of entries) {
		const added = kind === 'added';
		if (added) {
			const row = now.people[person];
			if (!row) add('deleted');
			else if (!same(data.person, row)) add('edited');
			if ((now.laterCheckIns[person] || 0) > 0) add('checkedIn');
			if ((now.ownHistory[person] || 0) > 0) add('own');
		}
		for (const row of data.linked || []) {
			const current = now.checkIns[row.id];
			if (!current || current.person !== person || !same(row, current, 'person')) add('linked');
			else if (added) {
				const before = (data.answers || {})[row.id] || {};
				const after = now.answersOn[row.id] || {};
				const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
				for (const id of ids) if (before[id] !== after[id]) add('answered');
			}
		}
		for (const { row } of data.merged || []) if (now.checkIns[row.id]) add('merged');
		for (const { row, to } of data.moved || []) {
			const current = now.answers[row.id];
			if (!current || current.guest !== to || !same(row, current, 'guest')) add('moved');
		}
		for (const { row } of data.dropped || []) if (now.answers[row.id]) add('dropped');
	}
	return Object.keys(ROLLBACK_PROBLEMS)
		.filter((key) => counts[key])
		.map((key) => ({ what: ROLLBACK_PROBLEMS[key][counts[key] === 1 ? 0 : 1], n: counts[key] }));
};

const guestsToPeople = {
	TITLES,
	NAME_MAX,
	cleanName,
	nameKey,
	shownName,
	splitTitle,
	personName,
	newestFirst,
	firstSaved,
	choosePronoun,
	chooseIcon,
	chooseIcons,
	personKey,
	pictureType,
	planConversion,
	personLine,
	summaryLines,
	rollbackProblems,
	plural
};

// For the unit tests (Node). PocketBase's engine has no `module` here.
if (typeof module === 'object' && module && module.exports) module.exports = guestsToPeople;

// --- The migration -----------------------------------------------------------------------------

migrate(
	(app) => {
		const GUEST_DAILIES_ID = 'pbc_4221468678';
		const PEOPLE_ID = 'pbc_1795321340';
		const ICONS_ID = 'pbc_423132189';
		const ANSWERS_ID = 'pbc_1795344911';
		const LOG_ID = 'pbc_1795344914';
		const LOG = 'legacy_guest_conversion';
		const DEFAULT_MAX_FILE = 5 * 1024 * 1024; // PocketBase's limit for a file field with maxSize 0
		const G = guestsToPeople;

		const say = (text) => console.log(`guests to people migration: ${text}`);
		const refuse = (why) => {
			throw new Error(`guests to people migration: ${why}. Nothing was changed.`);
		};
		const find = (nameOrId) => {
			try {
				return app.findCollectionByNameOrId(nameOrId);
			} catch (_) {
				return null;
			}
		};
		const all = (sql, shape, params) => {
			const rows = arrayOf(new DynamicModel(shape));
			const query = app.db().newQuery(sql);
			(params ? query.bind(params) : query).all(rows);
			// plain objects (the plan and the log keep them)
			return rows.map((row) => {
				const copy = {};
				for (const key of Object.keys(shape)) copy[key] = row[key];
				return copy;
			});
		};
		const run = (sql, params) =>
			app
				.db()
				.newQuery(sql)
				.bind(params || {})
				.execute();

		// found by id, so a renamed collection can't be picked up by mistake
		const guestDailies = find(GUEST_DAILIES_ID);
		if (!guestDailies) refuse(`the guest_dailies collection (${GUEST_DAILIES_ID}) is missing`);
		if (!guestDailies.fields.getByName('person'))
			refuse('guest_dailies has no "person" field (migration 1795321340_created_people.js)');
		const people = find(PEOPLE_ID);
		if (!people) refuse(`the people collection (${PEOPLE_ID}) is missing`);
		for (const name of ['name', 'title', 'role', 'pronoun', 'avatar', 'is_guest', 'active'])
			if (!people.fields.getByName(name)) refuse(`people has no "${name}" field`);
		const icons = find(ICONS_ID);
		if (!icons) refuse(`the icons collection (${ICONS_ID}) is missing`);
		const answersCollection = find(ANSWERS_ID);

		// --- The log: made once there is something to change, then added to ------------------
		let log = find(LOG_ID) || find(LOG);
		if (log)
			for (const name of ['kind', 'person', 'name', 'data'])
				if (!log.fields.getByName(name))
					refuse(`the collection "${log.name}" (${log.id}) has no "${name}" field`);
		const makeLog = () => {
			const made = new Collection({
				id: LOG_ID,
				name: LOG,
				type: 'base',
				system: false,
				// superusers only, like the legacy_* collections of the people migration
				listRule: null,
				viewRule: null,
				createRule: null,
				updateRule: null,
				deleteRule: null,
				indexes: [],
				fields: [
					{
						autogeneratePattern: '[a-z0-9]{15}',
						hidden: false,
						id: 'text3208210256',
						max: 15,
						min: 15,
						name: 'id',
						pattern: '^[a-z0-9]+$',
						presentable: false,
						primaryKey: true,
						required: true,
						system: true,
						type: 'text'
					},
					{
						// "added": a person this migration added; "linked": a regular guest who was there
						hidden: false,
						id: 'select1795344970',
						maxSelect: 1,
						name: 'kind',
						presentable: false,
						required: true,
						system: false,
						type: 'select',
						values: ['added', 'linked']
					},
					{
						// the person's id (text, not a link: it stays when the person is deleted)
						autogeneratePattern: '',
						hidden: false,
						id: 'text1795344971',
						max: 15,
						min: 0,
						name: 'person',
						pattern: '',
						presentable: false,
						primaryKey: false,
						required: true,
						system: false,
						type: 'text'
					},
					{
						// the person's name as shown, for whoever reads the log
						autogeneratePattern: '',
						hidden: false,
						id: 'text1795344972',
						max: 0,
						min: 0,
						name: 'name',
						pattern: '',
						presentable: true,
						primaryKey: false,
						required: false,
						system: false,
						type: 'text'
					},
					{
						// { person: row as added, spellings, linked: [check-in rows as they were],
						//   merged: [{ row, into }], moved: [{ row, to }], dropped: [{ row, kept }],
						//   answers: { check-in id: { answer id: updated } } }
						hidden: false,
						id: 'json1795344973',
						maxSize: 0,
						name: 'data',
						presentable: false,
						required: false,
						system: false,
						type: 'json'
					},
					{
						hidden: false,
						id: 'autodate2990389176',
						name: 'created',
						onCreate: true,
						onUpdate: false,
						presentable: false,
						system: false,
						type: 'autodate'
					},
					{
						hidden: false,
						id: 'autodate3332085495',
						name: 'updated',
						onCreate: true,
						onUpdate: true,
						presentable: false,
						system: false,
						type: 'autodate'
					}
				]
			});
			app.save(made);
			return made;
		};

		// --- What is there now ------------------------------------------------------------------
		const visitors = all(
			"SELECT id, date, name, avatar, pronoun, created FROM guest_dailies WHERE person = ''",
			{ id: '', date: '', name: '', avatar: '', pronoun: '', created: '' }
		);
		const checkIns = all("SELECT id, date, person, created FROM guest_dailies WHERE person != ''", {
			id: '',
			date: '',
			person: '',
			created: ''
		});
		const everyone = all(
			'SELECT id, name, title, role, CAST(is_guest AS INTEGER) AS is_guest, ' +
				'CAST(active AS INTEGER) AS active, created FROM people',
			{ id: '', name: '', title: '', role: '', is_guest: 0, active: 0, created: '' }
		).map((person) => ({ ...person, is_guest: !!person.is_guest, active: !!person.active }));
		// `empty`: no pick left (value null; an empty list, which the app never saves, counts too)
		const answers = answersCollection
			? all(
					'SELECT id, guest, question, created, CASE ' +
						"WHEN value IS NULL OR trim(value) IN ('', 'null') THEN 1 " +
						'WHEN NOT json_valid(value) THEN 0 ' +
						"WHEN json_type(value, '$.choices') = 'array' AND " +
						"json_array_length(value, '$.choices') = 0 THEN 1 ELSE 0 END AS empty " +
						"FROM answers WHERE guest != ''",
					{ id: '', guest: '', question: '', created: '', empty: 0 }
				).map((answer) => ({ ...answer, empty: !!answer.empty }))
			: [];
		const iconById = {};
		for (const icon of all('SELECT id, name, image FROM icons', { id: '', name: '', image: '' }))
			iconById[icon.id] = icon;
		const dangling = all(
			"SELECT count(*) AS n FROM guest_dailies WHERE person != '' AND person NOT IN (SELECT id FROM people)",
			{ n: 0 }
		)[0].n;
		if (dangling > 0)
			say(`warning: ${dangling} check-ins point at a person who is gone (left as they are)`);

		const plan = G.planConversion({
			visitors,
			guests: everyone.filter((person) => person.is_guest && person.active),
			checkIns,
			answers,
			icons: iconById,
			people: everyone
		});
		if (plan.people.length === 0) {
			say(
				'no earlier visitors: nothing to change' +
					(plan.unnamed.length
						? ` (${plan.unnamed.length} check-ins without a name are left as they are)`
						: '')
			);
			return;
		}
		if (!log) log = makeLog();

		// whole rows, to put back exactly (every column, as stored: text, numbers or null)
		const SAFE_COLUMN = /^[A-Za-z0-9_]+$/;
		const columnsOf = (table) => {
			const names = all(`SELECT name FROM pragma_table_info('${table}')`, { name: '' }).map(
				(row) => row.name
			);
			for (const name of names)
				if (!SAFE_COLUMN.test(name)) refuse(`${table} has an odd column "${name}"`);
			return names;
		};
		const guestColumns = columnsOf('guest_dailies');
		const answerColumns = answersCollection ? columnsOf('answers') : [];
		const peopleColumns = columnsOf('people');
		const rowsOf = (table, columns, ids) => {
			const byId = {};
			const pairs = columns.map((column) => `'${column}', "${column}"`).join(', ');
			for (let at = 0; at < ids.length; at += 200) {
				const part = ids.slice(at, at + 200);
				const params = {};
				part.forEach((id, n) => (params[`id${n}`] = id));
				const found = all(
					`SELECT id, json_object(${pairs}) AS row FROM ${table} WHERE id IN (${part.map((_, n) => `{:id${n}}`).join(', ')})`,
					{ id: '', row: '' },
					params
				);
				for (const row of found) byId[row.id] = JSON.parse(row.row);
			}
			return byId;
		};

		// --- 1. The people ------------------------------------------------------------------------
		const personIds = [];
		for (const entry of plan.people) {
			if (entry.match) {
				personIds.push(entry.match);
				continue;
			}
			const record = new Record(people);
			for (const [field, value] of Object.entries(entry.fields)) record.set(field, value);
			app.save(record);
			personIds.push(record.id);
		}

		// --- 2. Same-day check-ins: answers to the kept one, the others deleted -----------------
		const counts = { linked: 0, merged: 0, moved: 0, dropped: 0, replaced: 0 };
		const logged = plan.people.map(() => ({
			linked: [],
			merged: [],
			moved: [],
			dropped: [],
			answers: {}
		}));
		plan.people.forEach((entry, at) => {
			const dropIds = [];
			for (const merge of entry.merges) for (const id of merge.drop) dropIds.push(id);
			if (dropIds.length === 0) return;
			const dropRows = rowsOf('guest_dailies', guestColumns, dropIds);
			const answerIds = [
				...entry.moves.map((move) => move.id),
				...entry.drops.map((drop) => drop.id)
			];
			const answerRows = answerIds.length ? rowsOf('answers', answerColumns, answerIds) : {};
			const once = (result, what) => {
				if (result.rowsAffected() !== 1)
					throw new Error(`guests to people migration: couldn't ${what}`);
			};
			// the dropped answers first: an empty one of the kept check-in's makes room for a real one
			for (const drop of entry.drops) {
				logged[at].dropped.push({ row: answerRows[drop.id], kept: drop.keep });
				once(
					run('DELETE FROM answers WHERE id = {:id} AND guest = {:from}', {
						id: drop.id,
						from: drop.from
					}),
					`delete answer ${drop.id}`
				);
				if (drop.empty) counts.replaced++;
				else counts.dropped++;
			}
			for (const move of entry.moves) {
				logged[at].moved.push({ row: answerRows[move.id], to: move.to });
				once(
					run('UPDATE answers SET guest = {:to} WHERE id = {:id} AND guest = {:from}', move),
					`move answer ${move.id}`
				);
				counts.moved++;
			}
			for (const merge of entry.merges)
				for (const id of merge.drop) {
					logged[at].merged.push({ row: dropRows[id], into: merge.keep });
					// (a raw delete takes nothing with it: every answer was moved or dropped above)
					if (answersCollection) {
						const remaining = all(
							'SELECT count(*) AS n FROM answers WHERE guest = {:id}',
							{ n: 0 },
							{ id }
						);
						if (remaining[0].n > 0)
							throw new Error(`guests to people migration: check-in ${id} still has answers`);
					}
					once(run('DELETE FROM guest_dailies WHERE id = {:id}', { id }), `delete check-in ${id}`);
					counts.merged++;
				}
		});

		// --- 3. Link the check-ins ----------------------------------------------------------------
		plan.people.forEach((entry, at) => {
			const before = rowsOf('guest_dailies', guestColumns, entry.links);
			for (const id of entry.links) {
				logged[at].linked.push(before[id]);
				const result = run(
					"UPDATE guest_dailies SET person = {:person} WHERE id = {:id} AND person = ''",
					{ person: personIds[at], id }
				);
				if (result.rowsAffected() !== 1)
					throw new Error(`guests to people migration: check-in ${id} couldn't be linked`);
				counts.linked++;
			}
		});
		const left = all("SELECT id FROM guest_dailies WHERE person = ''", { id: '' }).map(
			(row) => row.id
		);
		const unnamed = new Set(plan.unnamed);
		if (left.length !== unnamed.size || left.some((id) => !unnamed.has(id)))
			throw new Error(
				`guests to people migration: ${left.length} check-ins without a person are left, ` +
					`expected the ${unnamed.size} without a name`
			);
		// the answers each person's check-ins have now (down notices any given later)
		if (answersCollection)
			plan.people.forEach((entry, at) => {
				const ids = [...entry.links, ...entry.merges.map((merge) => merge.keep)];
				for (const id of ids) {
					logged[at].answers[id] = {};
					for (const answer of all(
						'SELECT id, updated FROM answers WHERE guest = {:id}',
						{ id: '', updated: '' },
						{ id }
					))
						logged[at].answers[id][answer.id] = answer.updated;
				}
			});

		// --- 4. The pictures (last: files aren't part of the transaction) ----------------------
		const avatarField = people.fields.getByName('avatar');
		const mimeTypes = (avatarField.mimeTypes || []).slice();
		const maxSize = avatarField.maxSize > 0 ? avatarField.maxSize : DEFAULT_MAX_FILE;
		/** the copies made: { key (the file), dir (the person's folder) } */
		const copies = [];
		const pictures = {};
		Object.assign(counts, { copied: 0, noIcon: 0, failed: 0, titles: 0, cut: 0, spellings: 0 });
		for (const entry of plan.people) {
			counts.spellings += entry.spellings.length - 1;
			if (entry.match) continue;
			if (entry.fields.title) counts.titles++;
			if (entry.name.cut) counts.cut++;
		}
		/** Deletes the copies (and the folders they leave empty); errors are ignored (already gone). */
		const takeBack = (fsys) => {
			for (const copy of copies.splice(0)) {
				try {
					fsys.delete(copy.key);
				} catch (_) {
					// already gone
				}
				try {
					if (fsys.isEmptyDir(copy.dir)) fsys.delete(copy.dir);
				} catch (_) {
					// not empty, or gone
				}
			}
		};
		// PocketBase runs every pending migration in one transaction, and undoes the database if any
		// of them fails, this one or a later one. Once the transaction is over it tells about each
		// person added (as for any record): these two handlers then take the copies back (it
		// failed) or keep them (it succeeded), and remove themselves.
		const addedIds = new Set(personIds.filter((_, at) => !plan.people[at].match));
		const createFailed = app.onRecordAfterCreateError(PEOPLE_ID);
		const created = app.onRecordAfterCreateSuccess(PEOPLE_ID);
		const handlers = {};
		const settle = (e, failed) => {
			try {
				if (handlers.failed && e.record && addedIds.has(e.record.id)) {
					createFailed.unbind(handlers.failed);
					created.unbind(handlers.created);
					handlers.failed = handlers.created = '';
					if (failed) {
						const fsys = e.app.newFilesystem();
						try {
							takeBack(fsys);
						} finally {
							fsys.close();
						}
					}
				}
			} catch (_) {
				// (nothing here may stop PocketBase's own handlers)
			}
			return e.next();
		};
		if (plan.people.some((entry) => !entry.match && entry.icons.length)) {
			handlers.failed = createFailed.bindFunc((e) => settle(e, true));
			handlers.created = created.bindFunc((e) => settle(e, false));
		}

		/** What went wrong with the icons tried: the first two, and how many more. */
		const tried = (skipped) =>
			skipped.slice(0, 2).join('; ') +
			(skipped.length > 2 ? `; and ${G.plural(skipped.length - 2, 'more icon')}` : '');
		/** Why the icon's picture can't be a person's ('': it can), from its file in storage. */
		const sourceProblem = (fsys, src, icon) => {
			try {
				if (!fsys.exists(src)) return 'its picture file is missing';
				const attrs = fsys.attributes(src);
				const type = G.pictureType(attrs.contentType, icon.image);
				if (mimeTypes.length && mimeTypes.indexOf(type) === -1)
					return `PocketBase takes no ${type || 'unknown'} file as a person's picture`;
				if (attrs.size > maxSize) return "its picture is too big for a person's";
				return '';
			} catch (error) {
				return `its picture can't be read (${error})`;
			}
		};
		const fsys = app.newFilesystem();
		try {
			try {
				plan.people.forEach((entry, at) => {
					if (entry.match) return;
					if (!entry.icons.length) {
						counts.noIcon++;
						pictures[at] = 'no picture: none of their icons has one';
						return;
					}
					// the most recent icon whose picture is there and fits, else the one before ...
					const skipped = [];
					for (const iconId of entry.icons) {
						const icon = iconById[iconId];
						const src = `${ICONS_ID}/${icon.id}/${icon.image}`;
						const why = sourceProblem(fsys, src, icon);
						if (why) {
							skipped.push(`the icon "${icon.name}": ${why}`);
							continue;
						}
						// named like PocketBase names an upload: the icon's file name and a random part
						const dot = icon.image.lastIndexOf('.');
						const ext = dot > 0 ? icon.image.slice(dot).toLowerCase() : '';
						const base = (dot > 0 ? icon.image.slice(0, dot) : icon.image).slice(0, 100);
						const file = `${base}_${$security.randomStringWithAlphabet(10, 'abcdefghijklmnopqrstuvwxyz0123456789')}${ext}`;
						const dir = `${PEOPLE_ID}/${personIds[at]}`;
						const copy = { key: `${dir}/${file}`, dir };
						try {
							copies.push(copy);
							fsys.copy(src, copy.key);
							if (fsys.attributes(copy.key).size !== fsys.attributes(src).size)
								throw new Error('the copy has another size');
							run('UPDATE people SET avatar = {:file} WHERE id = {:id}', {
								file,
								id: personIds[at]
							});
						} catch (error) {
							// (e.g. the icon's file can't be read: the next icon's may be)
							try {
								if (fsys.exists(copy.key)) fsys.delete(copy.key);
								if (fsys.isEmptyDir(dir)) fsys.delete(dir);
							} catch (_) {
								// nothing was written
							}
							copies.splice(copies.indexOf(copy), 1);
							skipped.push(
								`the icon "${icon.name}": copying its picture failed (${String(error).slice(0, 200)})`
							);
							continue;
						}
						counts.copied++;
						pictures[at] =
							`picture copied from the icon "${icon.name}"` +
							(skipped.length ? ` (not from ${tried(skipped)})` : '');
						return;
					}
					counts.failed++;
					pictures[at] = `no picture: ${tried(skipped)}`;
				});

				// --- 5. The log (one record per person) ------------------------------------------
				const added = rowsOf('people', peopleColumns, [...addedIds]);
				const now = new DateTime().string();
				plan.people.forEach((entry, at) => {
					const id = personIds[at];
					const data = { spellings: entry.spellings, ...logged[at] };
					if (!entry.match) data.person = added[id];
					run(
						`INSERT INTO \`${log.name}\` (id, kind, person, name, data, created, updated) ` +
							'VALUES ({:id}, {:kind}, {:person}, {:name}, {:data}, {:now}, {:now})',
						{
							id: $security.randomStringWithAlphabet(15, 'abcdefghijklmnopqrstuvwxyz0123456789'),
							kind: entry.match ? 'linked' : 'added',
							person: id,
							name: entry.match ? entry.matchName : G.shownName(entry.fields),
							data: JSON.stringify(data),
							now
						}
					);
				});
			} catch (error) {
				// the transaction is undone: take the copies back now (the handlers find none left)
				takeBack(fsys);
				throw error;
			}
		} finally {
			fsys.close();
		}

		// --- 6. What it did -----------------------------------------------------------------------
		for (const line of G.summaryLines(plan, counts)) say(line);
		plan.people.forEach((entry, at) => say(G.personLine(entry, pictures[at] || '')));
	},
	(app) => {
		const LOG_ID = 'pbc_1795344914';
		const LOG = 'legacy_guest_conversion';
		const G = guestsToPeople;
		const forced = $os.getenv('MM_GUESTS_FORCE_DOWN') === '1';

		const say = (text) => console.log(`guests to people migration: ${text}`);
		const find = (nameOrId) => {
			try {
				return app.findCollectionByNameOrId(nameOrId);
			} catch (_) {
				return null;
			}
		};
		const all = (sql, shape, params) => {
			const rows = arrayOf(new DynamicModel(shape));
			const query = app.db().newQuery(sql);
			(params ? query.bind(params) : query).all(rows);
			return rows.map((row) => {
				const copy = {};
				for (const key of Object.keys(shape)) copy[key] = row[key];
				return copy;
			});
		};
		const run = (sql, params) =>
			app
				.db()
				.newQuery(sql)
				.bind(params || {})
				.execute();

		// Up makes its record only when it changes something; without one there is nothing to undo
		// (or the record was deleted on purpose, once there was no going back: then the guests it
		// made stay as they are).
		const log = find(LOG_ID) || find(LOG);
		if (!log) {
			say(
				`nothing to undo: there is no ${LOG} (it found no earlier visitors, or that record ` +
					'was deleted since: then the guests it made stay as they are)'
			);
			return;
		}
		const entries = all(`SELECT kind, person, data FROM \`${log.name}\` ORDER BY created, id`, {
			kind: '',
			person: '',
			data: ''
		}).map((entry) => ({ ...entry, data: JSON.parse(entry.data || '{}') }));
		const added = entries.filter((entry) => entry.kind === 'added');
		const hasAnswers = !!find('pbc_1795344911');

		// --- How things are now ---------------------------------------------------------------------
		const columns = {};
		const columnsOf = (table) => {
			if (!columns[table])
				columns[table] = all(`SELECT name FROM pragma_table_info('${table}')`, { name: '' })
					.map((row) => row.name)
					.filter((name) => /^[A-Za-z0-9_]+$/.test(name));
			return columns[table];
		};
		const rowOf = (table, id) => {
			const pairs = columnsOf(table)
				.map((column) => `'${column}', "${column}"`)
				.join(', ');
			const found = all(
				`SELECT json_object(${pairs}) AS row FROM ${table} WHERE id = {:id}`,
				{ row: '' },
				{ id }
			);
			return found.length ? JSON.parse(found[0].row) : null;
		};
		const count = (sql, params) => all(sql, { n: 0 }, params)[0].n;
		const now = {
			people: {},
			checkIns: {},
			answers: {},
			laterCheckIns: {},
			ownHistory: {},
			answersOn: {}
		};
		for (const entry of entries) {
			const known = new Set();
			for (const row of entry.data.linked || []) {
				known.add(row.id);
				now.checkIns[row.id] = rowOf('guest_dailies', row.id);
				if (hasAnswers) {
					now.answersOn[row.id] = {};
					for (const answer of all(
						'SELECT id, updated FROM answers WHERE guest = {:id}',
						{ id: '', updated: '' },
						{ id: row.id }
					))
						now.answersOn[row.id][answer.id] = answer.updated;
				}
			}
			for (const merge of entry.data.merged || []) {
				known.add(merge.into);
				now.checkIns[merge.row.id] = rowOf('guest_dailies', merge.row.id);
			}
			for (const item of [...(entry.data.moved || []), ...(entry.data.dropped || [])])
				now.answers[item.row.id] = hasAnswers ? rowOf('answers', item.row.id) : null;
			if (entry.kind === 'added') {
				now.people[entry.person] = rowOf('people', entry.person);
				const theirs = all(
					'SELECT id FROM guest_dailies WHERE person = {:p}',
					{ id: '' },
					{ p: entry.person }
				);
				now.laterCheckIns[entry.person] = theirs.filter((row) => !known.has(row.id)).length;
				now.ownHistory[entry.person] =
					count('SELECT count(*) AS n FROM people_dailies WHERE person = {:p}', {
						p: entry.person
					}) +
					(hasAnswers
						? count('SELECT count(*) AS n FROM answers WHERE person = {:p}', { p: entry.person })
						: 0);
			}
		}
		const problems = G.rollbackProblems(entries, now);
		if (problems.length) {
			const summary = problems.map(({ what, n }) => `${n} ${what}`).join(', ');
			if (!forced)
				throw new Error(
					`guests to people migration: not rolling back: the guests it made were used since ` +
						`(${summary}), and that would be lost. Restore the pb_data copy (or the dashboard ` +
						'backup) from before the update instead, or run again with MM_GUESTS_FORCE_DOWN=1 ' +
						'to roll back anyway: their later check-ins then stay as one-off visitors.'
				);
			say(`MM_GUESTS_FORCE_DOWN=1: rolling back anyway (${summary})`);
		}

		// --- Undo -------------------------------------------------------------------------------------
		const insert = (table, row) => {
			const known = new Set(columnsOf(table));
			const keys = Object.keys(row).filter((key) => known.has(key));
			const params = {};
			keys.forEach((key, n) => (params[`v${n}`] = row[key]));
			run(
				`INSERT INTO ${table} (${keys.map((key) => `"${key}"`).join(', ')}) ` +
					`VALUES (${keys.map((_, n) => `{:v${n}}`).join(', ')})`,
				params
			);
		};
		// forced: a failed step is said and skipped (SQLite undoes only that statement)
		const attempt = (what, step) => {
			if (!forced) return step();
			try {
				step();
			} catch (error) {
				say(`MM_GUESTS_FORCE_DOWN=1: couldn't ${what}: ${error}`);
			}
		};
		const undone = { visitors: 0, later: 0, merged: 0, moved: 0, dropped: 0, people: 0 };
		// 1. later check-ins of the added people stay, as one-off visitors with the person's name
		for (const entry of added) {
			const person = now.people[entry.person];
			if (!person || !now.laterCheckIns[entry.person]) continue;
			const known = new Set([
				...(entry.data.linked || []).map((row) => row.id),
				...(entry.data.merged || []).map((merge) => merge.into)
			]);
			for (const row of all(
				'SELECT id FROM guest_dailies WHERE person = {:p}',
				{ id: '' },
				{ p: entry.person }
			))
				if (!known.has(row.id))
					attempt(`keep check-in ${row.id} as a visitor`, () => {
						run("UPDATE guest_dailies SET person = '', name = {:name} WHERE id = {:id}", {
							name: G.shownName(person),
							id: row.id
						});
						undone.later++;
					});
		}
		// 2. the check-ins it linked are visitors again
		for (const entry of entries)
			for (const row of entry.data.linked || [])
				attempt(`unlink check-in ${row.id}`, () => {
					const result = run(
						'UPDATE guest_dailies SET person = {:before} WHERE id = {:id} AND person = {:p}',
						{ before: row.person, id: row.id, p: entry.person }
					);
					if (result.rowsAffected() === 1) undone.visitors++;
				});
		// 3. the check-ins it deleted come back, then the answers go back to them (forced: not for
		// a person or check-in deleted since, which nothing could show)
		const exists = (table, id) =>
			count(`SELECT count(*) AS n FROM ${table} WHERE id = {:id}`, { id }) > 0;
		for (const entry of entries)
			for (const { row } of entry.data.merged || [])
				attempt(`put back check-in ${row.id}`, () => {
					if (row.person && !exists('people', row.person))
						throw new Error(`its person ${row.person} is gone`);
					insert('guest_dailies', row);
					undone.merged++;
				});
		for (const entry of entries) {
			for (const { row, to } of entry.data.moved || [])
				attempt(`move answer ${row.id} back`, () => {
					const result = run(
						'UPDATE answers SET guest = {:from} WHERE id = {:id} AND guest = {:to}',
						{ from: row.guest, id: row.id, to }
					);
					if (result.rowsAffected() === 1) undone.moved++;
				});
			for (const { row } of entry.data.dropped || [])
				attempt(`put back answer ${row.id}`, () => {
					if (!exists('guest_dailies', row.guest))
						throw new Error(`its check-in ${row.guest} is gone`);
					insert('answers', row);
					undone.dropped++;
				});
		}
		// 4. the people it added go, with their pictures (PocketBase deletes the files once the
		// whole rollback is done, and keeps them if it fails)
		for (const entry of added) {
			if (!now.people[entry.person]) continue;
			const linkedNow = count('SELECT count(*) AS n FROM guest_dailies WHERE person = {:p}', {
				p: entry.person
			});
			if (linkedNow > 0)
				throw new Error(
					`guests to people migration: not rolling back: ${linkedNow} check-ins still belong to ` +
						`${entry.person}, and deleting the person would delete them`
				);
			app.delete(app.findRecordById('people', entry.person));
			undone.people++;
		}
		// 5. and the log
		app.delete(log);

		// Printed before the older migrations' down steps run: if one of them refuses, PocketBase
		// undoes this one too and prints no "Reverted" line (DEPLOY.md C2).
		say(
			`undoing: ${G.plural(undone.visitors, 'check-in')} back to earlier visitors` +
				(undone.later
					? ` (and ${G.plural(undone.later, 'later check-in')}, with the person's name)`
					: '') +
				`, ${G.plural(undone.merged, 'same-day check-in')} and ` +
				`${G.plural(undone.moved + undone.dropped, 'answer')} back as they were, and ` +
				`${G.plural(undone.people, 'added guest')} deleted with their pictures, once the whole ` +
				'rollback succeeds'
		);
	}
);
