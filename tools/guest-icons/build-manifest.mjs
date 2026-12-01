#!/usr/bin/env node
// Rebuilds manifest.json, the list of Google Noto emoji pictures that guest-icons.mjs adds as
// guest icons, from Unicode's emoji-test.txt.
//
//   node tools/guest-icons/build-manifest.mjs <emoji-test.txt or its URL> [--offline]
//
// emoji-test.txt: https://www.unicode.org/Public/emoji/latest/emoji-test.txt (a saved copy or the
// URL itself). Only the "fully-qualified" emoji of the subgroups in GROUPS below are used: no
// people, body parts or skin tones.
//
// - Names: the emoji's Unicode (CLDR) name in Title Case ("red apple" is "Red Apple"), except the
//   few in RENAMES, which a kindergarten wouldn't say. A rename never takes a name another emoji
//   has, and names stay unique ignoring upper and lower case: the build stops if not.
// - EXCLUDE (and ALCOHOL, for newer drinks) leaves some out, each recorded with its reason under
//   "excluded".
// - Each picture is checked on Google's Noto CDN (a HEAD request each, about 500 in all; nothing
//   is downloaded). Emoji Noto doesn't have yet (often the newest ones) are recorded under
//   "missing" and come in by themselves once Noto has them and the manifest is rebuilt.
//   --offline skips the check and keeps the old manifest's "missing" list.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MANIFEST = `${HERE}manifest.json`;
const CDN = 'https://fonts.gstatic.com/s/e/notoemoji/latest';

/** In this order; `default`: imported unless --groups says otherwise. */
const GROUPS = [
	{
		key: 'animals',
		label: 'Animals',
		default: true,
		subgroups: [
			'animal-mammal',
			'animal-bird',
			'animal-amphibian',
			'animal-reptile',
			'animal-marine',
			'animal-bug'
		]
	},
	{ key: 'plants', label: 'Plants', default: true, subgroups: ['plant-flower', 'plant-other'] },
	{
		key: 'food',
		label: 'Food',
		default: true,
		subgroups: [
			'food-fruit',
			'food-vegetable',
			'food-prepared',
			'food-asian',
			'food-sweet',
			'drink',
			'dishware'
		]
	},
	{ key: 'sports', label: 'Sports', default: true, subgroups: ['sport', 'award-medal'] },
	{ key: 'games', label: 'Games', default: true, subgroups: ['game'] },
	{ key: 'art', label: 'Art', default: true, subgroups: ['arts & crafts'] },
	{
		key: 'vehicles',
		label: 'Vehicles',
		default: false,
		subgroups: ['transport-ground', 'transport-air', 'transport-water']
	},
	{ key: 'sky', label: 'Sky and weather', default: false, subgroups: ['sky & weather'] }
];

/** Unicode name (lower case) -> why it is left out. */
const EXCLUDE = {
	sake: 'alcohol',
	'bottle with popping cork': 'alcohol',
	'wine glass': 'alcohol',
	'cocktail glass': 'alcohol',
	'tropical drink': 'alcohol',
	'beer mug': 'alcohol',
	'clinking beer mugs': 'alcohol',
	'clinking glasses': 'alcohol',
	'tumbler glass': 'alcohol',
	'kitchen knife': 'a knife',
	'water pistol': "a toy gun (many schools don't allow toy guns)",
	'slot machine': 'gambling',
	'spade suit': 'a card suit (a symbol, not a picture)',
	'heart suit': 'a card suit (a symbol, not a picture)',
	'diamond suit': 'a card suit (a symbol, not a picture)',
	'club suit': 'a card suit (a symbol, not a picture)',
	'nazar amulet': 'a good-luck charm',
	hamsa: 'a good-luck charm'
};

/** A newer emoji in the Food group whose name says alcohol is left out too. */
const ALCOHOL =
	/\b(alcohol\w*|beers?|bourbon|brandy|champagne|cocktails?|cork|clinking|gin|liquors?|rum|sake|spirits?|tequila|tumbler|vodka|whiske?y|wines?)\b/i;

