import { ClientResponseError } from 'pocketbase';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingsRecord } from './types.ts';

// A fake `settings` collection, as far as #lib/pb/settings.ts uses it: one record at most, and the
// unique key PocketBase enforces.
let stored: SettingsRecord | null = null;
let missingCollection = false;
const calls: string[] = [];
const notFound = () =>
	new ClientResponseError({ status: 404, response: { message: 'Not found.' } });
const notUnique = () =>
	new ClientResponseError({
		status: 400,
		response: { data: { key: { code: 'validation_not_unique', message: 'Value must be unique.' } } }
	});

const collection = {
	getFullList: vi.fn(async (options: { filter: string; expand?: string }) => {
		calls.push(`list ${options.filter}${options.expand ? ` expand ${options.expand}` : ''}`);
		if (missingCollection) throw notFound();
		return stored ? [stored] : [];
	}),
	update: vi.fn(async (id: string, body: Record<string, unknown>) => {
		calls.push(`update ${id} ${Object.keys(body).sort().join(',')}`);
		if (!stored || stored.id !== id) throw notFound();
		stored = { ...stored, ...body } as SettingsRecord;
		return stored;
	}),
	create: vi.fn(async (body: Record<string, unknown>) => {
		calls.push(`create ${Object.keys(body).sort().join(',')}`);
		if (stored) throw notUnique();
		stored = { id: 'new', collectionId: 'pbc_1795344910', ...body } as SettingsRecord;
		return stored;
	})
};
vi.mock('#lib/pb/index.ts', async () => {
	const { ClientResponseError } = await import('pocketbase');
	const status = (error: unknown) =>
		error instanceof ClientResponseError ? error.status : undefined;
	return {
		pb: {
			collection: () => collection,
			filter: (expression: string, params: Record<string, string>) =>
				expression.replace('{:key}', `'${params.key}'`)
		},
		getPbImageUrl: (collectionId: string, id: string, file: string) =>
			`http://pb/api/files/${collectionId}/${id}/${file}`,
		isNotFound: (error: unknown) => status(error) === 404,
		isNotUnique: (error: unknown) =>
			error instanceof ClientResponseError &&
			Object.values(error.response.data ?? {}).some(
				(field) => (field as { code?: string }).code === 'validation_not_unique'
			)
	};
});

const { findSettings, saveSettings, SettingsMissingError, soundFileUrl } =
	await import('./settings.ts');
const { fieldsFromForm, formFromRecord } = await import('#lib/settings/settings.ts');

const all = fieldsFromForm(formFromRecord(null));
const existing = (): SettingsRecord =>
	({ id: 'rec1', collectionId: 'pbc_1795344910', key: 'class', ...all }) as SettingsRecord;

beforeEach(() => {
	stored = null;
	missingCollection = false;
	calls.length = 0;
});

describe('findSettings', () => {
	it("finds the class's record, or null when there is none", async () => {
		expect(await findSettings()).toBeNull();
		stored = existing();
		expect(await findSettings()).toEqual(stored);
		// with the welcome song's video
		expect(calls[0]).toBe("list key = 'class' expand welcome_video");
	});

	it('says so when PocketBase has no settings collection yet', async () => {
		missingCollection = true;
		const error = await findSettings().catch((e) => e);
		expect(error).toBeInstanceOf(SettingsMissingError);
		expect(error.message).toMatch(/1795344910_settings\.js/);
	});

	it('passes other errors on (PocketBase down)', async () => {
		collection.getFullList.mockRejectedValueOnce(new ClientResponseError({ status: 0 }));
		await expect(findSettings()).rejects.toMatchObject({ status: 0 });
	});
});

describe('saveSettings', () => {
	it('sends only the changes (and files) to the record', async () => {
		stored = existing();
		const file = new File(['x'], 'cheer.mp3', { type: 'audio/mpeg' });
		const saved = await saveSettings(stored, {
			changes: { week_start: 'monday' },
			all: { ...all, week_start: 'monday' },
			files: { sound_present: file, sound_bonk: null }
		});
		expect(calls).toEqual(['update rec1 sound_bonk,sound_present,week_start']);
		expect(saved.week_start).toBe('monday');
	});

	it('makes the record again, with everything, when there is none', async () => {
		const file = new File(['x'], 'cheer.mp3', { type: 'audio/mpeg' });
		const saved = await saveSettings(null, {
			changes: { week_start: 'monday' },
			all: { ...all, week_start: 'monday' },
			// a removal means nothing on a new record
			files: { sound_present: file, sound_bonk: null }
		});
		expect(calls).toHaveLength(1);
		expect(calls[0]).toMatch(/^create /);
		expect(calls[0]).toContain('key');
		expect(calls[0]).toContain('sound_present');
		expect(calls[0]).not.toContain('sound_bonk,');
		// the welcome song: none picked here, so the original song (the old fields are gone)
		expect(calls[0]).toContain('welcome_video');
		expect(calls[0]).not.toContain('welcome_video_id');
		expect(saved).toMatchObject({ key: 'class', week_start: 'monday', welcome_video: '' });
	});

	it('makes it again when it was deleted while the page was open', async () => {
		const gone = existing();
		const saved = await saveSettings(gone, {
			changes: { week_start: 'monday' },
			all: { ...all, week_start: 'monday' },
			files: {}
		});
		expect(calls.map((call) => call.split(' ')[0])).toEqual(['update', 'create']);
		expect(saved.id).toBe('new');
	});

	it('saves its changes to the record another window made at the same moment', async () => {
		stored = existing(); // made meanwhile; this page still thinks there is none
		const saved = await saveSettings(null, {
			changes: { sound_correct_off: true },
			all: { ...all, sound_correct_off: true },
			files: {}
		});
		expect(calls.map((call) => call.split(' ')[0])).toEqual(['create', 'list', 'update']);
		expect(calls[2]).toBe('update rec1 sound_correct_off');
		expect(saved.sound_correct_off).toBe(true);
	});

	it('passes other errors on', async () => {
		stored = existing();
		collection.update.mockRejectedValueOnce(new ClientResponseError({ status: 0 }));
		await expect(
			saveSettings(stored, { changes: { week_start: 'monday' }, all, files: {} })
		).rejects.toMatchObject({ status: 0 });
		expect(calls).toEqual([]);
	});
});

describe('soundFileUrl', () => {
	it("is the file's address on the record", () => {
		expect(soundFileUrl({ collectionId: 'pbc_1795344910', id: 'rec1' }, 'cheer_abc.mp3')).toBe(
			'http://pb/api/files/pbc_1795344910/rec1/cheer_abc.mp3'
		);
	});
});
