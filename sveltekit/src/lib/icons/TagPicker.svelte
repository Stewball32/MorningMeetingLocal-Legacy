<!--
	@component
	Finding an icon tag to pick (the edit dialog's "Add tag", the bulk "Add tag…" and "Remove
	tag…"): a text box with the matching tags listed under it (a combobox: arrows, Enter, Escape).
	Sub-tags read "Animals › Birds", and a search for "animals" finds them too. With `onCreate`,
	the list ends with “New tag "…"” when no tag has that name: it asks whether the new tag goes
	under a top-level tag, then makes it on the spot and picks it.

	The list is in the flow (not floating), so a dialog's scrolling never cuts it off. Inside a
	dialog, call `dismiss()` from its canClose: Escape then closes the list (or the new tag's
	questions) first, and the dialog only with the next Escape.
-->
<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import { tick } from 'svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { isTagNameTaken, oneLevelProblem } from '#lib/pb/icon-tags.ts';
	import type { IconTag } from '#lib/pb/types.ts';
	import {
		indexTags,
		searchTags,
		TAG_NAME_MAX,
		tagLabel,
		tagNameProblem,
		tagWithName
	} from './tags.ts';

	interface Props {
		/** Every tag (the page's live list). */
		tags: readonly IconTag[];
		/** The tags it offers (ids); every tag when left out. */
		offer?: readonly string[];
		/** Tags already chosen: not offered. */
		exclude?: readonly string[];
		/** A note after an offered tag, e.g. "on 12" ('' for none). */
		note?: (id: string) => string;
		/**
		 * A tag was picked. After “New tag "…"”, focus comes back to the text box, unless this moved
		 * it on (wait for it: it may return a promise).
		 */
		onPick: (tag: IconTag) => void | Promise<void>;
		/** Makes a tag (and puts it in the page's list); offers “New tag "…"” when given. */
		onCreate?: (name: string, parent: string) => Promise<IconTag>;
		/** The text box's name for screen readers and its label ("Add tag"). */
		label: string;
		placeholder?: string;
		disabled?: boolean;
		/** Ids of hints about the box, for aria-describedby. */
		describedBy?: string;
		/** List the tags as soon as the box has focus (not only once something is typed). */
		listOnFocus?: boolean;
	}

	let {
		tags,
		offer,
		exclude = [],
		note,
		onPick,
		onCreate,
		label,
		placeholder = 'Type to find a tag',
		disabled = false,
		describedBy,
		listOnFocus = false
	}: Props = $props();

	/** Listed at most; typing narrows the rest down. */
	const MAX_LISTED = 60;

	const id = $props.id();
	const listId = `${id}-list`;
	const optionId = (index: number) => `${id}-option-${index}`;

	let query = $state('');
	let open = $state(false);
	let active = $state(0);
	/** A new tag being made: its name and the top-level tag it goes under ('' for none). */
	let creating: { name: string; parent: string } | null = $state(null);
	let createError = $state('');
	let createBusy = $state(false);

	let root: HTMLDivElement | undefined = $state();
	let input: HTMLInputElement | undefined = $state();
	let createButton: HTMLButtonElement | undefined = $state();

	const index = $derived(indexTags(tags));
	const typed = $derived(query.trim());
	const found = $derived.by(() => {
		const left = new Set(exclude);
		return searchTags(index, query, offer).filter((tag) => !left.has(tag.id));
	});
	/** The tag that already has the typed name (whether offered or not). */
	const sameName = $derived(typed ? tagWithName(typed, tags) : undefined);
	type Option = { kind: 'tag'; tag: IconTag } | { kind: 'new'; name: string };
	const options: Option[] = $derived([
		...found.slice(0, MAX_LISTED).map((tag): Option => ({ kind: 'tag', tag })),
		...(onCreate && typed && !sameName ? [{ kind: 'new', name: typed } as Option] : [])
	]);
	const listed = $derived(open && !creating);
	/** Why the list is empty, when it is. */
	const emptyText = $derived(
		sameName && exclude.includes(sameName.id)
			? `“${sameName.name}” is already there.`
			: typed
				? `No tag has “${typed}” in its name.`
				: 'No tags to choose from.'
	);

	function show() {
		open = true;
		active = Math.min(active, Math.max(options.length - 1, 0));
	}

	function onInput(text: string) {
		query = text;
		active = 0;
		open = !!text.trim() || listOnFocus;
	}

	async function choose(option: Option) {
		if (option.kind === 'tag') {
			query = '';
			open = listOnFocus;
			active = 0;
			onPick(option.tag);
			return;
		}
		creating = { name: option.name, parent: '' };
		createError = tagNameProblem(option.name, tags);
		open = false;
		await tick();
		createButton?.focus();
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.isComposing) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			if (!open) show();
			else active = Math.min(active + 1, options.length - 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			if (open) active = Math.max(active - 1, 0);
		} else if (event.key === 'Enter') {
			// never sends the form the box sits in
			event.preventDefault();
			if (listed && options[active]) choose(options[active]);
			else if (typed) show();
		} else if (event.key === 'Escape' && !event.defaultPrevented && dismiss()) {
			// the list closes; the dialog stays
			event.preventDefault();
			event.stopPropagation();
		}
	}

	/**
	 * Closes the list, or puts away the new tag's questions: true when there was something to
	 * close (a dialog's canClose then keeps the dialog open for this Escape).
	 */
	export function dismiss(): boolean {
		if (creating && !createBusy) {
			cancelCreate();
			return true;
		}
		if (listed && (options.length > 0 || typed)) {
			open = false;
			return true;
		}
		return false;
	}

	async function cancelCreate() {
		creating = null;
		createError = '';
		await tick();
		input?.focus();
	}

	async function create() {
		if (!creating || !onCreate || createBusy) return;
		const { name, parent } = creating;
		const problem = tagNameProblem(name, tags);
		if (problem) {
			createError = problem;
			return;
		}
		createBusy = true;
		createError = '';
		try {
			const tag = await onCreate(name, parent);
			creating = null;
			query = '';
			open = listOnFocus;
			await onPick(tag);
			await tick();
			// the Make tag button is gone: back to the box for the next tag, unless picking it
			// moved the focus on (bulk Add tag… goes to its Add button)
			const now = document.activeElement;
			if (!now || now === document.body || !now.isConnected || root?.contains(now)) input?.focus();
		} catch (error) {
			const taken = isTagNameTaken(error);
			createError = taken
				? `There's already a tag called “${name.trim()}” (made just now in another window): find it in the list.`
				: oneLevelProblem(error) || describeError(error, `make the tag “${name.trim()}”`).message;
		} finally {
			createBusy = false;
		}
	}
