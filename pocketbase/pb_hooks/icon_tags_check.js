// The icon tags' one-level rule (icon_tags.pb.js loads this file; it is not a hook by itself,
// since its name doesn't end in .pb.js). It lives in its own file because PocketBase runs each
// hook handler in its own script engine: a handler can't see the hook file's own top-level
// functions, but it can require() this one.

/**
 * Why `tag` (an icon_tags record about to be saved) can't have the parent it has; '' when it can,
 * or has none. Tags go one level deep: the parent is a top-level tag (one without a parent), never
 * the tag itself, and a tag that has sub-tags stays top-level. A parent that isn't a tag at all
 * passes here: PocketBase's own check refuses it.
 */
const parentProblem = (app, tag) => {
	const parentId = tag.getString('parent');
	if (!parentId) return '';
	const name = tag.getString('name');
	if (parentId === tag.id) return `"${name}" can't be a sub-tag of itself`;
	let parent = null;
	try {
		parent = app.findRecordById('icon_tags', parentId);
	} catch (_) {
		return '';
	}
	if (parent.getString('parent'))
		return (
			`"${parent.getString('name')}" is a sub-tag itself, so "${name}" can't go under it: ` +
			'tags go one level deep (choose a top-level tag)'
		);
	if (!tag.isNew()) {
		const subTags = app.findRecordsByFilter('icon_tags', 'parent = {:id}', '', 1, 0, {
			id: tag.id
		});
		if (subTags.length > 0)
			return (
				`"${name}" has sub-tags, so it can't go under another tag: tags go one level deep ` +
				'(move or delete its sub-tags first)'
			);
	}
	return '';
};

module.exports = { parentProblem };
