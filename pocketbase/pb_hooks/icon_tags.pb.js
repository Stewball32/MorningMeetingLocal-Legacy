/// <reference path="../pb_data/types.d.ts" />

// Icon tags (migration 1795344915_icon_tags.js), on every tag saved through the API (the Icons
// page, the emoji tool in tools/guest-icons, the admin dashboard):
// - The name loses the spaces around it, as the videos' names do (videos.pb.js): its unique index
//   only ignores case, so "Winter " can't sit beside "Winter". (A name that is only spaces then
//   fails as empty: it is required.)
// - Tags go one level deep: a save is refused with a 400 when the tag's parent is the tag itself
//   or a sub-tag, or when a tag that has sub-tags gets a parent. The error's data has the reason
//   on `parent`, with the code "validation_tag_one_level". The check is in icon_tags_check.js.
// Records saved by migrations or other hooks don't go through these. Before the icon tags
// migration there is no `icon_tags` collection, and they never run.

onRecordCreateRequest((e) => {
	const name = e.record.getString('name');
	if (name !== name.trim()) e.record.set('name', name.trim());
	const { parentProblem } = require(`${__hooks}/icon_tags_check.js`);
	const problem = parentProblem(e.app, e.record);
	if (problem)
		throw new BadRequestError(`icon tags: ${problem}`, {
			parent: new ValidationError('validation_tag_one_level', problem)
		});
	e.next();
}, 'icon_tags');

onRecordUpdateRequest((e) => {
	const name = e.record.getString('name');
	if (name !== name.trim()) e.record.set('name', name.trim());
	const { parentProblem } = require(`${__hooks}/icon_tags_check.js`);
	const problem = parentProblem(e.app, e.record);
	if (problem)
		throw new BadRequestError(`icon tags: ${problem}`, {
			parent: new ValidationError('validation_tag_one_level', problem)
		});
	e.next();
}, 'icon_tags');