</script>

<div
	bind:this={root}
	class="space-y-1"
	onfocusout={(event) => {
		const next = event.relatedTarget;
		if (!(next instanceof Node) || !event.currentTarget.contains(next)) open = false;
	}}
	data-tag-picker
>
	<input
		bind:this={input}
		type="text"
		class="input placeholder:text-surface-400-600 px-3 py-2 text-base"
		role="combobox"
		aria-label={label}
		aria-autocomplete="list"
		aria-expanded={listed}
		aria-controls={listId}
		aria-activedescendant={listed && options[active] ? optionId(active) : undefined}
		aria-describedby={describedBy}
		autocomplete="off"
		spellcheck="false"
		maxlength={TAG_NAME_MAX * 2}
		{placeholder}
		{disabled}
		value={query}
		oninput={(event) => onInput(event.currentTarget.value)}
		onkeydown={onKeydown}
		onfocus={() => {
			if (listOnFocus) show();
		}}
		onclick={() => {
			if (!open && (listOnFocus || typed)) show();
		}}
		data-tag-search
	/>
	<!-- Always there (empty when closed): the box's aria-controls points at it. -->
	<ul
		id={listId}
		role="listbox"
		aria-label="Tags"
		class="border-surface-300-700 rounded-base max-h-60 overflow-y-auto {listed
			? 'border p-1'
			: 'hidden'}"
		data-tag-options
	>
		{#if listed}
			{#each options as option, at (option.kind === 'tag' ? option.tag.id : '+new')}
				{@const text = note && option.kind === 'tag' ? note(option.tag.id) : ''}
				<!-- The keys are the text box's (aria-activedescendant): a click is for the pointer. -->
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id={optionId(at)}
					role="option"
					aria-selected={at === active}
					class="rounded-base flex cursor-pointer items-center gap-2 px-3 py-2 {at === active
						? 'preset-tonal-primary'
						: 'hover:bg-surface-200-800'}"
					onpointerdown={(event) => event.preventDefault()}
					onpointermove={() => (active = at)}
					onclick={() => choose(option)}
					data-tag-option={option.kind === 'tag' ? option.tag.id : 'new'}
				>
					{#if option.kind === 'tag'}
						<span class="min-w-0 flex-1 truncate">{tagLabel(index, option.tag.id)}</span>
						{#if text}<span class="shrink-0 text-sm opacity-80">{text}</span>{/if}
					{:else}
						<Plus class="size-4 shrink-0" aria-hidden="true" />
						<span class="min-w-0 flex-1 truncate">New tag “{option.name}”</span>
					{/if}
				</li>
			{:else}
				<li class="px-3 py-2 text-sm opacity-80" role="presentation">{emptyText}</li>
			{/each}
			{#if found.length > MAX_LISTED}
				<li class="px-3 py-1 text-sm opacity-80" role="presentation">
					and {found.length - MAX_LISTED} more: type to narrow them down.
				</li>
			{/if}
		{/if}
	</ul>

	{#if creating}
		<div
			class="card preset-tonal-surface flex flex-wrap items-end gap-2 p-3"
			role="group"
			aria-label="New tag “{creating.name}”"
			data-tag-create
		>
			<p class="w-full text-sm font-semibold">New tag “{creating.name}”</p>
			<label class="min-w-56 flex-1 text-sm">
				<span class="block pb-1">Put it under</span>
				<select
					class="select py-1.5 pr-8 pl-3 text-sm"
					value={creating.parent}
					disabled={createBusy}
					onchange={(event) => {
						if (creating) creating.parent = event.currentTarget.value;
					}}
					onkeydown={(event) => {
						if (event.key === 'Enter') {
							event.preventDefault();
							create();
						}
					}}
					data-tag-create-parent
				>
					<option value="">Nothing: a tag of its own</option>
					{#each index.top as tag (tag.id)}
						<option value={tag.id}>{tag.name}</option>
					{/each}
				</select>
			</label>
			<button
				bind:this={createButton}
				type="button"
				class="btn preset-filled-primary-500 px-4 py-1.5 text-sm"
				disabled={createBusy || !!tagNameProblem(creating.name, tags)}
				onclick={create}
				data-tag-create-save
			>
				{createBusy ? 'Making it…' : 'Make tag'}
			</button>
			<button
				type="button"
				class="btn preset-tonal px-4 py-1.5 text-sm"
				disabled={createBusy}
				onclick={cancelCreate}
			>
				Cancel
			</button>
			{#if createError}
				<p class="text-error-700-300 w-full text-sm font-semibold" role="alert">
					{createError}
				</p>
			{/if}
		</div>
	{/if}
</div>
