// @vitest-environment jsdom
// (jsdom for its DOMParser, which reads the files as XML and reports a broken one.)
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The Feelings pictures in static/feelings/: the nine faces, in the board's order, each with its
 *  zone's face colour, then the board's "A lot of Feelings!" pocket picture, which isn't a face.
 *  The ids are stored in answers, so they never change. */
const FACES = [
	['happy', 'green'],
	['calm', 'green'],
	['excited', 'yellow'],
	['silly', 'yellow'],
	['scared', 'yellow'],
	['tired', 'blue'],
	['sick', 'blue'],
	['sad', 'blue'],
	['mad', 'red']
] as const;
const PICTURES = [...FACES.map(([id]) => id), 'lots'];

/** The face fill of each zone: one family, four colours. */
const ZONE_FILL = { green: '#8ed46f', yellow: '#ffd43b', blue: '#74b9f2', red: '#f26450' };

const MAX_BYTES = 6 * 1024;
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
/** Elements that would bring in a bitmap, a script, a font, text or another document. */
const BANNED = [
	'image',
	'script',
	'text',
	'tspan',
	'textPath',
	'font',
	'font-face',
	'foreignObject'
];

// (import.meta.dirname, not new URL(…, import.meta.url): under jsdom, URL is jsdom's own, and
// Node's fileURLToPath refuses it)
const dir = resolve(import.meta.dirname, '../../../static/feelings');
const pathOf = (id: string) => `${dir}/${id}.svg`;
const parse = (id: string) =>
	new DOMParser().parseFromString(readFileSync(pathOf(id), 'utf8'), 'image/svg+xml');

describe('the Feelings pictures in static/feelings/', () => {
	it('are the nine faces, in the board order, and "A lot of Feelings!"', () => {
		expect(PICTURES).toEqual([
			'happy',
			'calm',
			'excited',
			'silly',
			'scared',
			'tired',
			'sick',
			'sad',
			'mad',
			'lots'
		]);
	});

	describe.each(PICTURES)('%s.svg', (id) => {
		it(`exists and stays under ${MAX_BYTES} bytes`, () => {
			const size = statSync(pathOf(id)).size;
			expect(size).toBeGreaterThan(0);
			expect(size).toBeLessThan(MAX_BYTES);
		});

		it('parses as an SVG document', () => {
			const doc = parse(id);
			expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
			expect(doc.documentElement.localName).toBe('svg');
			// Without the namespace a browser won't draw the file as an <img>.
			expect(doc.documentElement.namespaceURI).toBe(SVG_NS);
		});

		it('has a square viewBox, so every picture fills its tile alike', () => {
			const viewBox = parse(id).documentElement.getAttribute('viewBox') ?? '';
			const numbers = viewBox
				.trim()
				.split(/[\s,]+/)
				.map(Number);
			expect(numbers).toHaveLength(4);
			expect(numbers.every(Number.isFinite)).toBe(true);
			const [, , width, height] = numbers;
			expect(width).toBeGreaterThan(0);
			expect(width).toBe(height);
		});

		it('has no bitmap, script, text, font or embedded document', () => {
			const doc = parse(id);
			for (const name of BANNED) {
				expect(doc.getElementsByTagNameNS(SVG_NS, name), `<${name}>`).toHaveLength(0);
				expect(doc.getElementsByTagName(name), `<${name}>`).toHaveLength(0);
			}
		});

		it('refers to nothing outside itself', () => {
			const doc = parse(id);
			for (const el of doc.querySelectorAll('*')) {
				for (const attr of el.attributes) {
					const where = `<${el.localName} ${attr.name}="${attr.value}">`;
					expect(attr.name.toLowerCase().startsWith('on'), where).toBe(false);
					if (attr.localName === 'href' || attr.namespaceURI === XLINK_NS)
						expect(attr.value.startsWith('#'), where).toBe(true);
					for (const [, target] of attr.value.matchAll(/url\(\s*['"]?([^'")\s]*)/g))
						expect(target.startsWith('#'), where).toBe(true);
				}
			}
			// (the namespace declarations are names, not addresses: the browser never loads them)
			const text = readFileSync(pathOf(id), 'utf8').replace(/\sxmlns(:\w+)?="[^"]*"/g, '');
			expect(text).not.toMatch(/@import|@font-face|data:|https?:|file:/i);
		});
	});

	describe.each(FACES)('%s.svg (a face)', (id, zone) => {
		it(`is a round face filled with the ${zone} zone's colour`, () => {
			const face = parse(id).querySelector('circle');
			expect(face?.getAttribute('fill')).toBe(ZONE_FILL[zone]);
		});
	});

	it('"A lot of Feelings!" is a little crowd of faces, one of each zone, not a tenth face', () => {
		const fills = [...parse('lots').querySelectorAll('circle')].map((c) => c.getAttribute('fill'));
		for (const fill of Object.values(ZONE_FILL)) expect(fills).toContain(fill);
	});
});
