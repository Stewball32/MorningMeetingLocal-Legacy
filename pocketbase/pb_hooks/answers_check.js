// The server check on every saved answer (answers.pb.js loads this file; it is not a hook by
// itself, since its name doesn't end in .pb.js).
//
// It lives in its own file because PocketBase runs each hook handler in its own script engine:
// a handler can't see the hook file's own top-level constants or functions, but it can require()
// this one. The app's unit tests load it too (sveltekit/src/lib/pads/answers-check.spec.ts), and
// check that FEELING_IDS and YES_NO_IDS are the same lists as the app's
// (sveltekit/src/lib/pads/feelings.ts and qotd.ts).
//
// Plain JavaScript that PocketBase's engine and Node both run: no PocketBase globals here.

/** The nine Feelings ids, in the app's order. Ids never change: they are saved in answers. */
const FEELING_IDS = ['happy', 'calm', 'excited', 'silly', 'scared', 'tired', 'sick', 'sad', 'mad'];

/** The most picks one answer can hold: the number of faces (no planned question offers more). */
const MAX_PICKS = 9;

/**
 * A Question of the Day's key: "qotd:" and the id of its `questions` record (migration
 * 1795344913_questions.js). Its answer is one of YES_NO_IDS, or null.
 */
const QOTD_KEY = /^qotd:([a-z0-9]{15})$/;

/** The Question of the Day's two choices. Ids never change: they are saved in answers. */
const YES_NO_IDS = ['yes', 'no'];

/** The question id of a Question of the Day's key, or '' for any other key. */
const qotdQuestionId = (question) => {
	const match = QOTD_KEY.exec(String(question || ''));
	return match ? match[1] : '';
};

/** What a choice id may look like (the same rule as the app's PadChoice ids). */
const CHOICE_ID = /^[a-zA-Z0-9_-]{1,40}$/;

const isPlainObject = (value) =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Why `value` can't be saved for `question` ('' when it can). */
const valueProblem = (question, value) => {
	if (value === null || value === undefined) return '';
	if (!isPlainObject(value)) return 'value must be null or {choices, colors?}';
	for (const key of Object.keys(value)) {
		if (key !== 'choices' && key !== 'colors') return `value has an unknown key "${key}"`;
	}
	const choices = value.choices;
	if (!Array.isArray(choices) || choices.length === 0)
		return 'value.choices must hold at least one id (no answer is value null)';
	if (choices.length > MAX_PICKS) return `value.choices holds more than ${MAX_PICKS} ids`;
	const qotd = !!qotdQuestionId(question);
	if (qotd && choices.length !== 1)
		return 'a Question of the Day answer is exactly one of yes and no';
	// a list, not an object's keys: an id like "constructor" or "__proto__" is a key every object
	// already has, so it would count as picked before it is
	const picked = [];
	for (const id of choices) {
		if (typeof id !== 'string' || !CHOICE_ID.test(id))
			return `value.choices has an id that isn't one: ${JSON.stringify(id)}`;
		if (question === 'feelings' && FEELING_IDS.indexOf(id) === -1)
			return `"${id}" isn't one of the feelings`;
		if (qotd && YES_NO_IDS.indexOf(id) === -1) return `"${id}" isn't yes or no`;
		if (picked.indexOf(id) !== -1) return `value.choices has "${id}" twice`;
		picked.push(id);
	}
	if (value.colors !== undefined) {
		if (qotd) return 'a Question of the Day answer has no colours';
		if (!isPlainObject(value.colors)) return 'value.colors must be an object';
		for (const id of Object.keys(value.colors)) {
			if (picked.indexOf(id) === -1) return `value.colors has "${id}", which isn't picked`;
			if (typeof value.colors[id] !== 'string') return `value.colors["${id}"] must be a name`;
		}
	}
	return '';
};

/**
 * Why an answer can't be saved ('' when it can).
 * - `answer`: the record as it would be saved: { date, question, person, guest, value }, with
 *   value as JSON (null for no answer).
 * - `original`: the record as it is now, for an update (null for a create).
 * - `guestDate(id)`: the date of the guest check-in with that id, or null when there is none.
 * - `questionExists(id)`: whether the `questions` record with that id exists (a Question of the
 *   Day's key must name one). Without it, no Question of the Day answer can be saved.
 */
const answerProblem = (answer, original, guestDate, questionExists) => {
	const person = answer.person || '';
	const guest = answer.guest || '';
	if (!person && !guest) return 'an answer needs a person or a guest check-in';
	if (person && guest) return 'an answer has a person or a guest check-in, never both';
	if (original) {
		for (const field of ['date', 'question', 'person', 'guest']) {
			if ((answer[field] || '') !== (original[field] || ''))
				return `an answer's ${field} can't change`;
		}
	}
	if (guest) {
		const date = guestDate(guest);
		if (date === null || date === undefined) return `there is no guest check-in ${guest}`;
		if (date !== answer.date)
			return `a guest's answer has the date of their check-in (${date}), not ${answer.date}`;
	}
	const questionId = qotdQuestionId(answer.question);
	if (questionId && !(questionExists && questionExists(questionId)))
		return `there is no question ${questionId}`;
	return valueProblem(answer.question, answer.value);
};

/**
 * A PocketBase record's fields as answerProblem takes them. `value` is undefined when it isn't
 * JSON at all.
 */
const recordFields = (record) => {
	const raw = record.getString('value');
	let value;
	try {
		value = raw === '' ? null : JSON.parse(raw);
	} catch (_) {
		value = undefined;
	}
	return {
		date: record.getString('date'),
		question: record.getString('question'),
		person: record.getString('person'),
		guest: record.getString('guest'),
		value
	};
};

/**
 * Why a PocketBase record can't be saved ('' when it can): answerProblem for `record`, with
 * `original` (the record as it is now) for an update, or null for a create. `app` finds the
 * guest check-in, and a Question of the Day's question (none before the questions migration).
 */
const recordProblem = (app, record, original) => {
	const answer = recordFields(record);
	if (answer.value === undefined) return 'value is not JSON';
	const guestDate = (id) => {
		try {
			return app.findRecordById('guest_dailies', id).getString('date');
		} catch (_) {
			return null; // no such check-in (the hook runs before PocketBase's own relation check)
		}
	};
	const questionExists = (id) => {
		try {
			return !!app.findRecordById('questions', id);
		} catch (_) {
			return false; // no such question, or no questions collection
		}
	};
	return answerProblem(answer, original ? recordFields(original) : null, guestDate, questionExists);
};

module.exports = {
	FEELING_IDS,
	MAX_PICKS,
	CHOICE_ID,
	QOTD_KEY,
	YES_NO_IDS,
	qotdQuestionId,
	valueProblem,
	answerProblem,
	recordFields,
	recordProblem
};
