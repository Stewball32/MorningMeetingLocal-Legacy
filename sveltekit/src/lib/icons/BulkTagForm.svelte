<!--
	@component
	"Add tag…" and "Remove tag…" for the selected icons (inside an EditorDialog). Add: find any tag,
	or make a new one (TagPicker). Remove: the tags the selected icons have, each with how many of
	them have it. Once a tag is chosen, it says what will happen ("Add “Winter” to 40 icons: 3
	already have it"), and the button does it. The page makes the change, a few icons at a time,
	with Undo.
-->
<script lang="ts">
	import { Dialog } from '@skeletonlabs/skeleton-svelte';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import { plural } from '#lib/editor/list.ts';
	import type { IconRecord, IconTag } from '#lib/pb/types.ts';
	import { iconCount, planTag, tagsOfIcons } from './bulk.ts';
	import TagPicker from './TagPicker.svelte';
	import { indexTags, tagLabel } from './tags.ts';

	interface Props {
		mode: 'add' | 'remove';
		/** The selected icons. */
		icons: readonly IconRecord[];
		/** Every tag (the page's live list). */
		tags: readonly IconTag[];
		/** Makes a tag (Add only) and puts it in the page's list. */
		onCreate?: (name: string, parent: string) => Promise<IconTag>;
		onChoose: (tag: string) => void;
		onCancel: () => void;
	}

	let { mode, icons, tags, onCreate, onChoose, onCancel }: Props = $props();

	const add = $derived(mode === 'add');
	const index = $derived(indexTags(tags));
	let chosen = $state('');
	/** Chosen, then deleted in another window: nothing to do. */
	const chosenTag = $derived(chosen ? index.byId.get(chosen) : undefined);
	const chosenLabel = $derived(chosenTag ? tagLabel(index, chosenTag.id) : '');
	const plan = $derived(chosenTag ? planTag(icons, mode, chosenTag.id) : null);
	/** Remove: the selected icons' tags that exist, most common first. */
	const theirs = $derived(
		add
			? []
			: tagsOfIcons(
					icons,
					index.ordered.map((tag) => tag.id)
				).filter((each) => index.byId.has(each.id))
	);
	const counts = $derived(new Map(theirs.map((each) => [each.id, each.count])));

	let picker: ReturnType<typeof TagPicker> | undefined = $state();
	let submit: HTMLButtonElement | undefined = $state();

	async function pick(tag: IconTag) {
		chosen = tag.id;
		await tick();
		submit?.focus();
	}

	/** For the dialog's Escape: closes the tag list first. */
	export function dismiss(): boolean {
		return picker?.dismiss() ?? false;
	}
</script>

<form
	class="flex min-h-0 flex-1 flex-col"
	onsubmit={(event) => {
		event.preventDefault();
		if (chosenTag && plan && plan.change.length > 0) onChoose(chosenTag.id);
	}}
	data-bulk-tag-form={mode}
>
	<header class="border-surface-200-800 shrink-0 border-b px-6 py-3">
		<Dialog.Title class="h4">
			{add ? 'Add a tag to' : 'Remove a tag from'}
			{plural(icons.length, 'icon')}
		</Dialog.Title>
	</header>
	<div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-3">
		{#if !add && theirs.length === 0}
			<p data-bulk-tag-none>
				{icons.length === 1 ? 'This icon has' : 'These icons have'} no tags to remove.
			</p>
		{:else}
			<!-- The dialog starts in its text box ([data-tag-search]). -->
			<TagPicker
				bind:this={picker}
				{tags}
				offer={add ? undefined : theirs.map((each) => each.id)}
				note={add
					? undefined
					: (id) => `on ${(counts.get(id) ?? 0).toLocaleString('en-US')} of ${icons.length}`}
				onPick={pick}
				onCreate={add ? onCreate : undefined}
				label={add ? 'Tag to add' : 'Tag to remove'}
				placeholder={add ? 'Type to find a tag, or a new name' : 'Type to find a tag'}
				listOnFocus={!add}
			/>
			{#if chosenTag && plan}
				<div class="flex flex-wrap items-center gap-2" data-bulk-tag-chosen>
					<span
						class="preset-tonal-primary flex max-w-full items-center gap-1 rounded-full py-0.5 pr-1 pl-3 text-sm"
					>
						<span class="truncate">{chosenLabel}</span>
						<button
							type="button"
							class="hover:preset-filled-primary-500 flex size-6 shrink-0 items-center justify-center rounded-full"
							aria-label="Choose another tag"
							onclick={() => (chosen = '')}
						>
							<X class="size-3.5" aria-hidden="true" />
						</button>
					</span>
					<p class="text-sm" aria-live="polite" data-bulk-tag-plan>
						{#if plan.change.length === 0}
							{add
								? `They all have “${chosenLabel}” already.`
								: `None of them has “${chosenLabel}”.`}
						{:else}
							{add ? 'Adds it to' : 'Takes it off'}
							{iconCount(plan.change.length)}{plan.already.length > 0
								? add
									? ` (${plan.already.length.toLocaleString('en-US')} already ${plan.already.length === 1 ? 'has' : 'have'} it).`
									: ` (${plan.already.length.toLocaleString('en-US')} ${plan.already.length === 1 ? "doesn't" : "don't"} have it).`
								: '.'}
						{/if}
					</p>
				</div>
			{/if}
		{/if}
	</div>
	<footer class="border-surface-200-800 flex shrink-0 justify-end gap-3 border-t px-6 py-3">
		<button type="button" class="btn preset-tonal px-5 py-2" onclick={onCancel}>Cancel</button>
		<button
			bind:this={submit}
			type="submit"
			class="btn {add ? 'preset-filled-primary-500' : 'preset-filled-error-500'} px-5 py-2"
			disabled={!plan || plan.change.length === 0}
			data-bulk-tag-submit
		>
			{#if chosenTag && plan && plan.change.length > 0}
				{add ? 'Add' : 'Remove'} “{chosenLabel}”
			{:else}
				{add ? 'Add tag' : 'Remove tag'}
			{/if}
		</button>
	</footer>
</form>
