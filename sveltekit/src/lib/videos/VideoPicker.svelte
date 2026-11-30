<!--
	@component
	Choosing a video of the Videos list (a person's welcome video, the guests' welcome song, a
	question's video). It shows the chosen one (its thumbnail, name and clip times) with Preview,
	Change and Remove. Change opens a lookup inside the form: search by name, the list with
	thumbnails, and "New video", which adds one without leaving the form (VideoForm) and picks it.

	The form keeps the value (the video's id, '' for none) and gets every change through
	`onChange`. Put it in a form's own copy of the record: it never saves anything but a new video.
	Give the form's canClose() a say first (`picker.canClose()`): Escape then closes the lookup or
	the "New video" form, not the dialog. Outside a dialog, Escape closes them by itself.

	```svelte
	<VideoPicker bind:this={picker} value={values.video} onChange={(id) => (values.video = id)}
		label="Welcome video" noneText="No welcome video: their picture shows."
		suggestName={() => clipName(displayName(values))} error={errors.video} />
	```
-->
<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Repeat from '@lucide/svelte/icons/repeat';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { SaveOutcome } from '#lib/editor/form.ts';
	import { LiveList } from '#lib/editor/live-list.svelte.ts';
	import type { VideoRecord } from '#lib/pb/types.ts';
	import { listVideos } from '#lib/pb/videos.ts';
	import { youtubeEmbedUrl } from '#lib/slides/attendance/video.ts';
	import { VIDEOS, clipOf, isYouTubeVideo, searchVideos } from '#lib/videos.ts';
	import { clipLine, newVideoName, sortVideos, suggestedName } from './editor.ts';
	import VideoForm from './VideoForm.svelte';
	import VideoThumb from './VideoThumb.svelte';

	interface Props {
		/** The chosen video's id; '' for none. */
		value: string;
		onChange: (id: string) => void;
		/** What it is for, e.g. "Welcome video" (names the lookup for screen readers). */
		label: string;
		/** What no video means, e.g. "No welcome video: their picture shows." */
		noneText: string;
		/** The button that takes the video off, e.g. "Use the original song". */
		removeLabel?: string;
		/**
		 * The name a new video starts with, e.g. clipName(displayName(person)); numbered when it is
		 * taken ("Bluey's video 2").
		 */
		suggestName: () => string;
		/** A problem with the value (e.g. PocketBase's, when saving). */
		error?: string;
		disabled?: boolean;
		/** The page's live Videos list, if it keeps one; else the picker loads its own. */
		videos?: LiveList<VideoRecord>;
	}

	let {
		value,
		onChange,
		label,
		noneText,
		removeLabel = 'Remove',
		suggestName,
		error,
		disabled = false,
		videos
	}: Props = $props();

	// --- The Videos list ---------------------------------------------------------------------

	const own = untrack(() => !videos);
	const list: LiveList<VideoRecord> = untrack(
		() =>
			videos ??
			new LiveList<VideoRecord>({ collection: VIDEOS, load: listVideos, doing: 'load the videos' })
	);
	onMount(() => {
		if (own) list.start();
	});
	onDestroy(() => {
		if (own) list.stop();
	});

	const items = $derived(sortVideos(list.items));
	const chosen = $derived(value ? items.find((video) => video.id === value) : undefined);
	const chosenClip = $derived(clipOf(chosen));

	// --- The lookup and "New video" ----------------------------------------------------------

	/** What is open under the chosen video. */
	let panel: 'closed' | 'lookup' | 'new' = $state('closed');
	let search = $state('');
	const found = $derived(searchVideos(items, search));
	/** The name the "New video" form starts with. */
	let newName = $state('');
	let previewOpen = $state(false);
	let form: ReturnType<typeof VideoForm> | undefined = $state();
	let root: HTMLElement | undefined = $state();

	async function focus(selector: string) {
		await tick();
		root?.querySelector<HTMLElement>(selector)?.focus();
	}

	/** Brings what just opened into view (in a dialog it may open below the fold). */
	async function reveal(selector: string) {
		await tick();
		root?.querySelector<HTMLElement>(selector)?.scrollIntoView({ block: 'nearest' });
	}

	function openLookup() {
		search = '';
		panel = 'lookup';
		focus('[data-video-search]');
		reveal('[data-video-lookup]');
	}

	function closePanel() {
		panel = 'closed';
		focus(value ? '[data-video-change]' : '[data-video-choose]');
	}

	function pick(id: string) {
		if (id !== value) {
			previewOpen = false;
			onChange(id);
		}
		panel = 'closed';
		focus('[data-video-change]');
	}

	function remove() {
		previewOpen = false;
		panel = 'closed';
		onChange('');
		focus('[data-video-choose]');
	}

	function openNew() {
		newName = newVideoName(search, found.length, suggestedName(suggestName(), items), items);
		panel = 'new';
		focus('[data-video-form] [data-initial-focus]');
		reveal('[data-video-form]');
	}

	function onSaved(video: VideoRecord, outcome: SaveOutcome) {
		if (outcome !== 'unchanged') list.upsert(video);
		pick(video.id);
	}

	function cancelNew() {
		panel = 'lookup';
		focus('[data-video-new]');
	}

	/**
	 * For the form's canClose (Escape): closes the lookup or "New video" (asking first when a new
	 * video was typed) and says false, so the dialog stays; true when nothing is open.
	 */
	export function canClose(): boolean {
		if (panel === 'closed') return true;
		if (panel === 'new' && form && !form.canClose()) return false;
		closePanel();
		return false;
	}

	/** Outside a dialog: Escape closes what is open (in a dialog, canClose did, and said so). */
	const escapeCloses: Attachment<HTMLElement> = (element) => {
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape' || event.defaultPrevented || panel === 'closed') return;
			event.preventDefault();
			canClose();
		};
		element.addEventListener('keydown', onKeydown);
		return () => element.removeEventListener('keydown', onKeydown);
	};

	/** Enter in the search picks the only video found; it never sends the form it sits in. */
	function onSearchKeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		if (found.length === 1) pick(found[0].id);
	}

	const idPrefix = $props.id();
	const id = (part: string) => `${idPrefix}-${part}`;
	const tag = 'rounded-full px-2.5 py-0.5 text-sm';
