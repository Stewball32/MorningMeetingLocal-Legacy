// Checks the rules that pick the emoji (rules.mjs) and the manifest.json they made:
//
//   node --test tools/guest-icons/
//
// Node 22 or newer, nothing to install. EMOJI_TEST=<emoji-test.txt> also checks that the rules,
// applied to that file, give exactly the manifest's icons (the CDN check aside).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
	EXCLUDE,
	GROUPS,
	KEPT,
	manifestGroups,
	MOVES,
	RENAMES,
	nameKey,
	parseEmojiTest,
	selectIcons,
	tagTable,
	titleCase
} from './rules.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const manifest = JSON.parse(await readFile(`${HERE}manifest.json`, 'utf8'));

/**
 * The top-level tags of the shared contract (migration 1795344915_icon_tags.js, the tags
 * amendment): the tool's keys and the names, in this order.
 */
const TOP_TAGS = [
	['animals', 'Animals'],
	['plants', 'Plants'],
	['food', 'Food & drink'],
	['sports', 'Sports'],
	['games', 'Games & toys'],
	['art', 'Art'],
	['vehicles', 'Vehicles'],
	['sky', 'Sky & weather'],
	['smileys', 'Faces'],
	['people', 'People & hands'],
	['places', 'Places'],
	['events', 'Holidays & events'],
	['clothing', 'Clothes'],
	['objects', 'Things'],
	['symbols', 'Symbols'],
	['flags', 'Flags']
];
const GROUP_KEYS = TOP_TAGS.map(([key]) => key);
const GUEST_GROUPS = ['animals', 'plants', 'food', 'sports', 'games', 'art'];
const SKIN_TONE = /^1f3f[b-f]$/;

// --- a small emoji-test.txt -----------------------------------------------------------------------

let nextCodepoint = 0xe000; // private use: never a real emoji's
/** One emoji-test.txt line. `codepoints` are hex, space separated; made up when left out. */
const line = (name, codepoints = (nextCodepoint++).toString(16).toUpperCase()) =>
	`${codepoints} ; fully-qualified # x E1.0 ${name}`;

/**
 * A file with one plain emoji in every subgroup the groups need (so selectIcons accepts it), plus
 * `extra` lines: { subgroup: [lines] }.
 */
function emojiTest(extra = {}) {
	const subgroups = new Set([...GROUPS.flatMap((group) => group.subgroups), ...Object.keys(extra)]);
	const lines = ['# group: Test'];
	for (const sub of subgroups) {
		lines.push(`# subgroup: ${sub}`, line(`plain ${sub}`));
		for (const text of extra[sub] ?? []) lines.push(text);
	}
	// these come up in the rules: kept here so a stale-rule warning means a real one
	return lines.join('\n');
}

const pick = (result, name) =>
	[...result.wanted, ...result.excluded].find(
		(entry) => nameKey(entry.name) === nameKey(name) || nameKey(entry.cldr ?? '') === nameKey(name)
	);

// --- parsing --------------------------------------------------------------------------------------

test('parseEmojiTest reads only fully-qualified emoji, with their subgroup and Noto file', () => {
	const all = parseEmojiTest(
		[
			'# group: Smileys & Emotion',
			'# subgroup: face-smiling',
			'1F600                                                  ; fully-qualified     # 😀 E1.0 grinning face',
			'263A FE0F                                              ; fully-qualified     # ☺️ E0.6 smiling face',
			'263A                                                   ; unqualified         # ☺ E0.6 smiling face',
			'# subgroup: keycap',
			'0031 FE0F 20E3                                         ; fully-qualified     # 1️⃣ E0.6 keycap: 1',
			'0031 20E3                                              ; unqualified         # 1⃣ E0.6 keycap: 1'
		].join('\n')
	);
	assert.deepEqual(
		all.map((emoji) => [emoji.cldr, emoji.subgroup, emoji.file, emoji.since]),
		[
			['grinning face', 'face-smiling', '1f600.png', 'E1.0'],
			['smiling face', 'face-smiling', '263a.png', 'E0.6'], // FE0F left out, as Noto's CDN
			['keycap: 1', 'keycap', '0031_20e3.png', 'E0.6']
		]
	);
	assert.equal(all[0].emoji, '😀');
});

// --- skin tones and variants ------------------------------------------------------------------------

test('no skin tones: only the default (yellow) form, and they are counted', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				'hand-fingers-open': [
					line('waving hand', '1F44B'),
					line('waving hand: light skin tone', '1F44B 1F3FB'),
					line('waving hand: dark skin tone', '1F44B 1F3FF')
				],
				family: [
					line('people holding hands', '1F9D1 200D 1F91D 200D 1F9D1'),
					line(
						'people holding hands: light skin tone, medium skin tone',
						'1F9D1 1F3FB 200D 1F91D 200D 1F9D1 1F3FD'
					)
				]
			})
		)
	);
	assert.equal(result.skinTones, 3);
	const names = [...result.wanted, ...result.excluded].map((entry) => entry.name);
	assert.ok(names.includes('Waving Hand'));
	assert.ok(names.includes('People Holding Hands'));
	assert.ok(!names.some((name) => /skin tone/i.test(name)));
});

