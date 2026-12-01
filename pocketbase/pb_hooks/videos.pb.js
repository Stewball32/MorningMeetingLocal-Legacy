/// <reference path="../pb_data/types.d.ts" />

// A video's name is unique not counting upper and lower case or the spaces around it (the Videos
// list, migration 1795344912_videos.js). Its unique index only ignores case, and the app never
// saves spaces around a name; this takes them off a name saved another way (the admin dashboard,
// the API), so "Bluey's video " can't sit beside "Bluey's video" and stop the app from saving
// either one. (A name that is only spaces then fails as empty: it is required. Records saved by
// migrations or other hooks don't go through these. Before the videos migration there is no
// `videos` collection, and they never run.) Each handler runs on its own, so the code is repeated.
onRecordCreateRequest((e) => {
	const name = e.record.getString('name');
	if (name !== name.trim()) e.record.set('name', name.trim());
	e.next();
}, 'videos');

onRecordUpdateRequest((e) => {
	const name = e.record.getString('name');
	if (name !== name.trim()) e.record.set('name', name.trim());
	e.next();
}, 'videos');
