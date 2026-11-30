<script lang="ts">
	// The answer pad's own frame, for a normal Safari tab (locked with Guided Access): no stage.
	// - The pad is exactly as tall as what Safari leaves (100dvh, 100svh where dvh is unknown), so
	//   its bottom is never under Safari's bar and nothing scrolls the page.
	// - Cream paper; safe-area insets (with viewport-fit=cover, set while the pad is open, the
	//   paper reaches the screen's edges and the content stays clear of a notch).
	// - No double-tap zoom (touch-action: manipulation), no bounce or pull to reload
	//   (overscroll-behavior: none), no text selection or long-press menu.
	import { onMount } from 'svelte';

	let { children } = $props();

	onMount(() => {
		const html = document.documentElement;
		const before = {
			overscroll: html.style.overscrollBehavior,
			background: html.style.backgroundColor,
			viewport: document.querySelector<HTMLMetaElement>('meta[name="viewport"]')?.content
		};
		html.style.overscrollBehavior = 'none';
		html.style.backgroundColor = '#fffdf5';
		const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
		if (viewport) viewport.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
		return () => {
			html.style.overscrollBehavior = before.overscroll;
			html.style.backgroundColor = before.background;
			if (viewport && before.viewport !== undefined) viewport.content = before.viewport;
		};
	});
</script>

<svelte:head>
	<title>Answer pad</title>
	<meta name="theme-color" content="#fffdf5" />
</svelte:head>

<div class="pad-frame" data-pad-frame>
	{@render children()}
</div>

<style>
	.pad-frame {
		position: fixed;
		top: 0;
		right: 0;
		left: 0;
		display: flex;
		height: 100vh;
		height: 100svh;
		height: 100dvh;
		flex-direction: column;
		overflow: hidden;
		padding: env(safe-area-inset-top, 0) env(safe-area-inset-right, 0)
			env(safe-area-inset-bottom, 0) env(safe-area-inset-left, 0);
		background: #fffdf5;
		color: #1f1b14;
		font-family: 'ABeeZee', sans-serif;
		overscroll-behavior: none;
		touch-action: manipulation;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
		-webkit-tap-highlight-color: transparent;
		-webkit-text-size-adjust: 100%;
		text-size-adjust: 100%;
	}
</style>
