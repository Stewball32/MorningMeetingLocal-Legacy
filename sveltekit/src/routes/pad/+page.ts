import { error } from '@sveltejs/kit';
import { getCurrentISOString } from '#lib';
import { padRequests } from '#lib/pads/padData.ts';
import { isUnreachable } from '#lib/present/saveError.ts';
import type { PageLoad } from './$types';

// The answer pad (/pad): only reads (a pad never writes class_dailies, people or attendance).
// Today's answers are loaded by the page itself (LiveAnswers), so a server without the answer pads
// migration still opens the pad. When PocketBase can't be reached, the error page checks every few
// seconds and reloads by itself once it is back.
//
// The load doesn't read the address (`?me`, `?helper`, `?guest`, `?who`): changing who the pad
// is only changes the address, without loading again.
export const load = (async () => {
	const today = getCurrentISOString();
	try {
		const [pointer, people, personDailies, guestDailies, icons] = await Promise.all([
			padRequests.findPointer(today),
			padRequests.listPeople(),
			padRequests.listPersonDailies(today),
			padRequests.listGuests(today),
			padRequests.loadIcons()
		]);
		return { today, pointer, people, personDailies, guestDailies, icons };
	} catch (cause) {
		console.error(cause);
		if (isUnreachable(cause)) error(503, "Can't reach PocketBase, where the class's data is kept.");
		error(500, "PocketBase couldn't load today's answer pad data.");
	}
}) satisfies PageLoad;
