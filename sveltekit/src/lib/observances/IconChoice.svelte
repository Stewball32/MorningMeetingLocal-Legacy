<!--
	@component
	Choosing an icon (from the Icons page) as an observance's picture: the icons with "Calendar"
	on, and "Show all icons" for the rest. Radio buttons, so the arrow keys move between them. Each
	shows its picture and name; one without a picture (or whose picture doesn't load) a plain tile.

	With thousands of icons, "Show all icons" stays quick: a search and the category (where
	PocketBase has icon categories) narrow it, and only the first LIMIT are shown, with "Show
	more" (the chosen icon always stays in sight).
-->
<script lang="ts">
	import ImageOff from '@lucide/svelte/icons/image-off';
	import Search from '@lucide/svelte/icons/search';
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { countFacets, filterIcons, NO_FILTER } from '#lib/icons/browse.ts';
	import { hasCategories } from '#lib/icons/categories.ts';
	import { iconPictureUrl } from '#lib/pb/observances.ts';
	import type { IconRecord } from '#lib/pb/types.ts';

	interface Props {
		/** Every icon (the page's live list). */
		icons: readonly IconRecord[];
		/** The chosen icon's id ('' for none). */
		value: string;
		onChange: (id: string) => void;
		/** The icons couldn't be loaded (yet). */
		status?: 'loading' | 'ready' | 'error';
		disabled?: boolean;
		error?: string;
		/** id for the message, for aria-describedby. */
		errorId?: string;
	}

	let {
		icons,
		value,
		onChange,
		status = 'ready',
		disabled = false,
		error,
		errorId
	}: Props = $props();

	const calendarIcons = $derived(icons.filter((icon) => icon.for_calendar));
	const others = $derived(icons.filter((icon) => !icon.for_calendar));
	// Start with every icon shown when the chosen one isn't a calendar icon.
	let showAll = $state(untrack(() => !!value && !icons.find((i) => i.id === value)?.for_calendar));

	/** Icons shown at first with "Show all icons", and added by "Show more". */
	const LIMIT = 48;
	let search = $state('');
	/** A category key ('' for "My own"), or null for every category. */
	let category: string | null = $state(null);
	let limit = $state(LIMIT);
	const categories = $derived(hasCategories(icons));
	const filter = $derived({ ...NO_FILTER, query: search, category: categories ? category : null });
	/** "Show all icons": the calendar icons first, then the others, by name, narrowed. */
	const matching = $derived(
		showAll ? [...filterIcons(calendarIcons, filter), ...filterIcons(others, filter)] : []
	);
	const categoryCounts = $derived(
		showAll && categories
			? countFacets(icons, filter).categories.filter(
					(each) => each.count > 0 || each.key === category
				)
			: []
	);
	const chosen = $derived(icons.find((icon) => icon.id === value));
	const shown = $derived.by(() => {
		if (!showAll) return icons.filter((i) => i.for_calendar || i.id === value);
		const first = matching.slice(0, limit);
		// the chosen icon stays in sight, first, even when the search or the limit leaves it out
		return chosen && !first.includes(chosen) ? [chosen, ...first] : first;
	});
	const number = (count: number) => count.toLocaleString('en-US');
	const missing = $derived(!!value && status === 'ready' && !chosen);
	/** Pictures that didn't load (file missing, PocketBase down): their icons show the plain tile. */
	const failed = new SvelteSet<string>();

	const name = $props.id();
</script>

<div class="space-y-2" data-icon-choice>
	{#if status === 'loading'}
		<p class="text-sm opacity-80">Loading the icons…</p>
	{:else if status === 'error'}
		<p class="text-sm opacity-80">
			Couldn't load the icons just now; they show up here as soon as PocketBase answers.
		</p>
	{:else if icons.length === 0}
		<p class="text-sm opacity-80">
			There are no icons yet. Add pictures on the Icons page (from Home) and turn on Calendar.
		</p>
	{:else}
		{#if calendarIcons.length === 0 && !showAll}
			<p class="text-sm opacity-80">
				No icon has Calendar turned on yet (on the Icons page). You can still use any icon:
			</p>
		{/if}
		{#if missing}
			<p class="text-error-700-300 text-sm font-semibold">
				The icon it used is gone (deleted on the Icons page). Choose another one.
			</p>
		{/if}
		{#if showAll}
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
						value={search}
						{disabled}
						oninput={(event) => {
							search = event.currentTarget.value;
							limit = LIMIT;
						}}
						onkeydown={(event) => {
							// Enter never sends the observance form it sits in
							if (event.key === 'Enter') event.preventDefault();
						}}
						data-icon-choice-search
					/>
				</label>
				{#if categories}
					<label class="shrink-0">
						<span class="sr-only">Category</span>
						<select
							class="select w-auto py-2 pr-8 pl-3 text-base"
							value={category ?? '*'}
							{disabled}
							onchange={(event) => {
								const key = event.currentTarget.value;
								category = key === '*' ? null : key;
								limit = LIMIT;
							}}
							data-icon-choice-category
						>
							<option value="*">All categories</option>
							{#each categoryCounts as each (each.key)}
								<option value={each.key}>{each.label} ({number(each.count)})</option>
							{/each}
						</select>
					</label>
				{/if}
			</div>
		{/if}
		<div
			role="radiogroup"
			aria-label="Icons"
			aria-describedby={error ? errorId : undefined}
			class="border-surface-200-800 rounded-base grid max-h-80 grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2 overflow-y-auto border p-1"
		>
			{#each shown as icon (icon.id)}
				{@const url = iconPictureUrl(icon, '100x100')}
				<label
					class="rounded-base hover:preset-tonal-primary has-checked:preset-tonal-primary has-checked:ring-primary-500 has-focus-visible:ring-primary-500 flex cursor-pointer flex-col items-center gap-1 p-2 text-center ring-2 ring-transparent has-focus-visible:ring-4"
					data-icon={icon.id}
				>
					<input
						type="radio"
						class="sr-only"
						{name}
						value={icon.id}
						checked={icon.id === value}
						{disabled}
						onchange={() => onChange(icon.id)}
					/>
					{#if url && !failed.has(url)}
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
					<span class="line-clamp-2 text-sm leading-tight break-words">{icon.name}</span>
					{#if !url}
						<span class="text-xs opacity-80">No picture</span>
					{/if}
				</label>
			{/each}
			{#if showAll && matching.length === 0}
				<p class="col-span-full p-2 text-sm opacity-80">
					No icon's name has “{search.trim()}” in it{category !== null ? ' in this category' : ''}.
				</p>
			{/if}
			{#if matching.length > limit}
				<div class="col-span-full flex flex-wrap items-center justify-center gap-3 py-2">
					<p class="text-sm opacity-80" data-icon-choice-more-text>
						Showing {number(limit)} of {number(matching.length)}: type a name to find one.
					</p>
					<button
						type="button"
						class="btn preset-tonal px-3 py-1.5 text-sm"
						{disabled}
						onclick={() => (limit += LIMIT)}
						data-icon-choice-more
					>
						Show more
					</button>
				</div>
			{/if}
		</div>
		{#if chosen && !chosen.image}
			<p class="text-sm opacity-80">
				{chosen.name} has no picture yet, so the calendar shows its default picture until it gets one
				(on the Icons page).
			</p>
		{/if}
		{#if others.length > 0}
			<button
				type="button"
				class="btn preset-tonal px-3 py-1.5 text-sm"
				aria-expanded={showAll}
				{disabled}
				onclick={() => (showAll = !showAll)}
			>
				{showAll
					? 'Only icons for the calendar'
					: `Show all icons (${others.length} more, e.g. guest pictures)`}
			</button>
		{/if}
	{/if}
	{#if error}
		<p id={errorId} class="text-error-700-300 text-sm font-semibold">{error}</p>
	{/if}
</div>
