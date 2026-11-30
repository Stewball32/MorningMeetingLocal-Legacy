/// <reference path="../pb_data/types.d.ts" />

// The server check on every answer saved through the API (the answer pads, the board's sheet,
// and the admin dashboard): a save is refused with a 400 unless
// - exactly one of `person` (a student or teacher) and `guest` (a guest check-in) is set;
// - a guest's answer has the date of that check-in, which must exist;
// - on an update, date, question, person and guest stay as they were (an answer never changes
//   whose or which day's it is);
// - `value` is null (no answer), or {choices, colors?} with 1 to 9 different ids, each one of the
//   nine feelings for the Feelings question;
// - a Question of the Day's answer (question "qotd:<question id>") names a question that exists,
//   and its value is null or exactly one of "yes" and "no" (no colours).
// The check itself is in answers_check.js (see there why). Records saved by migrations, or
// deleted with their person or check-in, don't go through it.

onRecordCreateRequest((e) => {
	const { recordProblem } = require(`${__hooks}/answers_check.js`);
	const problem = recordProblem(e.app, e.record, null);
	if (problem) throw new BadRequestError(`answer pads: ${problem}`);
	e.next();
}, 'answers');

onRecordUpdateRequest((e) => {
	const { recordProblem } = require(`${__hooks}/answers_check.js`);
	const problem = recordProblem(e.app, e.record, e.record.original());
	if (problem) throw new BadRequestError(`answer pads: ${problem}`);
	e.next();
}, 'answers');
