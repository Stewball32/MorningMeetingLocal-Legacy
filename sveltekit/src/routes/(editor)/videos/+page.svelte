<!--
	The Videos list: every YouTube clip people (their welcome video), the guests' welcome song and
	questions use. One row is one clip (the same video with other times is another row). Add, edit
	(name, link, times, with a preview) and delete (it says what uses the video first).
-->
<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import Search from '@lucide/svelte/icons/search';
	import { onDestroy, onMount } from 'svelte';
	import EditorHeader from '#lib/editor/EditorHeader.svelte';
	import { FocusReturn } from '#lib/editor/focus.ts';
	import type { SaveOutcome } from '#lib/editor/form.ts';
	import { plural, withNeighbours } from '#lib/editor/list.ts';
	import { LiveList } from '#lib/editor/live-list.svelte.ts';
	import LoadErrorCard from '#lib/editor/LoadErrorCard.svelte';
	import LoadingCard from '#lib/editor/LoadingCard.svelte';
	import NoticeBar from '#lib/editor/NoticeBar.svelte';
	import { Notices } from '#lib/editor/notices.svelte.ts';
	import OfflineNotice from '#lib/editor/OfflineNotice.svelte';
	import { listPeople, PEOPLE } from '#lib/pb/people.ts';
	import { listQuestions, QuestionsMissingError } from '#lib/pb/questions.ts';
	import { listSettings, SETTINGS } from '#lib/pb/settings.ts';
	import type { Person, QuestionRecord, SettingsRecord, VideoRecord } from '#lib/pb/types.ts';
	import { listVideos } from '#lib/pb/videos.ts';
	import { QUESTIONS } from '#lib/questions.ts';
	import { SETTINGS_KEY } from '#lib/settings/settings.ts';
	import {
		NO_USAGE,
		VIDEOS,
		searchVideos,
		usageParts,
		videoUses,
		type VideoUsage
	} from '#lib/videos.ts';
	import { joinWords } from '#lib/icons/icons.ts';
	import DeleteVideoDialog from '#lib/videos/DeleteVideoDialog.svelte';
	import { endSentence, sortVideos } from '#lib/videos/editor.ts';
	import VideoFormDialog from '#lib/videos/VideoFormDialog.svelte';
	import VideoRow from '#lib/videos/VideoRow.svelte';

	// --- Loading and live updates ------------------------------------------------------------

	const videos = new LiveList<VideoRecord>({
		collection: VIDEOS,
		load: listVideos,
		doing: 'load the videos'
	});
	// What uses each video ("Used by Bluey, the welcome song and 2 questions"), live too.
	const people = new LiveList<Person>({
		collection: PEOPLE,
		load: listPeople,
		doing: 'load the people'
	});
	const settings = new LiveList<SettingsRecord>({
		collection: SETTINGS,
		load: listSettings,
		doing: 'load the settings',
		keep: (record) => record.key === SETTINGS_KEY
	});
	const questions = new LiveList<QuestionRecord>({
		collection: QUESTIONS,
		// before the questions migration there are none
		load: () =>
			listQuestions().catch((error: unknown) => {
				if (error instanceof QuestionsMissingError) return [];
				throw error;
			}),
		doing: 'load the questions'
	});
	const notices = new Notices();

	onMount(() => {
		videos.start();
		people.start();
		settings.start();
		questions.start();
	});
	onDestroy(() => {
		videos.stop();
		people.stop();
		settings.stop();
		questions.stop();
		notices.destroy();
	});

	const sorted = $derived(sortVideos(videos.items));
	/** Each video's usage, once the lists it comes from are in (null until then). */
	const uses = $derived(
		[people, settings, questions].every((each) => each.status === 'ready')
			? videoUses(people.items, settings.items[0], questions.items)
			: null
	);
	const usageOf = (id: string): VideoUsage | null => (uses ? (uses.get(id) ?? NO_USAGE) : null);

	const live = $derived.by(() => {
		if (videos.status !== 'ready') return null;
		const states = [videos, people, settings, questions]
			.filter((each) => each.status === 'ready')
			.map((each) => each.live);
		if (states.includes('offline')) return 'offline';
		return states.includes('connecting') ? 'connecting' : 'live';
	});

	// --- Search ------------------------------------------------------------------------------

	let search = $state('');
	const shown = $derived(searchVideos(sorted, search));

	// --- Add / edit / delete -----------------------------------------------------------------

	let formOpen = $state(false);
	let formSession = $state(0);
	let editing: VideoRecord | null = $state.raw(null);

	/** Where focus goes when a dialog closes (see FocusReturn). */
	const focus = new FocusReturn({
		row: (id) => `li[data-video="${id}"] [data-edit]`,
		group: () => '[data-add-video]',
		fallback: '[data-add-video]'
	});
	function rememberFocus(video: VideoRecord | null) {
		focus.remember(video ? withNeighbours(shown, video.id) : [], null);
	}

	function openAdd() {
		rememberFocus(null);
		editing = null;
		formSession++;
		formOpen = true;
	}

	function openEdit(video: VideoRecord) {
		rememberFocus(video);
		editing = video;
		formSession++;
		formOpen = true;
	}

	function onSaved(video: VideoRecord, outcome: SaveOutcome) {
		formOpen = false;
		if (outcome === 'unchanged') {
			notices.show({
				text: `No changes to save for ${endSentence(video.name, '.')}`,
				tone: 'success'
			});
			return;
		}
		videos.upsert(video);
		if (outcome === 'created') {
			focus.ids = [video.id];
			// a new video the search would hide: show everything again
			if (!searchVideos([video], search).length) search = '';
		}
		notices.show({
			text: `${outcome === 'created' ? 'Added' : 'Saved'} ${endSentence(video.name, '.')}`,
			tone: 'success'
		});
	}

	let deleteOpen = $state(false);
	let deleteSession = $state(0);
	let deleteTarget: VideoRecord | null = $state.raw(null);

	function openDelete(video: VideoRecord) {
		rememberFocus(video);
		deleteTarget = video;
		deleteSession++;
		deleteOpen = true;
	}

	function onDeleted(video: VideoRecord, usage: VideoUsage | null, alreadyGone: boolean) {
		videos.remove(video.id);
		deleteOpen = false;
		const parts = usage ? usageParts(usage) : [];
		notices.show({
			text: alreadyGone
				? `${video.name} had already been deleted (in another window).`
				: parts.length > 0
					? `Deleted ${endSentence(video.name, '.')} It was taken off ${joinWords(parts)}.`
					: `Deleted ${endSentence(video.name, '.')}`,
			tone: 'success'
		});
	}
