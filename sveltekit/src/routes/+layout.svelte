<script lang="ts">
	import '../app.css';
	import { dev } from '$app/env';
	import { page } from '$app/state';

	let { children } = $props();

	// the answer pad (/pad) has its own frame, sized to what Safari leaves (routes/pad/+layout.svelte)
	const pad = $derived(page.url.pathname === '/pad' || page.url.pathname.startsWith('/pad/'));
</script>

<svelte:head>
	<title>Morning Meeting</title>
</svelte:head>

{#if dev && !page.url.pathname.startsWith('/present') && !pad}
	<!-- the current Tailwind breakpoint, while developing only (the presenter's slides pick their
	     layout from the stage, not the window: see lib/slides/stage.ts) -->
	<div class="absolute top-0 left-0 z-10 text-xl text-blue-600">
		<p class="block sm:hidden">XS</p>
		<p class="hidden sm:block md:hidden">SM</p>
		<p class="hidden md:block lg:hidden">MD</p>
		<p class="hidden lg:block xl:hidden">LG</p>
		<p class="hidden xl:block 2xl:hidden">XL</p>
		<p class="3xl:hidden hidden 2xl:block">2XL</p>
		<p class="3xl:block hidden">3XL</p>
	</div>
{/if}

<!-- w-full, not min-w-screen: 100vw counts the scrollbar, so a page that scrolls down would be a
     few pixels wider than the window and scroll sideways too (Firefox). The pad's frame is as tall
     as what Safari leaves (100dvh): min-h-screen (100vh) would make the page scroll under Safari's
     bar there. -->
<div class={['relative w-full', { 'min-h-screen': !pad }]}>
	{@render children()}
</div>
