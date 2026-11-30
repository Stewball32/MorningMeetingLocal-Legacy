<!--
	@component
	A YouTube link box with where the clip starts and ends, a preview player with those times, and
	"Use the original song": what the Settings page's welcome song was before the Videos list (the
	page no longer uses it; the "New video" form can). The page keeps the values (and what a pasted
	link fills in, see withVideoText); this part shows them.
-->
<script lang="ts">
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { untrack } from 'svelte';
	import { describeTimeIssues, formatTime, parseTime, parseYouTube } from '#lib/people/youtube.ts';
	import {
		youtubeEmbedUrl,
		youtubeWatchUrl,
		type VideoClip
	} from '#lib/slides/attendance/video.ts';
	import type { FieldErrors } from '#lib/editor/form.ts';
	import {
		clipFromValues,
		isOriginalSong,
		sameClip,
		type TimesNote,
		type VideoValues
	} from './settings.ts';

	interface Props {
		values: VideoValues;
		errors: FieldErrors<keyof VideoValues>;
		/** Where the times came from (see TimesNote). */
		timesNote: TimesNote;
		/** A saved video id that isn't one (from the dashboard): the slides play the original song. */
		oddSaved: string;
		disabled?: boolean;
		onVideo: (text: string) => void;
		onTime: (field: 'start' | 'end', text: string) => void;
		onOriginal: () => void;
	}

	let {
		values,
		errors,
		timesNote,
		oddSaved,
		disabled = false,
		onVideo,
		onTime,
		onOriginal
	}: Props = $props();

	const parsed = $derived(parseYouTube(values.video));
	const clip = $derived(clipFromValues(values));
	const original = $derived(isOriginalSong(values));

	// The preview follows the link and the times once typing stops for a moment, rather than
	// reloading the player on every key.
	const PREVIEW_DELAY_MS = 700;
	let preview: VideoClip | null = $state(untrack(() => clipFromValues(values)));
	$effect(() => {
		const next = clip;
		const timer = setTimeout(() => {
			if (!next || !preview || !sameClip(next, preview)) preview = next;
		}, PREVIEW_DELAY_MS);
		return () => clearTimeout(timer);
	});

	const TIMES = [
		{ field: 'start', label: 'Start at', placeholder: '0:00', empty: 'from the start' },
		{ field: 'end', label: 'End at', placeholder: 'm:ss', empty: 'to the end of the video' }
	] as const;

	const videoHint = $derived.by(() => {
		if (parsed.kind === 'video') {
			const boxes = TIMES.filter(({ field }) => parsed[field] !== undefined)
				.map(({ label }) => label.replace(' at', ''))
				.join(' and ');
			const times = {
				'': '',
				link: ', times taken from the link',
				reset: ', times cleared for the new video',
				'reset-link': ', times taken from the link (the old ones were for the other video)',
				unused: `. The link's time isn't used: ${boxes || 'the box'} keeps the time set below (empty it to use the link's).`,
				removed: ', the link has no time now: the time it gave was taken out'
			}[timesNote];
			const issues = parsed.issues
				? `. ${describeTimeIssues(parsed.issues)} Type the time below.`
				: '';
			return { id: parsed.id, text: times + issues };
		}
		return null;
	});

	const playsFor = $derived.by(() => {
		if (!clip) return '';
		const { start = 0, end } = clip;
		if (end)
			return `Plays for ${formatTime(end - start)}, from ${formatTime(start)} to ${formatTime(end)}.`;
		if (start) return `Plays from ${formatTime(start)} to the end of the video.`;
		return 'Plays the whole video.';
	});

	/** Under a time: how it reads ("201" is 3:21), or what an empty one (or 0:00) means. */
	function timeHint(text: string, empty: string): string {
		const value = text.trim();
		if (!value) return empty;
		const seconds = parseTime(value);
		if (seconds === undefined) return 'minutes:seconds, like 3:21';
		if (seconds === 0) return `0:00: ${empty}`;
		return formatTime(seconds) === value ? 'minutes:seconds' : `that is ${formatTime(seconds)}`;
	}

	const idPrefix = $props.id();
	const id = (part: string) => `${idPrefix}-${part}`;
	const inputClass = 'input placeholder:text-surface-400-600 px-3 py-2 text-base';
	const describedBy = (field: 'video' | 'start' | 'end', hint: string) =>
		`${id(hint)}${errors[field] ? ` ${id(`${field}-error`)}` : ''}`;