</script>

<div class="mx-auto max-w-5xl space-y-4 px-4 pt-10 pb-28">
	<EditorHeader
		title="Videos"
		description="YouTube clips for people's welcome videos, the guests' welcome song and questions. Each one is a clip: the same video with other times is another one."
		{live}
	>
		{#snippet actions()}
			<button
				type="button"
				class="btn preset-filled-primary-500 px-5 py-3 text-lg"
				disabled={videos.status !== 'ready'}
				data-add-video
				onclick={openAdd}
			>
				<Plus class="size-6" aria-hidden="true" />
				Add video
			</button>
		{/snippet}
	</EditorHeader>

	{#if videos.status === 'ready' && videos.live === 'offline'}
		<OfflineNotice />
	{/if}

	{#if videos.status === 'loading'}
		<LoadingCard text="Loading videos…" />
	{:else if videos.status === 'error'}
		<LoadErrorCard
			title="Can't load the videos"
			message={videos.loadError}
			retrying={videos.retrying}
			onRetry={videos.load}
		/>
	{:else if sorted.length === 0}
		<section class="card bg-surface-50-950 space-y-4 p-8 text-center shadow-lg" data-no-videos>
			<h2 class="h3">No videos yet</h2>
			<p>
				Add the YouTube clips the class watches: a welcome video for a student or a teacher, the
				guests' welcome song, a video for a question. People, Settings and Questions can also add
				one where it is needed.
			</p>
			<button
				type="button"
				class="btn preset-filled-primary-500 px-5 py-3 text-lg"
				onclick={openAdd}
			>
				<Plus class="size-6" aria-hidden="true" /> Add a video
			</button>
		</section>
	{:else}
		<section
			class="card bg-surface-50-950 space-y-3 p-4 shadow-lg"
			aria-labelledby="videos-title"
			data-videos
		>
			<header class="border-surface-200-800 flex flex-wrap items-center gap-3 border-b pb-3">
				<h2 id="videos-title" class="h4 flex items-center gap-2">
					All videos
					<span class="preset-tonal rounded-full px-2.5 text-base">{sorted.length}</span>
				</h2>
				<label class="relative ml-auto w-full min-w-48 sm:w-72">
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
						data-videos-search
					/>
				</label>
			</header>
			{#if shown.length === 0}
				<p class="py-4 opacity-80" data-videos-none-found>
					No video's name has “{search.trim()}” in it.
				</p>
			{:else}
				{#if search.trim()}
					<p class="sr-only" role="status">{plural(shown.length, 'video')} found</p>
				{/if}
				<ul class="divide-surface-200-800 divide-y">
					{#each shown as video (video.id)}
						<VideoRow
							{video}
							usage={usageOf(video.id)}
							onEdit={() => openEdit(video)}
							onDelete={() => openDelete(video)}
						/>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

<VideoFormDialog
	open={formOpen}
	session={formSession}
	video={editing}
	videos={videos.items}
	{onSaved}
	onClose={() => (formOpen = false)}
	finalFocusEl={focus.target}
/>

<DeleteVideoDialog
	open={deleteOpen}
	session={deleteSession}
	video={deleteTarget}
	onClose={() => (deleteOpen = false)}
	{onDeleted}
	finalFocusEl={focus.target}
/>

<NoticeBar {notices} />
