<!--
	@component
	"Choose from Icons": a search over the Icons page's pictures (every icon with a picture, for
	guests or the calendar alike) and a grid of them. A tap picks one; the form then copies its
	picture into the question (iconPicture), the way Add New Guest copies an icon into a new guest's
	picture, so the question keeps it even if the icon changes or goes.
-->
<script lang="ts">
	import ImageOff from '@lucide/svelte/icons/image-off';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { onDestroy, onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { LiveList } from '#lib/editor/live-list.svelte.ts';
	import { ICONS, iconPictureUrl, listIcons } from '#lib/pb/icons.ts';
	import type { IconRecord } from '#lib/pb/types.ts';
	import { searchByText } from '#lib/search.ts';

	interface Props {
		onPick: (icon: IconRecord) => void;
		onClose: () => void;
		/** The icon whose picture is being copied (its tile says so); '' for none. */
		copying?: string;
		disabled?: boolean;
	}

	let { onPick, onClose, copying = '', disabled = false }: Props = $props();

	const icons = new LiveList<IconRecord>({
		collection: ICONS,
		load: listIcons,
		doing: 'load the icons'
	});
	onMount(() => icons.start());
	onDestroy(() => icons.stop());

	let search = $state('');
	/** Only icons with a picture: there is nothing to copy from the others. */
	const withPicture = $derived(icons.items.filter((icon) => !!icon.image));
	const found = $derived(searchByText(withPicture, search, (icon) => icon.name));
	/** Pictures that didn't load: their tiles show a plain one. */
	const failed = new SvelteSet<string>();

	/** Enter in the search picks the only icon found; it never sends the form it sits in. */
	function onSearchKeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		if (found.length === 1 && !disabled) onPick(found[0]);
	}
</script>

<div
	class="card bg-surface-50-950 border-surface-200-800 space-y-3 border p-3"
	role="group"
	aria-label="Choose a picture from Icons"
	data-icon-lookup
>
	<div class="flex flex-wrap items-center gap-2">
		<label class="relative min-w-48 flex-1">
			<span class="sr-only">Find an icon by name</span>
			<Search
				class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 opacity-60"
				aria-hidden="true"
			/>
			<input
				type="search"
				class="input placeholder:text-surface-400-600 py-2 pr-3 pl-10 text-base"
				placeholder="Find an icon by name"
				autocomplete="off"
				bind:value={search}
				onkeydown={onSearchKeydown}
				data-icon-search
			/>
		</label>
		<button type="button" class="btn preset-tonal px-3 py-2" onclick={onClose} data-icon-close>
			<X class="size-5" aria-hidden="true" />
			Close
		</button>
	</div>

	{#if icons.status === 'loading'}
		<p class="py-2 opacity-80">Loading the icons…</p>
	{:else if icons.status === 'error'}
		<div class="flex flex-wrap items-center gap-3 py-2">
			<p class="min-w-48 flex-1 text-sm">{icons.loadError}</p>
			<button
				type="button"
				class="btn preset-tonal px-3 py-1.5"
				disabled={icons.retrying}
				onclick={icons.load}
			>
				<RefreshCw class="size-4 {icons.retrying ? 'animate-spin' : ''}" aria-hidden="true" />
				Try again
			</button>
		</div>
	{:else if withPicture.length === 0}
		<p class="py-2">
			There are no icons with a picture yet. Add some on the Icons page (from Home), or upload a
			picture here.
		</p>
	{:else if found.length === 0}
		<p class="py-2">No icon's name has “{search.trim()}” in it.</p>
	{:else}
		<ul
			class="grid max-h-80 grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2 overflow-y-auto p-1"
			aria-label="Icons"
			data-icon-options
		>
			{#each found as icon (icon.id)}
				{@const url = iconPictureUrl(icon, '100x100')}
				<li>
					<button
						type="button"
						class="rounded-base hover:preset-tonal-primary flex w-full flex-col items-center gap-1 p-2 text-center {copying ===
						icon.id
							? 'preset-tonal-primary'
							: ''}"
						disabled={disabled || !!copying}
						aria-busy={copying === icon.id}
						onclick={() => onPick(icon)}
						data-icon-option={icon.id}
					>
						{#if !failed.has(url)}
							<img
								src={url}
								alt=""
								class="bg-surface-100-900 size-16 rounded-sm object-contain"
								loading="lazy"
								draggable={false}
								onerror={() => failed.add(url)}
							/>
						{:else}
							<span
								class="bg-surface-100-900 flex size-16 items-center justify-center rounded-sm"
								aria-hidden="true"
							>
								<ImageOff class="size-8 opacity-50" />
							</span>
						{/if}
						<span class="line-clamp-2 text-sm leading-tight break-words">
							{copying === icon.id ? 'Copying…' : icon.name}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
