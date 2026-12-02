import { describe, expect, it } from 'vitest';
import type { IconRecord } from '#lib/pb/types.ts';
import {
	planSwitch,
	planTag,
	progressText,
	runLimited,
	skippedText,
	someNames,
	switchActionLabel,
	switchResultText,
	tagActionLabel,
	tagResultText,
	tagsOfIcons
} from './bulk.ts';

let next = 0;
function icon(fields: Partial<IconRecord> = {}): IconRecord {
	next++;
	return {
		id: `icon${String(next).padStart(11, '0')}`,
		collectionId: 'pbc_423132189',
		collectionName: 'icons',
		name: `Icon ${next}`,
		image: 'pic.png',
		for_guests: false,
		for_calendar: false,
		tags: [],
		...fields
	} as IconRecord;
}

describe('planSwitch', () => {
	it('changes only the icons that differ; Guests on skips the ones without a picture', () => {
		const on = icon({ for_guests: true });
		const off = icon();
		const bare = icon({ image: '' });
		const plan = planSwitch([on, off, bare], 'for_guests', true);
		expect(plan.change).toEqual([off]);
		expect(plan.already).toEqual([on]);
		expect(plan.noPicture).toEqual([bare]);
	});

	it('turns off (and turns Calendar on) whatever the picture', () => {
		const bare = icon({ image: '', for_guests: true });
		expect(planSwitch([bare], 'for_guests', false).change).toEqual([bare]);
		const plain = icon({ image: '' });
		expect(planSwitch([plain], 'for_calendar', true).change).toEqual([plain]);
	});
});

describe('planTag', () => {
	it('adds the tag to the icons without it', () => {
		const tagged = icon({ tags: ['winter00000000a', 'birds000000000a'] });
		const other = icon({ tags: ['birds000000000a'] });
		const none = icon();
		const old = icon({ tags: undefined });
		const plan = planTag([tagged, other, none, old], 'add', 'winter00000000a');
		expect(plan).toMatchObject({ mode: 'add', tag: 'winter00000000a' });
		expect(plan.change).toEqual([other, none, old]);
		expect(plan.already).toEqual([tagged]);
	});

	it('takes the tag off the icons with it, and only that tag', () => {
		const tagged = icon({ tags: ['winter00000000a'] });
		const sub = icon({ tags: ['birds000000000a'] }); // a sub-tag of the one taken off
		const plan = planTag([tagged, sub], 'remove', 'animals0000000a');
		expect(plan.change).toEqual([]);
		expect(plan.already).toEqual([tagged, sub]);
		expect(planTag([tagged, sub], 'remove', 'winter00000000a').change).toEqual([tagged]);
	});
});

describe('tagsOfIcons', () => {
	it('lists the tags the icons have, most common first, then in the given order', () => {
		const icons = [
			icon({ tags: ['b', 'a'] }),
			icon({ tags: ['a', 'a'] }), // counted once
			icon({ tags: ['c'] }),
			icon({ tags: ['d'] }),
			icon()
		];
		expect(tagsOfIcons(icons, ['d', 'c', 'b', 'a'])).toEqual([
			{ id: 'a', count: 2 },
			{ id: 'd', count: 1 },
			{ id: 'c', count: 1 },
			{ id: 'b', count: 1 }
		]);
		expect(tagsOfIcons([icon()])).toEqual([]);
	});
});

describe('runLimited', () => {
	it('runs at most `limit` at once, keeps the order, and goes on after a failure', async () => {
		let running = 0;
		let most = 0;
		const progress: number[] = [];
		const outcomes = await runLimited(
			[1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
			3,
			async (n) => {
				running++;
				most = Math.max(most, running);
				await new Promise((resolve) => setTimeout(resolve, (11 - n) % 4));
				running--;
				if (n === 4) throw new Error('four');
				return n * 10;
			},
			(done, total) => progress.push(done * 100 + total)
		);
		expect(most).toBe(3);
		expect(outcomes.map((outcome) => (outcome.ok ? outcome.value : 'failed'))).toEqual([
			10,
			20,
			30,
			'failed',
			50,
			60,
			70,
			80,
			90,
			100
		]);
		const failed = outcomes[3];
		expect(!failed.ok && (failed.error as Error).message).toBe('four');
		expect(progress).toEqual(Array.from({ length: 10 }, (_, index) => (index + 1) * 100 + 10));
	});

	it('does nothing for nothing', async () => {
		expect(await runLimited([], 6, async () => 1)).toEqual([]);
	});
});

describe('words', () => {
	it('names the actions and their progress', () => {
		expect(switchActionLabel('for_guests', true)).toBe('Guests on');
		expect(switchActionLabel('for_calendar', false)).toBe('Calendar off');
		expect(progressText('Guests on', 12, 48)).toBe('Guests on: 12 of 48…');
	});

	it('says what a switch change did, what was skipped and why', () => {
		const plan = planSwitch(
			[icon(), icon(), icon({ for_guests: true }), icon({ image: '' }), icon({ image: '' })],
			'for_guests',
			true
		);
		expect(switchResultText(plan, 2, 0)).toBe(
			'Guests on for 2 icons. 1 icon was already on. ' +
				'2 skipped: they have no picture, and guest buttons show it. Add one with Edit.'
		);
		expect(switchResultText(plan, 1, 1)).toContain("1 icon couldn't be changed (see the list).");
		const none = planSwitch([icon({ for_calendar: false })], 'for_calendar', false);
		expect(switchResultText(none, 0, 0)).toBe(
			'Calendar off: nothing changed. 1 icon was already off.'
		);
		const many = planSwitch(
			Array.from({ length: 1000 }, () => icon()),
			'for_calendar',
			true
		);
		expect(switchResultText(many, 1000, 0)).toBe('Calendar on for 1,000 icons.');
		expect(skippedText(0)).toBe('');
		expect(skippedText(1)).toBe(
			'1 skipped: it has no picture, and guest buttons show it. Add one with Edit.'
		);
	});

	it('says what adding or removing a tag did', () => {
		const add = planTag([icon({ tags: ['w'] }), icon(), icon()], 'add', 'w');
		expect(tagActionLabel('add', 'Winter')).toBe('Adding “Winter”');
		expect(tagActionLabel('remove', 'Animals › Birds')).toBe('Removing “Animals › Birds”');
		expect(tagResultText(add, 'Winter', 2, 0)).toBe(
			'Added “Winter” to 2 icons. 1 icon already had it.'
		);
		expect(tagResultText(add, 'Winter', 1, 1)).toBe(
			"Added “Winter” to 1 icon. 1 icon already had it. 1 icon couldn't be changed (see the list)."
		);
		const remove = planTag([icon({ tags: ['w'] }), icon(), icon()], 'remove', 'w');
		expect(tagResultText(remove, 'Winter', 1, 0)).toBe(
			"Removed “Winter” from 1 icon. 2 icons didn't have it."
		);
		expect(tagResultText(planTag([icon()], 'remove', 'w'), 'Winter', 0, 0)).toBe(
			"“Winter”: nothing changed. 1 icon didn't have it."
		);
	});

	it('names a few icons', () => {
		const list = ['Fox', 'Cat', 'Dog', 'Owl', 'Bee'].map((name) => icon({ name }));
		expect(someNames(list.slice(0, 1))).toBe('Fox');
		expect(someNames(list.slice(0, 3))).toBe('Fox, Cat and Dog');
		expect(someNames(list)).toBe('Fox, Cat, Dog and 2 more');
		expect(someNames(list, 4)).toBe('Fox, Cat, Dog, Owl and 1 more');
	});
});
