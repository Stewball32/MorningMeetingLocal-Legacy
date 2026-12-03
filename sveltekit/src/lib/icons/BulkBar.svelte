<!--
	@component
	The bar at the bottom of the Icons page while selecting: how many icons are selected, "Select all
	shown", "Clear", "Delete…" and Done; an on and an off button per use (see USES), "Add tag…" and
	"Remove tag…" (where PocketBase has icon tags); the progress of a change under way and what
	failed. It is fixed to the window, so it never moves the grid.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import TagPlus from '@lucide/svelte/icons/tag-plus';
	import TagX from '@lucide/svelte/icons/tag-x';
	import Trash from '@lucide/svelte/icons/trash-2';
	import X from '@lucide/svelte/icons/x';
	import { plural } from '#lib/editor/list.ts';
	import { switchActionLabel } from './bulk.ts';
	import { USES, type UseField } from './uses.ts';

	export interface Failure {
		/** The icon's id. */
		id: string;
		/** "Couldn't change Fox: …" (describeError's message). */
		message: string;
	}

	interface Props {
		/** How many icons are selected. */
		count: number;
		/** How many of them the view doesn't show (selected before the filter changed). */
		hidden?: number;
		/** How many icons the view shows ("Select all shown (312)"). */
		shown: number;
		/** Whether "Add tag…" and "Remove tag…" are offered (PocketBase has icon tags). */
		tagsOn?: boolean;
		/** The progress of a change under way ("Guests on: 12 of 48…"); '' when none. */
		progress?: string;
		/** What the last change did ("Guests on for 46 icons. 2 skipped: …"); '' when none. */
		result?: string;
		/** The icons a change couldn't change, and why. */
		failures?: readonly Failure[];
		onSelectAll: () => void;
		onClear: () => void;
		onSwitch: (field: UseField, value: boolean) => void;
		onTag: (mode: 'add' | 'remove') => void;
		onDelete: () => void;
		onDismissFailures: () => void;
		onDone: () => void;
		/** The bar's height, for what sits above it (the message bar). */
		height?: number;
	}

	let {
		count,
		hidden = 0,
		shown,
		tagsOn = false,
		progress = '',
		result = '',
		failures = [],
		onSelectAll,
		onClear,
		onSwitch,
		onTag,
		onDelete,
		onDismissFailures,
		onDone,
		height = $bindable(0)
	}: Props = $props();

	const busy = $derived(!!progress);
	const none = $derived(count === 0);
	const button = 'btn px-3 py-1.5 text-sm';
	/** Failures listed; the rest are counted. */
	const LISTED = 5;
</script>

<div
	class="fixed inset-x-0 bottom-0 z-40 flex justify-center px-2 pb-2"
	bind:clientHeight={height}
	data-bulk-bar
>
	<section
		class="card bg-surface-50-950 border-surface-300-700 w-full max-w-[96rem] space-y-2 border p-3 shadow-2xl"
		aria-label="Selected icons"
	>
		<div class="flex flex-wrap items-center gap-2">
			<p class="mr-2 font-semibold" aria-live="polite" data-bulk-count>
				<!-- The spaces are in the expression: Svelte drops one at the start of an element. -->
				{count} selected{#if hidden > 0}<span class="font-normal opacity-80">
						{` · ${hidden} not shown`}
					</span>{/if}
			</p>
			<button
				type="button"
				class="{button} preset-tonal"
				disabled={busy || shown === 0}
				onclick={onSelectAll}
			>
				Select all shown ({shown.toLocaleString('en-US')})
			</button>
			<button type="button" class="{button} preset-tonal" disabled={busy || none} onclick={onClear}>
				Clear
			</button>
			<!-- Up here, not with the changes below: those then fit one row at 800 px wide, and the
				bar covers less of a small screen. -->
			<button
				type="button"
				class="{button} preset-tonal-error"
				disabled={busy || none}
				onclick={onDelete}
				data-bulk-delete
			>
				<Trash class="size-4" aria-hidden="true" />
				Delete…
			</button>
			<button
				type="button"
				class="{button} preset-filled-surface-900-100 ml-auto"
				onclick={onDone}
				data-bulk-done
			>
				<Check class="size-4" aria-hidden="true" />
				Done
			</button>
		</div>
		<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Change the selected">
			{#each USES as use (use.key)}
				{#each [true, false] as value (value)}
					<button
						type="button"
						class="{button} {value ? 'preset-tonal-primary' : 'preset-outlined-surface-500'}"
						disabled={busy || none}
						onclick={() => onSwitch(use.field, value)}
						data-bulk-switch="{use.field}:{value ? 'on' : 'off'}"
					>
						{switchActionLabel(use.field, value)}
					</button>
				{/each}
			{/each}
			{#if tagsOn}
				<button
					type="button"
					class="{button} preset-tonal"
					disabled={busy || none}
					onclick={() => onTag('add')}
					data-bulk-tag="add"
				>
					<TagPlus class="size-4" aria-hidden="true" />
					Add tag…
				</button>
				<button
					type="button"
					class="{button} preset-tonal"
					disabled={busy || none}
					onclick={() => onTag('remove')}
					data-bulk-tag="remove"
				>
					<TagX class="size-4" aria-hidden="true" />
					Remove tag…
				</button>
			{/if}
		</div>
		<div aria-live="polite" data-bulk-status>
			{#if progress}
				<p class="text-sm" data-bulk-progress>{progress}</p>
			{:else if result}
				<p class="text-sm" data-bulk-result>{result}</p>
			{/if}
			{#if !progress && failures.length > 0}
				<div
					class="card preset-tonal-error flex items-start gap-2 px-3 py-2 text-sm"
					data-bulk-failures
				>
					<div class="min-w-0 flex-1">
						<p class="font-semibold">
							{plural(failures.length, 'icon')} couldn't be changed:
						</p>
						<ul class="list-inside list-disc">
							{#each failures.slice(0, LISTED) as failure (failure.id)}
								<li class="truncate" title={failure.message}>{failure.message}</li>
							{/each}
						</ul>
						{#if failures.length > LISTED}
							<p>and {failures.length - LISTED} more.</p>
						{/if}
					</div>
					<button
						type="button"
						class="btn-icon hover:preset-tonal shrink-0"
						aria-label="Dismiss the list"
						onclick={onDismissFailures}
					>
						<X class="size-4" aria-hidden="true" />
					</button>
				</div>
			{/if}
		</div>
	</section>
</div>