/** Unicode name (lower case) -> the name a kindergarten would say. Keep this list short. */
const RENAMES = {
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
	'game die': 'Dice'
};

const args = process.argv.slice(2);
const offline = args.includes('--offline');
const source = args.find((arg) => !arg.startsWith('--'));
if (!source || args.includes('--help')) {
	console.error(
		'usage: node tools/guest-icons/build-manifest.mjs <emoji-test.txt or its URL> [--offline]\n' +
			'  emoji-test.txt: https://www.unicode.org/Public/emoji/latest/emoji-test.txt'
	);
	process.exit(2);
}

/** "red apple" -> "Red Apple", the way the earlier Noto icons were named ("T-Rex", "Two-hump Camel"). */
const titleCase = (name) =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(' ');

/** How icon names are compared: as migration 5 does, ignoring case and spaces around them. */
const key = (name) => String(name).trim().toLowerCase();

const text = /^https?:\/\//.test(source) ? await fetchText(source) : await readFile(source, 'utf8');
const version = text.match(/^# Version: (\S+)/m)?.[1] ?? '?';
const date = text.match(/^# Date: (\d{4}-\d\d-\d\d)/m)?.[1] ?? '?';

// Every fully-qualified emoji, in the file's (CLDR) order.
const all = [];
let subgroup = '';
for (const line of text.split('\n')) {
	const heading = line.match(/^# subgroup: (.+?)\s*$/);
	if (heading) subgroup = heading[1];
	const m = line.match(/^([0-9A-F ]+?)\s*;\s*fully-qualified\s*#\s*\S+\s+(E\d+\.\d+)\s+(.+?)\s*$/);
	if (!m) continue;
	const codepoints = m[1].toLowerCase().split(/\s+/);
	all.push({
		cldr: m[3],
		since: m[2],
		subgroup,
		emoji: String.fromCodePoint(...codepoints.map((cp) => parseInt(cp, 16))),
		// Noto's CDN folders leave out the FE0F (emoji presentation) selector
		file: `${codepoints.filter((cp) => cp !== 'fe0f').join('_')}.png`
	});
}
if (all.length < 1000)
	throw new Error(`only ${all.length} emoji found: is ${source} emoji-test.txt?`);

const everyName = new Set(all.map((emoji) => key(titleCase(emoji.cldr))));
const groupOf = new Map(GROUPS.flatMap((group) => group.subgroups.map((sub) => [sub, group])));
for (const sub of groupOf.keys())
	if (!all.some((emoji) => emoji.subgroup === sub))
		throw new Error(`subgroup "${sub}" not found in ${source}: update GROUPS`);

const wanted = [];
const excluded = [];
const renames = [];
const usedRenames = new Set();
for (const group of GROUPS) {
	for (const emoji of all.filter((emoji) => groupOf.get(emoji.subgroup) === group)) {
		const cldrName = titleCase(emoji.cldr);
		const entry = {
			name: cldrName,
			file: emoji.file,
			group: group.key,
			subgroup: emoji.subgroup,
			emoji: emoji.emoji
		};
		const reason =
			EXCLUDE[key(emoji.cldr)] ??
			(group.key === 'food' && ALCOHOL.test(emoji.cldr) ? 'alcohol' : undefined);
		if (reason) {
			excluded.push({ ...entry, reason });
			continue;
		}
		const rename = RENAMES[key(emoji.cldr)];
		if (rename) {
			if (everyName.has(key(rename)))
				throw new Error(`RENAMES: "${rename}" is already another emoji's name`);
			usedRenames.add(key(emoji.cldr));
			renames.push({ from: cldrName, to: rename, emoji: emoji.emoji });
			entry.name = rename;
			entry.cldr = cldrName; // guest-icons.mjs also skips it when an icon has this name
		}
		wanted.push(entry);
	}
}
for (const from of Object.keys(RENAMES))
	if (!usedRenames.has(from)) console.warn(`warning: RENAMES: no emoji named "${from}" any more`);

const seen = new Map();
for (const entry of wanted) {
	const other = seen.get(key(entry.name));
	if (other)
		throw new Error(`two icons would be named "${entry.name}": ${other.emoji} and ${entry.emoji}`);
	seen.set(key(entry.name), entry);
}

// Which pictures Noto has.
let missingFiles;
if (offline) {
	const old = JSON.parse(await readFile(MANIFEST, 'utf8').catch(() => '{}'));
	missingFiles = new Set((old.missing ?? []).map((entry) => entry.file));
	console.log(`--offline: not checking Noto's CDN; ${missingFiles.size} missing as before`);
} else {
	missingFiles = new Set();
	let checked = 0;
	await eachAtOnce(wanted, 8, async (entry) => {
		if (!(await onCdn(entry.file))) missingFiles.add(entry.file);
		if (++checked % 100 === 0) console.log(`checked ${checked} of ${wanted.length} on Noto's CDN`);
	});
}
const icons = wanted.filter((entry) => !missingFiles.has(entry.file));
const missing = wanted
	.filter((entry) => missingFiles.has(entry.file))
	.map((entry) => ({
		...entry,
		since: all.find((emoji) => emoji.file === entry.file)?.since,
		reason: "not on Google's Noto CDN yet"
	}));

const manifest = {
	about:
		'Google Noto emoji pictures for guest icons: see README.md. Made by build-manifest.mjs; edit that, not this.',
	source: `Google Noto Emoji, ${CDN}/<codepoints>/512.png`,
	license: 'Noto Emoji images: Apache License 2.0 (https://github.com/googlefonts/noto-emoji)',
	emojiTest: `emoji-test.txt ${version} (${date}), https://www.unicode.org/Public/emoji/latest/emoji-test.txt`,
	groups: GROUPS,
	renames,
	icons,
	excluded,
	missing
};
await writeFile(MANIFEST, serialize(manifest));

console.log(`manifest.json: ${icons.length} icons from emoji-test.txt ${version}`);
for (const group of GROUPS) {
	const count = (list) => list.filter((entry) => entry.group === group.key).length;
	console.log(
		`  ${group.key.padEnd(9)} ${String(count(icons)).padStart(3)} icons, ` +
			`${count(excluded)} excluded, ${count(missing)} missing${group.default ? '' : ' (opt-in)'}`
	);
}
for (const entry of missing)
	console.log(`  missing: ${entry.emoji} ${entry.name} (${entry.since})`);

/** One icon per line, so a rebuild's changes are easy to read in a diff. */
function serialize(value) {
	const lines = Object.entries(value).map(([name, item]) => {
		const head = `\t${JSON.stringify(name)}: `;
		if (!Array.isArray(item)) return head + JSON.stringify(item);
		if (item.length === 0) return `${head}[]`;
		return `${head}[\n${item.map((entry) => `\t\t${JSON.stringify(entry)}`).join(',\n')}\n\t]`;
	});
	return `{\n${lines.join(',\n')}\n}\n`;
}

/** Whether Noto's CDN has this picture (HEAD; 404 = no). Tries 3 times before giving up. */
async function onCdn(file) {
	const url = `${CDN}/${file.replace(/\.png$/, '')}/512.png`;
	let problem;
	for (let attempt = 0; attempt < 3; attempt++) {
		if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
		try {
			const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(20_000) });
			if (response.ok) return true;
			if (response.status === 404) return false;
			problem = `HTTP ${response.status}`;
		} catch (error) {
			problem = error.cause?.code ?? error.message;
		}
	}
	throw new Error(`couldn't check ${url}: ${problem}. Try again, or use --offline.`);
}

async function fetchText(url) {
	const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	return response.text();
}

/** Runs `job` for each item, `width` at a time. */
async function eachAtOnce(items, width, job) {
	let next = 0;
	const worker = async () => {
		while (next < items.length) await job(items[next++]);
	};
	await Promise.all(Array.from({ length: width }, worker));
}
