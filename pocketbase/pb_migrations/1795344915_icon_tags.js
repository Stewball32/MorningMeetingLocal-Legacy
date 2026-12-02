/// <reference path="../pb_data/types.d.ts" />

// Icon tags: an icon can have several tags ("Animals", "Birds" under Animals, the class's own
// "Winter"), so the Icons page can show one kind of picture at a time among a few thousand icons,
// and the teachers can group icons their own way.
//
// - A new `icon_tags` collection, one tag each:
//   - name: required, at most 40 characters, unique not counting upper and lower case (the index,
//     like the icons' and the videos' names). pocketbase/pb_hooks/icon_tags.pb.js takes the spaces
//     off around a name saved through the API, so "Winter " can't sit beside "Winter".
//   - parent: optional, the top-level tag this one is a sub-tag of ("Birds" under "Animals").
//     Deleting a tag deletes its sub-tags. One level only: icon_tags.pb.js refuses a parent that
//     is the tag itself or a sub-tag, and any parent for a tag that has sub-tags.
//   - key: optional, unique when not empty: the emoji tool's id for a tag it made ("animals",
//     "animals/birds"), so it finds the tag again after a teacher renames it. Empty for the
//     teachers' own tags.
//   - sort: a whole number, the order of the tool's tags; 0 for the teachers' own (they come after
//     the tool's, by name).
//   - Public, like the other collections (the classroom network has no logins).
// - A new field `icons.tags`: the icon's tags, any number of them (none is fine). Deleting a tag
//   takes it off its icons: PocketBase does that itself, and tells every open screen.
//
// Every icon starts without tags. tools/guest-icons makes the tags it needs (found again by key)
// and tags the icons: `import` the icons it adds, and `tag` the ones it added before this update.
//
// Nothing existing is read or rewritten. Up refuses (and changes nothing) if a collection named
// "icon_tags" exists already, or the icons already have a field named "tags", or the icons
// collection is missing.
//
// Rolling back: see DEPLOY.md "Icon tags and the new Icons page", and C2 for the order
// (`pocketbase migrate down` reverts the newest migrations first, so this one goes first). Down
// removes icons.tags and icon_tags: every tag, the teachers' own too, and every icon's tags. (`tag`
// puts the emoji's tags back after migrating up again; the teachers' own tags are only in the
// pb_data copy from before the rollback.) The Icons page then hides its tags. PocketBase exits
// with status 0 even when a migration fails, so check that it printed
// "Applied 1795344915_icon_tags.js" (or "Reverted 1795344915_icon_tags.js" when rolling back).

