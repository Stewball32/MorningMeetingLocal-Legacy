<!--
	@component
	The Icons page's toolbar (the page keeps it at the top while the grid scrolls): the search,
	"Used for" (one choice per use, built from USES), the tags (a row of chips that scrolls
	sideways, and under a chosen tag with sub-tags a second row: "All <tag>" and its sub-tags; one
	select on narrow screens; "Manage tags"; all hidden without icon tags), the sort, Select, and
	the results line ("312 icons", Clear filters, "2 icons changed since", Update view). Every
	choice shows how many icons it would show. Its height only changes with the view (the second
	row of tags comes and goes when the filter does), so the grid under it never moves meanwhile.
-->
<script lang="ts">
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';
	import Tags from '@lucide/svelte/icons/tags';
	import {
		SORTS,
		tagChips,
		tagChoices,
		USE_FILTERS,
		type Facets,
		type IconFilter,
		type SortKey
	} from './browse.ts';
	import type { TagIndex } from './tags.ts';

	interface Props {
		filter: IconFilter;
		facets: Facets;
		/** Whether PocketBase has icon tags (migration 11): the tags show. */
		tagsOn: boolean;
		/** Every tag. */
		tags: TagIndex;
		/** The top-level tag whose sub-tags have a second row (kept while the view lasts). */
		subRowOf: string | null;
		/** How many icons the view shows. */
		shown: number;
		/** How many a fresh view would show differently ("2 icons changed since"). */
		changed: number;
		filtered: boolean;
		selecting: boolean;
		onFilter: (change: Partial<IconFilter>) => void;
		onClear: () => void;
		onUpdate: () => void;
		onSelect: () => void;
		onManageTags: () => void;
	}

	let {
		filter,
		facets,
		tagsOn,
		tags,
		subRowOf,
		shown,
		changed,
		filtered,
		selecting,
		onFilter,
		onClear,
		onUpdate,
		onSelect,
		onManageTags
	}: Props = $props();

	const id = $props.id();
	/** The tag select's value for "All tags" (a tag's id is never this; '' is "No tags"). */
	const ALL = '*';
	const number = (count: number) => count.toLocaleString('en-US');
	/** "1 icon", "2,550 icons" */
	const icons = (count: number) => (count === 1 ? '1 icon' : `${number(count)} icons`);
	const chips = $derived(tagsOn ? tagChips(tags, facets.tags, filter.tag, subRowOf) : null);
	const subParent = $derived(chips?.sub ? tags.byId.get(chips.sub.parent) : undefined);
	const choices = $derived(tagsOn ? tagChoices(tags, facets.tags, filter.tag) : []);

	// `relative`: each chip holds its radio (sr-only is absolute), so the chips scrolled out of the
	// row never make the page itself wider than the window
	const chipClass =
		'relative flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-sm select-none has-focus-visible:outline-4 has-focus-visible:outline-offset-1 has-focus-visible:outline-primary-500 has-checked:preset-filled-primary-500 has-checked:border-primary-500 border-surface-300-700 hover:bg-surface-200-800';
</script>

<div
	class="card bg-surface-50-950/95 border-surface-200-800 space-y-2 border p-3 shadow-lg backdrop-blur"
	data-icon-toolbar
