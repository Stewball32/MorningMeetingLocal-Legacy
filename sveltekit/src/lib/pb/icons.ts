// PocketBase access for the Icons page (/icons): list, create, update and delete icons, and count
// what uses an icon before it is deleted. The page follows changes live through LiveList
// (#lib/editor/live-list.svelte.ts); the request options are explained in requests.ts.
import { pb } from '#lib/pb/index.ts';
import {
	countRecords,
	recordFileUrl,
	withFile,
	writeOptions,
	type FileChange
} from './requests.ts';
import type { IconRecord } from './types.ts';
import type { IconChanges, IconFields } from '#lib/icons/form.ts';
import { BULK_CONCURRENCY, runLimited } from '#lib/icons/bulk.ts';
import { USES, type UseCounts } from '#lib/icons/uses.ts';

export const ICONS = 'icons';

/** Every icon, sorted by name like the slides. */
export function listIcons(): Promise<IconRecord[]> {
	return pb.collection(ICONS).getFullList<IconRecord>({ sort: 'name', requestKey: null });
}

export function createIcon(fields: IconFields, image?: File | null): Promise<IconRecord> {
	return pb
		.collection(ICONS)
		.create<IconRecord>(withFile(fields, 'image', image ?? undefined), writeOptions());
}

/**
 * `fields`: what changed (tags as "tags+" and "tags-", which leave the icon's other tags alone).
 * `image`: a new picture, null to remove it, undefined to leave it alone.
 */
export function updateIcon(
	id: string,
	fields: IconChanges,
	image?: FileChange
): Promise<IconRecord> {
	return pb
		.collection(ICONS)
		.update<IconRecord>(id, withFile(fields, 'image', image), writeOptions());
}

/**
 * Permanent, picture included. PocketBase clears the icon from whatever used it (guest check-ins'
 * `avatar`, observances' `icon`): those relations don't cascade.
 */
export function deleteIcon(id: string): Promise<boolean> {
	return pb.collection(ICONS).delete(id, writeOptions());
}

/** Counts the records that use the icon, for each use (see USES). */
export async function countIconUses(id: string): Promise<UseCounts> {
	const counts = await Promise.all(
		USES.map(({ usedBy }) =>
			countRecords(usedBy.collection, pb.filter(`${usedBy.field} = {:id}`, { id }))
		)
	);
	return Object.fromEntries(USES.map((use, index) => [use.key, counts[index]])) as UseCounts;
}

/** How many icons one count asks about (their ids go in the filter, which has to stay short). */
export const COUNT_CHUNK = 40;

/**
 * Counts the records that use any of these icons, for each use (bulk delete): a few requests per
 * use, whatever the number of icons, sent a few at a time.
 */
export async function countUsesOfIcons(ids: readonly string[]): Promise<UseCounts> {
	const chunks: string[][] = [];
	for (let start = 0; start < ids.length; start += COUNT_CHUNK)
		chunks.push(ids.slice(start, start + COUNT_CHUNK));
	const jobs = USES.flatMap((use) => chunks.map((chunk) => ({ use, chunk })));
	const outcomes = await runLimited(jobs, BULK_CONCURRENCY, ({ use, chunk }) => {
		const params = Object.fromEntries(chunk.map((id, index) => [`id${index}`, id]));
		const filter = chunk.map((_, index) => `${use.usedBy.field} = {:id${index}}`).join(' || ');
		return countRecords(use.usedBy.collection, pb.filter(filter, params));
	});
	const counts = Object.fromEntries(USES.map((use) => [use.key, 0])) as UseCounts;
	for (const outcome of outcomes) {
		if (!outcome.ok) throw outcome.error;
		counts[outcome.item.use.key] += outcome.value;
	}
	return counts;
}

/**
 * The URL of the icon's picture ('' when it has none). `thumb: '100x100'` asks PocketBase for a
 * small square copy, for the list.
 */
export function iconPictureUrl(
	icon: Pick<IconRecord, 'collectionId' | 'id' | 'image'>,
	thumb?: '100x100'
): string {
	return recordFileUrl(icon, icon.image, thumb);
}
