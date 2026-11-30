<!--
	@component
	A small line for adults once a tap hasn't reached PocketBase for 10 s. The picks stay on the
	screen and are sent when the Wi-Fi is back; children see no error.
-->
<script lang="ts">
	/** Shown once a set has been unsent this long. */
	const AFTER_MS = 10_000;

	interface Props {
		/** since when (Date.now()) a set hasn't reached PocketBase, or null */
		since: number | null;
		now?: () => number;
	}

	let { since, now = Date.now }: Props = $props();

	let clock = $state(0);
	$effect(() => {
		if (since === null) return;
		clock = now();
		const timer = setInterval(() => (clock = now()), 1000);
		return () => clearInterval(timer);
	});
</script>

{#if since !== null && clock - since >= AFTER_MS}
	<p class="not-connected" role="status" data-not-connected>
		Not connected. The answer will be sent when the Wi-Fi is back.
	</p>
{/if}

<style>
	.not-connected {
		flex-shrink: 0;
		padding: 0.2rem 0.75rem;
		font-size: 0.85rem;
		line-height: 1.2;
		text-align: center;
		color: #7a4a12;
	}
</style>
