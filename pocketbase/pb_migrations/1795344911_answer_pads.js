/// <reference path="../pb_data/types.d.ts" />

// Answer pads: the children (and teachers and guests) answer the board's questions on iPads and
// phones (/pad), or on the board itself. The first question is Feelings. Two changes:
//
// - A new `answers` collection: one record per person (or guest check-in) per question per day,
//   holding all of that answerer's picks.
//   - date: the day (YYYY-MM-DD) of the class_dailies record the question was read from. For a
//     guest's answer it is also the date of their check-in.
//   - question: the question's key, e.g. "feelings" (later "calendar.month", "outfit.head").
//   - person: the student or teacher who answered ('' for a guest). Deleting the person deletes
//     their answers.
//   - guest: the guest check-in (guest_dailies) a guest answered as ('' for a student or
//     teacher). Every guest checked in that day can answer, earlier visitors without a People
//     record too. Taking the check-in back (on the guest screen) deletes its answers, and
//     deleting a regular guest deletes their check-ins and so their answers.
//   - Exactly one of person and guest is set; pocketbase/pb_hooks/answers.pb.js refuses anything
//     else, and checks the value (below).
//   - value: the picks, {"choices": ["happy", "tired"]} (the ids in the order picked, 1 to 9 of
//     them), or null: no answer (every pick taken off again). Never an empty list.
//   - round: 0 for now (a later "ask again" counts up, without a migration).
//   - by: how the last save was made: "self" (their own pad), "helper" (an adult's phone or a
//     shared iPad) or "board" (the board's sheet).
//   - One record per person per question per day, and one per guest check-in per question: two
//     unique indexes, each only for its kind of record.
//   - Anyone on the classroom network may list, view, create and update answers (no logins, like
//     the other collections). Nobody may delete one through the API: answers only go with their
//     person or check-in.
// - A new field `class_dailies.pads` (JSON): the question the board has open for the pads, and
//   whether the board shows the answers. Only the presenter writes it.
//
// Nothing else changes, and nothing existing is read or rewritten: the old `feelings` collection
// and people_dailies.feelings stay as they are.
//
// Up refuses (and changes nothing) if a collection named "answers" or a class_dailies field named
// "pads" already exists, or if people or guest_dailies is missing.
//
// Rolling back: see DEPLOY.md "Answer pads", and C2 for the order (`pocketbase migrate down`
// reverts the newest migrations first, so this one goes first). Down removes the answers
// collection with every answer and the `pads` field. It refuses while answers exist (children's
// and guests' feelings would be lost), unless MM_PADS_FORCE_DOWN=1 is set. The code-only rollback
// (DEPLOY.md, "Answer pads", C0) needs no `migrate down`: the old app ignores both.
// PocketBase exits with status 0 even when a migration fails, so check that it printed
// "Applied 1795344911_answer_pads.js" (or "Reverted 1795344911_answer_pads.js" when rolling back).

