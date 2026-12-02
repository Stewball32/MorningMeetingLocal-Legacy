<!--
	@component
	"Category…" for the selected icons (inside an EditorDialog): one category from the table (see
	categories.ts), "My own" last, then Move. The page makes the change, a few icons at a time.
-->
<script lang="ts">
	import { Dialog } from '@skeletonlabs/skeleton-svelte';
	import { untrack } from 'svelte';
	import { plural } from '#lib/editor/list.ts';
	import { CATEGORIES } from './categories.ts';

	interface Props {
		/** How many icons are selected. */
		count: number;
		/** The category most of them have now, to start with. */
		initial?: string;
		onChoose: (key: string) => void;
		onCancel: () => void;
	}

	let { count, initial = '', onChoose, onCancel }: Props = $props();

	// The dialog's own choice, from the first `initial` (created anew for each opening)
	let chosen = $state(untrack(() => initial));
	const name = $props.id();
</script>

<form
	class="flex min-h-0 flex-1 flex-col"
	onsubmit={(event) => {
		event.preventDefault();
		onChoose(chosen);
	}}
	data-bulk-category-form
>
	<header class="border-surface-200-800 shrink-0 border-b px-6 py-3">
		<Dialog.Title class="h4">Category for {plural(count, 'icon')}</Dialog.Title>
	</header>
	<fieldset class="min-h-0 flex-1 overflow-y-auto px-6 py-3">
		<legend class="sr-only">Category</legend>
		<div class="grid gap-1 sm:grid-cols-2">
			{#each CATEGORIES as category (category.key)}
				<label
					class="rounded-base hover:bg-surface-200-800 has-checked:preset-tonal-primary flex cursor-pointer items-center gap-2 px-3 py-2"
				>
					<input
						type="radio"
						class="radio"
						{name}
						value={category.key}
						checked={chosen === category.key}
						onchange={() => (chosen = category.key)}
						data-initial-focus={chosen === category.key ? '' : undefined}
					/>
					{category.label}
				</label>
			{/each}
		</div>
	</fieldset>
	<footer class="border-surface-200-800 flex shrink-0 justify-end gap-3 border-t px-6 py-3">
		<button type="button" class="btn preset-tonal px-5 py-2" onclick={onCancel}>Cancel</button>
		<button type="submit" class="btn preset-filled-primary-500 px-5 py-2">Move</button>
	</footer>
</form>