test('hair variants and "facing right" pictures are left out, with why', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				person: [
					line('man', '1F468'),
					line('man: red hair', '1F468 200D 1F9B0'),
					line('woman: curly hair'),
					line('person: white hair'),
					line('man: bald'),
					line('person: blond hair', '1F471'),
					line('woman: beard')
				],
				'person-activity': [line('person running'), line('person running facing right')]
			})
		)
	);
	assert.equal(pick(result, 'Man').group, 'people');
	assert.ok(result.wanted.some((entry) => entry.name === 'Man'));
	for (const name of [
		'Man: Red Hair',
		'Woman: Curly Hair',
		'Person: White Hair',
		'Man: Bald',
		'Person: Blond Hair',
		'Woman: Beard'
	])
		assert.match(
			result.excluded.find((entry) => entry.name === name)?.reason ?? '',
			/hair variant/,
			name
		);
	assert.ok(result.wanted.some((entry) => entry.name === 'Person Running'));
	assert.match(
		result.excluded.find((entry) => entry.name === 'Person Running Facing Right').reason,
		/facing right/
	);
});

// --- exclusions -----------------------------------------------------------------------------------

test('the spec’s exclusions are out, each with a reason', () => {
	const out = {
		emotion: ['kiss mark'],
		'face-negative': ['face with symbols on mouth', 'smiling face with horns'],
		'face-costume': ['pile of poo'],
		'hand-single-finger': ['middle finger'],
		'body-parts': ['mouth', 'biting lip'],
		family: ['kiss', 'kiss: woman, man', 'couple with heart', 'couple with heart: man, man'],
		'place-religious': ['church', 'mosque', 'synagogue', 'a new place of worship'],
		religion: ['latin cross', 'star of David', 'a new religious symbol'],
		'other-object': ['cigarette', 'coffin', 'headstone', 'funeral urn'],
		medical: ['syringe', 'pill', 'drop of blood'],
		tool: ['dagger', 'crossed swords', 'bomb', 'bow and arrow'],
		game: ['water pistol', 'slot machine'],
		drink: ['wine glass', 'beer mug', 'a newer whiskey bottle'],
		dishware: ['kitchen knife'],
		zodiac: ['Aries']
	};
	const extra = Object.fromEntries(
		Object.entries(out).map(([sub, names]) => [sub, names.map((name) => line(name))])
	);
	const result = selectIcons(parseEmojiTest(emojiTest(extra)));
	for (const names of Object.values(out))
		for (const name of names) {
			const entry = result.excluded.find((e) => nameKey(e.name) === nameKey(titleCase(name)));
			assert.ok(entry, `${name} is left out`);
			assert.ok(entry.reason.length > 3, `${name} has a reason`);
			assert.ok(!result.wanted.some((e) => nameKey(e.name) === nameKey(entry.name)));
		}
});

test('newer weapons, alcohol and tobacco are left out by their name, in any group', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				tool: [line('laser gun'), line('fork and knife')],
				'sky & weather': [line('champagne cloud')],
				household: [line('vape pen')]
			})
		)
	);
	assert.equal(pick(result, 'Laser Gun').reason, 'a weapon');
	assert.equal(pick(result, 'Champagne Cloud').reason, 'alcohol');
	assert.equal(pick(result, 'Vape Pen').reason, 'tobacco');
	// the cutlery stays: "knife" alone isn't a weapon (the kitchen knife is left out by name)
	assert.ok(result.wanted.some((entry) => entry.name === 'Fork And Knife'));
});

test('a subgroup left out keeps only its exceptions; holiday decorations and judgement calls stay', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				religion: [line('menorah'), line('peace symbol'), line('om')],
				'light & video': [line('diya lamp'), line('candle')],
				event: [line('Christmas tree'), line('jack-o-lantern'), line('red envelope')],
				'face-negative': [line('skull')],
				'face-costume': [line('ghost')],
				'person-fantasy': [line('zombie'), line('vampire')],
				money: [line('money bag')],
				keycap: [line('keycap: 7'), line('keycap: #')]
			})
		)
	);
	const wanted = (name) => result.wanted.find((entry) => nameKey(entry.name) === nameKey(name));
	// Hanukkah and Diwali: moved to Holidays & events
	assert.equal(wanted('Menorah')?.group, 'events');
	assert.equal(wanted('Diya Lamp')?.group, 'events');
	assert.equal(wanted('Candle')?.group, 'objects');
	assert.equal(wanted('Peace Symbol')?.group, 'symbols');
	assert.match(pick(result, 'Om').reason, /religious/);
	for (const name of ['Christmas Tree', 'Jack-o-lantern', 'Red Envelope'])
		assert.equal(wanted(name)?.group, 'events', name);
	for (const name of ['Skull', 'Ghost', 'Zombie', 'Vampire', 'Money Bag']) {
		assert.ok(wanted(name), name);
		assert.ok(
			result.kept.find((entry) => entry.name === name)?.reason,
			`${name} is a judgement call with a reason`
		);
	}
	assert.equal(wanted('Number 7')?.group, 'symbols');
	assert.match(pick(result, 'Keycap: #').reason, /keypad/);
});

