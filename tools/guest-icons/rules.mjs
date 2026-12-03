// The rules that pick Google Noto emoji pictures for the Icons page: the groups and their tags,
// what is left out (with why) and the names. build-manifest.mjs applies them to Unicode's
// emoji-test.txt and writes manifest.json; rules.test.mjs checks them. Nothing here reads files or
// the network.
//
// - Only "fully-qualified" emoji are used, and only their default (yellow) form: no skin tones.
// - Every Unicode subgroup belongs to one group. A subgroup Unicode adds later stops the build
//   until it is given a group here, so nothing new slips in unreviewed.
// - Tags (the Icons page's, migration 1795344915_icon_tags.js): each group is a top-level tag, and
//   its sub-tags ("Animals › Birds") split it by Unicode subgroup. Each emoji gets one tag, the
//   most specific: its subgroup's sub-tag, else its group's tag (MOVES can choose another).
//   tagTable() makes the manifest's "tags" table from GROUPS.
// - School-appropriate: EXCLUDE (by name), EXCLUDE_SUBGROUPS (a whole subgroup, with a few
//   exceptions) and EXCLUDE_PATTERNS (variants, and newer emoji whose name says a weapon,
//   alcohol or tobacco). Each one left out is recorded with its reason under "excluded".
//   Judgement calls that stay are in KEPT, with theirs, under "kept".
// - Names: Unicode's (CLDR) English name in Title Case, with a plain ' for its curly ’, except
//   RENAMES and renameRule(). Names are unique ignoring case across every group: the build stops
//   if not.

/**
 * The groups, in the order of the Icons page's top-level tags. Each group is a top-level tag
 * (`key` its tag key, `label` its name), and its sub-tags (`subTags`) split it by Unicode subgroup:
 * - `default`: `import` with no --groups adds this group (the six guest groups).
 * - `forGuests`: the icons `import` adds from this group are offered to guests (Guests on).
 *   The others come in with Guests off; switch some on on the Icons page.
 * - `optIn`: only when named with --groups (never with --all).
 * - `subgroups`: every Unicode subgroup of the group.
 * - `subTags`: [key, name, subgroups]: the sub-tag's key under the group's ("animals/birds"), its
 *   name on the Icons page, and the subgroups it has (one, or a few folded together, or none when
 *   MOVES alone fills it: Faces › Surprised). A subgroup in no sub-tag gets the group's own tag (as
 *   do groups without sub-tags).
 * Tag names are unique, not counting upper and lower case, across every tag: icon_tags' names are.
 */