migrate(
	(app) => {
		const TAGS_ID = 'pbc_1795344915';
		const ICONS_ID = 'pbc_423132189';

		const refuse = (why) => {
			throw new Error(
				`icon tags migration: ${why}. Nothing was changed. ` +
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

		const existing = find('icon_tags') ?? find(TAGS_ID);
		if (existing) refuse(`a collection named "${existing.name}" already exists (${existing.id})`);
		// found by id, so a renamed collection can't be picked up by mistake
		const icons = find(ICONS_ID);
		if (!icons) refuse(`the icons collection (${ICONS_ID}) is missing`);
		if (icons.fields.getByName('tags')) refuse('the icons already have a field named "tags"');

		const tags = new Collection({
			id: TAGS_ID,
			name: 'icon_tags',
			type: 'base',
			system: false,
			// Public, like the other collections (a classroom network without logins).
			listRule: '',
			viewRule: '',
			createRule: '',
			updateRule: '',
			deleteRule: '',
			indexes: [
				'CREATE UNIQUE INDEX `idx_icon_tags_name` ON `icon_tags` (`name` COLLATE NOCASE)',
				"CREATE UNIQUE INDEX `idx_icon_tags_key` ON `icon_tags` (`key`) WHERE `key` != ''"
			],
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
					id: 'text1795344980',
					max: 40,
					min: 0,
					name: 'name',
					pattern: '',
					presentable: true,
					primaryKey: false,
					required: true,
					system: false,
					type: 'text'
				},
				// `parent` goes here, below: a new collection can't point at itself yet
				{
					autogeneratePattern: '',
					hidden: false,
					id: 'text1795344982',
					max: 100,
					min: 0,
					name: 'key',
					pattern: '',
					presentable: false,
					primaryKey: false,
					required: false,
					system: false,
					type: 'text'
				},
				{
					hidden: false,
					id: 'number1795344983',
					max: null,
					min: 0,
					name: 'sort',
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
		app.save(tags);

		tags.fields.addAt(
			2,
			new Field({
				cascadeDelete: true, // deleting a tag deletes its sub-tags
				collectionId: TAGS_ID,
				hidden: false,
				id: 'relation1795344981',
				maxSelect: 1,
				minSelect: 0,
				name: 'parent',
				presentable: false,
				required: false,
				system: false,
				type: 'relation'
			})
		);
		const tagIndexes = JSON.parse(JSON.stringify(tags.indexes));
		tagIndexes.push('CREATE INDEX `idx_icon_tags_parent` ON `icon_tags` (`parent`)');
		unmarshal({ indexes: tagIndexes }, tags);
		app.save(tags);

		// after for_calendar (before created and updated), or last
		const after = (collection, name) => {
			const fields = collection.fields;
			for (let index = 0; index < fields.length; index++)
				if (fields[index].name === name) return index + 1;
			return fields.length;
		};
		icons.fields.addAt(
			after(icons, 'for_calendar'),
			new Field({
				// not deleted with a tag: the tag is taken off the icon
				cascadeDelete: false,
				collectionId: TAGS_ID,
				hidden: false,
				id: 'relation1795344984',
				maxSelect: 999,
				minSelect: 0,
				name: 'tags',
				presentable: false,
				required: false,
				system: false,
				type: 'relation'
			})
		);
		app.save(icons);

		console.log(
			'icon tags migration: added icon_tags and icons.tags (every icon starts without tags)'
		);
	},
	(app) => {
		const TAGS_ID = 'pbc_1795344915';
		const ICONS_ID = 'pbc_423132189';

		const find = (nameOrId) => {
			try {
				return app.findCollectionByNameOrId(nameOrId);
			} catch (_) {
				return null;
			}
		};
		const count = (sql) => {
			const row = new DynamicModel({ n: 0 });
			app.db().newQuery(sql).one(row);
			return row.n;
		};

		const tags = find(TAGS_ID);
		const icons = find(ICONS_ID);
		const field = icons ? icons.fields.getById('relation1795344984') : null;
		const tagCount = tags ? count(`SELECT count(*) AS n FROM ${tags.name}`) : 0;
		const ownCount = tags ? count(`SELECT count(*) AS n FROM ${tags.name} WHERE key = ''`) : 0;
		const taggedCount = field
			? count(
					`SELECT count(*) AS n FROM icons WHERE json_valid(${field.name}) AND json_array_length(${field.name}) > 0`
				)
			: 0;

		// the link first: a collection that another one points at can't be deleted
		if (field) {
			icons.fields.removeById(field.id);
			app.save(icons);
		}
		if (tags) app.delete(tags);

		// Printed before the older migrations' down steps run: if one of them refuses, PocketBase
		// undoes this one too and prints no "Reverted" line (DEPLOY.md C2).
		const several = (n, one, many) => `${n} ${n === 1 ? one : many}`;
		console.log(
			`icon tags migration: undoing: ${several(tagCount, 'tag', 'tags')} ` +
				`(${ownCount} of them the teachers' own) ${tagCount === 1 ? 'is' : 'are'} removed, and ` +
				`${several(taggedCount, 'icon loses its', 'icons lose their')} tags, once the whole ` +
				'rollback succeeds'
		);
	}
);
