// pickRandom over many generated question lists (the checker's addition to questions.spec.ts):
// whatever the list, the pick follows every rule of "Random question" at once.
import { describe, expect, it } from 'vitest';
import type { QuestionRecord } from '#lib/pb/types.ts';
import { daysSinceAsked, pickRandom, RANDOM_GAP_DAYS } from './questions.ts';

const TODAY = '2026-11-30';

/** A small seeded generator (xorshift32), so a failure can be run again. */
function generator(seed: number) {
	let state = Math.imul(seed, 2654435761) >>> 0 || 1;
	const next = () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return (state >>> 0) / 2 ** 32;
	};
	// the first numbers of a small seed are small too
	for (let i = 0; i < 8; i++) next();
	return next;
}

/** YYYY-MM-DD, `days` before TODAY (negative: after it, a wrong clock). */
function daysAgo(days: number): string {
	const time = Date.UTC(2026, 10, 30) - days * 86_400_000;
	return new Date(time).toISOString().slice(0, 10);
}

type Q = Pick<QuestionRecord, 'id' | 'random' | 'last_asked'>;

function questions(next: () => number): Q[] {
	const count = Math.floor(next() * 8);
	return Array.from({ length: count }, (_, index) => {
		const kind = next();
		const lastAsked =
			kind < 0.2
				? '' // never asked
				: kind < 0.25
					? daysAgo(-Math.ceil(next() * 5)) // after today
					: kind < 0.6
						? daysAgo(Math.floor(next() * (RANDOM_GAP_DAYS + 1))) // in the last 30 days
						: daysAgo(RANDOM_GAP_DAYS + 1 + Math.floor(next() * 400)); // longer ago
		return {
			id: `q${String(index).padStart(14, '0')}`,
			random: next() < 0.75,
			last_asked: lastAsked
		};
	});
}

describe('pickRandom on generated lists', () => {
	it('always picks by the rules: random picks only, never asked first, else the longest ago, recent ones last, the current one only when alone', () => {
		const seen = { none: 0, avoided: 0, recentSkipped: 0, allRecent: 0 };
		for (let seed = 1; seed <= 3000; seed++) {
			const next = generator(seed);
			const list = questions(next);
			const avoid = list.length && next() < 0.5 ? [list[Math.floor(next() * list.length)].id] : [];
			const picked = pickRandom(list, TODAY, next, avoid);
			const pool = list.filter((question) => question.random);
			const where = `seed ${seed}: ${JSON.stringify({ list, avoid, picked })}`;

			// none only when no question is in random picks (seasonal ones never come up)
			if (pool.length === 0) {
				expect(picked, where).toBeNull();
				seen.none++;
				continue;
			}
			expect(picked, where).not.toBeNull();
			expect(pool, where).toContain(picked);

			// the current question only when there's no other
			const others = pool.filter((question) => !avoid.includes(question.id));
			if (others.length > 0) expect(avoid, where).not.toContain(picked!.id);
			if (others.length > 0 && others.length < pool.length) seen.avoided++;
			const candidates = others.length > 0 ? others : pool;

			const age = (question: Q) => daysSinceAsked(question.last_asked, TODAY);
			const ages = candidates.map(age);
			// never asked first; else the one asked longest ago
			expect(age(picked!), where).toBe(Math.max(...ages));
			// never one asked in the last 30 days while another one wasn't
			if (ages.some((days) => days > RANDOM_GAP_DAYS)) {
				expect(age(picked!), where).toBeGreaterThan(RANDOM_GAP_DAYS);
				if (ages.some((days) => days <= RANDOM_GAP_DAYS)) seen.recentSkipped++;
			} else seen.allRecent++;
		}
		// the lists covered every case
		for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(100);
	});

	it('breaks ties at random: every tied question comes up', () => {
		const tied: Q[] = ['', '', '', ''].map((lastAsked, index) => ({
			id: `t${String(index).padStart(14, '0')}`,
			random: true,
			last_asked: lastAsked
		}));
		const list = [...tied, { id: 'r00000000000000', random: true, last_asked: daysAgo(3) }];
		const next = generator(42);
		const seen = new Set(Array.from({ length: 200 }, () => pickRandom(list, TODAY, next)?.id));
		expect(seen).toEqual(new Set(tied.map((question) => question.id)));
	});
});