export const GROUPS = [
	{
		key: 'animals',
		label: 'Animals',
		default: true,
		forGuests: true,
		subgroups: [
			'animal-mammal',
			'animal-bird',
			'animal-amphibian',
			'animal-reptile',
			'animal-marine',
			'animal-bug'
		],
		subTags: [
			['mammals', 'Mammals', ['animal-mammal']],
			['birds', 'Birds', ['animal-bird']],
			// the dinosaurs and the dragon too: "Frogs & lizards" would hide them
			['reptiles', 'Reptiles & frogs', ['animal-amphibian', 'animal-reptile']],
			['sea', 'Sea animals', ['animal-marine']],
			['bugs', 'Bugs', ['animal-bug']]
		]
	},
	{
		key: 'plants',
		label: 'Plants',
		default: true,
		forGuests: true,
		subgroups: ['plant-flower', 'plant-other'],
		subTags: [
			['flowers', 'Flowers', ['plant-flower']],
			['trees', 'Trees & leaves', ['plant-other']]
		]
	},
	{
		key: 'food',
		label: 'Food & drink',
		default: true,
		forGuests: true,
		subgroups: [
			'food-fruit',
			'food-vegetable',
			'food-prepared',
			'food-asian',
			'food-sweet',
			'drink',
			'dishware'
		],
		subTags: [
			['fruit', 'Fruit', ['food-fruit']],
			['vegetables', 'Vegetables', ['food-vegetable']],
			// Unicode's "food-asian" has the spaghetti too: one "Meals"
			['meals', 'Meals', ['food-prepared', 'food-asian']],
			['sweets', 'Sweets', ['food-sweet']],
			['drinks', 'Drinks', ['drink']],
			['dishes', 'Dishes', ['dishware']]
		]
	},
	{
		key: 'sports',
		label: 'Sports',
		default: true,
		forGuests: true,
		subgroups: ['sport', 'award-medal'],
		subTags: [
			['gear', 'Sports gear', ['sport']],
			['medals', 'Medals & trophies', ['award-medal']]
		]
	},
	{
		key: 'games',
		label: 'Games & toys',
		default: true,
		forGuests: true,
		subgroups: ['game'],
		subTags: []
	},
	{
		key: 'art',
		label: 'Art',
		default: true,
		forGuests: true,
		subgroups: ['arts & crafts'],
		subTags: []
	},
	{
		key: 'vehicles',
		label: 'Vehicles',
		default: false,
		forGuests: false,
		subgroups: ['transport-ground', 'transport-air', 'transport-water'],
		subTags: [
			['ground', 'Cars & trains', ['transport-ground']],
			['air', 'Planes & rockets', ['transport-air']],
			['water', 'Boats', ['transport-water']]
		]
	},
	{
		key: 'sky',
		label: 'Sky & weather',
		default: false,
		forGuests: false,
		subgroups: ['sky & weather'],
		subTags: []
	},
	{
		key: 'smileys',
		label: 'Faces',
		default: false,
		forGuests: false,
		subgroups: [
			'face-smiling',
			'face-affection',
			'face-tongue',
			'face-hand',
			'face-neutral-skeptical',
			'face-sleepy',
			'face-unwell',
			'face-hat',
			'face-glasses',
			'face-concerned',
			'face-negative',
			'face-costume',
			'cat-face',
			'monkey-face',
			'heart',
			'emotion'
		],
		subTags: [
			['happy', 'Happy', ['face-smiling', 'face-affection']],
			['silly', 'Silly', ['face-tongue', 'face-hat', 'face-glasses']],
			['unsure', 'Thinking & unsure', ['face-hand', 'face-neutral-skeptical']],
			['sad', 'Sad & worried', ['face-concerned']],
			// a feelings chart's "surprised": Unicode has those faces in face-concerned (MOVES)
			['surprised', 'Surprised', []],
			['angry', 'Angry', ['face-negative']],
			['unwell', 'Sleepy & sick', ['face-sleepy', 'face-unwell']],
			['costumes', 'Costumes', ['face-costume']],
			['animal-faces', 'Cat & monkey faces', ['cat-face', 'monkey-face']],
			['hearts', 'Hearts', ['heart']],
			['bubbles', 'Speech bubbles & more', ['emotion']]
		]
	},
	{
		key: 'people',
		label: 'People & hands',
		default: false,
		forGuests: false,
		subgroups: [
			'hand-fingers-open',
			'hand-fingers-partial',
			'hand-single-finger',
			'hand-fingers-closed',
			'hands',
			'hand-prop',
			'body-parts',
			'person',
			'person-gesture',
			'person-role',
			'person-fantasy',
			'person-activity',
			'person-sport',
			'person-resting',
			'family',
			'person-symbol'
		],
		subTags: [
			[
				'hands',
				'Hands',
				[
					'hand-fingers-open',
					'hand-fingers-partial',
					'hand-single-finger',
					'hand-fingers-closed',
					'hands',
					'hand-prop'
				]
			],
			['body', 'Body', ['body-parts']],
			['person', 'Kids & grown-ups', ['person']],
			['gestures', 'Gestures', ['person-gesture']],
			// the jobs; MOVES takes the rest of person-role (pregnant, veil, turban, prince...) out
			['roles', 'Jobs & roles', ['person-role']],
			['fantasy', 'Fairy tales & heroes', ['person-fantasy']],
			['activities', 'Activities', ['person-activity', 'person-resting']],
			['sports', 'Playing sports', ['person-sport']],
			// person-symbol: the silhouettes and hugging people (the footprints go to Body: MOVES)
			['families', 'Families', ['family', 'person-symbol']]
		]
	},
	{
		key: 'places',
		label: 'Places',
		default: false,
		forGuests: false,
		subgroups: [
			'place-map',
			'place-geographic',
			'place-building',
			'place-religious', // all left out: see EXCLUDE_SUBGROUPS
			'place-other',
			'hotel' // the bellhop bell and the luggage: Places itself
		],
		subTags: [
			['maps', 'Maps & globes', ['place-map']],
			['nature', 'Mountains & beaches', ['place-geographic']],
			['buildings', 'Buildings', ['place-building', 'place-religious']],
			['fun', 'Parks & views', ['place-other']] // fairs too
		]
	},
	{
		key: 'events',
		label: 'Holidays & events',
		default: false,
		forGuests: false,
		subgroups: ['event'],
		subTags: []
	},
	{
		key: 'clothing',
		label: 'Clothes',
		default: false,
		forGuests: false,
		subgroups: ['clothing'],
		subTags: []
	},
	{
		key: 'objects',
		label: 'Things',
		default: false,
		forGuests: false,
		subgroups: [
			'time', // hourglasses, clocks and watches (Unicode has them under Travel & Places)
			'sound',
			'music',
			'musical-instrument',
			'phone',
			'computer',
			'light & video',
			'book-paper',
			'money',
			'mail',
			'writing',
			'office',
			'lock',
			'tool',
			'science',
			'medical',
			'household',
			'other-object' // the moai, the placard and the ID card: Things itself
		],
		subTags: [
			['time', 'Time', ['time']],
			['music', 'Music & sounds', ['sound', 'music', 'musical-instrument']],
			['computers', 'Phones & computers', ['phone', 'computer']],
			['video', 'Cameras & lights', ['light & video']],
			['books', 'Books & paper', ['book-paper']],
			['mail', 'Mail', ['mail']],
			['money', 'Money', ['money']],
			['writing', 'Writing', ['writing']],
			// scissors, rulers, paper clips, folders, calendars
			['office', 'School & office', ['office']],
			['locks', 'Locks & keys', ['lock']],
			['tools', 'Tools', ['tool']],
			['science', 'Science', ['science']],
			['medicine', 'Medicine', ['medical']],
			['household', 'Household', ['household']]
		]
	},
	{
		key: 'symbols',
		label: 'Symbols',
		default: false,
		forGuests: false,
		subgroups: [
			'transport-sign',
			'warning',
			'arrow',
			'religion',
			'zodiac', // all left out
			'av-symbol', // all left out
			'gender', // all left out
			'math',
			'punctuation',
			'currency',
			'other-symbol',
			'keycap',
			'alphanum',
			'geometric'
		],
		subTags: [
			['signs', 'Signs', ['transport-sign', 'warning']],
			['arrows', 'Arrows', ['arrow']],
			['math', 'Math', ['math']],
			['numbers', 'Numbers & letters', ['keycap', 'alphanum']],
			// check marks, crosses, question and exclamation marks, the atom and peace symbols
			['marks', 'Checks & marks', ['other-symbol', 'punctuation', 'currency', 'religion']],
			['shapes', 'Shapes & colors', ['geometric']]
		]
	},
	{
		key: 'flags',
		label: 'Flags',
		default: false,
		forGuests: false,
		optIn: true,
		subgroups: ['flag', 'country-flag', 'subdivision-flag'], // "flag": the other 8, Flags itself
		subTags: [['countries', 'Countries', ['country-flag', 'subdivision-flag']]]
	}
];

