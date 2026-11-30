<!--
	@component
	A person's round picture on a pad. One that doesn't load (file gone, PocketBase down) shows the
	default avatar instead, once.
-->
<script lang="ts">
	import { DEFAULT_AVATAR } from '#lib/slides/people.ts';

	interface Props {
		src: string;
		/** px (without it, the class sizes it) */
		size?: number;
		class?: string;
	}

	let { src, size, class: className = '' }: Props = $props();

	let failed = $state('');
	const shown = $derived(src && src !== failed ? src : DEFAULT_AVATAR);
</script>

<img
	class="pad-picture {className}"
	src={shown}
	alt=""
	width={size}
	height={size}
	style:width={size ? `${size}px` : undefined}
	style:height={size ? `${size}px` : undefined}
	draggable={false}
	onerror={() => {
		if (shown !== DEFAULT_AVATAR) failed = shown;
	}}
/>

<style>
	.pad-picture {
		flex-shrink: 0;
		border-radius: 9999px;
		object-fit: cover;
		background: #ece7da;
	}
</style>
