/// <reference path="../pb_data/types.d.ts" />

// A question is used for random picks ("Use for random picks") unless the request that creates it
// says otherwise. PocketBase bool fields default to false and the admin dashboard leaves untouched
// switches out of its request, so without this a question added there would never come up on
// "Random question". (The Questions page always sends `random` itself. Records saved by migrations
// or other hooks don't go through this hook.) Before the questions migration there is no
// `questions` collection, and this hook never runs.
onRecordCreateRequest((e) => {
	const body = e.requestInfo().body;
	if (!Object.prototype.hasOwnProperty.call(body, 'random')) e.record.set('random', true);
	e.next();
}, 'questions');
