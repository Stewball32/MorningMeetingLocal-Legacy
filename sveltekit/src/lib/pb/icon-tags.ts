// PocketBase access for icon tags (icon_tags, migration 1795344915_icon_tags.js): list, create,
// rename and delete. The Icons page follows them live through LiveList; Question of the Day's
// "Choose from Icons" reads them for its tag filter. The request options are explained in
// requests.ts.
import { validationCodes } from '#lib/editor/errors.ts';
import { isNotFound, pb } from '#lib/pb/index.ts';
import { writeOptions } from './requests.ts';
import type { IconTag } from './types.ts';

export const ICON_TAGS = 'icon_tags';

/**
 * Every tag. [] on a PocketBase without icon tags (before migration 11, the collection is
 * missing): the pages then hide their tags. Callers ask only when the icons have a `tags` field.
 */
export async function listIconTags(): Promise<IconTag[]> {
	try {
		return await pb.collection(ICON_TAGS).getFullList<IconTag>({ requestKey: null });
	} catch (error) {
		if (isNotFound(error)) return [];
		throw error;
	}
}

/**
 * A teacher's own tag (no key, sort 0: listed after the emoji tool's, by name). `parent`: the
 * top-level tag it goes under, '' for a top-level tag.
 */
export function createIconTag(name: string, parent = ''): Promise<IconTag> {
	return pb
		.collection(ICON_TAGS)
		.create<IconTag>({ name: name.trim(), parent, key: '', sort: 0 }, writeOptions());
}

export function renameIconTag(id: string, name: string): Promise<IconTag> {
	return pb.collection(ICON_TAGS).update<IconTag>(id, { name: name.trim() }, writeOptions());
}

/**
 * Deletes a tag. PocketBase deletes its sub-tags with it and takes them all off every icon (and
 * tells every open screen about each icon it changed).
 */
export function deleteIconTag(id: string): Promise<boolean> {
	return pb.collection(ICON_TAGS).delete(id, writeOptions());
}

/**
 * Whether PocketBase refused a tag's name because another tag has it (its unique index, not
 * counting upper and lower case): another window made one meanwhile.
 */
export function isTagNameTaken(error: unknown): boolean {
	return validationCodes(error).name === 'validation_not_unique';
}

/**
 * The reason PocketBase (pb_hooks/icon_tags.pb.js) gave for refusing a tag's parent (tags go one
 * level deep), or ''.
 */
export function oneLevelProblem(error: unknown): string {
	if (validationCodes(error).parent !== 'validation_tag_one_level') return '';
	const data = (error as { response?: { data?: { parent?: { message?: unknown } } } }).response
		?.data;
	const message = data?.parent?.message;
	return typeof message === 'string' ? message : 'Tags go one level deep.';
}
