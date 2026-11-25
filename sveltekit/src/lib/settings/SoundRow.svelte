<!--
	@component
	One sound on the Settings page: what it is for, a ▶ button that plays what the slides will play,
	and the choice of the built-in sound, a file of the class's own, or nothing. The page keeps the
	values and the chosen files; this row only shows them and says what was picked.
-->
<script lang="ts">
	import { SegmentedControl } from '@skeletonlabs/skeleton-svelte';
	import Play from '@lucide/svelte/icons/play';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Upload from '@lucide/svelte/icons/upload';
	import { formatTime } from '#lib/people/youtube.ts';
	import {
		fileSize,
		savedFileName,
		SOUND_ACCEPT,
		type SoundChoice,
		type SoundInfo,
		type SoundValue
	} from './settings.ts';

	interface Props {
		sound: SoundInfo;
		value: SoundValue;
		/** The file chosen here and not saved yet. */
		upload: { file: File; duration: number | null } | null;
		/** What ▶ plays ('' when nothing would play). */
		playSrc: string;
		error?: string;
		disabled?: boolean;
		onChoice: (choice: SoundChoice) => void;
		onFile: (file: File) => void;
		onPlay: () => void;
	}

	let {
		sound,
		value,
		upload,
		playSrc,
		error,
		disabled = false,
		onChoice,
		onFile,
		onPlay
	}: Props = $props();

	const CHOICES: { value: SoundChoice; label: string }[] = [
		{ value: 'default', label: 'Default' },
		{ value: 'file', label: 'My own file' },
		{ value: 'off', label: 'Off' }
	];

	let fileInput: HTMLInputElement | undefined = $state();
	let dragging = $state(false);

	const idPrefix = $props.id();
	const id = (part: string) => `${idPrefix}-${part}`;

	function onFileChosen(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = ''; // so choosing the same file again still counts
		if (file) onFile(file);
	}

	const isFileDrag = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');

	/** What the row says it plays. */
	const status = $derived.by(() => {
		if (value.choice === 'off') return 'Off: the slides play nothing for this.';
		if (value.choice === 'default') return 'The built-in sound.';
		if (upload) {
			const length = upload.duration ? `, ${formatTime(Math.round(upload.duration))} long` : '';
			return `${upload.file.name} (${fileSize(upload.file.size)}${length}): new, saved when you press Save.`;
		}
		if (value.file) return `Your own file: ${savedFileName(value.file)}.`;
		return 'Choose a sound file to use.';
	});
</script>

<li
	class="border-surface-200-800 space-y-3 border-t py-4 first:border-t-0 {dragging
		? 'ring-primary-500 bg-primary-50-950 rounded-base ring-4'
		: ''}"
	data-sound={sound.name}
	ondragover={(event) => {
		if (disabled || !isFileDrag(event)) return;
		event.preventDefault();
		dragging = true;
	}}
	ondragleave={() => (dragging = false)}
	ondrop={(event) => {
		if (disabled || !isFileDrag(event)) return;
		event.preventDefault();
		dragging = false;
		const file = event.dataTransfer?.files?.[0];
		if (file) onFile(file);
	}}
>
	<div class="flex flex-wrap items-start gap-3">
		<button
			type="button"
			class="btn-icon preset-filled-primary-500 size-14 shrink-0 rounded-full"
			disabled={!playSrc}
			aria-label={playSrc
				? `Play: ${sound.label}`
				: `Nothing to play: ${sound.label} is ${value.choice === 'off' ? 'off' : 'missing its file'}`}
			title={playSrc ? 'Play what the slides will play' : 'Nothing plays'}
			data-play
			onclick={onPlay}
		>
			<Play class="size-7" aria-hidden="true" />
		</button>
		<div class="min-w-48 flex-1">
			<h3 id={id('label')} class="text-lg font-semibold">{sound.label}</h3>
			<p class="text-sm opacity-80">{sound.description}</p>
		</div>
	</div>

	<div class="flex flex-wrap items-center gap-3 sm:pl-[4.25rem]">
		<SegmentedControl
			name={`sound-${sound.name}`}
			orientation="horizontal"
			value={value.choice}
			{disabled}
			onValueChange={(details) => {
				const choice = CHOICES.find((item) => item.value === details.value)?.value;
				if (choice) onChoice(choice);
			}}
		>
			<SegmentedControl.Label class="sr-only">{sound.label}</SegmentedControl.Label>
			<SegmentedControl.Control class="p-1">
				<SegmentedControl.Indicator class="preset-filled-primary-500" />
				{#each CHOICES as item (item.value)}
					<SegmentedControl.Item value={item.value} class="px-4 py-2" data-choice={item.value}>
						<SegmentedControl.ItemText>{item.label}</SegmentedControl.ItemText>
						<SegmentedControl.ItemHiddenInput />
					</SegmentedControl.Item>
				{/each}
			</SegmentedControl.Control>
		</SegmentedControl>
		{#if value.choice !== 'default'}
			<button
				type="button"
				class="btn preset-tonal px-3 py-2"
				{disabled}
				data-use-default
				onclick={() => onChoice('default')}
			>
				<RotateCcw class="size-4" aria-hidden="true" />
				Use the default
			</button>
		{/if}
	</div>

	<div class="space-y-2 sm:pl-[4.25rem]">
		{#if value.choice === 'file'}
			<input
				bind:this={fileInput}
				type="file"
				accept={SOUND_ACCEPT}
				class="hidden"
				onchange={onFileChosen}
				aria-hidden="true"
				tabindex="-1"
			/>
			<button
				type="button"
				class="btn preset-tonal-primary px-4 py-2"
				{disabled}
				aria-describedby="{id('status')}{error ? ` ${id('error')}` : ''}"
				data-choose-file
				onclick={() => fileInput?.click()}
			>
				<Upload class="size-5" aria-hidden="true" />
				{upload || value.file ? 'Choose another file' : 'Choose a sound file'}
			</button>
		{/if}
		<p id={id('status')} class="text-sm break-words" data-status aria-live="polite">
			{status}
			{#if value.choice === 'file'}
				<span class="opacity-80">MP3, WAV, OGG, M4A or FLAC, at most 5 MB; or drop it here.</span>
			{/if}
		</p>
		{#if error}
			<p id={id('error')} class="text-error-700-300 text-sm font-semibold" data-error>{error}</p>
		{/if}
	</div>
</li>