test('one rule for devils: the horned faces and the ogre are out alike; the angel and the goblin stay', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				'face-negative': [line('smiling face with horns'), line('angry face with horns')],
				'face-costume': [line('ogre'), line('goblin'), line('ghost')],
				'person-fantasy': [line('baby angel'), line('vampire')]
			})
		)
	);
	const devils = ['Smiling Face With Horns', 'Angry Face With Horns', 'Ogre'].map((name) =>
		result.excluded.find((entry) => entry.name === name)
	);
	for (const entry of devils) assert.ok(entry, 'a devil is left out');
	// the same reason for all three, and not religion: the baby angel stays
	assert.equal(new Set(devils.map((entry) => entry.reason)).size, 1);
	assert.match(devils[0].reason, /devil/);
	assert.doesNotMatch(devils[0].reason, /religio/);
	const kept = (name) => result.kept.find((entry) => entry.name === name)?.reason ?? '';
	assert.match(kept('Baby Angel'), /decoration/);
	assert.match(kept('Goblin'), /no horns/);
	for (const name of ['Baby Angel', 'Goblin', 'Ghost', 'Vampire'])
		assert.ok(
			result.wanted.some((entry) => entry.name === name),
			name
		);
});

test('smaller copies of a shape are out, each large one stays', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				geometric: [
					line('black large square'),
					line('black medium square'),
					line('white small square'),
					line('large orange diamond'),
					line('small orange diamond'),
					line('large blue diamond'),
					line('small blue diamond')
				]
			})
		)
	);
	for (const name of [
		'Black Medium Square',
		'White Small Square',
		'Small Orange Diamond',
		'Small Blue Diamond'
	])
		assert.match(pick(result, name)?.reason ?? '', /smaller copy/, name);
	for (const name of ['Black Large Square', 'Large Orange Diamond', 'Large Blue Diamond'])
		assert.ok(
			result.wanted.some((entry) => entry.name === name),
			name
		);
});

// --- groups ---------------------------------------------------------------------------------------

test('the groups are the top-level tags of the shared contract, in its order, with its names', () => {
	assert.deepEqual(
		GROUPS.map((group) => [group.key, group.label]),
		TOP_TAGS
	);
	assert.deepEqual(
		GROUPS.filter((group) => group.default).map((group) => group.key),
		GUEST_GROUPS
	);
	assert.deepEqual(
		GROUPS.filter((group) => group.forGuests).map((group) => group.key),
		GUEST_GROUPS
	);
	assert.deepEqual(
		GROUPS.filter((group) => group.optIn).map((group) => group.key),
		['flags']
	);
	const subgroups = GROUPS.flatMap((group) => group.subgroups);
	assert.equal(new Set(subgroups).size, subgroups.length, 'each subgroup is in one group');
});

test('each emoji goes to its subgroup’s group: time to things, events, clothing, places', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				time: [line('alarm clock'), line('hourglass done')],
				event: [line('wrapped gift')],
				clothing: [line('t-shirt')],
				'place-building': [line('school')],
				hotel: [line('luggage')],
				'country-flag': [line('flag: Mexico', '1F1F2 1F1FD')],
				'face-smiling': [line('grinning face')],
				'hand-fingers-open': [line('waving hand')]
			})
		)
	);
	const groupOf = (name) => pick(result, name)?.group;
	assert.equal(groupOf('Alarm Clock'), 'objects');
	assert.equal(groupOf('Hourglass Done'), 'objects');
	assert.equal(groupOf('Wrapped Gift'), 'events');
	assert.equal(groupOf('T-shirt'), 'clothing');
	assert.equal(groupOf('School'), 'places');
	assert.equal(groupOf('Luggage'), 'places');
	assert.equal(groupOf('Flag: Mexico'), 'flags');
	assert.equal(groupOf('Grinning Face'), 'smileys');
	assert.equal(groupOf('Waving Hand'), 'people');
	// the manifest lists the icons group by group, in GROUPS' order
	const order = result.wanted.map((entry) => GROUP_KEYS.indexOf(entry.group));
	assert.deepEqual(
		order,
		[...order].sort((a, b) => a - b)
	);
});

