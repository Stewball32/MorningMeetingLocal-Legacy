<!--
	The Questions of the Day: yes-or-no questions with a picture, a video or neither. "Random
	picks" says whether the slide's "Random question" can pick one (holiday and seasonal questions
	are off: the slide's Find still finds them). Search, a filter, add, edit and delete.
-->
<script lang="ts">
	import { SegmentedControl } from '@skeletonlabs/skeleton-svelte';
	import MessageCirclePlus from '@lucide/svelte/icons/message-circle-plus';
	import Search from '@lucide/svelte/icons/search';
	import { onDestroy, onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { getCurrentISOString } from '#lib';
	import EditorHeader from '#lib/editor/EditorHeader.svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { FocusReturn } from '#lib/editor/focus.ts';
	import type { SaveOutcome } from '#lib/editor/form.ts';
	import { plural, withNeighbours } from '#lib/editor/list.ts';
	import { LiveList } from '#lib/editor/live-list.svelte.ts';
	import LoadErrorCard from '#lib/editor/LoadErrorCard.svelte';
	import LoadingCard from '#lib/editor/LoadingCard.svelte';
	import NoticeBar from '#lib/editor/NoticeBar.svelte';
	import { Notices } from '#lib/editor/notices.svelte.ts';
	import OfflineNotice from '#lib/editor/OfflineNotice.svelte';
	import { listQuestions, QUESTIONS_WATCH, updateQuestion } from '#lib/pb/questions.ts';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { listVideos } from '#lib/pb/videos.ts';
	import { QUESTIONS, RANDOM_FILTERS, searchQuestions, type RandomFilter } from '#lib/questions.ts';
	import DeleteQuestionDialog from '#lib/questions/DeleteQuestionDialog.svelte';
	import { randomMessage, sortQuestions } from '#lib/questions/form.ts';
	import QuestionFormDialog from '#lib/questions/QuestionFormDialog.svelte';
	import QuestionRow from '#lib/questions/QuestionRow.svelte';
	import { VIDEOS } from '#lib/videos.ts';

	// --- Loading and live updates ------------------------------------------------------------

	const questions = new LiveList<QuestionRecord>({
		collection: QUESTIONS,
		load: listQuestions,
		doing: 'load the questions',
		watch: QUESTIONS_WATCH
	});
	// The videos' thumbnails, live (a video changed on the Videos page sends no question event);
	// the VideoPicker in the dialog uses this list too.
	const videos = new LiveList<VideoRecord>({
		collection: VIDEOS,
		load: listVideos,
		doing: 'load the videos'
	});
	const notices = new Notices();

	/** Today (YYYY-MM-DD), for "Asked yesterday"; kept up to date if the page stays open. */
	let today = $state(getCurrentISOString());
	let dayTimer: ReturnType<typeof setInterval> | undefined;

	onMount(() => {
		questions.start();
		videos.start();
		dayTimer = setInterval(() => (today = getCurrentISOString()), 60_000);
	});
	onDestroy(() => {
		questions.stop();
		videos.stop();
		notices.destroy();
		clearInterval(dayTimer);
	});

	const sorted = $derived(sortQuestions(questions.items));
	/** The Videos list by id once it is in (until then each question's own expand.video). */
	const videoMap = $derived(
		videos.status === 'ready' ? new Map(videos.items.map((video) => [video.id, video])) : undefined
	);
	const live = $derived.by(() => {
		if (questions.status !== 'ready') return null;
		const states = [questions.live];
		if (videos.status === 'ready') states.push(videos.live);
		if (states.includes('offline')) return 'offline';
		return states.includes('connecting') ? 'connecting' : 'live';
	});

	// --- Search and filter -------------------------------------------------------------------

	let search = $state('');
	let filter: RandomFilter = $state('all');
	const shown = $derived(searchQuestions(sorted, search, filter));
	const inRandom = $derived(sorted.filter((question) => question.random).length);

	// --- The Random picks switch -------------------------------------------------------------

	const pending = new SvelteSet<string>();

	async function setRandom(question: QuestionRecord, value: boolean, undoable = true) {
		if (pending.has(question.id)) return;
		pending.add(question.id);
		// The switch moves right away, and back if the save fails.
		const before = questions.find(question.id) ?? question;
		questions.upsert({ ...before, random: value });
		try {
			const saved = await updateQuestion(question.id, { random: value });
			questions.upsert(saved);
			notices.show({
				text: randomMessage(saved),
				tone: 'success',
				undo: undoable ? () => setRandom(saved, !value, false) : undefined
			});
		} catch (error) {
			const problem = describeError(error, `change “${question.text}”`, { noun: 'question' });
			const current = questions.find(question.id);
			if (problem.notFound) questions.remove(question.id);
			else if (current) questions.upsert({ ...current, random: !value });
			notices.show({ text: problem.message, tone: 'error' });
		} finally {
			pending.delete(question.id);
		}
	}

	// --- Add / edit / delete -----------------------------------------------------------------

	let formOpen = $state(false);
	let formSession = $state(0);
	let editing: QuestionRecord | null = $state.raw(null);

	/** Where focus goes when a dialog closes (see FocusReturn). */
	const focus = new FocusReturn({
		row: (id) => `li[data-question="${id}"] [data-edit]`,
		group: () => '[data-add-question]',
		fallback: '[data-add-question]'
	});
	function rememberFocus(question: QuestionRecord | null) {
		focus.remember(question ? withNeighbours(shown, question.id) : [], null);
	}

	function openAdd() {
		rememberFocus(null);
		editing = null;
		formSession++;
		formOpen = true;
	}

	function openEdit(question: QuestionRecord) {
		rememberFocus(question);
		editing = question;
		formSession++;
		formOpen = true;
	}

	function onSaved(question: QuestionRecord, outcome: SaveOutcome) {
		formOpen = false;
		if (outcome === 'unchanged') {
			notices.show({ text: `No changes to save for “${question.text}”.`, tone: 'success' });
			return;
		}
		questions.upsert(question);
		if (outcome === 'created') {
			focus.ids = [question.id];
			// a new question the search or the filter would hide: show everything again
			if (searchQuestions([question], search, filter).length === 0) {
				search = '';
				filter = 'all';
			}
		}
		notices.show({
			text: outcome === 'created' ? `Added “${question.text}”.` : `Saved “${question.text}”.`,
			tone: 'success'
		});
	}

	let deleteOpen = $state(false);
	let deleteSession = $state(0);
	let deleteTarget: QuestionRecord | null = $state.raw(null);

	function openDelete(question: QuestionRecord) {
		rememberFocus(question);
		deleteTarget = question;
		deleteSession++;
		deleteOpen = true;
	}

	function onDeleted(question: QuestionRecord, days: number | null, alreadyGone: boolean) {
		questions.remove(question.id);
		deleteOpen = false;
		notices.show({
			text: alreadyGone
				? `“${question.text}” had already been deleted (in another window).`
				: days
					? `Deleted “${question.text}”, asked on ${plural(days, 'day')}.`
					: `Deleted “${question.text}”.`,
			tone: 'success'
		});
	}
</script>

<div class="mx-auto max-w-5xl space-y-4 px-4 pt-10 pb-28">
	<EditorHeader
		title="Questions"
		description="The Question of the Day: yes-or-no questions, each with a picture, a video or neither. The slide picks one at random or finds the one you want."
		{live}
	>
		{#snippet actions()}
			<button
				type="button"
				class="btn preset-filled-primary-500 px-5 py-3 text-lg"
				disabled={questions.status !== 'ready'}
				data-add-question
				onclick={openAdd}
			>
				<MessageCirclePlus class="size-6" aria-hidden="true" />
				Add question
			</button>
		{/snippet}
	</EditorHeader>

	{#if questions.status === 'ready' && questions.live === 'offline'}
		<OfflineNotice />
	{/if}

	{#if questions.status === 'loading'}
		<LoadingCard text="Loading questions…" />
	{:else if questions.status === 'error'}
		<LoadErrorCard
			title="Can't load the questions"
			message={questions.loadError}
			retrying={questions.retrying}
			onRetry={questions.load}
		/>
	{:else if sorted.length === 0}
		<section class="card bg-surface-50-950 space-y-4 p-8 text-center shadow-lg" data-no-questions>
			<h2 class="h3">No questions yet</h2>
			<p>
				Add yes-or-no questions for the Question of the Day, like “Do you like snow?”, with a
				picture or a video if you like.
			</p>
			<button
				type="button"
				class="btn preset-filled-primary-500 px-5 py-3 text-lg"
				onclick={openAdd}
			>
				<MessageCirclePlus class="size-6" aria-hidden="true" /> Add a question
			</button>
		</section>
	{:else}
		<section
			class="card bg-surface-50-950 space-y-3 p-4 shadow-lg"
			aria-labelledby="questions-title"
			data-questions
		>
			<header class="border-surface-200-800 space-y-3 border-b pb-3">
				<div class="flex flex-wrap items-center gap-3">
					<h2 id="questions-title" class="h4 flex items-center gap-2">
						All questions
						<span class="preset-tonal rounded-full px-2.5 text-base">{sorted.length}</span>
					</h2>
					<p class="text-sm opacity-80" data-questions-random>{inRandom} in random picks</p>
				</div>
				<div class="flex flex-wrap items-center gap-3">
					<label class="relative min-w-60 flex-1">
						<span class="sr-only">Find a question</span>
						<Search
							class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 opacity-60"
							aria-hidden="true"
						/>
						<input
							type="search"
							class="input placeholder:text-surface-400-600 py-2 pr-3 pl-10 text-base"
							placeholder="Find a question"
							autocomplete="off"
							bind:value={search}
							data-questions-search
						/>
					</label>
					<SegmentedControl
						name="random-filter"
						orientation="horizontal"
						value={filter}
						onValueChange={(details) => {
							const next = RANDOM_FILTERS.find((item) => item.value === details.value);
							if (next) filter = next.value;
						}}
						class="max-w-full shrink-0"
					>
						<SegmentedControl.Label class="sr-only">Show</SegmentedControl.Label>
						<SegmentedControl.Control class="p-1">
							<SegmentedControl.Indicator class="preset-filled-primary-500" />
							{#each RANDOM_FILTERS as item (item.value)}
								<SegmentedControl.Item
									value={item.value}
									class="px-3 py-2 text-sm leading-tight sm:text-base"
									data-filter={item.value}
								>
									<SegmentedControl.ItemText>{item.label}</SegmentedControl.ItemText>
									<SegmentedControl.ItemHiddenInput />
								</SegmentedControl.Item>
							{/each}
						</SegmentedControl.Control>
					</SegmentedControl>
				</div>
			</header>
			{#if shown.length === 0}
				<p class="py-4 opacity-80" data-questions-none-found>
					{#if search.trim()}
						No question {filter === 'all'
							? ''
							: filter === 'random'
								? 'in random picks '
								: 'out of random picks '}has “{search.trim()}” in it.
					{:else if filter === 'random'}
						No question is in random picks. Turn on Random picks for some, so “Random question” has
						something to pick.
					{:else}
						Every question is in random picks.
					{/if}
				</p>
			{:else}
				{#if search.trim() || filter !== 'all'}
					<p class="sr-only" role="status">{plural(shown.length, 'question')} shown</p>
				{/if}
				<ul class="divide-surface-200-800 divide-y">
					{#each shown as question (question.id)}
						<QuestionRow
							{question}
							videos={videoMap}
							{today}
							busy={pending.has(question.id)}
							onToggleRandom={(value) => setRandom(question, value)}
							onEdit={() => openEdit(question)}
							onDelete={() => openDelete(question)}
						/>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

<QuestionFormDialog
	open={formOpen}
	session={formSession}
	question={editing}
	{videos}
	{onSaved}
	onClose={() => (formOpen = false)}
	finalFocusEl={focus.target}
/>

<DeleteQuestionDialog
	open={deleteOpen}
	session={deleteSession}
	question={deleteTarget}
	videos={videoMap}
	{today}
	onClose={() => (deleteOpen = false)}
	{onDeleted}
	finalFocusEl={focus.target}
/>

<NoticeBar {notices} />
