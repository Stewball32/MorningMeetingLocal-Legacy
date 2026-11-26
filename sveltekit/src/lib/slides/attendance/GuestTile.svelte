<!--
	@component
	One guest's picture on the guest screen: a big button with their picture and name. Like the
	students' buttons it turns green when they are here (with a check), and a tap switches it.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { DEFAULT_AVATAR } from '#lib/slides/people.ts';

	interface Props {
		label: string;
		/** the picture's URL ('' shows the default avatar) */
		picture: string;
		here: boolean;
		/** a tap is on its way: the tile shows what it will be, and more taps wait */
		busy?: boolean;
		onclick: () => void;
	}

	let { label, picture, here, busy = false, onclick }: Props = $props();

	// a picture that doesn't load (file gone, PocketBase down) shows the default avatar, once
	let failed = $state('');
	const src = $derived(picture && picture !== failed ? picture : DEFAULT_AVATAR);
</script>

<button
	type="button"
	class="btn {here
		? 'preset-tonal-success border-success-500'
		: 'preset-tonal-surface border-surface-300'} relative flex h-full w-full flex-col items-center justify-start gap-[4%] overflow-hidden rounded-3xl border-4 p-[5%] whitespace-normal"
	class:opacity-70={busy}
	aria-pressed={here}
	aria-busy={busy}
	title={label}
	data-guest-tile
	{onclick}
>
	<!-- the picture takes the room the name leaves (a long name gets a second line) -->
	<span class="flex min-h-0 w-full flex-1 justify-center">
		<img
			class="aspect-square h-full max-w-full rounded-full object-cover"
			{src}
			alt=""
			draggable={false}
			onerror={() => {
				if (src !== DEFAULT_AVATAR) failed = src;
			}}
		/>
	</span>
	<span
		class="text-size-1 line-clamp-2 w-full shrink-0 text-center leading-tight font-bold break-words"
		data-guest-name
	>
		{label}
	</span>
	{#if here}
		<span
			class="preset-filled-success-500 text-size-0 absolute top-[3%] right-[3%] flex items-center gap-[0.2em] rounded-full px-[0.5em] py-[0.15em] font-bold shadow"
		>
			<Check class="size-[1.1em]" aria-hidden="true" strokeWidth={3} />
			Here!
		</span>
	{/if}
</button>