test('a subgroup in no group, or a group’s subgroup missing from the file, stops the build', () => {
	assert.throws(
		() => selectIcons(parseEmojiTest(emojiTest({ 'brand-new-subgroup': [line('thing')] }))),
		/"brand-new-subgroup" is in no group/
	);
	const withoutSport = emojiTest().replace(/# subgroup: sport\n[^\n]*\n/, '');
	assert.throws(() => selectIcons(parseEmojiTest(withoutSport)), /"sport" not found/);
});

// --- tags -----------------------------------------------------------------------------------------

test('the tags table: each group, then its sub-tags; every Unicode subgroup has exactly one tag', () => {
	const table = tagTable();
	const top = table.filter((tag) => !tag.parent);
	assert.deepEqual(
		top.map((tag) => [tag.key, tag.name]),
		TOP_TAGS
	);
	// in order: a group's tag, then its sub-tags; sort grows along the table
	let group;
	for (const [index, tag] of table.entries()) {
		if (!tag.parent) group = tag;
		else {
			assert.equal(tag.parent, group.key, tag.key);
			assert.ok(tag.key.startsWith(`${group.key}/`), tag.key);
		}
		if (index) assert.ok(tag.sort > table[index - 1].sort, tag.key);
		assert.ok(Number.isInteger(tag.sort) && tag.sort > 0, tag.key); // 0 is for the teachers' own
	}
	// one level: a parent is always a top-level tag
	for (const tag of table)
		if (tag.parent) assert.equal(table.find((t) => t.key === tag.parent).parent, '', tag.key);
	// icon_tags: names unique ignoring case, at most 40, no spaces around; keys unique
	assert.equal(new Set(table.map((tag) => nameKey(tag.name))).size, table.length);
	assert.equal(new Set(table.map((tag) => tag.key)).size, table.length);
	for (const tag of table) {
		assert.ok(
			tag.name.length > 0 && tag.name.length <= 40 && tag.name === tag.name.trim(),
			tag.name
		);
		assert.ok(tag.key.length <= 100, tag.key);
	}
	// every subgroup of every group: in exactly one tag of that group
	for (const g of GROUPS)
		for (const subgroup of g.subgroups) {
			const tags = table.filter((tag) => tag.subgroups.includes(subgroup));
			assert.equal(tags.length, 1, subgroup);
			assert.ok(tags[0].key === g.key || tags[0].parent === g.key, subgroup);
		}
	// the amendment's examples are sub-tags
	const under = (parent) => table.filter((tag) => tag.parent === parent).map((tag) => tag.name);
	assert.deepEqual(under('animals'), [
		'Mammals',
		'Birds',
		'Reptiles & frogs',
		'Sea animals',
		'Bugs'
	]);
	assert.deepEqual(under('food'), ['Fruit', 'Vegetables', 'Meals', 'Sweets', 'Drinks', 'Dishes']);
	assert.deepEqual(under('vehicles'), ['Cars & trains', 'Planes & rockets', 'Boats']);
	for (const name of [
		'Music & sounds',
		'Phones & computers',
		'Books & paper',
		'Money',
		'Writing',
		'Tools',
		'Science',
		'Medicine',
		'Household',
		'Time'
	])
		assert.ok(under('objects').includes(name), name);
	for (const name of ['Happy', 'Silly', 'Sad & worried', 'Sleepy & sick', 'Costumes', 'Hearts'])
		assert.ok(under('smileys').includes(name), name);
	// a feelings chart's "surprised", right after "Sad & worried"
	assert.equal(under('smileys')[under('smileys').indexOf('Sad & worried') + 1], 'Surprised');
	// the teachers' likely own tags stay free
	for (const name of ['Winter', 'Our class', 'Halloween'])
		assert.ok(!table.some((tag) => nameKey(tag.name) === nameKey(name)), name);
});

test('a wrong tags table stops the build', () => {
	const groups = (subTags, more = {}) => [
		{
			key: 'animals',
			label: 'Animals',
			subgroups: ['animal-mammal', 'animal-bird'],
			subTags,
			...more
		}
	];
	assert.throws(
		() => tagTable(groups([['birds', 'Birds', ['animal-bird', 'sky & weather']]])),
		/subgroup "sky & weather" isn't in animals/
	);
	assert.throws(
		() =>
			tagTable(
				groups([
					['birds', 'Birds', ['animal-bird']],
					['flyers', 'Flyers', ['animal-bird']]
				])
			),
		/"animal-bird" is in two sub-tags/
	);
	assert.throws(
		() => tagTable(groups([['animals2', 'ANIMALS', ['animal-bird']]])),
		/two tags named "ANIMALS"/
	);
	assert.throws(
		() =>
			tagTable(
				groups([['birds', 'Birds that fly about and sing in the morning', ['animal-bird']]])
			),
		/1 to 40 characters/
	);
	assert.throws(
		() => tagTable(groups([['Birds', 'Birds', ['animal-bird']]])),
		/tag key "animals\/Birds"/
	);
});

test('each emoji gets one tag, the most specific: its sub-tag, else its group’s, or MOVES’', () => {
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				'animal-bird': [line('penguin')],
				'animal-amphibian': [line('frog')],
				'food-asian': [line('spaghetti')],
				game: [line('kite')],
				hotel: [line('luggage')],
				'other-object': [line('moai')],
				flag: [line('pirate flag')],
				'country-flag': [line('flag: Mexico', '1F1F2 1F1FD')],
				religion: [line('menorah'), line('atom symbol')],
				'face-negative': [line('angry face'), line('skull')],
				'face-hand': [line('smiling face with open hands'), line('thinking face')],
				'face-concerned': [
					line('worried face'),
					line('astonished face'),
					line('face screaming in fear'),
					line('yawning face')
				],
				'person-role': [
					line('teacher'),
					line('pregnant woman'),
					line('woman feeding baby'),
					line('man in tuxedo'),
					line('woman with headscarf'),
					line('princess')
				],
				'person-symbol': [line('people hugging'), line('footprints')]
			})
		)
	);
	const tagOf = (name) => result.wanted.find((entry) => nameKey(entry.name) === nameKey(name))?.tag;
	assert.equal(tagOf('Penguin'), 'animals/birds');
	assert.equal(tagOf('Frog'), 'animals/reptiles');
	assert.equal(tagOf('Spaghetti'), 'food/meals'); // Unicode's food-asian, folded into Meals
	assert.equal(tagOf('Kite'), 'games'); // no sub-tags
	assert.equal(tagOf('Luggage'), 'places'); // its subgroup has no sub-tag
	assert.equal(tagOf('Moai'), 'objects');
	assert.equal(tagOf('Pirate Flag'), 'flags');
	assert.equal(tagOf('Flag: Mexico'), 'flags/countries');
	assert.equal(tagOf('Menorah'), 'events'); // MOVES: a holiday decoration
	assert.equal(tagOf('Atom Symbol'), 'symbols/marks');
	assert.equal(tagOf('Angry Face'), 'smileys/angry');
	assert.equal(tagOf('Skull'), 'smileys/costumes'); // MOVES: Halloween, not Angry
	assert.equal(tagOf('Hugging Face'), 'smileys/happy'); // MOVES
	assert.equal(tagOf('Thinking Face'), 'smileys/unsure');
	// Unicode's face-concerned: sad and worried, but a feelings chart's surprised and sleepy too
	assert.equal(tagOf('Worried Face'), 'smileys/sad');
	assert.equal(tagOf('Astonished Face'), 'smileys/surprised'); // MOVES
	assert.equal(tagOf('Face Screaming In Fear'), 'smileys/surprised'); // MOVES
	assert.equal(tagOf('Yawning Face'), 'smileys/unwell'); // MOVES: Sleepy & sick
	// Unicode's person-role: the jobs stay; a new baby, a wedding, head coverings, royalty go
	assert.equal(tagOf('Teacher'), 'people/roles');
	assert.equal(tagOf('Pregnant Woman'), 'people/families'); // MOVES
	assert.equal(tagOf('Woman Feeding Baby'), 'people/families'); // MOVES
	assert.equal(tagOf('Man In Tuxedo'), 'people/families'); // MOVES
	assert.equal(tagOf('Woman With Headscarf'), 'people/person'); // MOVES: Kids & grown-ups
	assert.equal(tagOf('Princess'), 'people/fantasy'); // MOVES: Fairy tales & heroes
	// Unicode's person-symbol is folded into Families, but the footprints are the body's
	assert.equal(tagOf('People Hugging'), 'people/families');
	assert.equal(tagOf('Footprints'), 'people/body'); // MOVES
	// the group is the tag's own top-level tag
	for (const entry of [...result.wanted, ...result.excluded])
		assert.equal(entry.tag.split('/')[0], entry.group, entry.name);
});

