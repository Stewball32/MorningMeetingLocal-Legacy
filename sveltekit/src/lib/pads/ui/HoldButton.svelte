<!--
	@component
	A button that only acts when held for a second (a ring fills meanwhile): the pad's Not me, so a
	child tapping around can't switch the pad by accident. It works inside Guided Access. A tap, or
	letting go early, does nothing. Enter or Space held for a second works too.
-->
<script lang="ts">
	interface Props {
		label: string;
		onHold: () => void;
		/** how long to hold, ms */
		holdMs?: number;
	}

	let { label, onHold, holdMs = 1000 }: Props = $props();

	let holding = $state(false);
	let startedAt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const begin = () => {
		if (holding) return;
		holding = true;
		startedAt = performance.now();
		clearTimeout(timer);
		// the ring is full: act now, while still held
		timer = setTimeout(finish, holdMs);
	};
	const cancel = () => {
		holding = false;
		clearTimeout(timer);
		timer = undefined;
	};
	const finish = () => {
		if (!holding) return;
		cancel();
		onHold();
	};
	/** Let go: acts if it was held long enough (a timer that ran late can't lose a real hold). */
	const release = () => {
		if (!holding) return;
		if (performance.now() - startedAt >= holdMs) finish();
		else cancel();
	};

	const onpointerdown = (event: PointerEvent) => {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		(event.currentTarget as Element).setPointerCapture?.(event.pointerId);
		begin();
	};
	const onkeydown = (event: KeyboardEvent) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		if (!event.repeat) begin();
	};
	const onkeyup = (event: KeyboardEvent) => {
		if (event.key === 'Enter' || event.key === ' ') release();
	};

	$effect(() => cancel);
</script>

<button
	type="button"
	class={['hold-button', { holding }]}
	style:--hold-ms="{holdMs}ms"
	aria-label="{label} (hold for a second)"
	title="Hold for a second"
	data-hold-button
	{onpointerdown}
	onpointerup={release}
	onpointercancel={cancel}
	oncontextmenu={(event) => event.preventDefault()}
	{onkeydown}
	{onkeyup}
	onblur={cancel}
>
	<svg class="hold-ring" viewBox="0 0 36 36" aria-hidden="true">
		<circle class="track" cx="18" cy="18" r="15" />
		<circle class="fill" cx="18" cy="18" r="15" pathLength="100" />
	</svg>
	<span>{label}</span>
</button>

<style>
	.hold-button {
		display: inline-flex;
		align-items: center;
		gap: 0.4em;
		/* (the board's sheet draws it at the stage's size: --hold-font-size, --hold-min-height) */
		min-height: var(--hold-min-height, 44px);
		padding: 0.25em 0.8em 0.25em 0.45em;
		border-radius: 9999px;
		border: 2px solid #b8b2a3;
		background: #fffefa;
		color: #4b4639;
		font-size: var(--hold-font-size, 0.95rem);
		font-weight: 600;
		white-space: nowrap;
		/* a hold must not scroll, zoom or select */
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.hold-ring {
		width: 1.6em;
		height: 1.6em;
		transform: rotate(-90deg);
	}
	.track {
		fill: none;
		stroke: #ddd8cc;
		stroke-width: 4;
	}
	.fill {
		fill: none;
		stroke: #3b7fd4;
		stroke-width: 4;
		stroke-linecap: round;
		stroke-dasharray: 100;
		stroke-dashoffset: 100;
		transition: stroke-dashoffset 0.15s ease-out;
	}
	.holding .fill {
		stroke-dashoffset: 0;
		transition: stroke-dashoffset var(--hold-ms) linear;
	}
	.holding {
		border-color: #3b7fd4;
	}
</style>