migrate(
	(app) => {
		const ANSWERS_ID = 'pbc_1795344911';
		const PEOPLE_ID = 'pbc_1795321340';
		const GUEST_DAILIES_ID = 'pbc_4221468678';
		const CLASS_DAILIES_ID = 'pbc_2123897706';

		const refuse = (why) => {
			throw new Error(
				`answer pads migration: ${why}. Nothing was changed. ` +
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

		const existing = find('answers') ?? find(ANSWERS_ID);
		if (existing) refuse(`a collection named "${existing.name}" already exists (${existing.id})`);
		const classDailies = find(CLASS_DAILIES_ID);
		if (!classDailies) refuse(`the class_dailies collection (${CLASS_DAILIES_ID}) is missing`);
		if (classDailies.fields.getByName('pads'))
			refuse('class_dailies already has a field named "pads"');
		// found by id, so a renamed collection can't be picked up by mistake
		for (const [name, id] of [
			['people', PEOPLE_ID],
			['guest_dailies', GUEST_DAILIES_ID]
		]) {
			if (!find(id)) refuse(`the ${name} collection (${id}) is missing`);
		}

		const answers = new Collection({
			id: ANSWERS_ID,
			name: 'answers',
			type: 'base',
			system: false,
			// The classroom network has no logins, like the other collections. Answers are never
			// deleted through the API: only with their person or guest check-in (cascade), which
			// doesn't check this rule.
			listRule: '',
			viewRule: '',
			createRule: '',
			updateRule: '',
			deleteRule: null,
			indexes: [
				// one record per person per question per day
				"CREATE UNIQUE INDEX `idx_answers_date_question_person` ON `answers` (`date`, `question`, `person`) WHERE `guest` = ''",
				// one record per guest check-in per question (a check-in is one day already)
				"CREATE UNIQUE INDEX `idx_answers_question_guest` ON `answers` (`question`, `guest`) WHERE `guest` != ''",
				// today's answers, for the board and every pad (the partial index above can't serve it)
				'CREATE INDEX `idx_answers_date` ON `answers` (`date`)',
				// the cascade when a check-in is taken back, and a regular guest's history
				'CREATE INDEX `idx_answers_guest` ON `answers` (`guest`)',
				// how a student or teacher felt this week
				'CREATE INDEX `idx_answers_person_question_date` ON `answers` (`person`, `question`, `date`)'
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
					id: 'text1795344930',
					max: 10,
					min: 0,
					name: 'date',
					pattern: '^\\d{4}-\\d{2}-\\d{2}$',
					presentable: false,
					primaryKey: false,
					required: true,
					system: false,
					type: 'text'
				},
				{
					autogeneratePattern: '',
					hidden: false,
					id: 'text1795344931',
					max: 60,
					min: 0,
					name: 'question',
					pattern: '^[a-z][a-zA-Z0-9]*(\\.[a-z][a-zA-Z0-9]*)*$',
					presentable: false,
					primaryKey: false,
					required: true,
					system: false,
					type: 'text'
				},
				{
					cascadeDelete: true,
					collectionId: PEOPLE_ID,
					hidden: false,
					id: 'relation1795344932',
					maxSelect: 1,
					minSelect: 0,
					name: 'person',
					presentable: false,
					required: false,
					system: false,
					type: 'relation'
				},
				{
					cascadeDelete: true,
					collectionId: GUEST_DAILIES_ID,
					hidden: false,
					id: 'relation1795344937',
					maxSelect: 1,
					minSelect: 0,
					name: 'guest',
					presentable: false,
					required: false,
					system: false,
					type: 'relation'
				},
				{
					hidden: false,
					id: 'json1795344933',
					maxSize: 4000,
					name: 'value',
					presentable: false,
					required: false,
					system: false,
					type: 'json'
				},
				{
					hidden: false,
					id: 'number1795344934',
					max: null,
					min: 0,
					name: 'round',
					onlyInt: true,
					presentable: false,
					required: false,
					system: false,
					type: 'number'
				},
				{
					hidden: false,
					id: 'select1795344935',
					maxSelect: 1,
					name: 'by',
					presentable: false,
					required: false,
					system: false,
					type: 'select',
					values: ['self', 'helper', 'board']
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
		app.save(answers);

		classDailies.fields.add(
			new Field({
				hidden: false,
				id: 'json1795344936',
				maxSize: 20000,
				name: 'pads',
				presentable: false,
				required: false,
				system: false,
				type: 'json'
			})
		);
		app.save(classDailies);

		console.log('answer pads migration: added answers and class_dailies.pads');
	},
	(app) => {
		const ANSWERS_ID = 'pbc_1795344911';
		const CLASS_DAILIES_ID = 'pbc_2123897706';

		const find = (nameOrId) => {
			try {
				return app.findCollectionByNameOrId(nameOrId);
			} catch (_) {
				return null;
			}
		};
		const answers = find(ANSWERS_ID);

		let count = 0;
		if (answers) {
			const row = new DynamicModel({ n: 0 });
			app.db().newQuery('SELECT count(*) AS n FROM answers').one(row);
			count = row.n;
		}
		if (count > 0 && $os.getenv('MM_PADS_FORCE_DOWN') !== '1')
			throw new Error(
				`answer pads migration: not rolling back: ${count} saved answers (children's and ` +
					"guests' feelings) would be deleted. Restore the pb_data copy from before the update " +
					'(DEPLOY.md C1), or run again with MM_PADS_FORCE_DOWN=1.'
			);

		const classDailies = find(CLASS_DAILIES_ID);
		if (classDailies && classDailies.fields.getById('json1795344936')) {
			classDailies.fields.removeById('json1795344936');
			app.save(classDailies);
		}
		// nothing else points at answers: people and guest_dailies are untouched
		if (answers) app.delete(answers);

		// Printed before the older migrations' down steps run: if one of them refuses, PocketBase
		// undoes this one too and prints no "Reverted" line (DEPLOY.md C2).
		console.log(
			`answer pads migration: undoing: ${count} answers and the open-question field are ` +
				'removed, once the whole rollback succeeds'
		);
	}
);
