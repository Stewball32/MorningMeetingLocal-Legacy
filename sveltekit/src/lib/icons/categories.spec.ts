import { describe, expect, it } from 'vitest';
import {
	CATEGORIES,
	categoryLabel,
	categoryOf,
	compareCategories,
	hasCategories,
	isKnownCategory,
	OWN
} from './categories.ts';

describe('CATEGORIES', () => {
	it("has the emoji tool's group keys, in the page's order, then My own", () => {
		expect(CATEGORIES.map((category) => category.key)).toEqual([
			'animals',
			'plants',
			'food',
			'sports',
			'games',
			'art',
			'vehicles',
			'sky',
			'smileys',
			'people',
			'places',
			'events',
			'clothing',
			'objects',
			'symbols',
			'flags',
			''
		]);
		expect(CATEGORIES.map((category) => category.label)).toEqual([
			'Animals',
			'Plants',
			'Food & drink',
			'Sports',
			'Games & toys',
			'Art',
			'Vehicles',
			'Sky & weather',
			'Faces',
			'People & hands',
			'Places',
			'Holidays & events',
			'Clothes',
			'Things',
			'Symbols',
			'Flags',
			'My own'
		]);
		// keys fit icons.category (max 40) and are unique
		expect(new Set(CATEGORIES.map((category) => category.key)).size).toBe(CATEGORIES.length);
		for (const category of CATEGORIES) expect(category.key.length).toBeLessThanOrEqual(40);
	});
});

describe('categoryOf and categoryLabel', () => {
	it('reads a key as the page compares it; a missing one is My own', () => {
		expect(categoryOf({ category: 'animals' })).toBe('animals');
		expect(categoryOf({ category: ' Animals ' })).toBe('animals');
		expect(categoryOf({ category: '' })).toBe(OWN);
		expect(categoryOf({})).toBe(OWN);
	});

	it("names a key; one it doesn't know shows as itself, capitalised", () => {
		expect(categoryLabel('food')).toBe('Food & drink');
		expect(categoryLabel('smileys')).toBe('Faces');
		expect(categoryLabel('')).toBe('My own');
		expect(categoryLabel('dinosaurs')).toBe('Dinosaurs');
		expect(categoryLabel('time')).toBe('Time');
		expect(isKnownCategory('sky')).toBe(true);
		expect(isKnownCategory('')).toBe(true);
		expect(isKnownCategory('dinosaurs')).toBe(false);
	});
});

describe('compareCategories', () => {
	it("sorts the table's order, then unknown keys by name, then My own", () => {
		const keys = ['', 'zebras', 'sky', 'animals', 'dinosaurs', 'flags', 'smileys'];
		expect([...keys].sort(compareCategories)).toEqual([
			'animals',
			'sky',
			'smileys',
			'flags',
			'dinosaurs',
			'zebras',
			''
		]);
	});
});

describe('hasCategories', () => {
	it('tells a PocketBase with icons.category (migration 11) by its records', () => {
		expect(hasCategories([{ category: '' }, {}])).toBe(true);
		expect(hasCategories([{}, {}])).toBe(false);
		expect(hasCategories([])).toBe(false);
	});
});
