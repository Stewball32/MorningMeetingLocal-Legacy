import { describe, expect, it } from 'vitest';
import type { IconTag } from '#lib/pb/types.ts';
import {
	compareTags,
	countTagged,
	hasTag,
	hasTags,
	indexTags,
	isBuiltIn,
	NO_TAG_INDEX,
	parentOf,
	searchTags,
	tagFamily,
	tagLabel,
	tagNameProblem,
	tagsOf,
	tagWithName,
	topOf,
	withoutTag,
	withTag
} from './tags.ts';

let next = 0;
function tag(name: string, fields: Partial<IconTag> = {}): IconTag {
	next++;
	return {
		id: `tag${String(next).padStart(12, '0')}`,
		collectionId: 'pbc_1795344915',
		collectionName: 'icon_tags',
		name,
		parent: '',
		key: '',
		sort: 0,
		...fields
	} as IconTag;
}

const animals = tag('Animals', { key: 'animals', sort: 10 });
const birds = tag('Birds', { parent: animals.id, key: 'animals/birds', sort: 11 });
const bugs = tag('Insects', { parent: animals.id, key: 'animals/bugs', sort: 12 }); // renamed
const dinos = tag('dinosaurs', { parent: animals.id }); // a teacher's own sub-tag
const food = tag('Food & drink', { key: 'food', sort: 30 });
const winter = tag('Winter');
const ourClass = tag('Our class');
const list = [winter, birds, food, dinos, animals, ourClass, bugs];
const names = (tags: readonly IconTag[]) => tags.map((each) => each.name);

describe('indexTags', () => {
	const index = indexTags(list);

	it("lists the emoji tool's tags in its order, then the teachers' own by name", () => {
		expect(names(index.top)).toEqual(['Animals', 'Food & drink', 'Our class', 'Winter']);
		// the same under a parent: the tool's sub-tags first, then the own ones by name
		expect(names(index.children.get(animals.id) ?? [])).toEqual(['Birds', 'Insects', 'dinosaurs']);
		expect(names(index.ordered)).toEqual([
			'Animals',
			'Birds',
			'Insects',
			'dinosaurs',
			'Food & drink',
			'Our class',
			'Winter'
		]);
		expect(index.byId.get(winter.id)).toBe(winter);
	});

	it('compares by name in any case, numbers by value', () => {
		const sorted = [tag('b'), tag('Tag 10'), tag('A'), tag('Tag 2')].sort(compareTags);
		expect(names(sorted)).toEqual(['A', 'b', 'Tag 2', 'Tag 10']);
	});

	it('lists a tag whose parent is gone, or that sits under a sub-tag, as a top-level tag', () => {
		const orphan = tag('Orphan', { parent: 'tagdeletedjust' });
		const deep = tag('Deep', { parent: birds.id });
		const index2 = indexTags([...list, orphan, deep]);
		expect(names(index2.top)).toEqual([
			'Animals',
			'Food & drink',
			'Deep',
			'Orphan',
			'Our class',
			'Winter'
		]);
		expect(parentOf(index2, deep.id)).toBeUndefined();
		// and a tag that is its own parent
		const self = tag('Self');
		const looped = { ...self, parent: self.id };
		expect(indexTags([looped]).top).toEqual([looped]);
	});

	it('is made once per list (the live list is replaced on each change)', () => {
		expect(indexTags(list)).toBe(index);
		expect(indexTags([...list])).not.toBe(index);
	});

	it('knows parents, labels and what a filter by a tag takes in', () => {
		expect(parentOf(index, birds.id)).toBe(animals);
		expect(parentOf(index, animals.id)).toBeUndefined();
		expect(topOf(index, birds.id)).toBe(animals);
		expect(topOf(index, winter.id)).toBe(winter);
		expect(tagLabel(index, birds.id)).toBe('Animals › Birds');
		expect(tagLabel(index, winter.id)).toBe('Winter');
		expect(tagLabel(index, 'tagdeletedjust')).toBe('');
		expect([...tagFamily(index, animals.id)].sort()).toEqual(
			[animals.id, birds.id, bugs.id, dinos.id].sort()
		);
		expect([...tagFamily(index, birds.id)]).toEqual([birds.id]);
		expect([...tagFamily(NO_TAG_INDEX, animals.id)]).toEqual([animals.id]);
		expect(isBuiltIn(animals)).toBe(true);
		expect(isBuiltIn(winter)).toBe(false);
	});
});

