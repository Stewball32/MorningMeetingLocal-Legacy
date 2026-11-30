/// <reference path="../pb_data/types.d.ts" />

// The Question of the Day: the teachers' yes-or-no questions, a slide after the Calendar that asks
// one each day, and its follow-up ("Do more people say Yes or No?"). Three changes:
//
// - A new `questions` collection, made on the Questions page (/questions):
//   - text: the question, required, at most 200 characters.
//   - random: "Use for random picks". The app turns it on for a new question (and so does
//     pocketbase/pb_hooks/questions.pb.js for one added without it, e.g. in the dashboard);
//     holiday and seasonal questions switch it off and are only found with Find.
//   - media: what the slide shows with it: "none", "picture" or "video" ('' reads as none).
//   - image: its picture (an image, at most 5 MB), uploaded or copied from an icon.
//   - video: its video, an optional link to the Videos list (deleting the video clears it).
//   - last_asked: the day (YYYY-MM-DD) it was last picked on the slide, '' if never.
//   - Public, like the other collections (the classroom network has no logins).
// - A new field `class_dailies.question` (JSON): the day's Question of the Day: which question,
//   the follow-up's guesses, and so on. Only the presenter writes it.
// - `answers.question` also takes the Question of the Day's keys, "qotd:<question id>" (until now
//   only names like "feelings"). pocketbase/pb_hooks/answers.pb.js checks that the question exists
//   and that the value is null or exactly one of "yes" and "no".
//
// Nothing existing is read or rewritten.
//
// Up refuses (and changes nothing) if a collection named "questions" or a class_dailies field
// named "question" already exists, or if the videos, answers or class_dailies collection is
// missing (migrations 1795344912_videos.js and 1795344911_answer_pads.js come first).
//
// Rolling back: see DEPLOY.md "Question of the Day and the Videos list", and C2 for the order
// (`pocketbase migrate down` reverts the newest migrations first, so this one goes first). Down
// removes the questions (with their pictures), the day's question field, and the Question of the
// Day's answers, and gives answers.question its old rule back. It refuses while questions or their
// answers exist (the teachers' questions and the children's answers would be lost), unless
// MM_QOTD_FORCE_DOWN=1 is set. PocketBase exits with status 0 even when a migration fails, so check
// that it printed "Applied 1795344913_questions.js" (or "Reverted 1795344913_questions.js").

