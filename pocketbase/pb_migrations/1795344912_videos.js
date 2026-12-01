/// <reference path="../pb_data/types.d.ts" />

// The Videos list: YouTube clips get a collection of their own, `videos`, and people and the
// settings point at one instead of holding a video id and its times themselves. (The Question of
// the Day, migration 1795344913_questions.js, points at them too.)
//
// - videos: one clip each. The same YouTube video with other times is another entry.
//   - name: required, at most 100 characters, unique not counting upper and lower case (the
//     index, like the icons' names). The app also never saves spaces around it.
//   - youtube_id: required: the YouTube video id, as the app saves it. An id moved here from
//     people or the settings is kept as it was, even one that isn't a YouTube id (the Videos page
//     marks it "Not a YouTube video").
//   - start, end: whole seconds; 0 plays from the start of the video, or to its end.
//   - Public, like the other collections (the classroom network has no logins).
// - people.video_id, video_start and video_end become `video`, an optional link to one video.
// - settings.welcome_video_id, welcome_start and welcome_end become `welcome_video`, an optional
//   link to one video (none: the slides play the original song, as before when it was empty).
// - Deleting a video takes it off whatever used it: PocketBase clears these links itself (they
//   aren't required), and tells every open screen.
//
// Up moves the data: each different clip (video id, start and end) of a person or of the settings
// becomes one video, and they point at it.
// - Names: "Welcome song" for the settings' clip, "<the person's name as shown>'s video" for a
//   person's ("Ms. Kay's video", "Bluey's video"). A clip several people share is named after the
//   first of them by name (or "Welcome song" when the settings use it too). A name already taken
//   gets a number: "Sam's video 2".
// - Empty ids make no video. Each video made is printed, and a warning for an id that doesn't look
//   like a YouTube video id.
// Up refuses (and changes nothing) if a collection named "videos" exists already, or people or
// the settings already have the new field, or people or settings is missing.
//
// Rolling back: see DEPLOY.md "Question of the Day and the Videos list", and C2 for the order
// (`pocketbase migrate down` reverts the newest migrations first, so the questions migration goes
// before this one). Down puts the three fields back on people and the settings, fills them from
// the videos they point at, and removes the Videos list: names given to the videos, and videos
// nobody uses, are lost. PocketBase exits with status 0 even when a migration fails, so check that
// it printed "Applied 1795344912_videos.js" (or "Reverted 1795344912_videos.js" when rolling back).

