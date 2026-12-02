<!--
	@component
	The content of the delete dialog for several icons (the Icons page's "Delete…" while
	selecting): counts what uses any of them (guest check-ins, calendar observances: see USES), says
	what deleting does to those, then deletes them a few at a time with a progress line. An icon
	that can't be deleted stops nothing else: the page lists it.
-->
<script lang="ts">
	import Images from '@lucide/svelte/icons/images';
	import DeleteConfirm from '#lib/editor/DeleteConfirm.svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { countUsesOfIcons, deleteIcon } from '#lib/pb/icons.ts';
	import type { IconRecord } from '#lib/pb/types.ts';
	import {
		BULK_CONCURRENCY,
		iconCount,
		progressText,
		runLimited,
		someNames,
		type Outcome
	} from './bulk.ts';
	import {
		afterDelete,
		DELETE_CLASH,
		ICON_ERRORS,
		isDeleteClash,
		joinWords,
		totalUses,
		usageParts
	} from './icons.ts';
	import { USES, type UseCounts } from './uses.ts';

	export type DeleteOutcome = Outcome<IconRecord, 'deleted' | 'gone'>;

	interface Props {
		/** The icons to delete (at least one). */
		icons: readonly IconRecord[];
		/** Done: each icon's outcome, and what used them (null if that couldn't be counted). */
		onDeleted: (outcomes: DeleteOutcome[], uses: UseCounts | null) => void;
	}

	let { icons, onDeleted }: Props = $props();

	const count = $derived(iconCount(icons.length));
	const names = $derived(someNames(icons, 4));
	/** How many of them are on for each use. */
	const onFor = $derived(
		USES.flatMap((use) => {
			const on = icons.filter((icon) => icon[use.field]).length;
			return on > 0 ? [`${on} ${use.group.toLowerCase()}`] : [];
		})
	);

	let counted: UseCounts | null = $state(null);
	let countFailed = $state(false);
	async function countUses(): Promise<UseCounts> {
		try {
			counted = await countUsesOfIcons(icons.map((icon) => icon.id));
			return counted;
		} catch (error) {
			countFailed = true;
			throw error;
		}
	}
	const mayBeUsed = $derived(countFailed || (counted !== null && totalUses(counted) > 0));

	let progress = $state('');
	let outcomes: DeleteOutcome[] = [];

	/** Deletes them all; resolves even when some fail (each outcome says). */
	async function remove() {
		const action = `Deleting ${count}`;
		progress = progressText(action, 0, icons.length);
		outcomes = await runLimited(
			icons,
			BULK_CONCURRENCY,
			async (icon): Promise<'deleted' | 'gone'> => {
				try {
					await deleteIcon(icon.id);
					return 'deleted';
				} catch (error) {
					if (describeError(error, '', ICON_ERRORS).notFound) return 'gone';
					if (isDeleteClash(error)) throw new Error(DELETE_CLASH, { cause: error });
					throw error;
				}
			},
			(done, total) => (progress = progressText(action, done, total))
		);
	}

	let confirm: ReturnType<typeof DeleteConfirm<UseCounts>> | undefined = $state();

	/** For Escape: the dialog stays open while deleting. */
	export function canClose(): boolean {
		return confirm?.canClose() ?? true;
	}
</script>

<DeleteConfirm
	bind:this={confirm}
	title="Delete {count}?"
	count={countUses}
	{remove}
	doing="delete {count}"
	errorOptions={ICON_ERRORS}
	deleteLabel={mayBeUsed ? 'Delete anyway' : `Delete ${count}`}
	deleteClass={mayBeUsed ? 'preset-tonal-error' : 'preset-filled-error-500'}
	onDeleted={(uses) => onDeleted(outcomes, uses)}
>
	{#snippet picture()}
		<span class="preset-tonal-error rounded-base flex size-16 shrink-0 items-center justify-center">
			<Images class="size-8" aria-hidden="true" />
		</span>
	{/snippet}

	{#snippet description(uses, failed)}
		{@const parts = uses ? usageParts(uses) : []}
		<p>{names}.</p>
		<p aria-live="polite" data-bulk-uses>
			{#if failed}
				What uses them couldn't be counted just now. If you delete them, {joinWords(
					afterDelete(null, true)
				)}.
			{:else if uses === null}
				Counting what uses them…
			{:else if parts.length === 0}
				No {joinWords(
					USES.map((use) => `${use.usedBy.thing}s`),
					'or'
				)} use them. This permanently deletes them and their pictures{onFor.length > 0
					? ` (${joinWords(onFor)} are then no longer offered)`
					: ''}.
			{:else}
				They are used by
				{#each parts as part, index (part)}{index > 0 ? ' and ' : ''}<strong class="font-semibold">
						{part}
					</strong>{/each}. If you delete them, {joinWords(afterDelete(uses, true))}.
			{/if}
		</p>
		<p>Questions that copied one of their pictures keep their copy. This can't be undone.</p>
		{#if progress}
			<p class="font-semibold" aria-live="polite" data-bulk-delete-progress>{progress}</p>
		{/if}
	{/snippet}

	{#snippet alternative()}
		{#if mayBeUsed}
			<p class="card preset-tonal-warning p-4">
				<strong class="font-semibold">Just want to stop offering them?</strong>
				Cancel, then turn them off instead ({joinWords(
					USES.map((use) => `${use.label} off`),
					'or'
				)}): everything that uses them keeps its picture.
			</p>
		{/if}
	{/snippet}
</DeleteConfirm>
