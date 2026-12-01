<!--
	@component
	The content of the delete dialog for a question: on how many days it was asked (counted when it
	opens), and that its past answers stay saved but nothing shows them any more. Today's Question
	of the Day (the one on the slide now, looked up when it opens) also says that the slide loses
	it.
-->
<script module lang="ts">
	/** What the dialog looks up when it opens. */
	export interface QuestionDeleteCounts {
		/** askedDays */
		days: number;
		/** it is on the slide today (isTodaysQuestion) */
		onSlide: boolean;
	}
</script>

<script lang="ts">
	import DeleteConfirm from '#lib/editor/DeleteConfirm.svelte';
	import { askedDays, deleteQuestion, isTodaysQuestion } from '#lib/pb/questions.ts';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { askedLine, askedToday } from './form.ts';
	import QuestionMediaThumb from './QuestionMediaThumb.svelte';

	interface Props {
		question: QuestionRecord;
		videos: ReadonlyMap<string, VideoRecord> | undefined;
		/** YYYY-MM-DD */
		today: string;
		onDeleted: (question: QuestionRecord, days: number | null, alreadyGone: boolean) => void;
	}

	let { question, videos, today, onDeleted }: Props = $props();

	let confirm: ReturnType<typeof DeleteConfirm<QuestionDeleteCounts>> | undefined = $state();

	const count = async (): Promise<QuestionDeleteCounts> => {
		const [days, onSlide] = await Promise.all([
			askedDays(question.id),
			isTodaysQuestion(question.id, today)
		]);
		return { days, onSlide };
	};

	/** For Escape: the dialog stays open while the delete is on its way. */
	export function canClose(): boolean {
		return confirm?.canClose() ?? true;
	}
</script>

<DeleteConfirm
	bind:this={confirm}
	title="Delete “{question.text}”{/[?？]$/.test(question.text.trim()) ? '' : '?'}"
	{count}
	remove={() => deleteQuestion(question.id)}
	doing="delete the question"
	errorOptions={{ noun: 'question' }}
	deleteLabel="Delete"
	onDeleted={(counts, alreadyGone) => onDeleted(question, counts?.days ?? null, alreadyGone)}
>
	{#snippet picture()}
		<QuestionMediaThumb {question} {videos} class="w-24" />
	{/snippet}

	{#snippet description(counts, failed)}
		<p aria-live="polite" data-delete-asked>
			{#if failed}
				On how many days it was asked couldn't be counted just now.
			{:else if counts === null}
				Counting the days it was asked…
			{:else}
				<strong class="font-semibold">{askedLine(counts.days)}</strong>
			{/if}
			{#if counts?.days !== 0}
				Its answers from those days stay saved, but nothing shows them any more.
			{/if}
		</p>
		<!-- (if that couldn't be looked up: when it was picked today, it may still be on the slide) -->
		{#if counts ? counts.onSlide : failed && askedToday(question, today)}
			<p class="card preset-tonal-warning px-3 py-2" data-delete-today>
				It is today's Question of the Day: the slide will say it was deleted, and you can pick
				another one there.
			</p>
		{/if}
		<p>{question.image ? 'Its picture is deleted too. ' : ''}This can't be undone.</p>
	{/snippet}
</DeleteConfirm>