/** GROUPS as manifest.json lists them: without their sub-tags (the tags table has those). */
export const manifestGroups = () =>
	GROUPS.map((group) =>
		Object.fromEntries(Object.entries(group).filter(([name]) => name !== 'subTags'))
	);

/**
 * Unicode name (lower case) -> the tag it gets instead of its subgroup's (a group's key, or a
 * sub-tag's). It goes to that tag's group.
 */
export const MOVES = {
	menorah: 'events', // Unicode: Symbols, religion
	'diya lamp': 'events', // Unicode: Objects, light & video
	// Unicode: face-negative (with the angry faces); kept for Halloween and pirates
	skull: 'smileys/costumes',
	'skull and crossbones': 'smileys/costumes',
	'smiling face with open hands': 'smileys/happy', // "Hugging Face" (Unicode: face-hand)
	// Unicode: face-concerned ("Sad & worried"); a feelings chart's "surprised" and "sleepy"
	'face with open mouth': 'smileys/surprised',
	'hushed face': 'smileys/surprised',
	'astonished face': 'smileys/surprised',
	'flushed face': 'smileys/surprised',
	'distorted face': 'smileys/surprised',
	'face screaming in fear': 'smileys/surprised',
	'yawning face': 'smileys/unwell',
	// Unicode: person-role ("Jobs & roles"), which isn't only jobs. A new baby or a wedding in the
	// family: Families.
	'pregnant woman': 'people/families',
	'pregnant man': 'people/families',
	'pregnant person': 'people/families',
	'breast-feeding': 'people/families',
	'woman feeding baby': 'people/families',
	'man feeding baby': 'people/families',
	'person feeding baby': 'people/families',
	'person with veil': 'people/families',
	'man with veil': 'people/families',
	'woman with veil': 'people/families',
	'person in tuxedo': 'people/families',
	'man in tuxedo': 'people/families',
	'woman in tuxedo': 'people/families',
	// classmates and their families: Kids & grown-ups
	'person wearing turban': 'people/person',
	'man wearing turban': 'people/person',
	'woman wearing turban': 'people/person',
	'person with skullcap': 'people/person',
	'woman with headscarf': 'people/person',
	// a fairy tale's
	'person with crown': 'people/fantasy',
	prince: 'people/fantasy',
	princess: 'people/fantasy',
	// Unicode: person-symbol (folded into Families)
	footprints: 'people/body',
	fingerprint: 'people/body'
};

