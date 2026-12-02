#!/usr/bin/env node
// Emoji icons: adds Google's Noto emoji pictures as icons, each with its tag, through PocketBase's
// API. The six guest groups (animals, plants, food, sports, games, art) come in for guests; with
// --all every other school-appropriate one comes in too, not for guests. See README.md.
//
//   node tools/guest-icons/guest-icons.mjs list [--groups a,b] [--names]
//   node tools/guest-icons/guest-icons.mjs download [--groups a,b]
//   node tools/guest-icons/guest-icons.mjs preview
//   node tools/guest-icons/guest-icons.mjs import <pocketbase-url> [--all | --groups a,b] [--dry-run] [--calendar]
//   node tools/guest-icons/guest-icons.mjs tag <pocketbase-url> [--dry-run]
//
// Node 22 or newer, nothing to install. The pictures (manifest.json) go to png/ next to this file,
// so `import` works without internet once `download` has run.
//
// `import` only ever adds icons. It skips every name that is already there, ignoring upper and
// lower case and spaces around it the way migration 5 compares icon names (PocketBase's unique
// name index ignores case too). So running it again adds nothing, and icons already there (the
// class's own ones too) are never changed. Each icon it adds gets its emoji's tag (manifest.json's
// "tags": the most specific one, like Animals › Birds).
// `tag` adds that tag to the icons already there that are named like a picture here, when they
// don't have it; it never takes a tag off, and changes nothing else.
// Both make the tags they need (found again by their key, so a tag renamed on the Icons page is
// still the same tag), each once, and change no tag that is there. Neither logs in: the icons and
// icon_tags collections let anyone add and change them (pocketbase/pb_migrations).
import { mkdir, open, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { nameKey } from './rules.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PNG_DIR = `${HERE}png/`;
const PREVIEW = `${HERE}preview.html`;
const CDN = 'https://fonts.gstatic.com/s/e/notoemoji/latest';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const USAGE = `usage:
  node tools/guest-icons/guest-icons.mjs list [--groups a,b] [--names]
  node tools/guest-icons/guest-icons.mjs download [--groups a,b]
  node tools/guest-icons/guest-icons.mjs preview
  node tools/guest-icons/guest-icons.mjs import <pocketbase-url> [--all | --groups a,b] [--dry-run] [--calendar]
  node tools/guest-icons/guest-icons.mjs tag <pocketbase-url> [--dry-run]

  <pocketbase-url>: http://127.0.0.1:8090 on the classroom server or a laptop, http://meet.lan on
                    the Pi's network
  --all: import every group but flags (without it: animals, plants, food, sports, games and art)
  --groups: some of the groups \`list\` shows, e.g. --groups sports or --groups smileys,flags;
            "all" is every group but flags (download: every group when left out)
  --dry-run: only print what import or tag would change
  --calendar: the icons import adds are offered for the calendar too`;

if (Number(process.versions.node.split('.')[0]) < 22) {
	console.error(`This needs Node 22 or newer; this is Node ${process.version}.`);
	process.exit(2);
}
const manifest = JSON.parse(await readFile(`${HERE}manifest.json`, 'utf8'));
const GROUPS = manifest.groups;
/** The emoji's tags (key, name, parent key, sort), in order: each group's, then its sub-tags. */
const TAGS = manifest.tags;
const TAG = new Map(TAGS.map((tag) => [tag.key, tag]));

/** A problem already explained to the owner: printed without a stack trace. */
class Stop extends Error {}
/** PocketBase didn't answer at all; `problem` says why. */
class Unreachable extends Stop {
	constructor(message, problem) {
		super(message);
		this.problem = problem;
	}
}

/** Each command's options, and whether it takes the PocketBase address. */
const COMMANDS = {
	list: { options: ['--groups', '--names'] },
	download: { options: ['--groups'] },
	preview: { options: [] },
	import: { options: ['--all', '--groups', '--dry-run', '--calendar'], address: true },
	tag: { options: ['--dry-run'], address: true }
};

const [command, ...rest] = process.argv.slice(2);
const options = parseOptions(rest);
if (COMMANDS[command]) {
	const wrong = Object.keys(options).find(
		(name) => name !== 'positional' && !COMMANDS[command].options.includes(name)
	);
	if (wrong) usage(`${wrong} doesn't go with ${command}`);
	if (!COMMANDS[command].address && options.positional.length)
		usage(`unexpected "${options.positional[0]}" after ${command}`);
	if (options['--all'] && options['--groups'])
		usage('use either --all (every group but flags) or --groups, not both');
}

function usage(problem) {
	if (problem) console.error(`${problem}\n`);
	console.error(USAGE);
	process.exit(2);
}

function parseOptions(words) {
	const known = {
		'--all': 'flag',
		'--groups': 'value',
		'--names': 'flag',
		'--dry-run': 'flag',
		'--calendar': 'flag'
	};
	const parsed = { positional: [] };
	for (let i = 0; i < words.length; i++) {
		const [name, inline] = words[i].split(/=(.*)/s);
		if (!name.startsWith('--')) parsed.positional.push(words[i]);
		else if (known[name] === 'flag' && inline === undefined) parsed[name] = true;
		else if (known[name] === 'value') {
			const value = inline ?? words[++i];
			if (!value || value.startsWith('--')) usage(`${name} needs a value`);
			parsed[name] = value;
		} else usage(`unknown option "${words[i]}"`);
	}
	return parsed;
}

/**
 * The groups --all or --groups names, or `fallback`'s. "all" (and --all) is every group but the
 * opt-in ones (flags), which come only by name: --groups all,flags is every group.
 */
function chosenGroups(fallback) {
	if (options['--all']) return GROUPS.filter((group) => !group.optIn);
	const value = options['--groups'];
	if (!value) return GROUPS.filter(fallback);
	const keys = value
		.split(',')
		.map((word) => word.trim().toLowerCase())
		.filter(Boolean);
	if (!keys.length) usage('--groups needs a value');
	for (const key of keys)
		if (key !== 'all' && !GROUPS.some((group) => group.key === key))
			usage(`no group "${key}": the groups are ${GROUPS.map((group) => group.key).join(', ')}`);
	return GROUPS.filter(
		(group) => keys.includes(group.key) || (keys.includes('all') && !group.optIn)
	);
}

const iconsOf = (groups) =>
	manifest.icons.filter((icon) => groups.some((group) => group.key === icon.group));
const iconsIn = (group) => manifest.icons.filter((icon) => icon.group === group.key);
const iconsTagged = (tag) => manifest.icons.filter((icon) => icon.tag === tag.key);
/** A group's tags: its own, then its sub-tags. */
const tagsOf = (group) => TAGS.filter((tag) => tag.key === group.key || tag.parent === group.key);
/** "Animals › Birds", "Games & toys": a tag's name as the Icons page's tag search shows it. */
const tagLabel = (tag) => (tag.parent ? `${TAG.get(tag.parent).name} › ${tag.name}` : tag.name);
const groupOf = (icon) => GROUPS.find((group) => group.key === icon.group);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
/** When import adds a group: "yes" (no options needed), "with --all" or "only with --groups x". */
const whenAdded = (group) =>
	group.default ? 'yes' : group.optIn ? `only with --groups ${group.key}` : 'with --all';

// --- list ---------------------------------------------------------------------------------------

async function list() {
	const groups = chosenGroups(() => true);
	console.log(`Google Noto emoji for the Icons page, from ${manifest.emojiTest.split(',')[0]}`);
	console.log(`${manifest.license}\n`);
	console.log('group      icons  downloaded  for guests  import adds it');
	for (const group of groups) {
		const icons = iconsIn(group);
		const downloaded = (await Promise.all(icons.map(hasPicture))).filter(Boolean).length;
		console.log(
			`${group.key.padEnd(9)}  ${String(icons.length).padStart(5)}  ${`${downloaded} of ${icons.length}`.padEnd(10)}  ` +
				`${(group.forGuests ? 'yes' : 'no').padEnd(10)}  ${whenAdded(group)}`
		);
	}
	const defaults = iconsOf(GROUPS.filter((group) => group.default)).length;
	const all = iconsOf(GROUPS.filter((group) => !group.optIn)).length;
	console.log(
		`\nimport adds up to ${defaults} icons, or ${all} with --all (fewer when some names are already there).`
	);
	console.log(
		'\nEach icon comes with one tag on the Icons page: its sub-tag, or its group when it has none.'
	);
	for (const group of groups) {
		const [own, ...subTags] = tagsOf(group);
		const counts = subTags.map((tag) => `${tag.name} ${iconsTagged(tag).length}`);
		if (iconsTagged(own).length) counts.push(`just ${own.name} ${iconsTagged(own).length}`);
		console.log(`  ${own.name}: ${subTags.length ? counts.join(', ') : 'no sub-tags'}`);
	}
	const left = (entries) =>
		[...new Set(entries.map((entry) => entry.reason))]
			.map(
				(reason) =>
					`  - ${reason}: ${entries
						.filter((e) => e.reason === reason)
						.map((e) => e.name)
						.join(', ')}`
			)
			.join('\n');
	console.log(`\n${manifest.skinTones}`);
	if (manifest.excluded.length)
		console.log(`Left out (${manifest.excluded.length}), and why:\n${left(manifest.excluded)}`);
	if (manifest.missing.length)
		console.log(
			`Not on Noto yet (${manifest.missing.length}): ${manifest.missing.map((e) => e.name).join(', ')}.`
		);
	if (options['--names']) {
		for (const group of groups) {
			console.log(`\n${group.label} (${group.key}, ${iconsIn(group).length}):`);
			for (const tag of tagsOf(group)) {
				const names = iconsTagged(tag).map((icon) =>
					icon.cldr ? `${icon.name} (Unicode: ${icon.cldr})` : icon.name
				);
				if (names.length) console.log(`  ${tagLabel(tag)} (${names.length}): ${names.join(', ')}`);
			}
		}
	} else console.log('Add --names to see every name, by tag.');
}

// --- download -----------------------------------------------------------------------------------

async function download() {
	const icons = iconsOf(chosenGroups(() => true));
	const { got, bytes, failed } = await downloadPictures(icons);
	const there = icons.length - got - failed.length;
	console.log(
		`Downloaded ${plural(got, 'picture')} (${megabytes(bytes)}), ${there} already in png/, ` +
			`${failed.length} couldn't be downloaded.`
	);
	let size = 0;
	for (const icon of icons)
		size += await stat(PNG_DIR + icon.file).then(
			(s) => s.size,
			() => 0
		);
	console.log(`The ${plural(icons.length, 'picture')} take ${megabytes(size)} in png/.`);
	for (const { icon, reason } of failed)
		console.log(`  couldn't get ${icon.name} (${icon.file}): ${reason}`);
	if (failed.length) {
		console.log('Run download again to try those once more.');
		process.exitCode = 1;
	}
}

/** Whether png/ has the icon's picture (a file that starts like a PNG). */
async function hasPicture(icon) {
	let file;
	try {
		file = await open(PNG_DIR + icon.file);
		const head = Buffer.alloc(8);
		const { bytesRead } = await file.read(head, 0, 8, 0);
		return bytesRead === 8 && head.equals(PNG_SIGNATURE);
	} catch {
		return false;
	} finally {
		await file?.close();
	}
}

/**
 * Downloads the pictures png/ doesn't have yet (or has a broken copy of) from Noto's CDN, 6 at a
 * time; each one gets a second try.
 */
async function downloadPictures(icons) {
	const needed = [];
	for (const icon of icons) if (!(await hasPicture(icon))) needed.push(icon);
	if (needed.length === 0) return { got: 0, bytes: 0, failed: [] };
	await mkdir(PNG_DIR, { recursive: true });
	console.log(`Downloading ${plural(needed.length, 'picture')} from ${new URL(CDN).host}...`);
	let got = 0;
	let total = 0;
	const failed = [];
	await eachAtOnce(needed, 6, async (icon) => {
		let saved = false;
		let reason = 'unknown problem';
		for (let attempt = 0; attempt < 2 && !saved; attempt++) {
			if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000));
			try {
				const response = await fetch(`${CDN}/${icon.file.replace(/\.png$/, '')}/512.png`, {
					signal: AbortSignal.timeout(30_000)
				});
				if (!response.ok) {
					reason = `HTTP ${response.status}`;
					continue;
				}
				const bytes = Buffer.from(await response.arrayBuffer());
				if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
					reason = 'what came back is not a PNG picture';
					continue;
				}
				// Written whole, then renamed: an interrupted download leaves no half picture.
				await writeFile(`${PNG_DIR}${icon.file}.part`, bytes);
				await rename(`${PNG_DIR}${icon.file}.part`, PNG_DIR + icon.file);
				saved = true;
				total += bytes.length;
			} catch (error) {
				reason = networkProblem(error);
			}
		}
		if (!saved) failed.push({ icon, reason });
		else if (++got % 100 === 0) console.log(`  ${got} of ${needed.length}`);
	});
	return { got, bytes: total, failed };
}

