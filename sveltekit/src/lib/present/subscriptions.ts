import type { UnsubscribeFunc } from 'pocketbase';
import { pb } from '#lib/pb/index.ts';

type Listeners = Record<string, EventListener[] | undefined>;

/**
 * A subscription that couldn't be set up is tried again this often, until it works or the page
 * stops it. (The SDK reconnects a live connection that dropped by itself, but a first connect
 * that fails stays failed: the presenter would then never get another screen's changes.)
 */
export const SUBSCRIBE_RETRY_MS = 5000;

interface Entry {
	/** the subscription as it is now: its stop, or null while it isn't set up */
	current: Promise<UnsubscribeFunc | null>;
	retryTimer?: ReturnType<typeof setTimeout>;
}

/**
 * The realtime subscriptions of one page. Each one is stopped with its own UnsubscribeFunc, so
 * other components' listeners on the same topics keep working. One that fails to start is tried
 * again every SUBSCRIBE_RETRY_MS.
 */
export class Subscriptions {
	readonly #entries: Entry[] = [];
	readonly #retryMs: number;
	#stopped = false;

	constructor(retryMs: number = SUBSCRIBE_RETRY_MS) {
		this.#retryMs = retryMs;
	}

	/**
	 * Starts a subscription. `topic` is the realtime topic `start` subscribes to (e.g.
	 * 'people/*' for pb.collection('people').subscribe('*', ...), or 'PB_CONNECT'). `start` is
	 * called again for each retry.
	 */
	add(topic: string, start: () => Promise<UnsubscribeFunc>) {
		const entry: Entry = { current: Promise.resolve(null) };
		this.#entries.push(entry);
		const attempt = () => {
			entry.retryTimer = undefined;
			if (this.#stopped) return;
			const realtime = pb.realtime;
			const subscribing = start();
			// subscribe() adds its listener before it connects and leaves it there if connecting
			// fails; it is the topic's last listener right after the call (added before any await).
			const listeners = (realtime as unknown as { subscriptions?: Listeners }).subscriptions?.[
				topic
			];
			const listener = listeners?.[listeners.length - 1];
			entry.current = subscribing.catch(async (error) => {
				console.error(`Couldn't subscribe to ${topic}; trying again shortly:`, error);
				if (listener) await realtime.unsubscribeByTopicAndListener(topic, listener).catch(() => {});
				if (!this.#stopped) entry.retryTimer = setTimeout(attempt, this.#retryMs);
				return null;
			});
		};
		attempt();
	}

	/** Stops every subscription (also the ones still being set up, or waiting for a retry). */
	async stop() {
		this.#stopped = true;
		const entries = this.#entries.splice(0);
		for (const entry of entries) clearTimeout(entry.retryTimer);
		await Promise.allSettled(entries.map(async (entry) => (await entry.current)?.()));
	}
}
