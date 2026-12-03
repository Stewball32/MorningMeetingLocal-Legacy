#!/usr/bin/env node
// Rebuilds manifest.json, the list of Google Noto emoji pictures that guest-icons.mjs adds as
// icons (each with its tag), and the table of those tags, from Unicode's emoji-test.txt.
//
//   node tools/guest-icons/build-manifest.mjs <emoji-test.txt or its URL> [--offline]
//
// emoji-test.txt: https://www.unicode.org/Public/emoji/latest/emoji-test.txt (a saved copy or the
// URL itself). The rules (the groups and their tags, what is left out and why, the names) are in
// rules.mjs, and `node --test tools/guest-icons/` checks them.
//
// Each picture is checked on Google's Noto CDN (a HEAD request each, about 2,000 in all; nothing
// is downloaded). Emoji Noto doesn't have yet (often the newest ones) are recorded under "missing"
// and come in by themselves once Noto has them and the manifest is rebuilt. --offline skips the
// check and keeps the old manifest's "missing" list.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { GROUPS, manifestGroups, parseEmojiTest, selectIcons, tagTable } from './rules.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MANIFEST = `${HERE}manifest.json`;
const CDN = 'https://fonts.gstatic.com/s/e/notoemoji/latest';

const args = process.argv.slice(2);
const offline = args.includes('--offline');
const source = args.find((arg) => !arg.startsWith('--'));
const unknown = args.find((arg) => arg.startsWith('--') && arg !== '--offline');
if (!source || unknown || args.includes('--help')) {
	console.error(
		(unknown ? `unknown option "${unknown}"\n\n` : '') +
			'usage: node tools/guest-icons/build-manifest.mjs <emoji-test.txt or its URL> [--offline]\n' +
			'  emoji-test.txt: https://www.unicode.org/Public/emoji/latest/emoji-test.txt'
	);
	process.exit(2);
}

const text = /^https?:\/\//.test(source) ? await fetchText(source) : await readFile(source, 'utf8');
const version = text.match(/^# Version: (\S+)/m)?.[1] ?? '?';
const date = text.match(/^# Date: (\d{4}-\d\d-\d\d)/m)?.[1] ?? '?';

const all = parseEmojiTest(text);
if (all.length < 1000)
	throw new Error(`only ${all.length} emoji found: is ${source} emoji-test.txt?`);
const warnings = [];
const { wanted, excluded, renames, kept, skinTones } = selectIcons(all, warnings);
for (const warning of warnings) console.warn(`warning: matches no emoji any more: ${warning}`);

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
		if (++checked % 250 === 0) console.log(`checked ${checked} of ${wanted.length} on Noto's CDN`);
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
		'Google Noto emoji pictures for the Icons page: see README.md. Made by build-manifest.mjs from the rules in rules.mjs; edit those, not this.',
	source: `Google Noto Emoji, ${CDN}/<codepoints>/512.png`,
	license: 'Noto Emoji images: Apache License 2.0 (https://github.com/googlefonts/noto-emoji)',
	emojiTest: `emoji-test.txt ${version} (${date}), https://www.unicode.org/Public/emoji/latest/emoji-test.txt`,
	skinTones: `${skinTones} skin-tone forms are left out: each person and hand comes in its default (yellow) form only.`,
	groups: manifestGroups(),
	tags: tagTable(),
	renames,
	icons,
	excluded,
	kept,
	missing
};
await writeFile(MANIFEST, serialize(manifest));

console.log(`manifest.json: ${icons.length} icons from emoji-test.txt ${version}`);
for (const group of GROUPS) {
	const count = (list) => list.filter((entry) => entry.group === group.key).length;
	const when = group.optIn ? ' (only with --groups)' : group.default ? '' : ' (with --all)';
	console.log(
		`  ${group.key.padEnd(9)} ${String(count(icons)).padStart(4)} icons, ` +
			`${count(excluded)} excluded, ${count(missing)} missing${when}`
	);
}
console.log(`  ${manifest.tags.length} tags (${GROUPS.length} groups and their sub-tags)`);
console.log(`  ${skinTones} skin-tone forms left out`);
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