test('MOVES to a tag that isn’t in the table stops the build', () => {
	MOVES.penguin = 'animals/flightless';
	try {
		assert.throws(
			() => selectIcons(parseEmojiTest(emojiTest({ 'animal-bird': [line('penguin')] }))),
			/MOVES: no tag "animals\/flightless" for "penguin"/
		);
	} finally {
		delete MOVES.penguin;
	}
});

test('a sub-tag without subgroups that nothing in MOVES fills stops the build', () => {
	const surprised = Object.entries(MOVES).filter(([, key]) => key === 'smileys/surprised');
	assert.ok(surprised.length > 0);
	for (const [name] of surprised) delete MOVES[name];
	try {
		assert.throws(
			() => selectIcons(parseEmojiTest(emojiTest())),
			/tag "smileys\/surprised" has no subgroups and nothing in MOVES/
		);
	} finally {
		Object.assign(MOVES, Object.fromEntries(surprised));
	}
});

// --- names ----------------------------------------------------------------------------------------

test('names: Title Case, a plain apostrophe, the renames', () => {
	assert.equal(titleCase('red apple'), 'Red Apple');
	assert.equal(titleCase('T-Rex'), 'T-Rex');
	assert.equal(titleCase('woman’s hat'), "Woman's Hat");
	assert.equal(titleCase('1st place medal'), '1st Place Medal');
	assert.equal(titleCase('A button (blood type)'), 'A Button (Blood Type)');
	const result = selectIcons(
		parseEmojiTest(
			emojiTest({
				'animal-bug': [line('lady beetle')],
				keycap: [line('keycap: 10'), line('keycap: 0')],
				science: [line('dna')],
				'face-tongue': [line('face savoring food')],
				clothing: [line('thong sandal')],
				'transport-ground': [
					line('automobile'),
					line('oncoming automobile'),
					line('sport utility vehicle'),
					line('articulated lorry'),
					line('racing car')
				]
			})
		)
	);
	const ladybug = result.wanted.find((entry) => entry.name === 'Ladybug');
	assert.equal(ladybug.cldr, 'Lady Beetle'); // import also skips it when the old name is there
	assert.ok(result.renames.some((r) => r.from === 'Lady Beetle' && r.to === 'Ladybug'));
	// "thong" is also underwear in US English, and a teacher searches for "flip"
	const flipFlop = result.wanted.find((entry) => entry.name === 'Flip-flop');
	assert.equal(flipFlop?.cldr, 'Thong Sandal');
	assert.equal(flipFlop.group, 'clothing');
	// a kindergarten's words for the vehicles; the Unicode name is kept to skip and tag by
	const renamed = (cldr) => result.wanted.find((entry) => entry.cldr === cldr);
	assert.equal(renamed('Automobile')?.name, 'Car');
	assert.equal(renamed('Oncoming Automobile')?.name, 'Oncoming Car');
	assert.equal(renamed('Sport Utility Vehicle')?.name, 'SUV');
	assert.equal(renamed('Articulated Lorry')?.name, 'Big Truck');
	assert.equal(renamed('Articulated Lorry').tag, 'vehicles/ground');
	assert.ok(result.wanted.some((entry) => entry.name === 'Racing Car' && !entry.cldr));
	assert.ok(result.wanted.some((entry) => entry.name === 'Number 10'));
	assert.ok(result.wanted.some((entry) => entry.name === 'Number 0'));
	assert.ok(result.wanted.some((entry) => entry.name === 'Yummy Face'));
	// only the case changes: the same name, nothing to record
	const dna = result.wanted.find((entry) => entry.name === 'DNA');
	assert.equal(dna.cldr, undefined);
	assert.ok(!result.renames.some((r) => r.to === 'DNA'));
});