>
	<!--
		One row on wide screens; below lg, "Used for" gets a row of its own. No row wraps: its height
		never depends on the counts (a count that gets a digit longer must not move the grid).
	-->
	<div
		class="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
	>
		<label class="relative min-w-0">
			<span class="sr-only">Find icons by name</span>
			<Search
				class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 opacity-60"
				aria-hidden="true"
			/>
			<input
				type="search"
				class="input placeholder:text-surface-400-600 py-2 pr-3 pl-10 text-base"
				placeholder="Find an icon by name"
				autocomplete="off"
				spellcheck="false"
				value={filter.query}
				oninput={(event) => onFilter({ query: event.currentTarget.value })}
				data-icon-search
			/>
		</label>

		<fieldset
			class="col-span-3 row-start-2 flex min-w-0 items-center gap-2 overflow-x-auto lg:col-span-1 lg:col-start-2 lg:row-start-1"
			data-use-filter
		>
			<legend class="sr-only">Used for</legend>
			<span class="shrink-0 text-sm lg:sr-only" aria-hidden="true">Used for</span>
			<div class="border-surface-300-700 rounded-base flex shrink-0 overflow-hidden border">
				{#each USE_FILTERS as choice, index (choice.key)}
					<label
						class="has-checked:preset-filled-primary-500 hover:bg-surface-200-800 has-focus-visible:outline-primary-500 relative flex cursor-pointer items-center gap-1.5 px-3 py-2 text-sm select-none has-focus-visible:outline-4 has-focus-visible:-outline-offset-4 {index >
						0
							? 'border-surface-300-700 border-l'
							: ''}"
					>
						<input
							type="radio"
							class="sr-only"
							name="{id}-use"
							value={choice.key}
							checked={filter.use === choice.key}
							onchange={() => onFilter({ use: choice.key })}
						/>
						{choice.label}
						<span class="text-xs tabular-nums opacity-80">{number(facets.uses[choice.key])}</span>
					</label>
				{/each}
			</div>
		</fieldset>

		<label class="flex shrink-0 items-center gap-2 text-sm">
			<span class="sr-only sm:not-sr-only">Sort</span>
			<select
				class="select w-auto py-2 pr-8 pl-3 text-sm"
				value={filter.sort}
				onchange={(event) => onFilter({ sort: event.currentTarget.value as SortKey })}
				data-icon-sort
			>
				{#each SORTS as sort (sort.key)}
					<option value={sort.key}>{sort.label}</option>
				{/each}
			</select>
		</label>

		<button
			type="button"
			class="btn {selecting ? 'preset-filled-primary-500' : 'preset-tonal-primary'} px-4 py-2"
			aria-pressed={selecting}
			onclick={onSelect}
			data-select-mode
		>
			<ListChecks class="size-5" aria-hidden="true" />
			Select
		</button>
	</div>

	{#if tagsOn && chips}
		<div class="hidden items-center gap-2 sm:flex" data-tag-filter>
			<fieldset class="min-w-0 flex-1" data-tag-chips>
				<legend class="sr-only">Tags</legend>
				<!-- Always scrollable: a scrollbar that came and went would change the toolbar's height. -->
				<div class="-mx-1 flex [scrollbar-width:thin] gap-2 overflow-x-scroll px-1 py-1">
					{#each chips.top as chip (chip.value ?? ALL)}
						{@const on = chip.value === chips.topValue}
						<label class="{chipClass} {chip.count === 0 && !on ? 'opacity-60' : ''}">
							<input
								type="radio"
								class="sr-only"
								name="{id}-tag"
								value={chip.value ?? ALL}
								checked={on}
								onchange={() => onFilter({ tag: chip.value })}
								onclick={() => {
									// the parent of the chosen sub-tag is on already: back to all of it
									if (on && filter.tag !== chip.value) onFilter({ tag: chip.value });
								}}
							/>
							{chip.label}
							<span class="text-xs tabular-nums opacity-80">{number(chip.count)}</span>
						</label>
					{/each}
				</div>
			</fieldset>
			<button
				type="button"
				class="btn preset-tonal shrink-0 px-3 py-1.5 text-sm"
				onclick={onManageTags}
				data-manage-tags-open
			>
				<Tags class="size-4" aria-hidden="true" />
				Manage tags
			</button>
		</div>
		{#if chips.sub}
			<fieldset class="hidden min-w-0 sm:block" data-subtag-chips>
				<legend class="sr-only">Under {subParent?.name}</legend>
				<div
					class="border-surface-300-700 -mx-1 flex [scrollbar-width:thin] gap-2 overflow-x-scroll border-l-4 px-1 py-1 pl-2"
				>
					{#each chips.sub.chips as chip (chip.value)}
						{@const on = chip.value === filter.tag}
						<label class="{chipClass} {chip.count === 0 && !on ? 'opacity-60' : ''}">
							<input
								type="radio"
								class="sr-only"
								name="{id}-subtag"
								value={chip.value}
								checked={on}
								onchange={() => onFilter({ tag: chip.value })}
							/>
							{chip.label}
							<span class="text-xs tabular-nums opacity-80">{number(chip.count)}</span>
						</label>
					{/each}
				</div>
			</fieldset>
		{/if}
		<div class="flex items-center gap-2 sm:hidden">
			<label class="flex min-w-0 flex-1 items-center gap-2 text-sm">
				<span class="shrink-0">Tag</span>
				<select
					class="select py-2 pr-8 pl-3 text-sm"
					value={filter.tag ?? ALL}
					onchange={(event) => {
						const value = event.currentTarget.value;
						onFilter({ tag: value === ALL ? null : value });
					}}
					data-tag-select
				>
					{#each choices as choice (choice.value ?? ALL)}
						<option value={choice.value ?? ALL}>{choice.label} ({number(choice.count)})</option>
					{/each}
				</select>
			</label>
			<button
				type="button"
				class="btn preset-tonal shrink-0 px-3 py-2 text-sm"
				aria-label="Manage tags"
				onclick={onManageTags}
			>
				<Tags class="size-4" aria-hidden="true" />
			</button>
		</div>
	{/if}

	<!--
		One line of a fixed height. On narrow screens it says "147 changed" (not "147 icons changed
		since"), and only that text is ever cut short: the buttons always show in full. The spaces sit
		outside the hidden words (Svelte drops a space that starts an element; the browser shows one
		space where two meet), so the text itself always reads "147 icons changed since".
	-->
	<div
		class="flex h-8 items-center gap-2 overflow-hidden text-sm whitespace-nowrap sm:gap-3"
		data-results
	>
		<p class="shrink-0 font-semibold" aria-live="polite" aria-atomic="true" data-results-count>
			{icons(shown)}
		</p>
		{#if filtered}
			<button
				type="button"
				class="btn preset-tonal shrink-0 px-2.5 py-0.5 text-sm"
				onclick={onClear}
				data-clear-filters
			>
				Clear filters
			</button>
		{/if}
		{#if changed > 0}
			<p class="min-w-0 truncate opacity-80" title="{icons(changed)} changed since" data-changed>
				{number(changed)} <span class="hidden sm:inline">{changed === 1 ? 'icon' : 'icons'}</span>
				changed <span class="hidden sm:inline">since</span>
			</p>
			<button
				type="button"
				class="btn preset-tonal-primary shrink-0 px-2.5 py-0.5 text-sm"
				onclick={onUpdate}
				data-update-view
			>
				<RefreshCw class="size-4" aria-hidden="true" />
				Update view
			</button>
		{/if}
	</div>
</div>
