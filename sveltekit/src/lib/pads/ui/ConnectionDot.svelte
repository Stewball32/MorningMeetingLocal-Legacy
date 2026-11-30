<!--
	@component
	A small dot for adults: green while the pad follows the board live, amber while it can't reach
	it (taps are kept and sent later), grey while it connects. Children never see an error.
-->
<script lang="ts">
	import type { PadStatus } from '../padLive.svelte.ts';

	let { status }: { status: PadStatus } = $props();

	const LABELS: Record<PadStatus, string> = {
		live: 'Connected',
		offline: 'Not connected',
		loading: 'Connecting…'
	};
</script>

<span
	class="connection-dot {status}"
	role="img"
	aria-label={LABELS[status]}
	title={LABELS[status]}
	data-connection={status}
></span>

<style>
	.connection-dot {
		display: inline-block;
		flex-shrink: 0;
		width: 14px;
		height: 14px;
		border-radius: 9999px;
		border: 2px solid rgb(0 0 0 / 0.15);
	}
	.live {
		background: #3fa55b;
	}
	.offline {
		background: #ee8a2c;
	}
	.loading {
		background: #b9b4a8;
	}
</style>