const ALCOHOL_REASON = 'alcohol';
// Devils are out as a costume many schools ask to leave out, not as religion: the baby angel
// stays as a Christmas decoration (KEPT), as holiday decorations do. To let the devils in, delete
// the three `: DEVIL` lines of EXCLUDE and rebuild; to leave the angel out too, move it from KEPT
// to EXCLUDE.
const DEVIL =
	'a devil, or a mask that looks like one (horns): many schools ask for no devil costumes, and some families object to devils';
const COUPLE = 'a kissing couple, or a couple with a heart';
const RELIGIOUS = 'a religious symbol (a public school stays neutral)';
const DEATH = 'death (a funeral or a grave)';
const SMALLER = 'a smaller copy of another shape (the large square or diamond is in)';

/** Unicode name (lower case) -> why it is left out. */
export const EXCLUDE = {
	// Food & drink, games (the guest groups, as before)
	sake: ALCOHOL_REASON,
	'bottle with popping cork': ALCOHOL_REASON,
	'wine glass': ALCOHOL_REASON,
	'cocktail glass': ALCOHOL_REASON,
	'tropical drink': ALCOHOL_REASON,
	'beer mug': ALCOHOL_REASON,
	'clinking beer mugs': ALCOHOL_REASON,
	'clinking glasses': ALCOHOL_REASON,
	'tumbler glass': ALCOHOL_REASON,
	'kitchen knife': 'a knife',
	'water pistol': "a toy gun (many schools don't allow toy guns)",
	'slot machine': 'gambling',
	'spade suit': 'a card suit (a symbol, not a picture)',
	'heart suit': 'a card suit (a symbol, not a picture)',
	'diamond suit': 'a card suit (a symbol, not a picture)',
	'club suit': 'a card suit (a symbol, not a picture)',
	// Faces
	'face with symbols on mouth': 'swearing',
	'pile of poo': 'toilet humour',
	'kiss mark': 'lips (a kiss mark)',
	'face vomiting': 'gross-out (vomit), and Nauseated Face says "I feel sick"',
	'woozy face': 'looks drunk, and Face With Spiral Eyes says "dizzy"',
	'smiling face with horns': DEVIL,
	'angry face with horns': DEVIL,
	ogre: DEVIL, // a Japanese oni mask, but Noto draws a red devil: horns and fangs
	'fight cloud': 'a fight (violence)',
	// People & hands
	'middle finger': 'a rude gesture',
	'sign of the horns': 'a rude gesture in some countries, and read as devil horns',
	mouth: 'lips (Unicode calls them "mouth"), and Tongue is there for taste',
	'biting lip': 'sexualised',
	kiss: COUPLE,
	'kiss: woman, man': COUPLE,
	'kiss: man, man': COUPLE,
	'kiss: woman, woman': COUPLE,
	'couple with heart': COUPLE,
	'couple with heart: woman, man': COUPLE,
	'couple with heart: man, man': COUPLE,
	'couple with heart: woman, woman': COUPLE,
	'people with bunny ears': 'dancers in "bunny girl" costumes (a grown-up show)',
	'men with bunny ears': 'dancers in "bunny girl" costumes (a grown-up show)',
	'women with bunny ears': 'dancers in "bunny girl" costumes (a grown-up show)',
	ninja: 'carries a sword (Noto shows it on the back)',
	// Places
	'love hotel': 'a hotel for couples (grown-up)',
	// Clothes
	'prayer beads': 'a religious item',
	// Things
	syringe: 'a medical sharp (a needle), and drugs',
	pill: 'pills look like sweets to small children (medicine is for grown-ups to give)',
	'drop of blood': 'blood',
	cigarette: 'tobacco',
	coffin: DEATH,
	headstone: DEATH,
	'funeral urn': DEATH,
	dagger: 'a weapon (a knife)',
	'crossed swords': 'a weapon (swords)',
	bomb: 'a weapon (a bomb)',
	'bow and arrow': 'a weapon (bow and arrow)',
	'nazar amulet': 'a good-luck charm against the evil eye',
	hamsa: 'a good-luck charm and a religious symbol',
	// Symbols
	'no one under eighteen': 'an adults-only sign',
	'atm sign': 'letters (a sign), not a picture',
	'water closet': 'letters (a sign), not a picture',
	'back arrow': 'an English word with an arrow (a sign), not a picture',
	'end arrow': 'an English word with an arrow (a sign), not a picture',
	'on! arrow': 'an English word with an arrow (a sign), not a picture',
	'soon arrow': 'an English word with an arrow (a sign), not a picture',
	'top arrow': 'an English word with an arrow (a sign), not a picture',
	'wavy dash': 'a line used in Japanese writing',
	'part alternation mark': 'a mark used in Japanese songs',
	'japanese symbol for beginner': 'a Japanese learner-driver sign',
	copyright: 'a legal mark',
	registered: 'a legal mark',
	'trade mark': 'a legal mark',
	'black medium square': SMALLER,
	'white medium square': SMALLER,
	'black medium-small square': SMALLER,
	'white medium-small square': SMALLER,
	'black small square': SMALLER,
	'white small square': SMALLER,
	'small orange diamond': SMALLER,
	'small blue diamond': SMALLER,
	'radio button': 'a button on a computer screen',
	'white square button': 'a button on a computer screen',
	'black square button': 'a button on a computer screen'
};