</script>

<section class="card bg-surface-50-950 space-y-4 p-6 shadow-lg" aria-labelledby={id('title')}>
	<div>
		<h2 id={id('title')} class="h4">Welcome song for guests</h2>
		<p class="text-sm opacity-80">
			Plays on the Welcome screen, which comes after the guests when someone is checked in. It
			doesn't start by itself: press play on the board.
		</p>
	</div>

	<div class="grid gap-3 md:grid-cols-[1fr_9rem_9rem]">
		<div class="space-y-1">
			<label class="label" for={id('video')}>
				<span class="label-text">YouTube link</span>
				<input
					id={id('video')}
					class={inputClass}
					autocomplete="off"
					spellcheck="false"
					placeholder="Paste a YouTube link"
					value={values.video}
					{disabled}
					oninput={(event) => onVideo(event.currentTarget.value)}
					aria-invalid={!!errors.video}
					aria-describedby={describedBy('video', 'video-hint')}
					data-field="video"
				/>
			</label>
			<p id={id('video-hint')} class="text-sm opacity-80">
				{#if videoHint}
					Video <code class="font-mono">{videoHint.id}</code>{videoHint.text}
				{:else if parsed.kind === 'invalid' && oddSaved && values.video.trim() === oddSaved}
					The saved video <code class="font-mono break-all">{oddSaved}</code> isn't a YouTube video ID,
					so the slides play the original song. It is kept as it is unless you change it.
				{:else}
					A link from YouTube's address bar or its Share button (also youtu.be and shorts links), or
					an 11-character video ID.
				{/if}
			</p>
			{#if errors.video}
				<p id={id('video-error')} class="text-error-700-300 text-sm font-semibold" data-error>
					{errors.video}
				</p>
			{/if}
		</div>
		{#each TIMES as time (time.field)}
			<div class="space-y-1">
				<label class="label" for={id(time.field)}>
					<span class="label-text">{time.label}</span>
					<input
						id={id(time.field)}
						class={inputClass}
						inputmode="numeric"
						autocomplete="off"
						placeholder={time.placeholder}
						value={values[time.field]}
						{disabled}
						oninput={(event) => onTime(time.field, event.currentTarget.value)}
						aria-invalid={!!errors[time.field]}
						aria-describedby={describedBy(time.field, `${time.field}-hint`)}
						data-field={time.field}
					/>
				</label>
				<p id={id(`${time.field}-hint`)} class="text-sm opacity-80">
					{timeHint(values[time.field], time.empty)}
				</p>
				{#if errors[time.field]}
					<p
						id={id(`${time.field}-error`)}
						class="text-error-700-300 text-sm font-semibold"
						data-error
					>
						{errors[time.field]}
					</p>
				{/if}
			</div>
		{/each}
	</div>

	<div class="flex flex-col gap-4 md:flex-row md:items-start">
		<div class="w-full max-w-md shrink-0">
			{#if preview}
				<!-- No autoplay, like the slides: it waits for play. -->
				<iframe
					class="rounded-base aspect-video w-full bg-black"
					src={youtubeEmbedUrl(preview)}
					title="Preview of the welcome song"
					allow="encrypted-media; picture-in-picture"
					allowfullscreen
					data-preview
				></iframe>
			{:else}
				<div
					class="rounded-base preset-tonal flex aspect-video w-full items-center justify-center p-4 text-center text-sm"
					data-preview-empty
				>
					The preview shows once the link and the times can be read.
				</div>
			{/if}
		</div>
		<div class="min-w-0 flex-1 space-y-3">
			<p class="font-semibold" data-plays>{playsFor}</p>
			<div class="flex flex-wrap gap-3">
				<button
					type="button"
					class="btn preset-tonal-primary px-4 py-2"
					disabled={disabled || original}
					data-original
					onclick={onOriginal}
				>
					<RotateCcw class="size-5" aria-hidden="true" />
					Use the original song
				</button>
				{#if clip}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- an external YouTube link -->
					<a
						href={youtubeWatchUrl(clip)}
						target="_blank"
						rel="noopener noreferrer"
						class="btn preset-tonal px-4 py-2"
					>
						<ExternalLink class="size-5" aria-hidden="true" />
						Open on YouTube
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/if}
			</div>
			{#if original}
				<p class="text-sm opacity-80">This is the original song the guests always had.</p>
			{/if}
		</div>
	</div>
</section>