/** Runs `job` for each item, `width` at a time. */
async function eachAtOnce(items, width, job) {
	let next = 0;
	const worker = async () => {
		while (next < items.length) await job(items[next++]);
	};
	await Promise.all(Array.from({ length: width }, worker));
}

/**
 * What went wrong with a fetch that didn't get an answer, in words (never empty). Node gives the
 * reason as a code on the error's cause, or on each address it tried (an AggregateError with an
 * empty message), or as the error's name for a timeout.
 */
function networkProblem(error) {
	const cause = error?.cause ?? error;
	const tries = Array.isArray(cause?.errors) ? cause.errors : [];
	const codes = [cause?.code, error?.code, cause?.name, error?.name, ...tries.map((e) => e?.code)];
	const has = (...wanted) => codes.some((code) => wanted.includes(code));
	if (has('ECONNREFUSED')) return 'nothing answered there (connection refused)';
	if (has('ENOTFOUND', 'EAI_AGAIN'))
		return "this computer couldn't find that address (no internet, or not on that network?)";
	if (has('ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN', 'EADDRNOTAVAIL'))
		return 'this computer has no way to that address (no internet, or not on that network?)';
	if (has('TimeoutError', 'UND_ERR_CONNECT_TIMEOUT', 'ETIMEDOUT')) return 'no answer in time';
	if (has('ECONNRESET', 'UND_ERR_SOCKET', 'EPIPE')) return 'the connection was cut off';
	const message =
		[cause?.message, ...tries.map((e) => e?.message), error?.message]
			.map((text) => String(text ?? '').trim())
			.find(Boolean) ??
		codes.find((code) => typeof code === 'string') ??
		'an unknown network problem';
	if (/SSL|TLS|certificate/i.test(`${codes.join(' ')} ${message}`))
		return `a secure (https) connection didn't work (${message.split('\n')[0]})`;
	return message;
}