/** Subgroup -> why it is left out, except the names in `keep` (lower case). */
export const EXCLUDE_SUBGROUPS = {
	'place-religious': {
		reason: 'a place of worship (a public school stays neutral)',
		keep: []
	},
	religion: {
		reason: RELIGIOUS,
		// menorah: Hanukkah, a holiday decoration like the Christmas tree (MOVES puts it in events)
		keep: ['menorah', 'peace symbol', 'atom symbol']
	},
	zodiac: { reason: 'a star sign (astrology)', keep: [] },
	'av-symbol': {
		reason: 'a button of a music or video player, or a phone setting',
		keep: []
	},
	gender: {
		reason: 'a gender sign, a symbol rather than a picture (the restroom signs show men and women)',
		keep: []
	},
	keycap: {
		reason: 'a key of a phone keypad',
		keep: ['keycap: 0', ...Array.from({ length: 10 }, (_, n) => `keycap: ${n + 1}`)]
	},
	alphanum: {
		reason: 'letters or Japanese writing in a box (a sign), not a picture',
		keep: [
			'input latin uppercase',
			'input latin lowercase',
			'input latin letters',
			'input numbers',
			'information',
			'cool button',
			'free button',
			'new button',
			'ok button',
			'sos button',
			'up! button'
		]
	}
};

/**
 * Left out by what the name says, in any group: the variants (only the plain person, man and
 * woman), and newer emoji that are weapons, alcohol or tobacco (Unicode adds some every year).
 * [pattern on the Unicode name, why].
 */
export const EXCLUDE_PATTERNS = [
	[
		/: (red hair|curly hair|white hair|bald|blond hair|beard)$/,
		'a hair variant (only the plain person, man and woman are in)'
	],
	[/ facing right$/, 'the same picture facing right'],
	// not "knife": the fork and knife stay (the kitchen knife is in EXCLUDE)
	[/\b(guns?|pistols?|rifles?|daggers?|swords?|bombs?|grenades?)\b/i, 'a weapon'],
	[
		/\b(alcohol\w*|beers?|bourbon|brandy|champagne|cocktails?|cork|clinking|gin|liquors?|rum|sake|spirits?|tequila|tumbler|vodka|whiske?y|wines?)\b/i,
		ALCOHOL_REASON
	],
	[/\b(cigarettes?|cigars?|tobacco|vap(e|es|ing))\b/i, 'tobacco']
];

