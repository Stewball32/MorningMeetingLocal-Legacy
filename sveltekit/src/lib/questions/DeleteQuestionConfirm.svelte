<!--
	@component
	The content of the delete dialog for a question: on how many days it was asked (counted when it
	opens), and that its past answers stay saved but nothing shows them any more. A question picked
	today also says that the slide loses it.
-->
<script lang="ts">
	import DeleteConfirm from '#lib/editor/DeleteConfirm.svelte';
	import { askedDays, deleteQuestion } from '#lib/pb/questions.ts';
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

	let confirm: ReturnType<typeof DeleteConfirm<number>> | undefined = $state();

	/** For Escape: the dialog stays open while the delete is on its way. */
	export function canClose(): boolean {
		return confirm?.canClose() ?? true;
	}
</script>

<DeleteConfirm
	bind:this={confirm}
	title="Delete “{question.text}”{/[?？]$/.test(question.text.trim()) ? '' : '?'}"
	count={() => askedDays(question.id)}
	remove={() => deleteQuestion(question.id)}
	doing="delete the question"
	errorOptions={{ noun: 'question' }}
	deleteLabel="Delete"
	onDeleted={(days, alreadyGone) => onDeleted(question, days, alreadyGone)}
>
	{#snippet picture()}
		<QuestionMediaThumb {question} {videos} class="w-24" />
	{/snippet}

	{#snippet description(days, failed)}
		<p aria-live="polite" data-delete-asked>
			{#if failed}
				On how many days it was asked couldn't be counted just now.
			{:else if days === null}
				Counting the days it was asked…
			{:else}
				<strong class="font-semibold">{askedLine(days)}</strong>
			{/if}
			{#if days !== 0}
				Its answers from those days stay saved, but nothing shows them any more.
			{/if}
		</p>
		{#if askedToday(question, today)}
			<p class="card preset-tonal-warning px-3 py-2" data-delete-today>
				It is today's Question of the Day: the slide will say it was deleted, and you can pick
				another one there.
			</p>
		{/if}
		<p>{question.image ? 'Its picture is deleted too. ' : ''}This can't be undone.</p>
	{/snippet}
</DeleteConfirm>
