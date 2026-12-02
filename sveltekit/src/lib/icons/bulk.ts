// Changing several icons at once on the Icons page ("Select"): what each action changes, running
// the requests a few at a time, and the words for the outcome. Pure, apart from the runner.
import type { IconRecord } from '#lib/pb/types.ts';
import { joinWords } from './icons.ts';
import { hasTag, tagsOf } from './tags.ts';
import { useOf, type UseField } from './uses.ts';

/** "1 icon", "1,000 icons" (as the toolbar counts them). */
export const iconCount = (n: number) => (n === 1 ? '1 icon' : `${n.toLocaleString('en-US')} icons`);

/** How many requests a bulk change sends at once. */
export const BULK_CONCURRENCY = 6;

export interface SwitchPlan {
	field: UseField;
	value: boolean;
	/** The icons to change. */
	change: IconRecord[];
	/** Already on (or off): nothing to send. */
	already: IconRecord[];
	/** Skipped: Guests needs a picture, and these have none. */
	noPicture: IconRecord[];
}

/** What turning one use on or off for these icons does. */
export function planSwitch(icons: readonly IconRecord[], field: UseField, value: boolean) {
	const plan: SwitchPlan = { field, value, change: [], already: [], noPicture: [] };
	for (const icon of icons) {
		if (!!icon[field] === value) plan.already.push(icon);
		// Guest buttons show the picture (as one switch at a time, which asks for one instead)
		else if (field === 'for_guests' && value && !icon.image) plan.noPicture.push(icon);
		else plan.change.push(icon);
	}
	return plan;
}

export interface TagPlan {
	/** 'add': give them the tag; 'remove': take it off. */
	mode: 'add' | 'remove';
	tag: string;
	/** The icons to change. */
	change: IconRecord[];
	/** Nothing to send: they already have it (add), or don't have it (remove). */
	already: IconRecord[];
}

/**
 * What adding a tag to these icons, or taking it off, does. Only that tag: removing "Animals"
 * leaves "Animals › Birds" on (it is a tag of its own).
 */
export function planTag(icons: readonly IconRecord[], mode: 'add' | 'remove', tag: string) {
	const plan: TagPlan = { mode, tag, change: [], already: [] };
	for (const icon of icons)
		(hasTag(icon, tag) === (mode === 'add') ? plan.already : plan.change).push(icon);
	return plan;
}

/**
 * The tags these icons have, each with how many of them have it, most first (then in `order`,
 * e.g. the tags' list order): what "Remove tag…" offers.
 */
export function tagsOfIcons(
	icons: readonly IconRecord[],
	order: readonly string[] = []
): { id: string; count: number }[] {
	const counts = new Map<string, number>();
	for (const icon of icons)
		for (const id of new Set(tagsOf(icon))) counts.set(id, (counts.get(id) ?? 0) + 1);
	const rank = new Map(order.map((id, index) => [id, index]));
	return [...counts]
		.map(([id, count]) => ({ id, count }))
		.sort(
			(a, b) => b.count - a.count || (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)
		);
}

export type Outcome<T, R> =
	{ item: T; ok: true; value: R } | { item: T; ok: false; error: unknown };

/**
 * Runs `task` for each item, at most `limit` at a time, in order. A failure stops nothing else:
 * every outcome is returned, in the items' order. `onSettled` is told after each one.
 */
export async function runLimited<T, R>(
	items: readonly T[],
	limit: number,
	task: (item: T) => Promise<R>,
	onSettled?: (done: number, total: number) => void
): Promise<Outcome<T, R>[]> {
	const outcomes: Outcome<T, R>[] = new Array(items.length);
	let next = 0;
	let done = 0;
	async function worker() {
		while (next < items.length) {
			const index = next++;
			const item = items[index];
			try {
				outcomes[index] = { item, ok: true, value: await task(item) };
			} catch (error) {
				outcomes[index] = { item, ok: false, error };
			}
			done++;
			onSettled?.(done, items.length);
		}
	}
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	return outcomes;
}

/** "Guests on" / "Calendar off": the action's button and its progress line. */
export function switchActionLabel(field: UseField, value: boolean): string {
	return `${useOf(field).label} ${value ? 'on' : 'off'}`;
}

/** "Turning Guests on: 12 of 48…" */
export function progressText(action: string, done: number, total: number): string {
	return `${action}: ${done} of ${total}…`;
}

/** Why some icons were skipped: "2 skipped: they have no picture, and guest buttons show it." */
export function skippedText(noPicture: number): string {
	if (noPicture === 0) return '';
	return noPicture === 1
		? '1 skipped: it has no picture, and guest buttons show it. Add one with Edit.'
		: `${noPicture} skipped: they have no picture, and guest buttons show it. Add one with Edit.`;
}

/**
 * The message after a bulk switch change: "Guests on for 12 icons." with what was already so,
 * skipped and failed.
 */
export function switchResultText(plan: SwitchPlan, changed: number, failed: number): string {
	const action = switchActionLabel(plan.field, plan.value);
	const parts = [
		changed > 0 ? `${action} for ${iconCount(changed)}.` : `${action}: nothing changed.`
	];
	if (plan.already.length > 0)
		parts.push(
			`${iconCount(plan.already.length)} ${plan.already.length === 1 ? 'was' : 'were'} already ${plan.value ? 'on' : 'off'}.`
		);
	const skipped = skippedText(plan.noPicture.length);
	if (skipped) parts.push(skipped);
	if (failed > 0) parts.push(`${iconCount(failed)} couldn't be changed (see the list).`);
	return parts.join(' ');
}

/** "Adding “Winter”" / "Removing “Winter”": the progress line's action. */
export function tagActionLabel(mode: 'add' | 'remove', label: string): string {
	return `${mode === 'add' ? 'Adding' : 'Removing'} “${label}”`;
}

/**
 * The message after adding a tag to several icons or taking it off: "Added “Winter” to 12 icons."
 * with what already was so, and what failed. `label`: the tag's name ("Animals › Birds").
 */
export function tagResultText(plan: TagPlan, label: string, changed: number, failed: number) {
	const add = plan.mode === 'add';
	const parts = [
		changed > 0
			? add
				? `Added “${label}” to ${iconCount(changed)}.`
				: `Removed “${label}” from ${iconCount(changed)}.`
			: `“${label}”: nothing changed.`
	];
	const already = plan.already.length;
	if (already > 0)
		parts.push(
			add ? `${iconCount(already)} already had it.` : `${iconCount(already)} didn't have it.`
		);
	if (failed > 0) parts.push(`${iconCount(failed)} couldn't be changed (see the list).`);
	return parts.join(' ');
}

/** "Fox, Cat and 3 more": the first names of a list of icons. */
export function someNames(icons: readonly Pick<IconRecord, 'name'>[], max = 3): string {
	if (icons.length <= max) return joinWords(icons.map((icon) => icon.name));
	return `${icons
		.slice(0, max)
		.map((icon) => icon.name)
		.join(', ')} and ${icons.length - max} more`;
}