describe('searchTags', () => {
	const index = indexTags(list);

	it('finds by name or "Parent › name", any case, accents optional, word starts first', () => {
		expect(names(searchTags(index, 'bir'))).toEqual(['Birds']);
		// "animals" is in every sub-tag's label
		expect(names(searchTags(index, 'ANIM'))).toEqual(['Animals', 'Birds', 'Insects', 'dinosaurs']);
		// "Insects" starts with "in"; the others only have it inside a word
		expect(names(searchTags(index, 'in'))).toEqual([
			'Insects',
			'dinosaurs',
			'Food & drink',
			'Winter'
		]);
		expect(names(searchTags(index, 'saur'))).toEqual(['dinosaurs']);
		expect(names(searchTags(index, '  drink '))).toEqual(['Food & drink']);
		expect(searchTags(index, 'zzz')).toEqual([]);
	});

	it('gives every tag in list order without a search, or only those offered', () => {
		expect(searchTags(index, '')).toEqual(index.ordered);
		expect(names(searchTags(index, '', [winter.id, birds.id]))).toEqual(['Birds', 'Winter']);
		expect(names(searchTags(index, 'w', [winter.id, birds.id]))).toEqual(['Winter']);
	});

	it("follows a top-level tag's new name in its sub-tags' labels (their records stay the same)", () => {
		const before = indexTags([...list]);
		// searched once before the rename
		expect(names(searchTags(before, 'animals › bir'))).toEqual(['Birds']);
		// the rename replaces only the parent's record (the page's list, or a live update)
		const creatures = { ...animals, name: 'Creatures' };
		const after = indexTags(list.map((each) => (each === animals ? creatures : each)));
		expect(after.byId.get(birds.id)).toBe(birds);
		expect(names(searchTags(after, 'creatures'))).toEqual([
			'Creatures',
			'Birds',
			'Insects',
			'dinosaurs'
		]);
		expect(names(searchTags(after, 'creatures › bir'))).toEqual(['Birds']);
		expect(searchTags(after, 'animals')).toEqual([]);
		// and the list from before still reads as before
		expect(names(searchTags(before, 'animals › bir'))).toEqual(['Birds']);
	});
});

describe('names', () => {
	it('are taken whatever the case and the spaces around them', () => {
		expect(tagWithName(' WINTER ', list)).toBe(winter);
		expect(tagWithName('winter', list, winter.id)).toBeUndefined();
		expect(tagWithName('  ', list)).toBeUndefined();
		expect(tagNameProblem('winter', list)).toBe("There's already a tag called “Winter”.");
		expect(tagNameProblem('Winter', list, winter.id)).toBe('');
		expect(tagNameProblem('   ', list)).toBe('Please enter a name.');
		expect(tagNameProblem('x'.repeat(41), list)).toBe(
			'Tag names can be 40 letters long at most (this one has 41).'
		);
		expect(tagNameProblem(` ${'x'.repeat(40)} `, list)).toBe('');
	});
});

describe("an icon's tags", () => {
	it('are [] before migration 11, which hasTags tells', () => {
		expect(tagsOf({})).toEqual([]);
		expect(hasTags([{}, {}])).toBe(false);
		expect(hasTags([{}, { tags: [] }])).toBe(true);
		expect(hasTags([])).toBe(false);
		expect(hasTag({ tags: [winter.id] }, winter.id)).toBe(true);
		expect(hasTag({ tags: [birds.id] }, animals.id)).toBe(false);
	});

	it('get one added at the end, once, or taken off', () => {
		expect(withTag([birds.id], winter.id)).toEqual([birds.id, winter.id]);
		expect(withTag([winter.id], winter.id)).toEqual([winter.id]);
		expect(withoutTag([birds.id, winter.id], birds.id)).toEqual([winter.id]);
		expect(withoutTag([winter.id], birds.id)).toEqual([winter.id]);
	});

	it('are counted per tag, a top-level tag once per icon with its sub-tags', () => {
		const index = indexTags(list);
		const counts = countTagged(
			[
				{ tags: [birds.id, bugs.id] },
				{ tags: [animals.id, birds.id] },
				{ tags: [winter.id] },
				{ tags: [] },
				{},
				{ tags: ['tagdeletedjust'] }
			],
			index
		);
		expect(Object.fromEntries(counts)).toEqual({
			[animals.id]: 2,
			[birds.id]: 2,
			[bugs.id]: 1,
			[winter.id]: 1,
			tagdeletedjust: 1
		});
	});
});
