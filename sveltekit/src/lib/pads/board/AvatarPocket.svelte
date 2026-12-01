<!--
	@component
	A pocket on the board's Feelings screen: the small avatars of the people drawn on one face (or
	in "A lot of Feelings!"), in the board's order. Empty until Show. The avatars are as big as
	they fit (52 px on the TV at most), and smaller in a crowded pocket. Each one is a button: a
	tap opens that person's sheet. They fly in (see flight.ts) and shrink away; the others move
	over to make room.

	Names always: while the pocket has room, each avatar has its name under it, at the board's
	least name size (never smaller: a TV's names must stay readable). A long name ("Grandma Rose",
	"Ms. Frizzle") goes on to a second line when the pocket has the room for it (or, in a fuller
	pocket, when it is in the last row: today's guests come last), and is cut off (…) when it
	hasn't. A crowded pocket leaves the names out so its avatars stay big enough to count, and
	then a person without their own picture shows their initials instead of the grey "?", so they
	can still be told apart.
-->
<script module lang="ts">
	export interface PocketAvatar {
		/** the answerer's key ('p:…' or 'g:…') */
		key: string;
		name: string;
		/** a picture URL (the small copy) */
		picture: string;
	}
</script>

<script lang="ts">
	import { flip } from 'svelte/animate';
	import { SvelteSet } from 'svelte/reactivity';
	import { DEFAULT_AVATAR } from '#lib/slides/people.ts';
	import { flyIn, shrinkOut, type Box } from './flight.ts';
	import {
		initialsOf,
		NAME_LINE,
		needsTwoLines,
		POCKET_GAP,
		pocketLayout,
		type PocketLayout
	} from './layout.ts';

	interface Props {
		/** the pocket: a choice id, or LOTS_POCKET */
		id: string;
		/** who is drawn here, in the board's order (none while the answers are hidden) */
		avatars: readonly PocketAvatar[];
		/** the biggest an avatar gets (px) */
		max: number;
		/** a tap on an avatar */
		onpick: (key: string) => void;
		/** where an avatar arriving here flies from (none: it fades in) */
		source?: (key: string, pocket: string) => Box | undefined;
		/** how long an avatar waits before it flies (Show: one after another) */
		delayOf?: (key: string) => number;
		/** prefers-reduced-motion: fades instead of flights */
		reduced?: boolean;
		/** what the pocket is called, for screen readers ("Happy") */
		label: string;
		/** the names' size under the avatars (px; none: no names) */
		nameFont?: number;
		/**
		 * the names stay while the avatars can be at least this big with them (px; by default
		 * POCKET_NAMED_LEAST of `max`, as on Feelings)
		 */
		namedLeast?: number;
	}

	let {
		id,
		avatars,
		max,
		onpick,
		source = () => undefined,
		delayOf = () => 0,
		reduced = false,
		label,
		nameFont = 0,
		namedLeast
	}: Props = $props();

	let width = $state(0);
	let height = $state(0);
	const nameLine = $derived(nameFont > 0 ? nameFont * NAME_LINE : 0);
	const gapOf = (layout: PocketLayout) => Math.max(1, Math.round(layout.size * POCKET_GAP));
	const anyLong = (list: readonly PocketAvatar[], layout: PocketLayout) =>
		list.some((avatar) => needsTwoLines(avatar.name, layout.pitch - gapOf(layout), nameFont));
	/**
	 * How the pocket is laid out, and which names may take a second line. A long name ("Grandma
	 * Rose") isn't drawn smaller than the name size: it goes on to a second line, if the pocket
	 * has the room. First choice: two lines for every name. Else, when a long name is in the last
	 * row (today's guests come last in the board's order), one more line under the last row, the
	 * avatars a little smaller for it. Else one line, and a long name is cut off (…).
	 */
	const fit = $derived.by(() => {
		const count = avatars.length;
		const oneLine = pocketLayout(count, width, height, max, nameLine, namedLeast);
		const plain = { layout: oneLine, lines: 1, lastRowWraps: false };
		if (!oneLine.named || !anyLong(avatars, oneLine)) return plain;
		const twoLines = pocketLayout(count, width, height, max, nameLine * 2, namedLeast);
		if (twoLines.named) return { layout: twoLines, lines: 2, lastRowWraps: false };
		// (laid out only: before that, two lines always fit)
		if (!(width > 0) || !(height > nameLine)) return plain;
		const roomUnder = pocketLayout(count, width, height - nameLine, max, nameLine, namedLeast);
		const lastRow = avatars.slice((roomUnder.rows - 1) * roomUnder.columns);
		if (roomUnder.named && roomUnder.rows > 0 && anyLong(lastRow, roomUnder))
			return { layout: roomUnder, lines: 1, lastRowWraps: true };
		return plain;
	});
	const layout = $derived(fit.layout);
	const nameLines = $derived(fit.lines);
	const gap = $derived(gapOf(layout));
	const wraps = (index: number) =>
		fit.lines > 1 ||
		(fit.lastRowWraps && Math.floor(index / Math.max(1, layout.columns)) === layout.rows - 1);

	/** the avatars whose picture didn't load: they show the default avatar (or their initials) */
	const broken = new SvelteSet<string>();
	const hasPicture = (avatar: PocketAvatar) =>
		!!avatar.picture && avatar.picture !== DEFAULT_AVATAR && !broken.has(avatar.key);
</script>

<div
	bind:clientWidth={width}
	bind:clientHeight={height}
	class="grid h-full w-full content-start justify-center justify-items-center"
	style:grid-template-columns="repeat({Math.max(1, layout.columns)}, {layout.named
		? layout.pitch
		: layout.size}px)"
	style:grid-auto-rows="{layout.size + (layout.named ? nameLine * nameLines : 0)}px"
	style:column-gap="{layout.named ? 0 : gap}px"
	style:row-gap="{gap}px"
	role="group"
	aria-label={label}
	data-pocket={id}
	data-count={avatars.length}
	data-named={layout.named}
	data-name-lines={layout.named ? nameLines : 0}