// --- preview ------------------------------------------------------------------------------------

async function preview() {
	const escape = (text) =>
		String(text).replace(
			/[&<>"]/g,
			(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
		);
	let downloaded = 0;
	const sections = [];
	for (const group of GROUPS) {
		const parts = [];
		for (const tag of tagsOf(group)) {
			const cards = [];
			for (const icon of iconsTagged(tag)) {
				const have = await hasPicture(icon);
				if (have) downloaded++;
				const picture = have
					? `<img src="png/${escape(icon.file)}" alt="" loading="lazy" width="96" height="96">`
					: '<span class="none">not downloaded</span>';
				const note = icon.cldr ? `<small>Unicode: ${escape(icon.cldr)}</small>` : '';
				cards.push(
					`<figure>${picture}<figcaption>${escape(icon.name)}${note}</figcaption></figure>`
				);
			}
			if (!cards.length) continue;
			// a group without sub-tags: no heading of its own
			const heading =
				tagsOf(group).length === 1
					? ''
					: `<h3>${escape(tagLabel(tag))} (${cards.length})${tag.parent ? '' : ' <small>no sub-tag</small>'}</h3>\n`;
			parts.push(`${heading}<div class="grid">\n${cards.join('\n')}\n</div>`);
		}
		const count = iconsIn(group).length;
		const guests = group.forGuests ? 'for guests' : 'not for guests';
		const when = group.default
			? 'import adds it'
			: group.optIn
				? `only with --groups ${group.key}`
				: 'with --all';
		sections.push(
			`<h2 id="group-${group.key}">${escape(group.label)} (${count}) <small>${group.key}: ${guests}, ${when}</small></h2>\n` +
				parts.join('\n')
		);
	}
	const left = (entries) =>
		entries
			.map(
				(entry) =>
					`<li>${escape(entry.emoji)} ${escape(entry.name)} <small>(${escape(entry.group)}: ${escape(entry.reason)})</small></li>`
			)
			.join('\n');
	const nav = GROUPS.map((group) => `<a href="#group-${group.key}">${escape(group.label)}</a>`);
	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Emoji icons: Google Noto emoji</title>
<style>
	body { font-family: system-ui, sans-serif; margin: 1.5rem; color: #222; }
	nav a { margin-right: 0.75rem; }
	h2 { margin-top: 2rem; border-bottom: 1px solid #ccc; }
	h2 small, h3 small, li small { font-weight: normal; color: #666; }
	h3 { margin: 1.25rem 0 0.5rem; font-size: 1rem; color: #444; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 0.75rem; }
	figure { margin: 0; text-align: center; }
	img, .none { display: block; margin: 0 auto 0.25rem; width: 96px; height: 96px; }
	.none { line-height: 96px; font-size: 0.75rem; color: #999; background: #f3f3f3; }
	figcaption small { display: block; color: #888; font-size: 0.7rem; }
	ul.left { columns: 3 20rem; }
</style>
</head>
<body>
<h1>Emoji icons: Google Noto emoji</h1>
<p>${manifest.icons.length} pictures, ${downloaded} downloaded. ${escape(manifest.license)}.
Import adds the six guest groups (for guests); <code>--all</code> adds every group but flags (the
others not for guests), and <code>--groups</code> the ones it names. It skips any name the Icons page
already has. Each picture comes with the tag it is under here (like Animals › Birds).</p>
<nav>${nav.join(' ')} <a href="#left-out">Left out</a> <a href="#kept">Kept</a></nav>
${sections.join('\n')}
<h2 id="left-out">Left out (${manifest.excluded.length})</h2>
<p>${escape(manifest.skinTones)}</p>
<ul class="left">${left(manifest.excluded) || '<li>none</li>'}</ul>
<h2 id="kept">Judgement calls kept (${manifest.kept.length})</h2>
<ul class="left">${left(manifest.kept) || '<li>none</li>'}</ul>
<h2>Not on Noto yet (${manifest.missing.length})</h2>
<ul class="left">${left(manifest.missing) || '<li>none</li>'}</ul>
</body>
</html>
`;
	await writeFile(PREVIEW, html);
	console.log(`Wrote ${PREVIEW} (${downloaded} of ${manifest.icons.length} pictures downloaded).`);
	console.log('Open it in a web browser to look at the pictures.');
	if (downloaded < manifest.icons.length) console.log('Run download first to see them all.');
}

// --- import -------------------------------------------------------------------------------------

async function importIcons() {
	const base = addressOption('import');
	const dryRun = !!options['--dry-run'];
	const groups = chosenGroups((group) => group.default);
	const icons = iconsOf(groups);
	console.log(
		`${dryRun ? 'Dry run: nothing is changed. ' : ''}PocketBase ${base}, groups ${groups.map((group) => group.key).join(', ')} (${icons.length} icons).`
	);

	const existing = await existingNames(base);
	await checkVersion(base);
	const tags = (await hasTags(base)) ? await TagMaker.open(base, dryRun) : null;
	const toAdd = [];
	let skipped = 0;
	for (const icon of icons) {
		const there =
			existing.get(nameKey(icon.name)) ?? (icon.cldr && existing.get(nameKey(icon.cldr)));
		if (there === undefined) toAdd.push(icon);
		else {
			skipped++;
			if (there !== icon.name) console.log(`  skipping ${icon.name}: already there as "${there}"`);
		}
	}
	console.log(
		`It has ${plural(existing.size, 'icon')} now; ${skipped} of the ${icons.length} names are already there.`
	);

	const noTags =
		"This PocketBase's icons have no tags yet (its Morning Meeting is from before them): the " +
		'icons are added without tags. After the update, run tag to fill them in.';
	if (!tags && dryRun) console.log(noTags);

	const needed = [];
	for (const icon of toAdd) if (!(await hasPicture(icon))) needed.push(icon);
	const forGuests = toAdd.filter((icon) => groupOf(icon).forGuests).length;
	const uses = (guests) =>
		[guests ? 'for guests' : 'not for guests', options['--calendar'] && 'for the calendar']
			.filter(Boolean)
			.join(', ');
	if (dryRun) {
		if (needed.length)
			console.log(
				`It would first download ${plural(needed.length, 'picture')} that png/ doesn't have.`
			);
		if (tags) {
			for (const icon of toAdd) await tags.id(icon.tag);
			tags.report('Would make');
		}
		console.log(
			`\nWould add ${plural(toAdd.length, 'icon')} (${forGuests} for guests, ${toAdd.length - forGuests} not)` +
				`${options['--calendar'] ? ', all for the calendar too' : ''}` +
				`${tags ? ', each with its tag' : ''}:`
		);
		for (const group of groups) {
			const names = toAdd.filter((icon) => icon.group === group.key).map((icon) => icon.name);
			if (names.length)
				console.log(
					`  ${group.label} (${group.key}, ${names.length}, ${uses(group.forGuests)}): ${names.join(', ')}`
				);
		}
		console.log(
			`\nDry run: would add ${toAdd.length}, skip ${skipped} already there` +
				`${tags ? `, make ${plural(tags.made.length, 'tag')}` : ''}. Nothing was changed.`
		);
		return;
	}
	const failed = [];
	if (needed.length) {
		console.log(
			`${plural(needed.length, 'picture')} ${needed.length === 1 ? "isn't" : "aren't"} in png/ yet: downloading first.`
		);
		const result = await downloadPictures(needed);
		for (const { icon, reason } of result.failed)
			failed.push({ icon, reason: `couldn't download its picture: ${reason}` });
	}
	const noPicture = new Set(failed.map(({ icon }) => icon));
	const order = toAdd.filter((icon) => !noPicture.has(icon));

	let added = 0;
	let addedForGuests = 0;
	let notTried = 0;
	const untagged = []; // { icon, reason }: added without its tag
	const every = order.length > 300 ? 100 : 25;
	for (const [index, icon] of order.entries()) {
		// Each tag is made when its first icon comes in: only the tags this import puts icons in.
		const tagId = tags ? await tags.id(icon.tag) : null;
		let withoutTag = tags && !tagId ? tags.problems.get(icon.tag) : ''; // why, when it has none
		let outcome;
		if (tags?.stopped) outcome = { stop: true, reason: tags.stopped };
		else {
			outcome = await createIcon(base, icon, tagId ? [tagId] : []);
			if (outcome.tagGone) {
				// deleted on the Icons page since it was found or made: made again, as import makes the
				// tags of the icons it adds; still gone, the icon comes in without it
				const again = await tags.idAgain(icon.tag);
				if (tags.stopped) outcome = { stop: true, reason: tags.stopped };
				else {
					if (again) outcome = await createIcon(base, icon, [again]);
					if (!again || outcome.tagGone) {
						withoutTag = tags.problems.get(icon.tag) ?? 'its tag was deleted meanwhile';
						outcome = await createIcon(base, icon, []);
					}
				}
			}
		}
		if (outcome.ok) {
			added++;
			if (groupOf(icon).forGuests) addedForGuests++;
			if (withoutTag) untagged.push({ icon, reason: withoutTag });
		} else if (outcome.notUnique) {
			skipped++;
			console.log(`  skipping ${icon.name}: someone added it meanwhile`);
		} else if (outcome.stop) {
			failed.push({ icon, reason: outcome.reason });
			notTried = order.length - index - 1;
			console.log(`Stopped: ${outcome.reason}`);
			break;
		} else failed.push({ icon, reason: outcome.reason });
		if (added > 0 && outcome.ok && added % every === 0)
			console.log(`  added ${added} of ${order.length}`);
	}

	if (tags) tags.report('Made');
	console.log(
		`\nAdded ${plural(added, 'icon')} (${addedForGuests} for guests, ${added - addedForGuests} not), ` +
			`skipped ${skipped} (already there), ${failed.length} failed` +
			(notTried ? `, ${notTried} not tried.` : '.')
	);
	for (const { icon, reason } of failed) console.log(`  failed: ${icon.name}: ${reason}`);
	if (untagged.length) {
		console.log(
			`${plural(untagged.length, 'icon')} came in without ${untagged.length === 1 ? 'its tag' : 'their tags'}:`
		);
		for (const reason of new Set(untagged.map((entry) => entry.reason))) {
			const names = untagged
				.filter((entry) => entry.reason === reason)
				.map(({ icon }) => icon.name);
			console.log(`  ${names.join(', ')}: ${reason}`);
		}
		console.log('Run tag to add them once that is fixed.');
		process.exitCode = 1;
	}
	if (failed.length || notTried) {
		console.log('Run import again to add the rest: it skips the ones already added.');
		process.exitCode = 1;
	}
	if (!tags) console.log(noTags);
	if (added > addedForGuests)
		console.log(
			"The ones not for guests aren't offered on the guest screen. To offer some: on the " +
				'Icons page, Select, pick them, then Guests on.'
		);
	if (added)
		console.log('Remove any you dislike on the Icons page (Delete, or switch Guests off).');
}

/** The PocketBase address after `command`, as its base URL; refuses anything more. */
function addressOption(name) {
	const [address, extra] = options.positional;
	if (!address) usage(`${name} needs the PocketBase address, e.g. http://127.0.0.1:8090`);
	if (extra) usage(`unexpected "${extra}"`);
	return pocketbaseBase(address);
}

/** "meet.lan", "http://meet.lan/", "http://meet.lan/api" and "http://meet.lan/_/" -> "http://meet.lan". */
function pocketbaseBase(address) {
	const text = /^https?:\/\//i.test(address.trim()) ? address.trim() : `http://${address.trim()}`;
	let url;
	try {
		url = new URL(text);
	} catch {
		usage(`"${address}" isn't a web address, e.g. http://meet.lan`);
	}
	const path = url.pathname.replace(/\/+$/, '').replace(/\/(api|_)$/, '');
	return `${url.origin}${path}`;
}

/** Sends a request to PocketBase; returns its status and JSON answer, or stops if it can't. */
async function pocketbase(base, path, init = {}) {
	let response;
	let text;
	try {
		response = await fetch(base + path, { ...init, signal: AbortSignal.timeout(30_000) });
		text = await response.text(); // can fail too, when the connection drops halfway
	} catch (error) {
		const problem = networkProblem(error);
		const hint = problem.startsWith('a secure (https)')
			? `Try ${base.replace(/^https:/, 'http:')} (http, not https).`
			: 'Is PocketBase running, and is the address right?';
		throw new Unreachable(`Can't reach PocketBase at ${base}: ${problem}. ${hint}`, problem);
	}
	try {
		return { status: response.status, json: JSON.parse(text) };
	} catch {
		return { status: response.status, json: null }; // not PocketBase's answer (a proxy's page?)
	}
}

/** Every icon name there now: lower-case-and-trimmed name -> the name as written. */
async function existingNames(base) {
	const names = new Map();
	for (const item of await listIcons(base, 'name'))
		if (!names.has(nameKey(item.name))) names.set(nameKey(item.name), item.name);
	return names;
}

/** Every icon there now, with these fields (e.g. "id,name"); stops if PocketBase can't list them. */
const listIcons = (base, fields) => listRecords(base, 'icons', fields);

/** Every record of a collection, with these fields; stops if PocketBase can't list them. */
async function listRecords(base, collection, fields) {
	const items = [];
	for (let page = 1; ; page++) {
		let answer;
		try {
			answer = await pocketbase(
				base,
				// sorted by id: unique, so no record falls between two pages
				`/api/collections/${collection}/records?page=${page}&perPage=500&fields=${fields}&sort=id`
			);
		} catch (error) {
			if (error instanceof Unreachable) throw new Stop(`${error.message} Nothing was changed.`);
			throw error;
		}
		const { status, json } = answer;
		if (!json && status >= 502 && status <= 504)
			throw new Stop(
				`${base} answered, but not PocketBase behind it (HTTP ${status}). ` +
					'Is PocketBase running? Nothing was changed.'
			);
		if (!json)
			throw new Stop(
				`${base} answered HTTP ${status} with something that isn't PocketBase's. ` +
					"Is that Morning Meeting's PocketBase address? Nothing was changed."
			);
		if (status === 404)
			throw new Stop(
				`${base} has no ${collection} collection: is it Morning Meeting's PocketBase? Nothing was changed.`
			);
		if (status !== 200)
			throw new Stop(
				`Couldn't list the ${collection}: HTTP ${status} ${json.message ?? ''}. Nothing was changed.`
			);
		if (!Array.isArray(json.items) || !Number.isInteger(json.totalPages))
			throw new Stop(
				`${base} answered with something that isn't PocketBase's list of ${collection}. ` +
					"Is that Morning Meeting's PocketBase address? Nothing was changed."
			);
		items.push(...json.items);
		if (page >= json.totalPages) return items;
	}
}

/**
 * The HTTP status of listing the icons with this filter. PocketBase refuses a filter on a field the
 * collection doesn't have (HTTP 400), so this tells which fields the icons have.
 */
async function filterStatus(base, filter) {
	try {
		const query = `perPage=1&fields=id&filter=${encodeURIComponent(filter)}`;
		return (await pocketbase(base, `/api/collections/icons/records?${query}`)).status;
	} catch (error) {
		if (error instanceof Unreachable) throw new Stop(`${error.message} Nothing was changed.`);
		throw error;
	}
}

/**
 * Stops unless the icons are this version's: a name and a picture, with the Guests switch. Before
 * the update (DEPLOY.md), icons also need an emoji, so PocketBase would refuse every one.
 */
async function checkVersion(base) {
	const update =
		'Update Morning Meeting there first (DEPLOY.md), then run this again. Nothing was changed.';
	if ((await filterStatus(base, "emoji != ''")) === 200)
		throw new Stop(`${base} has the older icons, which need an emoji. ${update}`);
	if ((await filterStatus(base, 'for_guests = true')) !== 200)
		throw new Stop(`${base} has no Guests switch on its icons. ${update}`);
}

/**
 * Whether this PocketBase has the icon tags (migration 1795344915_icon_tags.js): the icon_tags
 * collection, and the icons' tags.
 */
async function hasTags(base) {
	let answer;
	try {
		answer = await pocketbase(base, '/api/collections/icon_tags/records?perPage=1&fields=id');
	} catch (error) {
		if (error instanceof Unreachable) throw new Stop(`${error.message} Nothing was changed.`);
		throw error;
	}
	if (answer.status !== 200 || !Array.isArray(answer.json?.items)) return false;
	return (await filterStatus(base, 'tags:length > 0')) === 200;
}

/**
 * The emoji's tags in one PocketBase. `id(key)` finds a tag by its key (so a tag renamed on the
 * Icons page is still found), or makes it, its group's tag first: each once. It never changes a
 * tag that is there. A dry run only notes what it would make.
 *
 * A tag's name is unique ignoring case. When the name is taken by another tag (one of the
 * teachers' own, say), the tool's tag gets "<name> (emoji)" instead, and the other is left alone.
 * When a sub-tag's group tag has become a sub-tag itself (tags go one level deep), the sub-tag is
 * made top-level.
 */
class TagMaker {
	static async open(base, dryRun) {
		return new TagMaker(base, dryRun, await listRecords(base, 'icon_tags', TAG_FIELDS));
	}

	constructor(base, dryRun, records) {
		this.base = base;
		this.dryRun = dryRun;
		this.byKey = new Map(); // key -> record
		this.byId = new Map(); // id -> record
		this.names = new Map(); // nameKey(name) -> the name, of every tag
		for (const record of records) this.know(record);
		/** The tags it made (or would make): { tag (the manifest's), record, note }. */
		this.made = [];
		/** key -> why that tag couldn't be made (its icons come without it). */
		this.problems = new Map();
		/** Why it stopped: PocketBase stopped answering, or refuses everything. '' while it goes on. */
		this.stopped = '';
	}

	know(record) {
		this.byId.set(record.id, record);
		if (record.key) this.byKey.set(record.key, record);
		this.names.set(nameKey(record.name), record.name);
	}

	/** "Animals › Birds", with the names the tags have in this PocketBase. */
	label(key) {
		const record = this.byKey.get(key);
		if (!record) return tagLabel(TAG.get(key));
		const parent = this.byId.get(record.parent);
		return parent ? `${parent.name} › ${record.name}` : record.name;
	}

	/** The id of the tag with this key, made if missing; null when it can't be (see problems). */
	async id(key) {
		const known = this.byKey.get(key);
		if (known) return known.id;
		if (this.stopped || this.problems.has(key)) return null;
		const tag = TAG.get(key);
		let parent = '';
		let note = '';
		if (tag.parent) {
			const parentId = await this.id(tag.parent);
			if (!parentId) {
				if (!this.stopped)
					this.problems.set(key, `its group's tag (${TAG.get(tag.parent).name}) couldn't be made`);
				return null;
			}
			const parentRecord = this.byId.get(parentId);
			if (parentRecord.parent)
				note =
					`made top-level: its group's tag "${parentRecord.name}" is a sub-tag now, ` +
					'and tags go one level deep';
			else parent = parentId;
		}
		const outcome = this.dryRun
			? { record: { id: `(new ${key})`, name: this.freeName(tag.name), key, parent } }
			: await this.create(tag, parent);
		if (outcome.stop) {
			this.stopped = outcome.reason;
			return null;
		}
		if (outcome.reason) {
			this.problems.set(key, `its tag ${tagLabel(tag)} couldn't be made: ${outcome.reason}`);
			return null;
		}
		this.know(outcome.record);
		if (outcome.theirs) return outcome.record.id; // made meanwhile, by someone else
		if (outcome.record.name !== tag.name)
			note = [
				note,
				`another tag is named "${this.names.get(nameKey(tag.name)) ?? tag.name}" ` +
					'(rename either on the Icons page)'
			]
				.filter(Boolean)
				.join('; ');
		this.made.push({ tag, record: outcome.record, note });
		return outcome.record.id;
	}

	/** The tag's name, or "<name> (emoji)", "<name> (emoji 2)"... when another tag has it. */
	freeName(name) {
		const tries = [name, `${name} (emoji)`];
		for (let n = 2; n <= 9; n++) tries.push(`${name} (emoji ${n})`);
		return tries.find((each) => each.length <= 40 && !this.names.has(nameKey(each))) ?? name;
	}

	/** Makes the tag; returns its record, or a reason (`stop`: the next ones would fail too). */
	async create(tag, parent) {
		for (let attempt = 0; attempt < 3; attempt++) {
			const body = { name: this.freeName(tag.name), key: tag.key, parent, sort: tag.sort };
			let answer;
			try {
				answer = await pocketbase(
					this.base,
					`/api/collections/icon_tags/records?fields=${TAG_FIELDS}`,
					{
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify(body)
					}
				);
			} catch (error) {
				if (error instanceof Unreachable)
					return { stop: true, reason: `PocketBase stopped answering: ${error.problem}` };
				throw error;
			}
			const { status, json } = answer;
			if (!json || typeof json !== 'object')
				return { stop: true, reason: `HTTP ${status} (not PocketBase's answer)` };
			if (status === 200) return { record: json };
			const taken = (field) => json.data?.[field]?.code === 'validation_not_unique';
			if (status === 400 && (taken('key') || taken('name'))) {
				// someone made a tag meanwhile: this one (its key), or one with its name
				const again = await this.reload();
				if (again.stop) return again;
				const theirs = this.byKey.get(tag.key);
				if (theirs) return { record: theirs, theirs: true };
				continue;
			}
			return problemOf(answer, [401, 403, 404]);
		}
		return { reason: `its name "${tag.name}" stayed taken` };
	}

	/**
	 * Lists the tags again, as they are now: after someone else made one, or deleted one (which
	 * id() then makes again). Returns { stop, reason } when PocketBase can't list them.
	 */
	async reload() {
		let records;
		try {
			records = await listRecords(this.base, 'icon_tags', TAG_FIELDS);
		} catch (error) {
			if (!(error instanceof Stop)) throw error;
			this.stopped = error.message.replace(/ Nothing was changed\.$/, '');
			return { stop: true, reason: this.stopped };
		}
		this.byKey.clear();
		this.byId.clear();
		this.names.clear();
		for (const record of records) this.know(record);
		return {};
	}

	/**
	 * The id of the tag with this key, after one an icon was given turned out deleted (on the
	 * Icons page, meanwhile): the tags listed again, and that one made again. Null when it can't be.
	 */
	async idAgain(key) {
		if ((await this.reload()).stop) return null;
		return this.id(key);
	}

	/** Prints the tags it made, or `verb` ("Would make") them. */
	report(verb) {
		if (!this.made.length) {
			console.log(`${verb} no tags: the ones needed are there already.`);
			return;
		}
		// a tag deleted meanwhile and made again counts once
		const made = [...new Map(this.made.map((entry) => [entry.tag.key, entry])).values()].sort(
			(x, y) => x.tag.sort - y.tag.sort
		);
		console.log(
			`${verb} ${plural(made.length, 'tag')}: ${made.map(({ tag }) => this.label(tag.key)).join(', ')}.`
		);
		for (const { tag, note } of made) if (note) console.log(`  ${this.label(tag.key)}: ${note}`);
	}
}
const TAG_FIELDS = 'id,name,key,parent';

/** PocketBase's refusal in words: { reason, stop } (`stop` for the statuses in `stopping`). */
function problemOf({ status, json }, stopping) {
	if (!json || typeof json !== 'object')
		return { reason: `HTTP ${status} (not PocketBase's answer)`, stop: true };
	const details = Object.entries(json.data ?? {})
		.map(([name, about]) => `${name}: ${about?.message ?? about}`)
		.join('; ');
	const reason = `PocketBase said HTTP ${status} ${json.message ?? ''}${details ? ` (${details})` : ''}`;
	return { reason, stop: stopping.includes(status) };
}

/**
 * Adds one icon: for guests when its group is, for the calendar with --calendar, with these tags
 * (ids). `stop`: the next ones would fail the same way; `tagGone`: a tag isn't there any more.
 */
async function createIcon(base, icon, tagIds) {
	let picture;
	try {
		picture = await readFile(PNG_DIR + icon.file);
	} catch (error) {
		return { reason: `couldn't read its picture ${icon.file} in png/ (${error.code ?? error})` };
	}
	const form = new FormData();
	form.set('name', icon.name);
	form.set('for_guests', groupOf(icon).forGuests ? 'true' : 'false');
	form.set('for_calendar', options['--calendar'] ? 'true' : 'false');
	for (const id of tagIds) form.append('tags', id);
	form.set('image', new Blob([picture], { type: 'image/png' }), icon.file);
	let answer;
	try {
		answer = await pocketbase(base, '/api/collections/icons/records?fields=id', {
			method: 'POST',
			body: form
		});
	} catch (error) {
		if (error instanceof Unreachable)
			return { stop: true, reason: `PocketBase stopped answering: ${error.problem}` };
		throw error;
	}
	const { status, json } = answer;
	if (!json || typeof json !== 'object')
		// Something in front of PocketBase answered: e.g. the Pi's proxy saying PocketBase is down
		// (502), or refusing the upload (413). It would answer the next ones the same way.
		return { reason: `HTTP ${status} (not PocketBase's answer)`, stop: true };
	if (status === 200) return { ok: true };
	if (status === 400 && json.data?.name?.code === 'validation_not_unique')
		return { notUnique: true };
	if (status === 400 && json.data?.tags && tagIds.length) return { tagGone: true };
	return problemOf(answer, [401, 403, 404]);
}

// --- tag ----------------------------------------------------------------------------------------

/**
 * Adds its emoji's tag to every icon named like a picture here (compared as import's skip does,
 * so the ones an earlier import added, also before the tags) that doesn't have it. It never takes
 * a tag off and changes nothing else: an icon's other tags, the teachers' own too, stay.
 */
async function tagIcons() {
	const base = addressOption('tag');
	const dryRun = !!options['--dry-run'];
	console.log(
		`${dryRun ? 'Dry run: nothing is changed. ' : ''}PocketBase ${base}: the tags of the emoji icons.`
	);
	const icons = await listIcons(base, 'id,name,tags');
	await checkVersion(base);
	if (!(await hasTags(base)))
		throw new Stop(
			`${base}'s icons have no tags yet (its Morning Meeting is from before them). ` +
				'Update Morning Meeting there first (DEPLOY.md), then run tag again. Nothing was changed.'
		);
	const tags = await TagMaker.open(base, dryRun);

	const byName = new Map();
	for (const icon of manifest.icons)
		for (const name of [icon.name, icon.cldr])
			if (name && !byName.has(nameKey(name))) byName.set(nameKey(name), icon);
	const plan = [];
	let hadIt = 0;
	let notEmoji = 0;
	for (const record of icons) {
		const icon = byName.get(nameKey(record.name));
		if (!icon) notEmoji++;
		else if ((record.tags ?? []).includes(tags.byKey.get(icon.tag)?.id)) hadIt++;
		else plan.push({ record, icon });
	}
	// in the tags' order, so a group's tag is made before its sub-tags, and the counts read well
	plan.sort((a, b) => TAG.get(a.icon.tag).sort - TAG.get(b.icon.tag).sort);
	const leftAlone = (gone = 0) =>
		`${hadIt} already had their tag, ${notEmoji} ${notEmoji === 1 ? "isn't" : "aren't"} named like ` +
		'a Google emoji here (your own pictures: give them tags on the Icons page)' +
		(gone ? `, ${gone} deleted meanwhile` : '');
	const byTag = (entries) =>
		TAGS.map((tag) => [tag, entries.filter((entry) => entry.icon.tag === tag.key)]).filter(
			([, list]) => list.length
		);
	console.log(`It has ${plural(icons.length, 'icon')}.`);

	if (dryRun) {
		for (const { icon } of plan) await tags.id(icon.tag);
		tags.report('Would make');
		console.log(`\nWould add a tag to ${plural(plan.length, 'icon')}:`);
		for (const [tag, list] of byTag(plan)) {
			const names = list.map(({ record }) => record.name).sort((a, b) => a.localeCompare(b));
			console.log(`  ${tags.label(tag.key)} (${list.length}): ${names.join(', ')}`);
		}
		console.log(`Left alone: ${leftAlone()}.`);
		console.log(
			`\nDry run: would tag ${plan.length}, make ${plural(tags.made.length, 'tag')}. Nothing was changed.`
		);
		return;
	}

	const done = [];
	const failed = [];
	let gone = 0;
	let notTried = 0;
	for (const [index, entry] of plan.entries()) {
		const tagId = await tags.id(entry.icon.tag);
		let outcome = tags.stopped
			? { stop: true, reason: tags.stopped }
			: tagId
				? await addTag(base, entry.record.id, tagId)
				: { reason: tags.problems.get(entry.icon.tag) };
		if (outcome.tagGone) {
			// deleted on the Icons page meanwhile: made again once (tag puts the emoji's tags back)
			const again = await tags.idAgain(entry.icon.tag);
			outcome = tags.stopped
				? { stop: true, reason: tags.stopped }
				: again
					? await addTag(base, entry.record.id, again)
					: { reason: tags.problems.get(entry.icon.tag) };
			if (outcome.tagGone) outcome = { reason: 'its tag was deleted meanwhile (run tag again)' };
		}
		if (outcome.ok) done.push(entry);
		else if (outcome.hadIt) hadIt++;
		else if (outcome.gone) gone++;
		else {
			failed.push({ record: entry.record, reason: outcome.reason });
			if (outcome.stop) {
				notTried = plan.length - index - 1;
				console.log(`Stopped: ${outcome.reason}`);
				break;
			}
		}
		if (outcome.ok && done.length % 100 === 0) console.log(`  ${done.length} of ${plan.length}`);
	}
	tags.report('Made');
	const counts = byTag(done).map(([tag, list]) => `${tags.label(tag.key)} ${list.length}`);
	console.log(
		`\nTagged ${plural(done.length, 'icon')}${counts.length ? `: ${counts.join(', ')}` : ''}.`
	);
	console.log(`Left alone: ${leftAlone(gone)}.`);
	console.log(`${failed.length} failed${notTried ? `, ${notTried} not tried` : ''}.`);
	for (const { record, reason } of failed) console.log(`  failed: ${record.name}: ${reason}`);
	if (failed.length || notTried) {
		console.log('Run tag again for the rest: it skips the icons that have their tag.');
		process.exitCode = 1;
	}
}

/**
 * Adds the tag to one icon, unless it has it by now (read again just before); its other tags stay
 * (PocketBase's "tags+" adds to them). Returns ok, hadIt, gone (deleted meanwhile), tagGone (the
 * tag was deleted meanwhile), or a reason; `stop`: the next ones would fail the same way.
 */
async function addTag(base, id, tagId) {
	const path = `/api/collections/icons/records/${encodeURIComponent(id)}`;
	try {
		const now = await pocketbase(base, `${path}?fields=tags`);
		if (now.status === 404 && now.json) return { gone: true };
		if (now.status !== 200 || !now.json) return problemOf(now, [401, 403]);
		if ((now.json.tags ?? []).includes(tagId)) return { hadIt: true };
		const answer = await pocketbase(base, `${path}?fields=id`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ 'tags+': [tagId] })
		});
		if (answer.status === 200 && answer.json) return { ok: true };
		if (answer.status === 404 && answer.json) return { gone: true };
		if (answer.status === 400 && answer.json?.data?.tags) return { tagGone: true };
		return problemOf(answer, [401, 403]);
	} catch (error) {
		if (error instanceof Unreachable)
			return { stop: true, reason: `PocketBase stopped answering: ${error.problem}` };
		throw error;
	}
}

// --- run ----------------------------------------------------------------------------------------

try {
	if (command === 'list') await list();
	else if (command === 'download') await download();
	else if (command === 'preview') await preview();
	else if (command === 'import') await importIcons();
	else if (command === 'tag') await tagIcons();
	else usage(command && command !== 'help' ? `unknown command "${command}"` : '');
} catch (error) {
	if (!(error instanceof Stop)) throw error;
	console.error(error.message);
	process.exit(1);
}
