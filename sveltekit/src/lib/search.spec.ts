import { describe, expect, it } from 'vitest';
import { searchByText, textKey } from './search.ts';
import { searchKey } from '#lib/slides/people.ts';

describe('searchByText', () => {
	const names = ['Clean-up song', 'Welcome song', 'Songbird', 'José', 'Mason', "Zoë's song"];
	const find = (query: string) => searchByText(names, query, (name) => name);

	it('puts a word that starts with the text first, then those that only contain it', () => {
		expect(find('so')).toEqual([
			'Clean-up song',
			'Welcome song',
			'Songbird',
			"Zoë's song",
			'Mason'
		]);
		expect(find('ong')).toEqual(['Clean-up song', 'Welcome song', 'Songbird', "Zoë's song"]);
	});

	it('ignores case, accents and extra spaces', () => {
		expect(find('JOSE')).toEqual(['José']);
		expect(find('zoe')).toEqual(["Zoë's song"]);
		expect(find('  welcome   song ')).toEqual(['Welcome song']);
	});

	it('gives everything for an empty text, and nothing for no match', () => {
		expect(find('')).toEqual(names);
		expect(find('   ')).toEqual(names);
		expect(find('xyz')).toEqual([]);
	});

	it('compares the way the guest search does', () => {
		for (const text of ['  Zoë  Quiñones ', 'ÉCOLE', 'a\tb'])
			expect(textKey(text)).toBe(searchKey(text));
	});
});