/** Unicode name (lower case) -> why this judgement call stays in. */
export const KEPT = {
	skull: 'Halloween (a skeleton costume)',
	'skull and crossbones': 'pirates, and the poison warning',
	ghost: 'Halloween',
	goblin: 'a long-nosed festival mask (a Japanese tengu), no horns: not a devil (Halloween)',
	vampire: 'Halloween',
	zombie: 'Halloween',
	'baby angel':
		'a Christmas decoration (holiday decorations stay; the devils are out as a costume, not as religion)',
	'smiling face with halo': 'a feelings face ("being good")',
	'face with crossed-out eyes': 'a cartoon "knocked out" or dizzy face',
	'exploding head': 'a feelings face ("mind blown")',
	'face blowing a kiss':
		'a goodbye kiss from family (only kissing couples, lips and the kiss mark are out)',
	'money bag': 'pretend shop, counting money',
	'oncoming fist': 'a fist bump',
	'folded hands': '"please" and "thank you" (also prayer)',
	tongue: 'taste, one of the five senses',
	'anatomical heart': 'the body (a science lesson)',
	'breast-feeding': 'a mother feeding her baby (a new baby in the family), not sexualised',
	'woman with headscarf': 'a person: classmates and families wear them (only symbols are out)',
	'person wearing turban': 'a person: classmates and families wear them (only symbols are out)',
	'person fencing': 'a sport, like the boxing glove in Sports',
	'people wrestling': 'a sport',
	supervillain: 'superhero play',
	wedding: 'a wedding chapel with hearts (Noto shows no religious symbol)',
	firecracker: 'Lunar New Year and the Fourth of July',
	menorah: 'Hanukkah, a holiday decoration like the Christmas tree (in Holidays & events)',
	'diya lamp': 'Diwali, a holiday decoration (in Holidays & events)',
	axe: "a woodcutter's tool (firewood), not a weapon",
	boomerang: 'a throwing toy',
	shield: "a knight's shield: it protects, no weapon",
	'trident emblem': 'an emblem, not a weapon',
	razor: 'a safety razor for shaving, like the toothbrush and soap',
	'military helmet': 'a helmet, not a weapon (Veterans Day)',
	'no smoking': 'a no-smoking sign (health), not tobacco',
	toilet: 'the bathroom routine',
	briefs: 'getting dressed, swimming',
	bikini: 'swimming',
	radioactive: 'a safety sign (science)',
	biohazard: 'a safety sign (science)'
};

/** Unicode name (lower case) -> the name a kindergarten would say. Keep this list short. */
export const RENAMES = {
	'lady beetle': 'Ladybug',
	ewe: 'Sheep',
	honeybee: 'Bee',
	sauropod: 'Dinosaur',
	microbe: 'Germ',
	'deciduous tree': 'Tree',
	tangerine: 'Orange',
	'ear of corn': 'Corn',
	cooking: 'Fried Egg',
	'poultry leg': 'Chicken Leg',
	'beverage box': 'Juice Box',
	'american football': 'Football',
	'flag in hole': 'Golf',
	'game die': 'Dice',
	'smiling face with open hands': 'Hugging Face',
	'face savoring food': 'Yummy Face',
	'zany face': 'Silly Face',
	'thong sandal': 'Flip-flop', // like "T-shirt"; "thong" is also underwear in US English
	automobile: 'Car',
	'oncoming automobile': 'Oncoming Car',
	'sport utility vehicle': 'SUV',
	'articulated lorry': 'Big Truck', // a semi, beside the Delivery Truck and the Pickup Truck
	'input latin uppercase': 'Capital Letters',
	'input latin lowercase': 'Lowercase Letters',
	'input latin letters': 'ABC',
	'input numbers': 'Numbers',
	dna: 'DNA',
	dvd: 'DVD'
};

/** Renames by rule: "keycap: 7" is "Number 7". */
export function renameRule(cldr) {
	const keycap = cldr.match(/^keycap: (\d+)$/);
	if (keycap) return `Number ${keycap[1]}`;
	return undefined;
}

/**
 * "red apple" -> "Red Apple", the way the earlier Noto icons were named ("T-Rex", "Two-hump
 * Camel"): each word's first letter, also after an opening bracket or quote ("(Blood Type)"), but
 * not after a digit ("1st Place Medal"). A curly ’ becomes the plain ' people type ("Woman's Hat").
 */
export const titleCase = (name) =>
	name
		.replaceAll('’', "'")
		.split(/\s+/)
		.filter(Boolean)
		.map((word) =>
			word.replace(
				/^([^\p{L}\p{N}]*)(\p{L})/u,
				(_, before, letter) => before + letter.toUpperCase()
			)
		)
		.join(' ');

/**
 * How icon names are compared: as migration 5 does, ignoring case and spaces around them; NFC,
 * and a curly ’ counts as a plain '. (guest-icons.mjs compares the same way.)
 */
export const nameKey = (name) =>
	String(name).normalize('NFC').replaceAll('’', "'").trim().toLowerCase();

/**
 * The tags table, in order: each group's tag, then its sub-tags. Each tag has its `key` (the
 * group's, or "group/sub-tag"), `name`, `parent` (the group's key for a sub-tag, '' for a group),
 * `sort` (100 per group: Animals 100, its sub-tags 101 to 105, Plants 200...) and the Unicode
 * `subgroups` whose emoji get it (a group's: those in none of its sub-tags). Throws when the table
 * is wrong: a sub-tag's subgroup not in its group (or in two sub-tags), two tags with one key or
 * one name (not counting upper and lower case), or a name icon_tags wouldn't take.
 */
