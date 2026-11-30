// PocketBase access for the people editor (/people): list, create, update and delete people, and
// count the history deleted with them. The page follows changes live through LiveList
// (#lib/editor/live-list.svelte.ts); the request options are explained in requests.ts.
import { isNotFound, pb } from '#lib/pb/index.ts';
import {
	countRecords,
	recordFileUrl,
	withFile,
	writeOptions,
	WRITE_TIMEOUT_MS,
	type FileChange
} from './requests.ts';
import type { Person } from '#lib/pb/types.ts';
import type { PersonFields } from '#lib/people/form.ts';
import { DEFAULT_AVATAR } from '#lib/people/people.ts';

export const PEOPLE = 'people';
export const PEOPLE_DAILIES = 'people_dailies';
export const GUEST_DAILIES = 'guest_dailies';
/** The answer pads' answers (migration 1795344911_answer_pads.js); missing before it. */
export const ANSWERS = 'answers';

/** A new picture to upload, null to remove the current one, undefined to leave it alone. */
export type AvatarChange = FileChange;

/** Everyone, active or not, sorted by name like the slides. */
export function listPeople(): Promise<Person[]> {
	return pb.collection(PEOPLE).getFullList<Person>({ sort: 'name', requestKey: null });
}

export function createPerson(fields: PersonFields, avatar?: File | null): Promise<Person> {
	return pb
		.collection(PEOPLE)
		.create<Person>(withFile(fields, 'avatar', avatar ?? undefined), writeOptions());
}

/** PocketBase refused the avatar file (its type or size: see the people collection's avatar field). */
export const isAvatarRefused = (error: unknown) => {
	const data = (error as { response?: { data?: Record<string, unknown> } } | null)?.response?.data;
	return !!data && typeof data === 'object' && !!data.avatar;
};

/**
 * Fetches a picture PocketBase has (e.g. an icon's: `iconPictureUrl`) as a file to upload, or
 * undefined when it can't be fetched. Gives up like a save.
 */
export async function fetchPicture(url: string): Promise<File | undefined> {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(WRITE_TIMEOUT_MS) });
		if (!response.ok) return undefined;
		const blob = await response.blob();
		const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'picture');
		return new File([blob], name, { type: blob.type });
	} catch (error) {
		console.error("Couldn't fetch the picture:", error);
		return undefined;
	}
}

/**
 * Creates a person with a copy of a picture (`pictureUrl`, e.g. an icon's) as their avatar, or
 * without one when it can't be fetched or PocketBase refuses it as an avatar (its type or size).
 * Throws like createPerson when the person can't be created.
 */
export async function createPersonWithPicture(
	fields: PersonFields,
	pictureUrl: string
): Promise<Person> {
	const picture = pictureUrl ? await fetchPicture(pictureUrl) : undefined;
	if (picture) {
		try {
			return await createPerson(fields, picture);
		} catch (error) {
			if (!isAvatarRefused(error)) throw error;
			console.error('PocketBase refused the picture as an avatar:', error);
		}
	}
	return await createPerson(fields);
}

export function updatePerson(
	id: string,
	fields: Partial<PersonFields>,
	avatar?: AvatarChange
): Promise<Person> {
	return pb
		.collection(PEOPLE)
		.update<Person>(id, withFile(fields, 'avatar', avatar), writeOptions());
}

/**
 * Permanent. PocketBase also deletes the person's attendance history (people_dailies), their
 * guest check-ins (guest_dailies linked to them), and their answers (their own, and those of
 * their guest check-ins): every one of these relations cascades.
 */
export function deletePerson(id: string): Promise<boolean> {
	return pb.collection(PEOPLE).delete(id, writeOptions());
}

/** What deleting a person takes with them. */
export interface PersonHistory {
	/** days of attendance (people_dailies rows) */
	days: number;
	/** guest check-ins (guest_dailies rows linked to them) */
	guestCheckIns: number;
	/**
	 * days with feelings saved: their Feelings answers with picks, their own (as a student or
	 * teacher) and as a guest (through their check-ins). One answer is one day, however many picks.
	 */
	feelings: number;
}

/** Counts the history deleted with the person. */
export async function countPersonHistory(id: string): Promise<PersonHistory> {
	const filter = pb.filter('person = {:id}', { id });
	const feelingsFilter = pb.filter(
		'(person = {:id} || guest.person = {:id}) && question = {:question} && value != null',
		{ id, question: 'feelings' }
	);
	const [days, guestCheckIns, feelings] = await Promise.all([
		countRecords(PEOPLE_DAILIES, filter),
		countRecords(GUEST_DAILIES, filter),
		// before the answer pads migration there is no answers collection: nothing to count
		countRecords(ANSWERS, feelingsFilter).catch((error: unknown) => {
			if (isNotFound(error)) return 0;
			throw error;
		})
	]);
	return { days, guestCheckIns, feelings };
}

export function personAvatarUrl(person: Pick<Person, 'collectionId' | 'id' | 'avatar'>): string {
	return recordFileUrl(person, person.avatar) || DEFAULT_AVATAR;
}
