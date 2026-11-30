// The presenter's realtime subscriptions: one that can't be set up (PocketBase unreachable for a
// moment, the browser out of connections) is tried again every 5 s, instead of leaving the
// presenter without another screen's changes for the rest of the day. The realtime client is
// faked: subscribe() adds its listener first, as the SDK does, and leaves it on a failure.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const realtime = {
	subscriptions: {} as Record<string, EventListener[]>,
	unsubscribeByTopicAndListener: vi.fn(async (topic: string, listener: EventListener) => {
		realtime.subscriptions[topic] = (realtime.subscriptions[topic] ?? []).filter(
			(l) => l !== listener
		);
	})
};
vi.mock('#lib/pb/index.ts', () => ({ pb: { realtime } }));

const { Subscriptions, SUBSCRIBE_RETRY_MS } = await import('./subscriptions.ts');

/** A start function whose attempts the test answers. */
const starter = (topic: string) => {
	const attempts: {
		resolve: () => void;
		reject: (e: unknown) => void;
		unsubscribe: () => Promise<void>;
	}[] = [];
	const start = vi.fn(() => {
		const listener = (() => {}) as EventListener;
		(realtime.subscriptions[topic] ??= []).push(listener);
		const unsubscribe = vi.fn(async () => realtime.unsubscribeByTopicAndListener(topic, listener));
		return new Promise<() => Promise<void>>((resolve, reject) =>
			attempts.push({ resolve: () => resolve(unsubscribe), reject, unsubscribe })
		);
	});
	return { start, attempts };
};
const listeners = (topic: string) => realtime.subscriptions[topic]?.length ?? 0;

describe('Subscriptions', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		realtime.subscriptions = {};
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('is 5 s', () => {
		expect(SUBSCRIBE_RETRY_MS).toBe(5000);
	});

	it('tries a failed subscription again every 5 s until it works, without leftover listeners', async () => {
		const subscriptions = new Subscriptions();
		const { start, attempts } = starter('class_dailies/*');
		subscriptions.add('class_dailies/*', start);
		attempts[0].reject(new Error('Failed to establish realtime connection.'));
		await vi.advanceTimersByTimeAsync(0);
		expect(listeners('class_dailies/*')).toBe(0);
		await vi.advanceTimersByTimeAsync(SUBSCRIBE_RETRY_MS - 1);
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(start).toHaveBeenCalledTimes(2);
		attempts[1].reject(new Error('again'));
		await vi.advanceTimersByTimeAsync(SUBSCRIBE_RETRY_MS);
		expect(start).toHaveBeenCalledTimes(3);
		attempts[2].resolve();
		await vi.advanceTimersByTimeAsync(SUBSCRIBE_RETRY_MS * 5);
		expect(start).toHaveBeenCalledTimes(3);
		expect(listeners('class_dailies/*')).toBe(1);
		await subscriptions.stop();
		expect(attempts[2].unsubscribe).toHaveBeenCalled();
		expect(listeners('class_dailies/*')).toBe(0);
	});

	it('leaves a subscription that works alone', async () => {
		const subscriptions = new Subscriptions();
		const { start, attempts } = starter('people/*');
		subscriptions.add('people/*', start);
		attempts[0].resolve();
		await vi.advanceTimersByTimeAsync(SUBSCRIBE_RETRY_MS * 3);
		expect(start).toHaveBeenCalledTimes(1);
		await subscriptions.stop();
		expect(attempts[0].unsubscribe).toHaveBeenCalledOnce();
	});

	it('stops retrying when the page stops it', async () => {
		const subscriptions = new Subscriptions();
		const { start, attempts } = starter('guest_dailies/*');
		subscriptions.add('guest_dailies/*', start);
		attempts[0].reject(new Error('down'));
		await vi.advanceTimersByTimeAsync(0);
		await subscriptions.stop();
		await vi.advanceTimersByTimeAsync(SUBSCRIBE_RETRY_MS * 3);
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('stops one still being set up once it is', async () => {
		const subscriptions = new Subscriptions();
		const { start, attempts } = starter('icons/*');
		subscriptions.add('icons/*', start);
		const stopping = subscriptions.stop();
		attempts[0].resolve();
		await stopping;
		expect(attempts[0].unsubscribe).toHaveBeenCalledOnce();
		expect(listeners('icons/*')).toBe(0);
	});

	it('a failure stopped meanwhile is not tried again', async () => {
		const subscriptions = new Subscriptions();
		const { start, attempts } = starter('PB_CONNECT');
		subscriptions.add('PB_CONNECT', start);
		const stopping = subscriptions.stop();
		attempts[0].reject(new Error('down'));
		await stopping;
		await vi.advanceTimersByTimeAsync(SUBSCRIBE_RETRY_MS * 3);
		expect(start).toHaveBeenCalledTimes(1);
		expect(listeners('PB_CONNECT')).toBe(0);
	});
});
