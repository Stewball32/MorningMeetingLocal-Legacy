// What deleting a person takes with them, counted through the real SDK (fetch is faked): their
// attendance days, their guest check-ins, and their days of feelings (their own answers and their
// guest check-ins' answers, with picks). Before the answer pads migration there is no answers
// collection: that count is 0, and the others still count.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countPersonHistory } from './people.ts';

interface Sent {
	url: URL;
	answer: (status: number, body: unknown) => void;
}
let sent: Sent[] = [];

beforeEach(() => {
	vi.stubGlobal(
		'fetch',
		(url: string) =>
			new Promise((resolve) => {
				sent.push({
					url: new URL(url),
					answer: (status, body) =>
						resolve(
							new Response(JSON.stringify(body), {
								status,
								headers: { 'content-type': 'application/json' }
							})
						)
				});
			})
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	sent = [];
});

const page = (totalItems: number) => ({
	page: 1,
	perPage: 1,
	totalItems,
	totalPages: 1,
	items: []
});
const of = (collection: string) => {
	const request = sent.find((s) => s.url.pathname === `/api/collections/${collection}/records`);
	if (!request) throw new Error(`no request for ${collection}`);
	return request;
};

describe('countPersonHistory', () => {
	it('counts attendance days, guest check-ins and days of feelings', async () => {
		const counting = countPersonHistory('lopez');
		await vi.waitFor(() => expect(sent).toHaveLength(3));
		expect(of('answers').url.searchParams.get('filter')).toBe(
			'(person = "lopez" || guest.person = "lopez") && question = "feelings" && value != null'
		);
		expect(of('people_dailies').url.searchParams.get('filter')).toBe('person = "lopez"');
		of('people_dailies').answer(200, page(12));
		of('guest_dailies').answer(200, page(3));
		of('answers').answer(200, page(5));
		expect(await counting).toEqual({ days: 12, guestCheckIns: 3, feelings: 5 });
	});

	it('counts no feelings without an answers collection (the migration is not applied)', async () => {
		const counting = countPersonHistory('ann');
		await vi.waitFor(() => expect(sent).toHaveLength(3));
		of('people_dailies').answer(200, page(40));
		of('guest_dailies').answer(200, page(0));
		of('answers').answer(404, { status: 404, message: 'Missing collection context.', data: {} });
		expect(await counting).toEqual({ days: 40, guestCheckIns: 0, feelings: 0 });
	});

	it("fails like the other counts when the answers can't be counted", async () => {
		const counting = countPersonHistory('ann');
		await vi.waitFor(() => expect(sent).toHaveLength(3));
		of('people_dailies').answer(200, page(40));
		of('guest_dailies').answer(200, page(0));
		of('answers').answer(500, { status: 500, message: 'Something went wrong.', data: {} });
		await expect(counting).rejects.toMatchObject({ status: 500 });
	});
});