export function tagTable(groups = GROUPS) {
	const table = [];
	groups.forEach((group, g) => {
		const taken = new Set();
		for (const [sub, , subgroups] of group.subTags)
			for (const subgroup of subgroups) {
				if (!group.subgroups.includes(subgroup))
					throw new Error(
						`tag "${group.key}/${sub}": subgroup "${subgroup}" isn't in ${group.key}`
					);
				if (taken.has(subgroup))
					throw new Error(`subgroup "${subgroup}" is in two sub-tags of ${group.key}`);
				taken.add(subgroup);
			}
		if (group.subTags.length > 99) throw new Error(`${group.key}: more than 99 sub-tags`);
		const sort = (g + 1) * 100;
		table.push({
			key: group.key,
			name: group.label,
			parent: '',
			sort,
			subgroups: group.subgroups.filter((subgroup) => !taken.has(subgroup))
		});
		group.subTags.forEach(([sub, name, subgroups], t) =>
			table.push({
				key: `${group.key}/${sub}`,
				name,
				parent: group.key,
				sort: sort + t + 1,
				subgroups
			})
		);
	});
	const keys = new Set();
	const names = new Map();
	for (const tag of table) {
		if (!/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(tag.key) || tag.key.length > 100)
			throw new Error(`tag key "${tag.key}": lower-case letters, digits and -, at most 100`);
		if (keys.has(tag.key)) throw new Error(`two tags with the key "${tag.key}"`);
		keys.add(tag.key);
		// icon_tags.name: required, at most 40, no spaces around it, unique ignoring case
		if (!tag.name || tag.name !== tag.name.trim() || tag.name.length > 40)
			throw new Error(
				`tag "${tag.key}": its name "${tag.name}" must be 1 to 40 characters, no spaces around`
			);
		const other = names.get(nameKey(tag.name));
		if (other) throw new Error(`two tags named "${tag.name}": ${other} and ${tag.key}`);
		names.set(nameKey(tag.name), tag.key);
	}
	return table;
}

/** The skin-tone modifiers U+1F3FB to U+1F3FF. */
const SKIN_TONE = /^1f3f[b-f]$/;

/**
 * Every fully-qualified emoji in emoji-test.txt, in the file's (CLDR) order: its Unicode name,
 * version, subgroup, the emoji, the picture's file on Noto's CDN and its code points.
 */