</script>

{#snippet oddTag()}
	<span class="{tag} preset-tonal-warning inline-block" data-video-odd>Not a YouTube video</span>
{/snippet}

<div bind:this={root} class="space-y-3" data-video-picker data-value={value} {@attach escapeCloses}>
	<div class="flex flex-wrap items-center gap-3" data-video-chosen={chosen ? chosen.id : ''}>
		{#if !value}
			<VideoThumb video={null} class="w-28 sm:w-32" />
			<p class="min-w-40 flex-1" data-video-none>{noneText}</p>
			<button
				type="button"
				class="btn preset-tonal-primary px-4 py-2"
				disabled={disabled || panel !== 'closed'}
				aria-describedby={error ? id('error') : undefined}
				onclick={openLookup}
				data-video-choose
			>
				<Search class="size-5" aria-hidden="true" />
				Choose a video
			</button>
		{:else}
			<VideoThumb video={chosen ?? null} class="w-28 sm:w-32" />
			<div class="min-w-40 flex-1">
				{#if chosen}
					<p class="font-semibold break-words" data-video-name>{chosen.name}</p>
					<p class="text-sm opacity-80" data-video-times>{clipLine(chosen)}</p>
					{#if !isYouTubeVideo(chosen)}
						<p class="mt-1">{@render oddTag()}</p>
					{/if}
				{:else if list.status === 'loading'}
					<p class="opacity-80">Loading the video…</p>
				{:else if list.status === 'error'}
					<p class="text-sm" data-video-load-error>{list.loadError}</p>
				{:else}
					<p class="text-error-700-300 font-semibold" data-video-missing>
						This video was deleted (on the Videos page). Choose another one, or remove it.
					</p>
				{/if}
			</div>
			<div class="flex flex-wrap gap-2">
				{#if chosenClip}
					<button
						type="button"
						class="btn preset-tonal px-3 py-2"
						aria-expanded={previewOpen}
						{disabled}
						onclick={() => (previewOpen = !previewOpen)}
						data-video-preview-toggle
					>
						<Play class="size-5" aria-hidden="true" />
						{previewOpen ? 'Hide preview' : 'Preview'}
					</button>
				{/if}
				<button
					type="button"
					class="btn preset-tonal-primary px-3 py-2"
					disabled={disabled || panel !== 'closed'}
					aria-describedby={error ? id('error') : undefined}
					onclick={openLookup}
					data-video-change
				>
					<Repeat class="size-5" aria-hidden="true" />
					Change
				</button>
				<button
					type="button"
					class="btn preset-tonal-error px-3 py-2"
					{disabled}
					onclick={remove}
					data-video-remove
				>
					<X class="size-5" aria-hidden="true" />
					{removeLabel}
				</button>
			</div>
		{/if}
	</div>

	{#if previewOpen && chosenClip}
		<!-- No autoplay, like the slides: it waits for play. -->
		<iframe
			class="rounded-base aspect-video w-full max-w-md bg-black"
			src={youtubeEmbedUrl(chosenClip)}
			title="Preview of {chosen?.name ?? 'the video'}"
			allow="encrypted-media; picture-in-picture"
			allowfullscreen
			data-video-preview
		></iframe>
	{/if}

	{#if error}
		<p id={id('error')} class="text-error-700-300 text-sm font-semibold" data-error>{error}</p>
	{/if}

	{#if panel === 'lookup'}
		<div
			class="card bg-surface-50-950 border-surface-200-800 space-y-3 border p-3"
			role="group"
			aria-label="Choose the {label.toLowerCase()}"
			data-video-lookup
		>
			<div class="flex flex-wrap items-center gap-2">
				<label class="relative min-w-48 flex-1">
					<span class="sr-only">Find a video by name</span>
					<Search
						class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 opacity-60"
						aria-hidden="true"
					/>
					<input
						type="search"
						class="input placeholder:text-surface-400-600 py-2 pr-3 pl-10 text-base"
						placeholder="Find a video by name"
						autocomplete="off"
						bind:value={search}
						{disabled}
						onkeydown={onSearchKeydown}
						data-video-search
					/>
				</label>
				<button
					type="button"
					class="btn preset-filled-primary-500 px-4 py-2"
					{disabled}
					onclick={openNew}
					data-video-new
				>
					<Plus class="size-5" aria-hidden="true" />
					New video
				</button>
				<button
					type="button"
					class="btn preset-tonal px-3 py-2"
					onclick={closePanel}
					data-video-close
				>
					<X class="size-5" aria-hidden="true" />
					Close
				</button>
			</div>

			{#if list.status === 'loading'}
				<p class="py-2 opacity-80">Loading the videos…</p>
			{:else if list.status === 'error'}
				<div class="flex flex-wrap items-center gap-3 py-2">
					<p class="min-w-48 flex-1 text-sm">{list.loadError}</p>
					<button
						type="button"
						class="btn preset-tonal px-3 py-1.5"
						disabled={list.retrying}
						onclick={list.load}
					>
						<RefreshCw class="size-4 {list.retrying ? 'animate-spin' : ''}" aria-hidden="true" />
						Try again
					</button>
				</div>
			{:else if items.length === 0}
				<p class="py-2" data-video-empty>
					There are no videos yet. Press <strong class="font-semibold">New video</strong> to add the first
					one.
				</p>
			{:else if found.length === 0}
				<p class="py-2" data-video-empty>
					No video's name has “{search.trim()}” in it. Press
					<strong class="font-semibold">New video</strong> to add it.
				</p>
			{:else}
				<ul
					class="divide-surface-200-800 max-h-72 divide-y overflow-y-auto"
					aria-label="Videos"
					data-video-options
				>
					{#each found as video (video.id)}
						<li>
							<button
								type="button"
								class="rounded-base hover:preset-tonal-primary flex w-full items-center gap-3 p-2 text-left {video.id ===
								value
									? 'preset-tonal-primary'
									: ''}"
								aria-current={video.id === value ? 'true' : undefined}
								{disabled}
								onclick={() => pick(video.id)}
								data-video-option={video.id}
							>
								<VideoThumb {video} class="w-24" />
								<span class="min-w-0 flex-1">
									<span class="block font-semibold break-words" data-video-option-name>
										{video.name}
									</span>
									<span class="block text-sm opacity-80">{clipLine(video)}</span>
									{#if !isYouTubeVideo(video)}
										<span class="mt-1 block">{@render oddTag()}</span>
									{/if}
								</span>
								{#if video.id === value}
									<span class="text-sm font-semibold">Chosen</span>
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{:else if panel === 'new'}
		<VideoForm
			bind:this={form}
			video={null}
			videos={items}
			preset={{ name: newName }}
			variant="inline"
			addLabel="Save and use it"
			{onSaved}
			onCancel={cancelNew}
		/>
	{/if}
</div>
