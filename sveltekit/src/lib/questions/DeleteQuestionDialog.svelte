<script lang="ts">
	import EditorDialog from '#lib/editor/EditorDialog.svelte';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import DeleteQuestionConfirm from './DeleteQuestionConfirm.svelte';

	interface Props {
		open: boolean;
		/** A new value for every opening (see EditorDialog). */
		session: number;
		/** Keep it set while the dialog closes so it doesn't empty mid-animation. */
		question: QuestionRecord | null;
		videos: ReadonlyMap<string, VideoRecord> | undefined;
		/** YYYY-MM-DD */
		today: string;
		onClose: () => void;
		onDeleted: (question: QuestionRecord, days: number | null, alreadyGone: boolean) => void;
		finalFocusEl?: () => HTMLElement | null;
	}

	let { open, session, question, videos, today, onClose, onDeleted, finalFocusEl }: Props =
		$props();

	let confirmation: ReturnType<typeof DeleteQuestionConfirm> | undefined = $state();
</script>

<!-- An alert dialog: zag focuses Cancel (the Dialog.CloseTrigger) first and ignores outside clicks. -->
<EditorDialog
	{open}
	{session}
	{onClose}
	canClose={() => confirmation?.canClose() ?? true}
	{finalFocusEl}
	role="alertdialog"
	class="max-w-xl"
>
	{#if question}
		<DeleteQuestionConfirm bind:this={confirmation} {question} {videos} {today} {onDeleted} />
	{/if}
</EditorDialog>