test('names are compared ignoring case, spaces around them, NFC and curly apostrophes', () => {
	assert.equal(nameKey('  Red Apple '), 'red apple');
	assert.equal(nameKey('Woman’s Hat'), nameKey("woman's hat"));
	assert.equal(nameKey('Piñata'), nameKey('Piñata'));
});

test('two icons with one name (ignoring case) stop the build, in any groups', () => {
	assert.throws(
		() =>
			selectIcons(
				parseEmojiTest(emojiTest({ 'animal-mammal': [line('fox')], 'face-costume': [line('Fox')] }))
			),
		/two icons would be named "Fox"/
	);
});

test('a rename onto another emoji’s name stops the build', () => {
	// "lady beetle" becomes "Ladybug": an emoji already named ladybug makes that ambiguous
	assert.throws(
		() =>
			selectIcons(
				parseEmojiTest(emojiTest({ 'animal-bug': [line('lady beetle'), line('ladybug')] }))
			),
		/RENAMES: "Ladybug" is already another emoji's name/
	);
});

// --- the manifest ---------------------------------------------------------------------------------

test('manifest: the groups are the rules’ groups, and the tags table is the rules’', () => {
	assert.deepEqual(manifest.groups, manifestGroups());
	assert.ok(manifest.groups.every((group) => !('subTags' in group)));
	assert.deepEqual(manifest.tags, tagTable());
});

test('manifest: every icon has its tag from the table, the most specific one', () => {
	const tags = new Map(manifest.tags.map((tag) => [tag.key, tag]));
	const bySubgroup = new Map(
		manifest.tags.flatMap((tag) => tag.subgroups.map((subgroup) => [subgroup, tag.key]))
	);
	const moved = new Map(
		Object.entries(MOVES).map(([name, key]) => [nameKey(titleCase(name)), key])
	);
	for (const icon of [...manifest.icons, ...manifest.excluded, ...manifest.kept]) {
		const tag = tags.get(icon.tag);
		assert.ok(tag, `${icon.name}: ${icon.tag}`);
		assert.equal(tag.parent || tag.key, icon.group, icon.name);
		assert.equal(
			icon.tag,
			moved.get(nameKey(icon.cldr ?? icon.name)) ?? bySubgroup.get(icon.subgroup),
			icon.name
		);
	}
	// every tag has pictures, except the groups split into sub-tags entirely
	for (const tag of manifest.tags) {
		const count = manifest.icons.filter((icon) => icon.tag === tag.key).length;
		const split =
			manifest.tags.some((t) => t.parent === tag.key) &&
			tag.subgroups.every((subgroup) => !manifest.icons.some((icon) => icon.subgroup === subgroup));
		assert.ok(count > 0 || split, `${tag.key} has icons`);
	}
	assert.equal(manifest.icons.find((icon) => icon.name === 'Ladybug').tag, 'animals/bugs');
	assert.equal(manifest.icons.find((icon) => icon.name === 'Teacher').tag, 'people/roles');
	assert.equal(manifest.icons.find((icon) => icon.name === 'Alarm Clock').tag, 'objects/time');
	const tagsOf = (names) => names.map((name) => manifest.icons.find((i) => i.name === name)?.tag);
	// a feelings chart: surprised and sleepy faces where a teacher looks for them
	assert.deepEqual(
		tagsOf([
			'Face With Open Mouth',
			'Hushed Face',
			'Astonished Face',
			'Flushed Face',
			'Face Screaming In Fear'
		]),
		Array(5).fill('smileys/surprised')
	);
	assert.equal(tagsOf(['Yawning Face'])[0], 'smileys/unwell');
	assert.equal(tagsOf(['Crying Face'])[0], 'smileys/sad');
	// Jobs & roles has only jobs: a new baby or a wedding is under Families, head coverings under
	// Kids & grown-ups, royalty under Fairy tales & heroes, and the footprints under Body
	const roles = manifest.icons.filter((icon) => icon.tag === 'people/roles').map((i) => i.name);
	for (const name of roles)
		assert.ok(
			!/pregnant|feeding|breast|veil|tuxedo|turban|skullcap|headscarf|crown|prince/i.test(name),
			name
		);
	assert.ok(roles.includes('Firefighter') && roles.includes('Woman Teacher'));
	const families = ['Pregnant Person', 'Breast-feeding', 'Person Feeding Baby', 'Woman With Veil'];
	assert.deepEqual(tagsOf(families), Array(4).fill('people/families'));
	assert.deepEqual(tagsOf(['Person In Tuxedo', 'Man In Tuxedo']), Array(2).fill('people/families'));
	assert.deepEqual(
		tagsOf(['Person Wearing Turban', 'Person With Skullcap', 'Woman With Headscarf']),
		Array(3).fill('people/person')
	);
	assert.deepEqual(
		tagsOf(['Person With Crown', 'Prince', 'Princess']),
		Array(3).fill('people/fantasy')
	);
	assert.deepEqual(tagsOf(['Footprints', 'Fingerprint']), Array(2).fill('people/body'));
	assert.deepEqual(tagsOf(['Busts In Silhouette', 'Family']), Array(2).fill('people/families'));
});