export function parseEmojiTest(text) {
	const all = [];
	let subgroup = '';
	for (const line of text.split('\n')) {
		const heading = line.match(/^# subgroup: (.+?)\s*$/);
		if (heading) subgroup = heading[1];
		const m = line.match(
			/^([0-9A-F ]+?)\s*;\s*fully-qualified\s*#\s*\S+\s+(E\d+\.\d+)\s+(.+?)\s*$/
		);
		if (!m) continue;
		const codepoints = m[1].toLowerCase().split(/\s+/);
		all.push({
			cldr: m[3],
			since: m[2],
			subgroup,
			codepoints,
			emoji: String.fromCodePoint(...codepoints.map((cp) => parseInt(cp, 16))),
			// Noto's CDN folders leave out the FE0F (emoji presentation) selector
			file: `${codepoints.filter((cp) => cp !== 'fe0f').join('_')}.png`
		});
	}
	return all;
}

/** Why an emoji is left out, or undefined. */
export function exclusionReason(emoji) {
	const lower = emoji.cldr.toLowerCase();
	if (EXCLUDE[lower]) return EXCLUDE[lower];
	const whole = EXCLUDE_SUBGROUPS[emoji.subgroup];
	if (whole && !whole.keep.includes(lower)) return whole.reason;
	if (KEPT[lower]) return undefined; // a judgement call already made
	for (const [pattern, reason] of EXCLUDE_PATTERNS) if (pattern.test(emoji.cldr)) return reason;
	return undefined;
}

/**
 * Applies the rules to parseEmojiTest's list. Returns the icons wanted (before the CDN check),
 * the ones left out, the renames made, the judgement calls kept and how many skin-tone forms were
 * skipped; each entry has its group and its tag (tagTable's key). Throws when the rules don't fit
 * the file: a subgroup in no group (or a group's subgroup missing from it), a wrong tags table or
 * MOVES, a rename onto another emoji's name, or two icons with one name.
 * `warnings` gets rules that matched nothing (stale entries).
 */
export function selectIcons(all, warnings = []) {
	const groupOf = new Map(GROUPS.flatMap((group) => group.subgroups.map((sub) => [sub, group])));
	const groupByKey = new Map(GROUPS.map((group) => [group.key, group]));
	const subgroups = new Set(all.map((emoji) => emoji.subgroup));
	for (const sub of groupOf.keys())
		if (!subgroups.has(sub)) throw new Error(`subgroup "${sub}" not found: update GROUPS`);
	for (const sub of subgroups)
		if (!groupOf.has(sub))
			throw new Error(`subgroup "${sub}" is in no group: add it to GROUPS (or leave it out)`);
	const tags = tagTable();
	const tagOf = new Map(tags.flatMap((tag) => tag.subgroups.map((sub) => [sub, tag.key])));
	for (const [name, key] of Object.entries(MOVES))
		if (!tags.some((tag) => tag.key === key))
			throw new Error(`MOVES: no tag "${key}" for "${name}"`);
	// a sub-tag without subgroups gets only what MOVES puts in it
	for (const tag of tags)
		if (tag.parent && !tag.subgroups.length && !Object.values(MOVES).includes(tag.key))
			throw new Error(`tag "${tag.key}" has no subgroups and nothing in MOVES: it would be empty`);

	const everyName = new Set(all.map((emoji) => nameKey(titleCase(emoji.cldr))));
	const wanted = [];
	const excluded = [];
	const renames = [];
	const kept = [];
	const used = new Set();
	let skinTones = 0;
	for (const emoji of all) {
		if (emoji.codepoints.some((cp) => SKIN_TONE.test(cp))) {
			skinTones++;
			continue;
		}
		const lower = emoji.cldr.toLowerCase();
		const moved = MOVES[lower];
		const group = moved ? groupByKey.get(moved.split('/')[0]) : groupOf.get(emoji.subgroup);
		if (moved) used.add(`move:${lower}`);
		const cldrName = titleCase(emoji.cldr);
		const entry = {
			name: cldrName,
			file: emoji.file,
			group: group.key,
			tag: moved ?? tagOf.get(emoji.subgroup),
			subgroup: emoji.subgroup,
			emoji: emoji.emoji
		};
		const reason = exclusionReason(emoji);
		if (EXCLUDE[lower]) used.add(`exclude:${lower}`);
		if (reason) {
			excluded.push({ ...entry, reason });
			continue;
		}
		if (EXCLUDE_SUBGROUPS[emoji.subgroup]) used.add(`keep:${emoji.subgroup}:${lower}`);
		if (KEPT[lower]) {
			used.add(`kept:${lower}`);
			kept.push({ ...entry, reason: KEPT[lower] });
		}
		const rename = RENAMES[lower] ?? renameRule(emoji.cldr);
		if (rename) {
			if (RENAMES[lower]) used.add(`rename:${lower}`);
			// "Dna" -> "DNA" only changes the case: the same name, nothing to record
			if (nameKey(rename) !== nameKey(cldrName)) {
				if (everyName.has(nameKey(rename)))
					throw new Error(`RENAMES: "${rename}" is already another emoji's name`);
				renames.push({
					from: cldrName,
					to: rename,
					emoji: emoji.emoji,
					group: group.key
				});
				entry.cldr = cldrName; // guest-icons.mjs also skips it when an icon has this name
			}
			entry.name = rename;
		}
		wanted.push(entry);
	}

	const stale = (prefix, names) =>
		names.filter((name) => !used.has(`${prefix}:${name}`)).map((name) => `${prefix} "${name}"`);
	warnings.push(
		...stale('exclude', Object.keys(EXCLUDE)),
		...stale('kept', Object.keys(KEPT)),
		...stale('rename', Object.keys(RENAMES)),
		...stale('move', Object.keys(MOVES)),
		...Object.entries(EXCLUDE_SUBGROUPS).flatMap(([sub, { keep }]) =>
			keep.filter((name) => !used.has(`keep:${sub}:${name}`)).map((name) => `keep "${name}"`)
		)
	);

	const seen = new Map();
	for (const entry of wanted) {
		const other = seen.get(nameKey(entry.name));
		if (other)
			throw new Error(
				`two icons would be named "${entry.name}": ${other.emoji} and ${entry.emoji}`
			);
		seen.set(nameKey(entry.name), entry);
	}
	// Group order, then the file's: each group's icons together in the manifest.
	const order = (list) =>
		GROUPS.flatMap((group) => list.filter((entry) => entry.group === group.key));
	return {
		wanted: order(wanted),
		excluded: order(excluded),
		renames: order(renames).map(({ from, to, emoji }) => ({ from, to, emoji })),
		kept: order(kept),
		skinTones
	};
}
