import { describe, expect, it } from 'vitest';
import type { VideoUsage } from '#lib/videos.ts';
import {
	clipLine,
	deleteEffects,
	endSentence,
	hasName,
	newVideoName,
	playsFor,
	sortVideos,
	suggestedName,
	VIDEO_DELETED,
	videoFieldError
} from './editor.ts';

const named = (...names: string[]) => names.map((name, index) => ({ id: `v${index}`, name }));

describe('sortVideos', () => {
	it('sorts as PocketBase does (the stored text, upper case first), then by id', () => {
		const videos = [
			{ id: 'b', name: 'bluey' },
			{ id: 'c', name: 'Arthur' },
			{ id: 'a', name: 'Zed' },
			{ id: 'd', name: 'Arthur' }
		];
		expect(sortVideos(videos).map((video) => video.id)).toEqual(['c', 'd', 'a', 'b']);
		// the list given is left as it is
		expect(videos[0].id).toBe('b');
	});
});

describe('suggestedName', () => {
	it('is the base when no video has it', () => {
		expect(suggestedName("Bluey's video", named('Welcome song'))).toBe("Bluey's video");
	});

	it('is numbered when taken, not counting case or spaces around it', () => {
		expect(suggestedName("Bluey's video", named(" bluey's VIDEO "))).toBe("Bluey's video 2");
		expect(suggestedName('Welcome song', named('Welcome song', 'welcome song 2'))).toBe(
			'Welcome song 3'
		);
	});

	it('gives "Video" for an empty base', () => {
		expect(suggestedName('   ', [])).toBe('Video');
	});
});

describe('newVideoName', () => {
	const videos = named("Bluey's video", 'Clean-up song');

	it('takes what was searched for when no video has it', () => {
		expect(newVideoName('  snow   day ', 0, "Bluey's video 2", videos)).toBe('snow day');
	});

	it('numbers what was searched for when it is a name already (found 0 never happens then)', () => {
		expect(newVideoName('clean-up song', 0, 'x', videos)).toBe('clean-up song 2');
	});

	it('takes the suggestion when the search found something, or is empty', () => {
		expect(newVideoName('song', 1, "Bluey's video 2", videos)).toBe("Bluey's video 2");
		expect(newVideoName('  ', 0, "Bluey's video 2", videos)).toBe("Bluey's video 2");
	});
});

describe('endSentence', () => {
	it('adds the mark after a name', () => {
		expect(endSentence("Bluey's video", '.')).toBe("Bluey's video.");
		expect(endSentence('Welcome song', '?')).toBe('Welcome song?');
	});
	it("doesn't add one after a name that already ends a sentence (a question's text)", () => {
		expect(endSentence('Can you hop like a frog?', '?')).toBe('Can you hop like a frog?');
		expect(endSentence('Can you hop like a frog?', '.')).toBe('Can you hop like a frog?');
		expect(endSentence('Hooray!', '.')).toBe('Hooray!');
		expect(endSentence('Wait for it…', '?')).toBe('Wait for it…');
		expect(endSentence('Do you like snow？ ', '.')).toBe('Do you like snow？ ');
	});
});

describe('hasName', () => {
	it('compares as the unique index does', () => {
		expect(hasName({ name: 'Welcome song' }, ' welcome SONG ')).toBe(true);
		expect(hasName({ name: 'Welcome song' }, 'Welcome song 2')).toBe(false);
	});
});

describe('clipLine', () => {
	it('gives the times and how long it plays', () => {
		expect(clipLine({ start: 14, end: 36 })).toBe('0:14 to 0:36 (0:22)');
		expect(clipLine({ start: 0, end: 24 })).toBe('0:00 to 0:24 (0:24)');
	});

	it('says "from" or "the whole video" when it plays to the end', () => {
		expect(clipLine({ start: 80, end: 0 })).toBe('from 1:20');
		expect(clipLine({ start: 0, end: 0 })).toBe('the whole video');
		// an end that isn't after the start plays on, as the slides play it
		expect(clipLine({ start: 30, end: 10 })).toBe('from 0:30');
	});
});

describe('playsFor', () => {
	it('says what the preview plays', () => {
		expect(playsFor(14, 36)).toBe('Plays for 0:22, from 0:14 to 0:36.');
		expect(playsFor(42)).toBe('Plays from 0:42 to the end of the video.');
		expect(playsFor()).toBe('Plays the whole video.');
		expect(playsFor(0, 0)).toBe('Plays the whole video.');
	});
});

describe('deleteEffects', () => {
	const person = (name: string, title = '') => ({ id: name, name, title });
	const usage = (over: Partial<VideoUsage>): VideoUsage => ({
		people: [],
		welcome: false,
		questions: [],
		...over
	});

	it('is empty when nothing uses the video', () => {
		expect(deleteEffects(usage({}))).toEqual([]);
	});

	it('names the people, the welcome song and the questions', () => {
		expect(
			deleteEffects(
				usage({
					people: [person('Bluey'), person('Kay', 'Ms.')],
					welcome: true,
					questions: [
						{ id: 'q1', text: 'Snow?' },
						{ id: 'q2', text: 'Rain?' }
					]
				})
			)
		).toEqual([
			'Bluey and Ms. Kay have no welcome video any more',
			'the guests hear the original welcome song again',
			'2 questions show no video'
		]);
	});

	it('says one person and one question in the singular', () => {
		expect(
			deleteEffects(usage({ people: [person('Bluey')], questions: [{ id: 'q', text: 'x' }] }))
		).toEqual(['Bluey has no welcome video any more', '1 question shows no video']);
	});

	it('counts more than four people instead of naming them', () => {
		const people = ['A', 'B', 'C', 'D', 'E'].map((name) => person(name));
		expect(deleteEffects(usage({ people }))).toEqual(['5 people have no welcome video any more']);
		expect(deleteEffects(usage({ people: people.slice(0, 4) }))).toEqual([
			'A, B, C and D have no welcome video any more'
		]);
	});
});

describe('videoFieldError', () => {
	/** A PocketBase 400 as the SDK gives it, with these validation errors. */
	const refused = (data: Record<string, { code: string; message: string }>) => ({
		status: 400,
		response: { message: 'Failed to update record.', data }
	});
	const gone = {
		code: 'validation_missing_rel_records',
		message: 'Failed to find all relation records with the provided ids.'
	};

	it("says a video deleted after it was chosen in a teacher's words", () => {
		const error = refused({ video: gone });
		expect(videoFieldError(error, 'video', gone.message)).toBe(VIDEO_DELETED);
		expect(VIDEO_DELETED).toBe(
			'This video was deleted (on the Videos page). Choose another one, or remove it.'
		);
		// the welcome song's field
		expect(videoFieldError(refused({ welcome_video: gone }), 'welcome_video', gone.message)).toBe(
			VIDEO_DELETED
		);
	});

	it("keeps any other error as it was, and the other fields' errors aren't the video's", () => {
		const other = { code: 'validation_required', message: 'Cannot be blank.' };
		expect(videoFieldError(refused({ video: other }), 'video', other.message)).toBe(
			'Cannot be blank.'
		);
		expect(videoFieldError(refused({ name: gone }), 'video', undefined)).toBeUndefined();
		expect(videoFieldError(new Error('offline'), 'video', undefined)).toBeUndefined();
	});
});