test('manifest: no skin tones, no hair variants, unique names', () => {
	const seen = new Map();
	for (const icon of manifest.icons) {
		assert.ok(
			!icon.file
				.replace(/\.png$/, '')
				.split('_')
				.some((cp) => SKIN_TONE.test(cp)),
			icon.name
		);
		assert.ok(
			!/skin tone|: (red|curly|white|blond) hair|: bald|: beard/i.test(icon.name),
			icon.name
		);
		for (const name of [icon.name, icon.cldr].filter(Boolean)) {
			const other = seen.get(nameKey(name));
			assert.ok(
				!other || other === icon,
				`"${name}" is taken by ${other?.emoji} and ${icon.emoji}`
			);
			seen.set(nameKey(name), icon);
		}
	}
});

test('manifest: each icon is in its subgroup’s group (or moved), and every group has some', () => {
	const groupOf = new Map(
		GROUPS.flatMap((group) => group.subgroups.map((sub) => [sub, group.key]))
	);
	// MOVES: a tag; its group is the tag's top-level one
	const moved = new Map(
		Object.entries(MOVES).map(([name, key]) => [nameKey(titleCase(name)), key.split('/')[0]])
	);
	for (const icon of [...manifest.icons, ...manifest.excluded])
		assert.equal(
			icon.group,
			moved.get(nameKey(icon.cldr ?? icon.name)) ?? groupOf.get(icon.subgroup),
			`${icon.name} (${icon.subgroup})`
		);
	assert.equal(manifest.icons.find((icon) => icon.name === 'Menorah').group, 'events');
	for (const group of GROUPS)
		assert.ok(
			manifest.icons.filter((icon) => icon.group === group.key).length > 5,
			`${group.key} has icons`
		);
});