>
	{#each avatars as avatar, index (avatar.key)}
		<button
			type="button"
			class="relative block self-start rounded-full p-0"
			style:width="{layout.size}px"
			style:height="{layout.size}px"
			title={avatar.name}
			aria-label={avatar.name}
			data-avatar-key={avatar.key}
			data-pocket={id}
			onclick={() => onpick(avatar.key)}
			in:flyIn={{ from: () => source(avatar.key, id), delay: delayOf(avatar.key), reduced }}
			out:shrinkOut={{ reduced }}
			animate:flip={{ duration: reduced ? 0 : 300 }}
		>
			{#if !layout.named && !hasPicture(avatar)}
				<!-- no picture and no room for the name: their initials, not the grey "?" -->
				{@const initials = initialsOf(avatar.name)}
				<span
					class="bg-surface-200 text-surface-800 flex h-full w-full items-center justify-center rounded-full border-2 border-white leading-none font-black shadow-md"
					style:font-size="{layout.size * ([...initials].length > 1 ? 0.38 : 0.5)}px"
					aria-hidden="true"
					data-avatar-initials
				>
					{initials}
				</span>
			{:else}
				<img
					class="h-full w-full rounded-full border-2 border-white bg-white object-cover shadow-md"
					src={hasPicture(avatar) ? avatar.picture : DEFAULT_AVATAR}
					alt=""
					draggable={false}
					onerror={() => broken.add(avatar.key)}
				/>
			{/if}
			{#if layout.named}
				<!-- the name under the avatar (part of the button: a tap on it opens the sheet too) -->
				<span
					class={[
						'absolute top-full left-1/2 -translate-x-1/2 text-center font-semibold',
						wraps(index) ? 'line-clamp-2 break-words' : 'truncate'
					]}
					style:width="{layout.pitch - gap}px"
					style:font-size="{nameFont}px"
					style:line-height={NAME_LINE}
					aria-hidden="true"
					data-avatar-name
				>
					{avatar.name}
				</span>
			{/if}
		</button>
	{/each}
</div>
