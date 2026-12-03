<!--
	@component
	"Manage tags" on the Icons page (inside an EditorDialog): every tag as a two-level list, each
	with how many icons it shows (a top-level tag counts its sub-tags' icons too), and a new tag or
	sub-tag on top. Each tag can be renamed in place or deleted; deleting asks first, saying how
	many icons lose it and which sub-tags go with it ("Remove “Winter” from 34 icons? Its 2
	sub-tags go too."). The emoji tool's tags work the same way.

	The page does the saving (its callbacks throw PocketBase's error, which this shows on the row).
	Escape puts a rename or a question away first (call `dismiss()` from the dialog's canClose).
-->
<script lang="ts">
	import { Dialog } from '@skeletonlabs/skeleton-svelte';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { tick } from 'svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { plural } from '#lib/editor/list.ts';
	import { isTagNameTaken, oneLevelProblem } from '#lib/pb/icon-tags.ts';
	import type { IconRecord, IconTag } from '#lib/pb/types.ts';
	import { iconCount } from './bulk.ts';
	import { countTagged, indexTags, TAG_NAME_MAX, tagNameProblem } from './tags.ts';

	interface Props {
		/** Every tag (the page's live list). */
		tags: readonly IconTag[];
		/** Every icon, to count each tag's. */
		icons: readonly IconRecord[];
		onCreate: (name: string, parent: string) => Promise<IconTag>;
		onRename: (tag: IconTag, name: string) => Promise<IconTag>;
		/** Deletes the tag (PocketBase deletes its sub-tags and takes them off the icons). */
		onDelete: (tag: IconTag) => Promise<void>;
		onClose: () => void;
	}

	let { tags, icons, onCreate, onRename, onDelete, onClose }: Props = $props();

	const index = $derived(indexTags(tags));
	const counts = $derived(countTagged(icons, index));
	const countOf = (id: string) => counts.get(id) ?? 0;
	const subTagsOf = (id: string) => index.children.get(id) ?? [];

	const uid = $props.id();

	// --- New tag -------------------------------------------------------------------------------

	let newName = $state('');
	let newParent = $state('');
	let newError = $state('');
	let adding = $state(false);
	/** What the last change did, for screen readers (and seen under the new tag's row). */
	let status = $state('');

	async function addTag(event: SubmitEvent) {
		event.preventDefault();
		if (adding) return;
		const problem = tagNameProblem(newName, tags);
		if (problem) {
			newError = problem;
			return;
		}
		adding = true;
		newError = '';
		const name = newName.trim();
		try {
			const tag = await onCreate(name, newParent);
			const parent = index.byId.get(newParent);
			status = parent ? `Added “${tag.name}” under ${parent.name}.` : `Added “${tag.name}”.`;
			newName = '';
		} catch (error) {
			newError = isTagNameTaken(error)
				? `There's already a tag called “${name}”.`
				: oneLevelProblem(error) || describeError(error, `add the tag “${name}”`).message;
		} finally {
			adding = false;
			// the box takes the next name (or the fix). It is only read-only meanwhile (disabling it
			// would drop the focus), and focus comes back to it from the Add tag button (disabled
			// meanwhile), unless it was moved on elsewhere
			await tick();
			const form = document.querySelector('[data-manage-tags] [data-new-tag]');
			const now = document.activeElement;
			if (!now || now === document.body || form?.contains(now)) focusIn('[data-new-tag-name]');
		}
	}

	// --- Rename and delete ---------------------------------------------------------------------

	/** The tag being renamed, and the name typed so far. */
	let renaming: { id: string; name: string } | null = $state(null);
	/** The tag whose delete is being asked about. */
	let confirming = $state('');
	/** A rename or delete on its way (that tag's id). */
	let busy = $state('');
	/** A failed rename or delete: the tag's id and why. */
	let rowError: { id: string; text: string } | null = $state(null);

	// A tag deleted in another window takes its rename or question with it (its row is gone)
	const renamingId = $derived.by(() =>
		renaming && index.byId.has(renaming.id) ? renaming.id : ''
	);
	const confirmingId = $derived.by(() =>
		confirming && index.byId.has(confirming) ? confirming : ''
	);

	const focusIn = async (selector: string) => {
		await tick();
		document.querySelector<HTMLElement>(`[data-manage-tags] ${selector}`)?.focus();
	};

	function startRename(tag: IconTag) {
		renaming = { id: tag.id, name: tag.name };
		confirming = '';
		rowError = null;
		focusIn(`[data-tag-row="${tag.id}"] [data-rename-input]`);
	}

	function stopRename(id: string) {
		renaming = null;
		focusIn(`[data-tag-row="${id}"] [data-rename]`);
	}

	async function saveRename(tag: IconTag) {
		if (!renaming || busy) return;
		const name = renaming.name.trim();
		if (name === tag.name) {
			stopRename(tag.id);
			return;
		}
		const problem = tagNameProblem(name, tags, tag.id);
		if (problem) {
			rowError = { id: tag.id, text: problem };
			return;
		}
		busy = tag.id;
		rowError = null;
		try {
			const saved = await onRename(tag, name);
			status = `Renamed “${tag.name}” to “${saved.name}”.`;
			stopRename(tag.id);
		} catch (error) {
			rowError = {
				id: tag.id,
				text: isTagNameTaken(error)
					? `There's already a tag called “${name}”.`
					: describeError(error, `rename “${tag.name}”`).message
			};
		} finally {
			busy = '';
		}
	}

	function askDelete(tag: IconTag) {
		confirming = tag.id;
		renaming = null;
		rowError = null;
		focusIn(`[data-tag-row="${tag.id}"] [data-delete-cancel]`);
	}

	function stopAsking(id: string) {
		confirming = '';
		focusIn(`[data-tag-row="${id}"] [data-delete]`);
	}

	/** "Remove “Winter” from 34 icons? Its 2 sub-tags go too." */
	function deleteQuestion(tag: IconTag): string {
		const count = countOf(tag.id);
		const subs = subTagsOf(tag.id).length;
		const first =
			count > 0
				? `Remove “${tag.name}” from ${iconCount(count)}?`
				: `Delete “${tag.name}”? No icon has it.`;
		if (subs === 0) return first;
		return `${first} ${subs === 1 ? 'Its sub-tag goes too.' : `Its ${subs} sub-tags go too.`}`;
	}

	async function confirmDelete(tag: IconTag) {
		if (busy) return;
		// where focus goes once its row is gone: the next tag in the list, or the one before
		const ordered = index.ordered.filter(
			(each) => each.id !== tag.id && !subTagsOf(tag.id).includes(each)
		);
		const at = index.ordered.indexOf(tag);
		const next =
			index.ordered.slice(at + 1).find((each) => ordered.includes(each)) ??
			index.ordered
				.slice(0, at)
				.reverse()
				.find((each) => ordered.includes(each));
		busy = tag.id;
		rowError = null;
		const count = countOf(tag.id);
		try {
			await onDelete(tag);
			confirming = '';
			status = `Deleted “${tag.name}”${count > 0 ? `, and took it off ${iconCount(count)}` : ''}.`;
			focusIn(next ? `[data-tag-row="${next.id}"] [data-rename]` : '[data-new-tag-name]');
		} catch (error) {
			rowError = { id: tag.id, text: describeError(error, `delete “${tag.name}”`).message };
		} finally {
			busy = '';
		}
	}

	/**
	 * For the dialog's Escape: puts a rename or a question away (true), so only the next Escape
	 * closes the dialog. Nothing closes while a change is on its way.
	 */
	export function dismiss(): boolean {
		if (busy || adding) return true;
		if (renamingId) {
			stopRename(renamingId);
			return true;
		}
		if (confirmingId) {
			stopAsking(confirmingId);
			return true;
		}
		return false;
	}

	const smallButton = 'btn px-2.5 py-1 text-sm';
</script>

{#snippet row(tag: IconTag, sub: boolean)}
	{@const count = countOf(tag.id)}
	<div
		class="rounded-base hover:bg-surface-100-900 flex flex-wrap items-center gap-2 py-1.5 pr-1 {sub
			? 'pl-8'
			: 'pl-2'}"
		data-tag-row={tag.id}
	>
		{#if renaming?.id === tag.id}
			<form
				class="flex min-w-0 flex-1 flex-wrap items-center gap-2"
				onsubmit={(event) => {
					event.preventDefault();
					saveRename(tag);
				}}
			>
				<input
					class="input min-w-40 flex-1 px-3 py-1 text-base"
					aria-label="New name for {tag.name}"
					maxlength={TAG_NAME_MAX}
					autocomplete="off"
					value={renaming.name}
					disabled={busy === tag.id}
					oninput={(event) => {
						if (renaming) renaming.name = event.currentTarget.value;
						rowError = null;
					}}
					onkeydown={(event) => {
						if (event.key === 'Escape' && !event.defaultPrevented) {
							event.preventDefault();
							event.stopPropagation();
							stopRename(tag.id);
						}
					}}
					data-rename-input
				/>
				<button
					type="submit"
					class="{smallButton} preset-filled-primary-500"
					disabled={busy === tag.id}
					data-rename-save
				>
					{busy === tag.id ? 'Saving…' : 'Save'}
				</button>
				<button
					type="button"
					class="{smallButton} preset-tonal"
					disabled={busy === tag.id}
					onclick={() => stopRename(tag.id)}
				>
					Cancel
				</button>
			</form>
		{:else}
			<span class="min-w-0 flex-1 truncate {sub ? '' : 'font-semibold'}" data-tag-name>
				{tag.name}
			</span>
			<span class="shrink-0 text-sm tabular-nums opacity-80" data-tag-count>
				{iconCount(count)}
			</span>
			<button
				type="button"
				class="{smallButton} preset-tonal"
				aria-label="Rename {tag.name}"
				disabled={!!busy}
				onclick={() => startRename(tag)}
				data-rename
			>
				<Pencil class="size-4" aria-hidden="true" />
				Rename
			</button>
			<button
				type="button"
				class="{smallButton} preset-tonal-error"
				aria-label="Delete {tag.name}…"
				disabled={!!busy}
				onclick={() => askDelete(tag)}
				data-delete
			>
				<Trash class="size-4" aria-hidden="true" />
				Delete…
			</button>
		{/if}
		{#if confirming === tag.id}
			<div
				class="card preset-tonal-error flex w-full flex-wrap items-center gap-2 px-3 py-2"
				role="group"
				aria-label="Delete {tag.name}"
				data-delete-confirm
			>
				<p class="min-w-48 flex-1 text-sm font-semibold" data-delete-question>
					{deleteQuestion(tag)}
				</p>
				<button
					type="button"
					class="{smallButton} preset-filled-error-500"
					disabled={busy === tag.id}
					onclick={() => confirmDelete(tag)}
					data-delete-ok
				>
					{busy === tag.id ? 'Deleting…' : 'Delete tag'}
				</button>
				<button
					type="button"
					class="{smallButton} preset-tonal"
					disabled={busy === tag.id}
					onclick={() => stopAsking(tag.id)}
					data-delete-cancel
				>
					Cancel
				</button>
			</div>
		{/if}
		{#if rowError?.id === tag.id}
			<p class="text-error-700-300 w-full text-sm font-semibold" role="alert">{rowError.text}</p>
		{/if}
	</div>
{/snippet}

<div class="flex min-h-0 flex-1 flex-col" data-manage-tags>
	<header class="border-surface-200-800 shrink-0 space-y-1 border-b px-6 py-3">
		<Dialog.Title class="h4">Tags</Dialog.Title>
		<Dialog.Description class="text-sm opacity-80">
			{plural(tags.length, 'tag')}. Renaming a tag keeps it on its icons; deleting it takes it off
			them.
		</Dialog.Description>
	</header>

	<div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-3">
		<form class="space-y-2" onsubmit={addTag} data-new-tag>
			<div class="flex flex-wrap items-end gap-2">
				<label class="min-w-48 flex-[2] text-sm">
					<span class="block pb-1 font-semibold">New tag</span>
					<input
						class="input px-3 py-2 text-base"
						placeholder="Winter, Our class, Halloween…"
						maxlength={TAG_NAME_MAX}
						autocomplete="off"
						value={newName}
						readonly={adding}
						aria-invalid={!!newError}
						aria-describedby={newError ? `${uid}-new-error` : undefined}
						oninput={(event) => {
							newName = event.currentTarget.value;
							newError = '';
						}}
						data-new-tag-name
					/>
				</label>
				<label class="min-w-64 flex-1 text-sm">
					<span class="block pb-1">Put it under</span>
					<select
						class="select py-2 pr-8 pl-3 text-base"
						value={newParent}
						disabled={adding}
						onchange={(event) => (newParent = event.currentTarget.value)}
						data-new-tag-parent
					>
						<option value="">Nothing: a tag of its own</option>
						{#each index.top as tag (tag.id)}
							<option value={tag.id}>{tag.name}</option>
						{/each}
					</select>
				</label>
				<button
					type="submit"
					class="btn preset-filled-primary-500 px-4 py-2"
					disabled={adding}
					data-new-tag-add
				>
					<Plus class="size-5" aria-hidden="true" />
					{adding ? 'Adding…' : 'Add tag'}
				</button>
			</div>
			{#if newError}
				<p id="{uid}-new-error" class="text-error-700-300 text-sm font-semibold" role="alert">
					{newError}
				</p>
			{/if}
		</form>

		<p class="text-sm" aria-live="polite" data-manage-status>{status}</p>

		{#if index.top.length === 0}
			<p class="opacity-80" data-no-tags>
				No tags yet. Add one above, or with “Add tag” when you edit an icon.
			</p>
		{:else}
			<ul class="space-y-1" aria-label="Tags" data-tag-list>
				{#each index.top as tag (tag.id)}
					<li>
						{@render row(tag, false)}
						{#if subTagsOf(tag.id).length > 0}
							<ul aria-label="Under {tag.name}">
								{#each subTagsOf(tag.id) as subTag (subTag.id)}
									<li>{@render row(subTag, true)}</li>
								{/each}
							</ul>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		<p class="text-sm opacity-80">
			The tags the emoji pictures came with can be renamed or deleted like your own. The emoji tool
			finds a renamed one again; a deleted one only comes back for pictures it adds later.
		</p>
	</div>

	<footer class="border-surface-200-800 flex shrink-0 justify-end border-t px-6 py-3">
		<button
			type="button"
			class="btn preset-filled-primary-500 px-5 py-2"
			disabled={!!busy || adding}
			onclick={onClose}
			data-manage-done
		>
			Done
		</button>
	</footer>
</div>
