import { describe, expect, it } from 'vitest';
import type { IconRecord } from '#lib/pb/types.ts';
import {
	categoryResultText,
	planCategory,
	planSwitch,
	progressText,
	runLimited,
	skippedText,
	someNames,
	switchActionLabel,
	switchResultText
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
		category: '',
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

describe('planCategory', () => {
	it('changes the icons with another category (compared like the page)', () => {
		const animal = icon({ category: 'animals' });
		const shouty = icon({ category: ' ANIMALS' });
		const mine = icon({ category: '' });
		const old = icon({ category: undefined });
		const plan = planCategory([animal, shouty, mine, old], 'animals');
		expect(plan.change).toEqual([mine, old]);
		expect(plan.already).toEqual([animal, shouty]);
		expect(planCategory([old], '').already).toEqual([old]);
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

	it('says what a category change did', () => {
		const plan = planCategory([icon({ category: 'sky' }), icon(), icon()], 'sky');
		expect(categoryResultText(plan, 2, 0)).toBe(
			'Moved 2 icons to Sky & weather. 1 icon was already there.'
		);
		expect(categoryResultText(planCategory([icon()], ''), 0, 1)).toBe(
			"My own: nothing changed. 1 icon was already there. 1 icon couldn't be changed (see the list)."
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