test('manifest: what the spec leaves out is out; holiday decorations and the guest groups stay', () => {
	const names = new Set(
		manifest.icons.flatMap((icon) => [icon.name, icon.cldr].filter(Boolean).map(nameKey))
	);
	for (const name of [
		'Middle Finger',
		'Pile Of Poo',
		'Kiss Mark',
		'Biting Lip',
		'Mouth',
		'Kiss',
		'Couple With Heart',
		'Face With Symbols On Mouth',
		'Cigarette',
		'Syringe',
		'Pill',
		'Drop Of Blood',
		'Dagger',
		'Crossed Swords',
		'Bomb',
		'Bow And Arrow',
		'Water Pistol',
		'Kitchen Knife',
		'Slot Machine',
		'Coffin',
		'Headstone',
		'Funeral Urn',
		'Wine Glass',
		'Beer Mug',
		'Church',
		'Mosque',
		'Synagogue',
		'Latin Cross',
		'Star Of David',
		'Star And Crescent',
		'Om',
		'Place Of Worship',
		'Love Hotel',
		'No One Under Eighteen',
		'Smiling Face With Horns',
		'Angry Face With Horns',
		'Ogre',
		'Small Orange Diamond',
		'Small Blue Diamond'
	])
		assert.ok(!names.has(nameKey(name)), `${name} is left out`);
	for (const entry of manifest.excluded) assert.ok(entry.reason?.length > 3, entry.name);
	for (const name of [
		'Christmas Tree',
		'Menorah',
		'Diya Lamp',
		'Jack-o-lantern',
		'Red Envelope',
		'Dice',
		'Skull',
		'Ghost',
		'Grinning Face',
		'Teacher',
		'School',
		'Alarm Clock',
		'Baby Angel',
		'Goblin',
		'Flip-flop',
		'Large Orange Diamond',
		'Large Blue Diamond'
	])
		assert.ok(names.has(nameKey(name)), `${name} is in`);
	const flipFlop = manifest.icons.find((icon) => icon.name === 'Flip-flop');
	assert.equal(flipFlop.cldr, 'Thong Sandal'); // skipped too when "Thong Sandal" is there
	assert.equal(flipFlop.file, '1fa74.png');
	// the vehicles a kindergarten says, skipped and tagged by their Unicode names too ("Automobile"
	// is how the vehicles group came in before)
	for (const [name, cldr, file] of [
		['Car', 'Automobile', '1f697.png'],
		['Oncoming Car', 'Oncoming Automobile', '1f698.png'],
		['SUV', 'Sport Utility Vehicle', '1f699.png'],
		['Big Truck', 'Articulated Lorry', '1f69b.png']
	]) {
		const icon = manifest.icons.find((i) => i.name === name);
		assert.deepEqual([icon?.cldr, icon?.file, icon?.tag], [cldr, file, 'vehicles/ground'], name);
	}
	const count = (key) => manifest.icons.filter((icon) => icon.group === key).length;
	// the guest groups as the owner imported them (342 with the six), unchanged
	assert.deepEqual(GUEST_GROUPS.map(count), [132, 29, 122, 33, 18, 7]);
	assert.equal(count('vehicles'), 73);
	assert.equal(count('sky'), 48);
	for (const entry of manifest.kept) {
		assert.ok(entry.reason?.length > 3, entry.name);
		assert.ok(names.has(nameKey(entry.name)), `kept ${entry.name} is in`);
	}
	for (const name of Object.keys(KEPT))
		assert.ok(
			manifest.kept.some((entry) => nameKey(entry.name) === nameKey(titleCase(name))),
			name
		);
	for (const name of Object.keys(EXCLUDE))
		assert.ok(
			manifest.excluded.some((entry) => nameKey(entry.name) === nameKey(titleCase(name))),
			`EXCLUDE "${name}" left one out`
		);
	for (const from of Object.keys(RENAMES))
		assert.ok(
			manifest.icons.some((icon) => nameKey(icon.cldr ?? icon.name) === nameKey(titleCase(from))),
			`RENAMES "${from}" renamed one`
		);
});

test(
	'manifest: the rules, applied to EMOJI_TEST, make exactly its icons',
	{ skip: !process.env.EMOJI_TEST },
	async () => {
		const warnings = [];
		const result = selectIcons(
			parseEmojiTest(await readFile(process.env.EMOJI_TEST, 'utf8')),
			warnings
		);
		const missing = new Set(manifest.missing.map((entry) => entry.file));
		assert.deepEqual(
			result.wanted.filter((entry) => !missing.has(entry.file)),
			manifest.icons
		);
		assert.deepEqual(result.excluded, manifest.excluded);
		assert.deepEqual(result.kept, manifest.kept);
		assert.deepEqual(result.renames, manifest.renames);
		assert.deepEqual(warnings, []);
	}
);

// --- the command line -----------------------------------------------------------------------------

/** Runs guest-icons.mjs; resolves to { code, out } (stdout and stderr together). */
const run = (...args) =>
	new Promise((resolve) => {
		execFile(process.execPath, [`${HERE}guest-icons.mjs`, ...args], (error, stdout, stderr) =>
			resolve({ code: error?.code ?? 0, out: stdout + stderr })
		);
	});

test('guest-icons.mjs refuses unknown options and ones that don’t go with the command', async () => {
	for (const args of [
		['import', 'http://127.0.0.1:9', '--bogus'],
		['import', 'http://127.0.0.1:9', '--all', '--groups', 'food'],
		['import', 'http://127.0.0.1:9', '--groups', 'nope'],
		['tag', 'http://127.0.0.1:9', '--all'],
		['tag', 'http://127.0.0.1:9', '--groups', 'food'],
		['tag', 'http://127.0.0.1:9', '--calendar'],
		['tag'],
		['tag', 'http://127.0.0.1:9', 'extra'],
		// the command before tags; never released
		['categorize', 'http://127.0.0.1:9'],
		['list', '--dry-run'],
		['preview', 'extra'],
		['nonsense']
	]) {
		const { code, out } = await run(...args);
		assert.equal(code, 2, args.join(' '));
		assert.match(out, /usage:/, args.join(' '));
	}
});

test('guest-icons.mjs list shows every group, for guests or not, and when import adds it', async () => {
	const { code, out } = await run('list');
	assert.equal(code, 0);
	assert.match(out, /^animals\s+132\s.*\byes\s+yes$/m);
	assert.match(out, /^smileys\s+\d+\s.*\bno\s+with --all$/m);
	assert.match(out, /^flags\s+\d+\s.*\bno\s+only with --groups flags$/m);
	assert.match(out, /skin-tone forms are left out/);
	assert.match(out, /Left out \(\d+\), and why:/);
	assert.match(
		out,
		/^ {2}Animals: Mammals 66, Birds 22, Reptiles & frogs 9, Sea animals 18, Bugs 17$/m
	);
	assert.match(out, /^ {2}Games & toys: no sub-tags$/m);
	assert.match(out, /^ {2}Flags: Countries 262, just Flags 8$/m);
});