migrate(
	(app) => {
		const VIDEOS_ID = 'pbc_1795344912';
		const PEOPLE_ID = 'pbc_1795321340';
		const SETTINGS_ID = 'pbc_1795344910';
		const MAX_NAME = 100;

		const refuse = (why) => {
			throw new Error(
				`videos migration: ${why}. Nothing was changed. ` +
					'Rename or remove it in the dashboard, then migrate again.'
			);
		};
		const find = (nameOrId) => {
			try {
				return app.findCollectionByNameOrId(nameOrId);
			} catch (_) {
				return null;
			}
		};

		const existing = find('videos') ?? find(VIDEOS_ID);
		if (existing) refuse(`a collection named "${existing.name}" already exists (${existing.id})`);
		// found by id, so a renamed collection can't be picked up by mistake
		const people = find(PEOPLE_ID);
		if (!people) refuse(`the people collection (${PEOPLE_ID}) is missing`);
		const settings = find(SETTINGS_ID);
		if (!settings) refuse(`the settings collection (${SETTINGS_ID}) is missing`);
		if (people.fields.getByName('video')) refuse('people already have a field named "video"');
		if (settings.fields.getByName('welcome_video'))
			refuse('the settings already have a field named "welcome_video"');

		// --- What is there now ---------------------------------------------------------------

		const hasPeopleVideos = !!people.fields.getByName('video_id');
		const hasWelcome = !!settings.fields.getByName('welcome_video_id');
		// The times are read as decimals (-0 makes a DynamicModel field a float, 0 an integer): a time
		// that isn't whole (typed straight into the database) is rounded down by `seconds` below, and
		// doesn't stop the whole update. Through the app and the dashboard they are always whole.
		const personRows = arrayOf(
			new DynamicModel({
				id: '',
				name: '',
				title: '',
				video_id: '',
				video_start: -0,
				video_end: -0
			})
		);
		if (hasPeopleVideos)
			// by name as the app sorts them (the stored text as is), then id: the "first by name"
			app
				.db()
				.newQuery(
					"SELECT id, name, title, video_id, video_start, video_end FROM people WHERE trim(video_id) != '' ORDER BY name, id"
				)
				.all(personRows);
		const settingsRows = arrayOf(
			new DynamicModel({ id: '', video_id: '', video_start: -0, video_end: -0 })
		);
		if (hasWelcome)
			app
				.db()
				.newQuery(
					"SELECT id, welcome_video_id AS video_id, welcome_start AS video_start, welcome_end AS video_end FROM settings WHERE key = 'class' AND trim(welcome_video_id) != '' ORDER BY created, id"
				)
				.all(settingsRows);

		const seconds = (value) => {
			const number = Number(value);
			return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
		};
		const twoDigits = (value) => (value < 10 ? `0${value}` : `${value}`);
		const clock = (total) => {
			const hours = Math.floor(total / 3600);
			const minutes = Math.floor((total % 3600) / 60);
			const rest = `${twoDigits(total % 60)}`;
			return hours > 0 ? `${hours}:${twoDigits(minutes)}:${rest}` : `${minutes}:${rest}`;
		};
		const times = (start, end) =>
			end ? `${clock(start)} to ${clock(end)}` : start ? `from ${clock(start)}` : 'the whole video';

		/** Each different clip, in the order its name is given: the settings', then by first person. */
		const clips = [];
		const clipByKey = {};
		const clipOf = (row) => {
			const id = String(row.video_id).trim();
			const start = seconds(row.video_start);
			const end = seconds(row.video_end);
			const key = JSON.stringify([id, start, end]);
			if (!clipByKey[key]) {
				clipByKey[key] = { id, start, end, people: [], welcome: [], name: '' };
				clips.push(clipByKey[key]);
			}
			return clipByKey[key];
		};
		for (const row of settingsRows) clipOf(row).welcome.push(row.id);
		const shownName = (row) => `${String(row.title || '')} ${String(row.name || '')}`.trim();
		for (const row of personRows) clipOf(row).people.push({ id: row.id, name: shownName(row) });

		// --- Names: "Welcome song", "Bluey's video"; a name taken gets a number --------------

		const key = (name) => String(name).trim().toLowerCase();
		const cut = (text, length) => Array.from(text).slice(0, length).join('').trimEnd();
		const baseName = (clip) => {
			if (clip.welcome.length > 0) return 'Welcome song';
			const owner = clip.people[0].name;
			return owner ? `${cut(owner, MAX_NAME - "'s video".length)}'s video` : 'Video';
		};
		const numbered = (name, number) => {
			const suffix = ` ${number}`;
			return `${cut(name, MAX_NAME - suffix.length)}${suffix}`;
		};
		const taken = {};
		for (const clip of clips) {
			let name = baseName(clip);
			if (taken[key(name)]) {
				let number = 2;
				while (taken[key(numbered(name, number))]) number++;
				name = numbered(name, number);
			}
			taken[key(name)] = true;
			clip.name = name;
		}

		// --- The Videos list -----------------------------------------------------------------

		const videos = new Collection({
			id: VIDEOS_ID,
			name: 'videos',
			type: 'base',
			system: false,
			// Public, like the other collections (a classroom network without logins).
			listRule: '',
			viewRule: '',
			createRule: '',
			updateRule: '',
			deleteRule: '',
			indexes: ['CREATE UNIQUE INDEX `idx_videos_name` ON `videos` (`name` COLLATE NOCASE)'],
			fields: [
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
					id: 'text1795344950',
					max: MAX_NAME,
					min: 0,
					name: 'name',
					pattern: '',
					presentable: true,
					primaryKey: false,
					required: true,
					system: false,
					type: 'text'
				},
				{
					// no limit of its own (PocketBase's 5000 characters), like people's video_id: an odd
					// id moved here is kept whole
					autogeneratePattern: '',
					hidden: false,
					id: 'text1795344951',
					max: 0,
					min: 0,
					name: 'youtube_id',
					pattern: '',
					presentable: false,
					primaryKey: false,
					required: true,
					system: false,
					type: 'text'
				},
				{
					// no upper limit, like people's video_start (the app takes up to 24 hours)
					hidden: false,
					id: 'number1795344952',
					max: null,
					min: 0,
					name: 'start',
					onlyInt: true,
					presentable: false,
					required: false,
					system: false,
					type: 'number'
				},
				{
					hidden: false,
					id: 'number1795344953',
					max: null,
					min: 0,
					name: 'end',
					onlyInt: true,
					presentable: false,
					required: false,
					system: false,
					type: 'number'
				},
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
			]
		});
		app.save(videos);

		const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
		const listNames = (names) =>
			names.length <= 1
				? names.join('')
				: `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
		for (const clip of clips) {
			const record = new Record(videos);
			record.set('name', clip.name);
			record.set('youtube_id', clip.id);
			record.set('start', clip.start);
			record.set('end', clip.end);
			app.save(record);
			clip.record = record.id;
			const users = [
				...(clip.welcome.length > 0 ? ['the welcome song'] : []),
				...clip.people.map((person) => person.name || `(${person.id})`)
			];
			console.log(
				`videos migration: made "${clip.name}" (${clip.id}, ${times(clip.start, clip.end)}) ` +
					`for ${listNames(users)}`
			);
			if (!VIDEO_ID.test(clip.id))
				console.log(
					`videos migration: warning: "${clip.name}" has the video id "${clip.id}", which ` +
						"doesn't look like a YouTube video id: it is kept as it is. Check it on the Videos page."
				);
		}

		// --- People and the settings point at their video ------------------------------------

		const link = (id, collection) =>
			new Field({
				cascadeDelete: false,
				collectionId: VIDEOS_ID,
				hidden: false,
				id,
				maxSelect: 1,
				minSelect: 0,
				name: collection === 'people' ? 'video' : 'welcome_video',
				presentable: false,
				required: false,
				system: false,
				type: 'relation'
			});
		const indexOf = (collection, name, fallback) => {
			const fields = collection.fields;
			for (let index = 0; index < fields.length; index++)
				if (fields[index].name === name) return index;
			return fallback;
		};

		// where the old fields were: after the picture, and after the settings' key
		people.fields.addAt(
			indexOf(people, 'video_id', people.fields.length),
			link('relation1795344954', 'people')
		);
		for (const name of ['video_id', 'video_start', 'video_end']) people.fields.removeByName(name);
		settings.fields.addAt(
			indexOf(settings, 'welcome_video_id', 2),
			link('relation1795344955', 'settings')
		);
		for (const name of ['welcome_video_id', 'welcome_start', 'welcome_end'])
			settings.fields.removeByName(name);
		app.save(people);
		app.save(settings);

		// written as they are (each person and the settings may hold something odd elsewhere, which
		// a full save would check)
		let linked = 0;
		for (const clip of clips) {
			for (const person of clip.people) {
				app
					.db()
					.newQuery('UPDATE people SET video = {:video} WHERE id = {:id}')
					.bind({ video: clip.record, id: person.id })
					.execute();
				linked++;
			}
			for (const id of clip.welcome)
				app
					.db()
					.newQuery('UPDATE settings SET welcome_video = {:video} WHERE id = {:id}')
					.bind({ video: clip.record, id })
					.execute();
		}

		console.log(
			`videos migration: added the Videos list: ${clips.length} video${clips.length === 1 ? '' : 's'} ` +
				`for ${linked} ${linked === 1 ? 'person' : 'people'}` +
				`${settingsRows.length > 0 ? ' and the welcome song' : ''}`
		);
	},
	(app) => {
		const VIDEOS_ID = 'pbc_1795344912';
		const PEOPLE_ID = 'pbc_1795321340';
		const SETTINGS_ID = 'pbc_1795344910';
		const MAX_SECONDS = 24 * 60 * 60; // as the settings migration allows

		const find = (nameOrId) => {
			try {
				return app.findCollectionByNameOrId(nameOrId);
			} catch (_) {
				return null;
			}
		};
		const videos = find(VIDEOS_ID);
		const people = find(PEOPLE_ID);
		const settings = find(SETTINGS_ID);
		const questions = find('pbc_1795344913');
		if (questions)
			throw new Error(
				'videos migration: not rolling back: the questions collection still points at the videos. ' +
					'Roll back 1795344913_questions.js first (DEPLOY.md C2 lists the order).'
			);

		/** Every video by id. */
		const byId = {};
		const videoRows = arrayOf(
			new DynamicModel({ id: '', name: '', youtube_id: '', start: 0, end: 0 })
		);
		if (videos)
			app
				.db()
				.newQuery('SELECT id, name, youtube_id, start, "end" FROM videos ORDER BY name, id')
				.all(videoRows);
		for (const row of videoRows) byId[row.id] = row;
		const used = {};

		const text = (id, name, max) =>
			new Field({
				autogeneratePattern: '',
				hidden: false,
				id,
				max,
				min: 0,
				name,
				pattern: '',
				presentable: false,
				primaryKey: false,
				required: false,
				system: false,
				type: 'text'
			});
		const number = (id, name, max) =>
			new Field({
				hidden: false,
				id,
				max,
				min: 0,
				name,
				onlyInt: true,
				presentable: false,
				required: false,
				system: false,
				type: 'number'
			});
		const indexOf = (collection, name, fallback) => {
			const fields = collection.fields;
			for (let index = 0; index < fields.length; index++)
				if (fields[index].name === name) return index;
			return fallback;
		};
		/** Puts the old fields back where the link is, fills them from it, and removes the link. */
		const restore = (collection, table, linkName, oldFields) => {
			if (!collection) return 0;
			const link = collection.fields.getByName(linkName);
			const rows = arrayOf(new DynamicModel({ id: '', video: '' }));
			if (link)
				app
					.db()
					.newQuery(`SELECT id, ${linkName} AS video FROM ${table} WHERE ${linkName} != ''`)
					.all(rows);
			let at = indexOf(collection, linkName, collection.fields.length);
			for (const field of oldFields) {
				if (!collection.fields.getByName(field.name)) collection.fields.addAt(at, field);
				at++;
			}
			if (link) collection.fields.removeByName(linkName);
			app.save(collection);
			let filled = 0;
			for (const row of rows) {
				const video = byId[row.video];
				if (!video) continue; // pointing at a video that is gone: no video, as before
				used[video.id] = true;
				// written as they are: what a video holds is put back whole
				app
					.db()
					.newQuery(
						`UPDATE ${table} SET ${oldFields[0].name} = {:id}, ${oldFields[1].name} = {:start}, ` +
							`${oldFields[2].name} = {:end} WHERE id = {:row}`
					)
					.bind({ id: video.youtube_id, start: video.start, end: video.end, row: row.id })
					.execute();
				filled++;
			}
			return filled;
		};

		// as 1795321340_created_people.js and 1795344910_settings.js made them
		const peopleFilled = restore(people, 'people', 'video', [
			text('text700514382', 'video_id', 0),
			number('number270228525', 'video_start', null),
			number('number4200986293', 'video_end', null)
		]);
		const welcomeFilled = restore(settings, 'settings', 'welcome_video', [
			text('text1795344911', 'welcome_video_id', 200),
			number('number1795344912', 'welcome_start', MAX_SECONDS),
			number('number1795344913', 'welcome_end', MAX_SECONDS)
		]);
		if (videos) app.delete(videos);

		const unused = videoRows.filter((row) => !used[row.id]).map((row) => `"${row.name}"`);
		// Printed before the older migrations' down steps run: if one of them refuses, PocketBase
		// undoes this one too and prints no "Reverted" line (DEPLOY.md C2).
		console.log(
			`videos migration: undoing: ${peopleFilled} people${welcomeFilled ? ' and the welcome song' : ''} ` +
				'get their video id and times back in the old fields, and the Videos list ' +
				`(${videoRows.length} videos) is removed` +
				(unused.length
					? `, with the ${unused.length} that nothing used: ${unused.join(', ')}`
					: '') +
				', once the whole rollback succeeds'
		);
	}
);
