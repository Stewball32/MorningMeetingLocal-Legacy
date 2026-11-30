<script lang="ts">
	import EditorDialog from '#lib/editor/EditorDialog.svelte';
	import type { SaveOutcome } from '#lib/editor/form.ts';
	import type { LiveList } from '#lib/editor/live-list.svelte.ts';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import QuestionForm from './QuestionForm.svelte';

	interface Props {
		open: boolean;
		/** A new value for every opening (see EditorDialog). */
		session: number;
		/** The question to edit, or null to add a new one. */
		question: QuestionRecord | null;
		/** The page's live Videos list (for the VideoPicker). */
		videos?: LiveList<VideoRecord>;
		onSaved: (question: QuestionRecord, outcome: SaveOutcome) => void;
		onClose: () => void;
		finalFocusEl?: () => HTMLElement | null;
	}

	let { open, session, question, videos, onSaved, onClose, finalFocusEl }: Props = $props();

	let form: ReturnType<typeof QuestionForm> | undefined = $state();
</script>

<EditorDialog
	{open}
	{session}
	{onClose}
	canClose={() => form?.canClose() ?? true}
	closeOnInteractOutside={false}
	initialFocusEl={() =>
		document.querySelector<HTMLElement>('[data-question-form] [data-initial-focus]')}
	{finalFocusEl}
	class="max-w-3xl"
>
	<QuestionForm bind:this={form} {question} {videos} {onSaved} onCancel={onClose} />
</EditorDialog>
