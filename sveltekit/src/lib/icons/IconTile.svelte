<!--
	@component
	One icon in the Icons page's grid: its picture and name, and a pill per use (see USES). A click
	or Enter on the picture and name opens the edit dialog, or selects the icon while selecting.

	The tile's size is fixed and nothing in it changes size: a flipped pill, a longer name, a new
	mark ("Doesn't match", selected, no picture) never moves this tile or any other. Without `icon`
	it is the empty place of an icon deleted in another window.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import { iconPictureUrl } from '#lib/pb/icons.ts';
	import type { IconRecord } from '#lib/pb/types.ts';
	import IconPicture from './IconPicture.svelte';
	import { needsPicture } from './icons.ts';
	import { USES, type UseField } from './uses.ts';

	interface Props {
		/** The icon; null once it was deleted in another window (an empty place stays). */
		icon: IconRecord | null;
		/** The id, for the empty place too. */
		id: string;
		/** It no longer matches the filter (it stays until the view changes). */
		stale?: boolean;
		/** Pills with a save on their way (a click on them does nothing meanwhile). */
		busy?: readonly UseField[];
		/** Select mode: a click selects instead of opening the dialog. */
		selecting?: boolean;
		selected?: boolean;
		onToggle: (field: UseField, value: boolean) => void;
		onOpen: () => void;
		/** Select mode; `range`: Shift was held (select everything since the last one). */
		onSelect: (range: boolean) => void;
	}

	let {
		icon,
		id,
		stale = false,
		busy = [],
		selecting = false,
		selected = false,
		onToggle,
		onOpen,
		onSelect
	}: Props = $props();

	const duration = $derived(prefersReducedMotion.current ? 0 : 250);
	const warn = $derived(!!icon && needsPicture(icon));
</script>

<li
	class="rounded-container relative h-44 border-2 [contain-intrinsic-size:auto_11rem] [content-visibility:auto] {!icon
		? 'border-surface-300-700 border-dashed'
		: selected
			? 'border-primary-500 bg-primary-50-950'
			: stale
				? 'border-surface-300-700 bg-surface-100-900 border-dashed'
				: 'border-surface-200-800 bg-surface-50-950'}"
	data-icon={id}
	data-stale={stale ? '' : undefined}
	data-gone={icon ? undefined : ''}
	aria-hidden={icon ? undefined : 'true'}
>
	{#if icon}
		<div class="absolute inset-0 flex flex-col p-1.5" out:fade={{ duration }}>
			<button
				type="button"
				class="rounded-base hover:bg-surface-200-800 focus-visible:outline-primary-500 flex min-h-0 flex-1 flex-col items-center gap-1 px-1 pt-1.5 text-center focus-visible:outline-4 focus-visible:outline-offset-1"
				role={selecting ? 'checkbox' : undefined}
				aria-checked={selecting ? selected : undefined}
				aria-label="{selecting ? 'Select' : 'Edit'} {icon.name}{stale
					? ' (changed: it no longer matches the filter)'
					: ''}{icon.image ? '' : warn ? ' (no picture: guests need one)' : ' (no picture)'}"
				title={icon.name}
				onclick={(event) => (selecting ? onSelect(event.shiftKey) : onOpen())}
				data-edit
			>
				<span class="relative size-18 shrink-0">
					<IconPicture
						src={iconPictureUrl(icon, '100x100')}
						lazy
						class="size-18 {stale ? 'opacity-50' : ''}"
					/>
					{#if warn}
						<span
							class="preset-filled-warning-500 absolute -right-1 -bottom-1 rounded-full p-1"
							title="No picture: guests need one"
						>
							<ImageOff class="size-3.5" aria-hidden="true" />
						</span>
					{/if}
				</span>
				<span
					class="line-clamp-2 h-10 w-full text-sm leading-5 font-semibold break-words {stale
						? 'opacity-70'
						: ''}"
				>
					{icon.name}
				</span>
			</button>
			<!--
				The pills share the row by the length of their words (flex-auto), not in equal halves:
				"Calendar" fits on the narrowest tile. Their words never change, so neither do their sizes.
			-->
			<div class="flex shrink-0 gap-1 pt-1" data-pills>
				{#each USES as use (use.key)}
					{@const on = !!icon[use.field]}
					{@const saving = busy.includes(use.field)}
					<button
						type="button"
						class="focus-visible:outline-primary-500 h-7 min-w-0 flex-auto truncate rounded-full border-2 px-1.5 text-xs font-semibold focus-visible:outline-4 focus-visible:outline-offset-1 {on
							? 'preset-filled-primary-500 border-primary-500'
							: 'border-surface-400-600 hover:bg-surface-200-800 bg-transparent'} {saving
							? 'cursor-progress opacity-60'
							: ''}"
						aria-pressed={on}
						aria-busy={saving || undefined}
						aria-label="{use.label}: {icon.name}"
						data-use={use.field}
						onclick={() => {
							if (!saving) onToggle(use.field, !on);
						}}
					>
						{use.pill}
					</button>
				{/each}
			</div>
			{#if selecting}
				<span
					class="pointer-events-none absolute top-1 left-1 flex size-6 items-center justify-center rounded-md border-2 {selected
						? 'border-primary-500 preset-filled-primary-500'
						: 'border-surface-500 bg-surface-50-950'}"
					aria-hidden="true"
					data-check
				>
					{#if selected}<Check class="size-4" strokeWidth={3} />{/if}
				</span>
			{/if}
			{#if stale}
				<span
					class="preset-tonal-surface pointer-events-none absolute top-1 right-1 rounded-full px-1.5 text-[0.65rem] leading-4"
					aria-hidden="true"
					data-stale-tag
				>
					Doesn't match
				</span>
			{/if}
		</div>
	{:else}
		<div
			class="absolute inset-0 flex items-center justify-center text-sm opacity-60"
			in:fade={{ duration }}
		>
			Deleted
		</div>
	{/if}
</li>