migrate(
	(app) => {
		const QUESTIONS_ID = 'pbc_1795344913';
		const VIDEOS_ID = 'pbc_1795344912';
		const ANSWERS_ID = 'pbc_1795344911';
		const CLASS_DAILIES_ID = 'pbc_2123897706';
		// answers.question: a name like "feelings" or "outfit.head", or a Question of the Day's key
		const NEW_PATTERN = '^([a-z][a-zA-Z0-9]*(\\.[a-z][a-zA-Z0-9]*)*|qotd:[a-z0-9]{15})$';

		const refuse = (why) => {
			throw new Error(
				`questions migration: ${why}. Nothing was changed. ` +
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

		const existing = find('questions') ?? find(QUESTIONS_ID);
		if (existing) refuse(`a collection named "${existing.name}" already exists (${existing.id})`);
		// found by id, so a renamed collection can't be picked up by mistake
		const classDailies = find(CLASS_DAILIES_ID);
		if (!classDailies) refuse(`the class_dailies collection (${CLASS_DAILIES_ID}) is missing`);
		if (classDailies.fields.getByName('question'))
			refuse('class_dailies already has a field named "question"');
		if (!find(VIDEOS_ID))
			refuse(`the videos collection (${VIDEOS_ID}) is missing (migration 1795344912_videos.js)`);
		const answers = find(ANSWERS_ID);
		if (!answers)
			refuse(
				`the answers collection (${ANSWERS_ID}) is missing (migration 1795344911_answer_pads.js)`
			);
		const questionKey = answers.fields.getById('text1795344931');
		if (!questionKey || questionKey.name !== 'question')
			refuse('the answers collection has no "question" field (text1795344931)');

		const questions = new Collection({
			id: QUESTIONS_ID,
			name: 'questions',
			type: 'base',
			system: false,
			// Public, like the other collections (a classroom network without logins).
			listRule: '',
			viewRule: '',
			createRule: '',
			updateRule: '',
			deleteRule: '',
			indexes: [],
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
					id: 'text1795344960',
					max: 200,
					min: 0,
					name: 'text',
					pattern: '',
					presentable: true,
					primaryKey: false,
					required: true,
					system: false,
					type: 'text'
				},
				{
					hidden: false,
					id: 'bool1795344961',
					name: 'random',
					presentable: false,
					required: false,
					system: false,
					type: 'bool'
				},
				{
					hidden: false,
					id: 'select1795344962',
					maxSelect: 1,
					name: 'media',
					presentable: false,
					required: false,
					system: false,
					type: 'select',
					values: ['none', 'picture', 'video']
				},
				{
					hidden: false,
					id: 'file1795344963',
					maxSelect: 1,
					maxSize: 5 * 1024 * 1024,
					mimeTypes: ['image/jpeg', 'image/png', 'image/svg+xml', 'image/gif', 'image/webp'],
					name: 'image',
					presentable: false,
					protected: false,
					required: false,
					system: false,
					thumbs: [],
					type: 'file'
				},
				{
					cascadeDelete: false,
					collectionId: VIDEOS_ID,
					hidden: false,
					id: 'relation1795344964',
					maxSelect: 1,
					minSelect: 0,
					name: 'video',
					presentable: false,
					required: false,
					system: false,
					type: 'relation'
				},
				{
					autogeneratePattern: '',
					hidden: false,
					id: 'text1795344965',
					max: 10,
					min: 0,
					name: 'last_asked',
					pattern: '^(\\d{4}-\\d{2}-\\d{2})?$',
					presentable: false,
					primaryKey: false,
					required: false,
					system: false,
					type: 'text'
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
		app.save(questions);

		classDailies.fields.add(
			new Field({
				hidden: false,
				id: 'json1795344966',
				maxSize: 20000,
				name: 'question',
				presentable: false,
				required: false,
				system: false,
				type: 'json'
			})
		);
		app.save(classDailies);

		// unmarshal keeps the field's other settings (max 60, required) as they are
		unmarshal({ pattern: NEW_PATTERN }, questionKey);
		app.save(answers);

		console.log(
			'questions migration: added questions, class_dailies.question, and the Question of the ' +
				"Day's answer keys"
		);
	},
	(app) => {
		const QUESTIONS_ID = 'pbc_1795344913';
		const ANSWERS_ID = 'pbc_1795344911';
		const CLASS_DAILIES_ID = 'pbc_2123897706';
		// as 1795344911_answer_pads.js made it
		const OLD_PATTERN = '^[a-z][a-zA-Z0-9]*(\\.[a-z][a-zA-Z0-9]*)*$';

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
		const questions = find(QUESTIONS_ID);
		const answers = find(ANSWERS_ID);
		const questionCount = questions ? count('SELECT count(*) AS n FROM questions') : 0;
		const answerCount = answers
			? count("SELECT count(*) AS n FROM answers WHERE question LIKE 'qotd:%'")
			: 0;
		if ((questionCount > 0 || answerCount > 0) && $os.getenv('MM_QOTD_FORCE_DOWN') !== '1')
			throw new Error(
				`questions migration: not rolling back: ${questionCount} questions and ${answerCount} ` +
					"answers to them (the teachers' questions and the children's answers) would be deleted. " +
					'Restore the pb_data copy from before the update (DEPLOY.md C1), or run again with ' +
					'MM_QOTD_FORCE_DOWN=1.'
			);

		// the old rule on answers.question can't hold these keys
		if (answerCount > 0)
			app.db().newQuery("DELETE FROM answers WHERE question LIKE 'qotd:%'").execute();
		const questionKey = answers ? answers.fields.getById('text1795344931') : null;
		if (questionKey) {
			unmarshal({ pattern: OLD_PATTERN }, questionKey);
			app.save(answers);
		}
		const classDailies = find(CLASS_DAILIES_ID);
		if (classDailies && classDailies.fields.getById('json1795344966')) {
			classDailies.fields.removeById('json1795344966');
			app.save(classDailies);
		}
		// nothing else points at questions; their pictures go with them
		if (questions) app.delete(questions);

		// Printed before the older migrations' down steps run: if one of them refuses, PocketBase
		// undoes this one too and prints no "Reverted" line (DEPLOY.md C2).
		console.log(
			`questions migration: undoing: ${questionCount} questions, ${answerCount} answers to them ` +
				"and the day's question field are removed, once the whole rollback succeeds"
		);
	}
);
