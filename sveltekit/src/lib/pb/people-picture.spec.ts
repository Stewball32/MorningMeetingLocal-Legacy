// Add New Guest's new person, through the real SDK (fetch is faked): the icon's picture is
// fetched and uploaded as their avatar; when PocketBase refuses it (its type or size), or it
// can't be fetched, the person is made without one. Any other problem is thrown (nothing is
// made twice).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersonFields } from '#lib/people/form.ts';
import { createPersonWithPicture, isAvatarRefused } from './people.ts';

interface Sent {
	method: string;
	url: string;
	body: unknown;
	answer: (status: number, body: unknown, type?: string) => void;
}
let sent: Sent[] = [];

beforeEach(() => {
	vi.stubGlobal(
		'fetch',
		(url: string, init: RequestInit = {}) =>
			new Promise((resolve) => {
				sent.push({
					method: init.method ?? 'GET',
					url: String(url),
					body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
					answer: (status, body, type = 'application/json') =>
						resolve(
							new Response(
								body instanceof Blob ? body : body === null ? null : JSON.stringify(body),
								{ status, headers: { 'content-type': type } }
							)
						)
				});
			})
	);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	sent = [];
});

const fields: PersonFields = {
	name: 'Lopez',
	role: 'teacher',
	title: 'Mr.',
	pronoun: 'he',
	video_id: '',
	video_start: 0,
	video_end: 0,
	birthday: '',
	is_guest: true,
	active: true
};
const PICTURE = 'http://pocketbase.invalid/api/files/pbc_icons/cat123/cat_abc.png';
const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
const lopez = { id: 'p1', collectionName: 'people', ...fields };
/** the next request, once it is sent */
const next = async (count: number) => {
	await vi.waitFor(() => expect(sent).toHaveLength(count));
	return sent[count - 1];
};
const avatarOf = (body: unknown) => (body instanceof FormData ? body.get('avatar') : undefined);

describe('createPersonWithPicture', () => {
	it("uploads a copy of the picture as the person's avatar", async () => {
		const making = createPersonWithPicture(fields, PICTURE);
		const picture = await next(1);
		expect(picture).toMatchObject({ method: 'GET', url: PICTURE });
		picture.answer(200, png(), 'image/png');
		const create = await next(2);
		expect(create.method).toBe('POST');
		expect(create.url).toMatch(/\/api\/collections\/people\/records$/);
		const file = avatarOf(create.body) as File;
		expect(file).toBeInstanceOf(File);
		expect(file.name).toBe('cat_abc.png');
		expect(file.type).toBe('image/png');
		expect(file.size).toBe(4);
		create.answer(200, { ...lopez, avatar: 'cat_abc_x1.png' });
		expect(await making).toMatchObject({ id: 'p1', avatar: 'cat_abc_x1.png' });
		expect(sent).toHaveLength(2);
	});

	it('makes the person without an avatar when PocketBase refuses the picture', async () => {
		const making = createPersonWithPicture(fields, PICTURE);
		(await next(1)).answer(200, png(), 'image/png');
		(await next(2)).answer(400, {
			status: 400,
			message: 'Failed to create record.',
			data: { avatar: { code: 'validation_invalid_mime_type', message: 'Invalid type.' } }
		});
		const again = await next(3);
		expect(again.method).toBe('POST');
		expect(avatarOf(again.body)).toBeUndefined();
		expect(again.body).toMatchObject({ name: 'Lopez', title: 'Mr.', is_guest: true });
		again.answer(200, { ...lopez, avatar: '' });
		expect(await making).toMatchObject({ id: 'p1', avatar: '' });
	});

	it("makes the person without an avatar when the picture can't be fetched", async () => {
		const making = createPersonWithPicture(fields, PICTURE);
		(await next(1)).answer(404, { status: 404, message: 'Not found.', data: {} });
		const create = await next(2);
		expect(avatarOf(create.body)).toBeUndefined();
		create.answer(200, { ...lopez, avatar: '' });
		expect(await making).toMatchObject({ id: 'p1' });
	});

	it('makes the person without fetching anything when there is no picture', async () => {
		const making = createPersonWithPicture(fields, '');
		const create = await next(1);
		expect(create.method).toBe('POST');
		create.answer(200, lopez);
		expect(await making).toMatchObject({ id: 'p1' });
	});

	it('throws any other problem, without trying again (nobody is made twice)', async () => {
		const making = createPersonWithPicture(fields, PICTURE);
		(await next(1)).answer(200, png(), 'image/png');
		(await next(2)).answer(400, {
			status: 400,
			message: 'Failed to create record.',
			data: { name: { code: 'validation_required', message: 'Missing.' } }
		});
		const error = await making.catch((error: unknown) => error);
		expect(isAvatarRefused(error)).toBe(false);
		expect((error as { status?: number }).status).toBe(400);
		expect(sent).toHaveLength(2);
	});
});
