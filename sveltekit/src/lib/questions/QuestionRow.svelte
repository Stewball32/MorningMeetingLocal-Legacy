<!--
	@component
	One question in the Questions page's list: what it shows (its picture or video, small), the
	text, when it was last asked, the "Random picks" switch (holiday and seasonal questions are
	off), Edit and Delete.
-->
<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash from '@lucide/svelte/icons/trash-2';
	import LabeledSwitch from '#lib/editor/LabeledSwitch.svelte';
	import type { QuestionRecord, VideoRecord } from '#lib/pb/types.ts';
	import { lastAskedText, questionMedia } from '#lib/questions.ts';
	import { MEDIA_LABEL } from './form.ts';
	import QuestionMediaThumb from './QuestionMediaThumb.svelte';

	interface Props {
		question: QuestionRecord;
		/**
		 * The Videos list by id (live), for the video's thumbnail; undefined while it loads (the
		 * question's own expand.video then).
		 */
		videos: ReadonlyMap<string, VideoRecord> | undefined;
		/** YYYY-MM-DD, for "Asked yesterday". */
		today: string;
		/** The switch's change is being saved (it can't be flipped meanwhile). */
		busy?: boolean;
		onToggleRandom: (value: boolean) => void;
		onEdit: () => void;
		onDelete: () => void;
	}

	let { question, videos, today, busy = false, onToggleRandom, onEdit, onDelete }: Props = $props();

	const media = $derived(questionMedia(question, videos));
	const asked = $derived(lastAskedText(question.last_asked ?? '', today));
	const tag = 'rounded-full px-2.5 py-0.5 text-sm';
</script>

<li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-question={question.id}>
	<QuestionMediaThumb {question} {videos} class="w-28 sm:w-32" />
	<div class="min-w-48 flex-1">
		<p class="text-xl font-semibold break-words" data-question-text>{question.text}</p>
		<p class="mt-1 flex flex-wrap items-center gap-1.5">
			<span class="{tag} preset-tonal" data-question-media={media}>{MEDIA_LABEL[media]}</span>
			<span class="{tag} preset-tonal" data-question-asked>{asked}</span>
		</p>
	</div>
	<div class="flex flex-wrap items-center gap-1">
		<LabeledSwitch
			label="Random picks"
			name="random"
			context={question.text}
			checked={question.random}
			readOnly={busy}
			onCheckedChange={onToggleRandom}
		/>
	</div>
	<div class="flex items-center gap-2">
		<!-- The space is in the expression: Svelte drops one at the start of an element. -->
		<button type="button" class="btn preset-tonal-primary px-4 py-2" data-edit onclick={onEdit}>
			<Pencil class="size-5" aria-hidden="true" />
			Edit<span class="sr-only">{` ${question.text}`}</span>
		</button>
		<button type="button" class="btn preset-tonal-error px-4 py-2" data-delete onclick={onDelete}>
			<Trash class="size-5" aria-hidden="true" />
			Delete<span class="sr-only">{` ${question.text}`}</span>
		</button>
	</div>
</li>
