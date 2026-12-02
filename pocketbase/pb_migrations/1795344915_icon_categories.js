/// <reference path="../pb_data/types.d.ts" />

// Icon categories: icons.category says which group of pictures an icon belongs to, so the Icons
// page can show one group at a time among a few thousand icons.
//
// - icons.category: optional text, at most 40 characters, with an index (the Icons page and
//   "Choose from Icons" filter by it). The values are the emoji tool's group keys (animals, plants,
//   food, sports, games, art, vehicles, sky, smileys, people, places, events, clothing, objects,
//   symbols, flags; see sveltekit/src/lib/icons/categories.ts for their names); empty means "My
//   own", a picture the teacher uploaded. Any other value shows as itself on the Icons page.
// - Every icon starts empty. tools/guest-icons fills it: `import` for the icons it adds, and
//   `categorize` for the ones it added before this update.
//
// Nothing existing is read or rewritten. Up refuses (and changes nothing) if icons already have a
// field named "category".
//
// Rolling back: see DEPLOY.md "Icon categories", and C2 for the order (`pocketbase migrate down`
// reverts the newest migrations first, so this one goes first). Down removes the field and its
// index, with every icon's category (`categorize` fills the emoji's in again after migrating up).
// The Icons page then hides its categories. PocketBase exits with status 0 even when a migration
// fails, so check that it printed "Applied 1795344915_icon_categories.js" (or "Reverted
// 1795344915_icon_categories.js" when rolling back).

migrate(
	(app) => {
		const ICONS_ID = 'pbc_423132189';
		const INDEX = 'idx_icons_category';

		const icons = app.findCollectionByNameOrId(ICONS_ID);
		if (icons.fields.getByName('category'))
			throw new Error(
				'icon categories migration: the icons already have a field named "category". Nothing ' +
					'was changed. Rename or remove it in the dashboard, then migrate again.'
			);

		icons.fields.add(
			new Field({
				hidden: false,
				id: 'text1795344915',
				name: 'category',
				type: 'text',
				pattern: '',
				autogeneratePattern: '',
				min: 0,
				max: 40,
				presentable: false,
				primaryKey: false,
				required: false,
				system: false
			})
		);
		const indexes = JSON.parse(JSON.stringify(icons.indexes)).filter((sql) => !sql.includes(INDEX));
		indexes.push(`CREATE INDEX \`${INDEX}\` ON \`icons\` (\`category\`)`);
		unmarshal({ indexes }, icons);
		// One save: the field and its index come together, or not at all.
		app.save(icons);
	},
	(app) => {
		const ICONS_ID = 'pbc_423132189';
		const INDEX = 'idx_icons_category';

		const icons = app.findCollectionByNameOrId(ICONS_ID);
		const indexes = JSON.parse(JSON.stringify(icons.indexes)).filter((sql) => !sql.includes(INDEX));
		unmarshal({ indexes }, icons);
		if (icons.fields.getByName('category')) icons.fields.removeByName('category');
		app.save(icons);
		// Printed before the older migrations' down steps run: if one of them refuses, PocketBase
		// undoes this one too and prints no "Reverted" line (DEPLOY.md C2).
		console.log(
			'icon categories migration: undoing: the icons lose their categories, once the whole ' +
				'rollback succeeds'
		);
	}
);
