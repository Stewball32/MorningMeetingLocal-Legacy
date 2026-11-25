/// <reference path="../pb_data/types.d.ts" />

// The class's settings, made on the Settings page (/settings): a new `settings` collection with
// exactly one record.
//
// - key: always "class". It is required, unique, and can't be anything else, so there is never a
//   second record. If the record is deleted (in the dashboard), the slides use the defaults and the
//   Settings page makes it again when it saves: anyone may create it (the classroom has no logins,
//   like the other collections), only a superuser may delete it.
// - welcome_video_id, welcome_start, welcome_end: the guests' welcome song, a YouTube video id and
//   where it starts and ends, in whole seconds (0 as the end: it plays to the end of the video).
// - week_start: "sunday" or "monday", the first day of the calendar's weeks.
// - sound_<name> and sound_<name>_off, for each sound the slides play (present, absent, bonk,
//   correct, incorrect): a file uploaded to play instead of the built-in one (audio only, at most
//   5 MB), and a switch that turns the sound off. Off wins over the file, which is kept so it can
//   be turned back on.
//
// Up creates the record with the defaults: the welcome song the guest page always played
// (batjBLqr8ck from 3:21 to 3:43), weeks from Sunday, and the built-in sounds.
//
// Rolling back: see DEPLOY.md section C2 for the order (`pocketbase migrate down` reverts the
// newest migrations first, so this one goes first). Down removes the collection with its record
// and the uploaded sound files: the settings made on the Settings page are lost. PocketBase exits
// with status 0 even when a migration fails, so check that it printed
// "Reverted 1795344910_settings.js" (or "Applied ..." when migrating up).

migrate(
	(app) => {
		const SETTINGS_ID = 'pbc_1795344910';
		const SOUNDS = ['present', 'absent', 'bonk', 'correct', 'incorrect'];
		// What PocketBase can tell from a file's bytes for the usual sound files: MP3, WAV, Ogg
		// (Vorbis or Opus), M4A/AAC, FLAC and WebM audio.
		// - An .m4a is an MP4 file. PocketBase calls it audio/x-m4a only when it is marked as iTunes
		//   audio (iPhone Voice Memos, iTunes). Android's recorder and most converters mark theirs
		//   as a plain MP4 (video/mp4) or a phone's 3GP (video/3gpp), so those are listed too. A
		//   video file of that kind is no harm: the slides only play its sound. The Settings page
		//   checks that the browser can play a file before it is saved.
		const AUDIO_TYPES = [
			'audio/mpeg',
			'audio/wav',
			'audio/ogg',
			'audio/opus',
			'audio/x-m4a',
			'audio/mp4',
			'video/mp4',
			'video/3gpp',
			'audio/aac',
			'audio/flac',
			'audio/webm'
		];
		const MAX_SOUND_BYTES = 5 * 1024 * 1024;
		const MAX_SECONDS = 24 * 60 * 60; // as the Settings page allows

		let existing = null;
		try {
			existing = app.findCollectionByNameOrId('settings');
		} catch (_) {
			existing = null;
		}
		if (existing)
			throw new Error(
				`settings migration: a collection named "settings" already exists (${existing.id}). ` +
					'Nothing was changed. Rename or remove it in the dashboard, then migrate again.'
			);

		const fields = [
			{
				autogeneratePattern: '[a-z0-9]{15}',
				hidden: false,
				id: 'text3208210256',
				max: 15,
				min: 15,
				name: 'id',
				pattern: '^[a-z0-9]+$',
				presentable: false,
				primaryKey: true,
				required: true,
				system: true,
				type: 'text'
			},
			{
				autogeneratePattern: '',
				hidden: false,
				id: 'text1795344910',
				max: 20,
				min: 0,
				name: 'key',
				pattern: '^class$',
				presentable: true,
				primaryKey: false,
				required: true,
				system: false,
				type: 'text'
			},
			{
				autogeneratePattern: '',
				hidden: false,
				id: 'text1795344911',
				max: 200,
				min: 0,
				name: 'welcome_video_id',
				pattern: '',
				presentable: false,
				primaryKey: false,
				required: false,
				system: false,
				type: 'text'
			},
			{
				hidden: false,
				id: 'number1795344912',
				max: MAX_SECONDS,
				min: 0,
				name: 'welcome_start',
				onlyInt: true,
				presentable: false,
				required: false,
				system: false,
				type: 'number'
			},
			{
				hidden: false,
				id: 'number1795344913',
				max: MAX_SECONDS,
				min: 0,
				name: 'welcome_end',
				onlyInt: true,
				presentable: false,
				required: false,
				system: false,
				type: 'number'
			},
			{
				hidden: false,
				id: 'select1795344914',
				maxSelect: 1,
				name: 'week_start',
				presentable: false,
				required: false,
				system: false,
				type: 'select',
				values: ['sunday', 'monday']
			}
		];
		SOUNDS.forEach((sound, index) => {
			fields.push(
				{
					hidden: false,
					id: `file17953449${20 + index * 2}`,
					maxSelect: 1,
					maxSize: MAX_SOUND_BYTES,
					mimeTypes: AUDIO_TYPES,
					name: `sound_${sound}`,
					presentable: false,
					protected: false,
					required: false,
					system: false,
					thumbs: [],
					type: 'file'
				},
				{
					hidden: false,
					id: `bool17953449${21 + index * 2}`,
					name: `sound_${sound}_off`,
					presentable: false,
					required: false,
					system: false,
					type: 'bool'
				}
			);
		});
		fields.push(
			{
				hidden: false,
				id: 'autodate2990389176',
				name: 'created',
				onCreate: true,
				onUpdate: false,
				presentable: false,
				system: false,
				type: 'autodate'
			},
			{
				hidden: false,
				id: 'autodate3332085495',
				name: 'updated',
				onCreate: true,
				onUpdate: true,
				presentable: false,
				system: false,
				type: 'autodate'
			}
		);

		const settings = new Collection({
			id: SETTINGS_ID,
			name: 'settings',
			type: 'base',
			system: false,
			// Public, like the other collections (a classroom network without logins). The Settings
			// page makes the record again if it was deleted, so anyone may create it (the key allows
			// only one); deleting it is for superusers.
			listRule: '',
			viewRule: '',
			createRule: '',
			updateRule: '',
			deleteRule: null,
			indexes: ['CREATE UNIQUE INDEX `idx_settings_key` ON `settings` (`key`)'],
			fields
		});
		app.save(settings);

		const record = new Record(settings);
		record.set('key', 'class');
		record.set('welcome_video_id', 'batjBLqr8ck');
		record.set('welcome_start', 201);
		record.set('welcome_end', 223);
		record.set('week_start', 'sunday');
		app.save(record);
		console.log(
			'settings migration: made the class settings with the defaults: the welcome song ' +
				'batjBLqr8ck from 3:21 to 3:43, weeks start on Sunday, the built-in sounds'
		);
	},
	(app) => {
		const SETTINGS_ID = 'pbc_1795344910';
		let settings = null;
		try {
			settings = app.findCollectionByNameOrId(SETTINGS_ID);
		} catch (_) {
			settings = null;
		}
		if (settings) app.delete(settings);
		// Printed before the older migrations' down steps run: if one of them refuses, PocketBase
		// undoes this one too and prints no "Reverted" line (DEPLOY.md C2).
		console.log(
			'settings migration: undoing: the settings made on the Settings page (welcome video, week ' +
				'start, sounds turned off and uploaded sound files) are removed, once the whole rollback ' +
				'succeeds'
		);
	}
);
