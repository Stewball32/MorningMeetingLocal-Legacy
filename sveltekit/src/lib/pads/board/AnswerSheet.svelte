<!--
	@component
	Answering on the board (anyone without a device): the sheet over the Feelings slide, opened by
	a tap on a picture in the row or an avatar in a pocket. Their picture, "How does Arthur feel
	today?", the nine faces (5 + 4) with every pick ringed (all of them, also for someone in "A
	lot of Feelings!"), "Not here today" (students and teachers only: a guest is taken back on the
	guest screen) and Done. A tap on a face picks it or takes it off, saved at once. Done, or a tap
	outside, closes it. Nothing here jumps to the next person.

	The Question of the Day (`layout="yesno"`) has a big Yes and a big No in one row instead, with
	their marks (a check, a cross) in place of pictures.

	Until today's answers are in (`loading`), soft dots stand where the faces go: a tap before the
	saved picks are known would replace them.

	"Not here today" is for adults fixing attendance, so it is small and plain, and acts only when
	held for a second (a ring fills, like the pad's Not me): a child who taps it, maybe because
	it's next to Done, isn't marked absent.

	A `role="dialog" aria-modal="true"` element, so the presenter's midnight reload waits for it
	(and a tap after midnight reloads instead of saving: LiveAnswers.toggle).

	The sheet ends left of the slide's ← → arrows (NavArrows: the slide's right 8%), and the
	arrows are drawn above its backdrop (NavArrows `raised`), so a tap on them pages at once.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { fade } from 'svelte/transition';
	import { DEFAULT_AVATAR } from '#lib/slides/people.ts';
	import AnswersLoading from '../ui/AnswersLoading.svelte';
	import ChoiceMark from '../ui/ChoiceMark.svelte';
	import HoldButton from '../ui/HoldButton.svelte';
	import { COLOR_CSS, type PadChoice } from '../protocol.ts';

	interface Props {
		/** whose sheet it is: their key, name and picture */
		who: { key: string; name: string; picture: string };
		/** "How does Arthur feel today?" */
		prompt: string;
		/** the faces (never "A lot of Feelings!": it isn't a choice) */
		choices: readonly PadChoice[];
		/** their picks: each one is ringed */
		picked: readonly string[];
		/** today's answers aren't in yet: no faces (their picks aren't known) */
		loading?: boolean;
		/** a tap on a face */
		ontoggle: (id: string) => void;
		/** Done, or a tap outside */
		ondone: () => void;
		/** "Not here today", held for a second (none for a guest) */
		onaway?: () => void;
		/** prefers-reduced-motion */
		reduced?: boolean;
		/** 'yesno': two big choices in one row, drawn with their marks (the Question of the Day) */
		layout?: 'faces' | 'yesno';
		/** what the choices are, for screen readers */
		label?: string;
	}

	let {
		who,
		prompt,
		choices,
		picked,
		loading = false,
		ontoggle,
		ondone,
		onaway,
		reduced = false,
		layout = 'faces',
		label = 'Feelings'
	}: Props = $props();

	// the focus goes to the sheet when it opens (Tab then starts in it)
	const focusOnOpen = (node: HTMLElement) => node.focus();

	const isPicked = (id: string) => picked.includes(id);
	/** 5 + 4: the first row has the one more (Yes and No: one row) */
	const rows = $derived.by(() => {
		if (layout === 'yesno') return [choices];
		const first = Math.ceil(choices.length / 2);
		return [choices.slice(0, first), choices.slice(first)].filter((row) => row.length > 0);
	});
	/** a face's size: five across (and the gaps), two rows down; Yes and No: two big ones */
	const TILE = $derived(layout === 'yesno' ? 'min(34cqw, 92cqh)' : 'min(17cqw, 46cqh)');
	const colorOf = (choice: PadChoice) => (choice.color ? COLOR_CSS[choice.color] : COLOR_CSS.gray);
	// a tap outside the sheet closes it (not one inside it)
	const onBackdrop = (event: MouseEvent) => {
		if (event.target === event.currentTarget) ondone();
	};
	const showDefault = (event: Event) => {
		const img = event.currentTarget as HTMLImageElement;
		if (!img.src.endsWith(DEFAULT_AVATAR)) img.src = DEFAULT_AVATAR;
	};
</script>

<!-- the backdrop covers the slide: a tap on it closes the sheet (like Done) -->
<div
	class="bg-surface-50/75 absolute inset-0 z-30 flex items-center justify-center backdrop-blur-sm"
	role="presentation"
	onclick={onBackdrop}
	data-sheet-backdrop
	transition:fade={{ duration: reduced ? 0 : 120 }}
>
	<div
		{@attach focusOnOpen}
		role="dialog"
		aria-modal="true"
		aria-labelledby="feelings-sheet-prompt"
		tabindex="-1"
		class="card flex h-[95%] w-[81%] flex-col items-center gap-[1.5%] rounded-3xl border-2 bg-[#fffdf5] p-[1.5%] shadow-xl outline-none"
		data-sheet={who.key}
	>
		<img
			class="aspect-square h-[21%] shrink-0 rounded-full border-4 border-white bg-white object-cover shadow-md"
			src={who.picture || DEFAULT_AVATAR}
			alt={who.name}
			draggable={false}
			onerror={showDefault}
		/>
		<h2
			id="feelings-sheet-prompt"
			class="text-size-4 shrink-0 text-center leading-tight font-black [overflow-wrap:anywhere]"
		>
			{prompt}
		</h2>

		<!-- the faces: 5 + 4, as big as they fit (sized from this box: cqw / cqh) -->
		<div
			class="[container-type:size] flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-[5cqh]"
			role="group"
			aria-label={label}
		>
			{#if loading}
				<AnswersLoading />
			{:else}
				{#each rows as row, r (r)}
					<div class="flex justify-center {layout === 'yesno' ? 'gap-x-[6cqw]' : 'gap-x-[2.2cqw]'}">
						{#each row as choice (choice.id)}
							{@const on = isPicked(choice.id)}
							<button
								type="button"
								class="relative flex flex-col items-center justify-center gap-[0.15em] rounded-3xl border-4"
								style:width={TILE}
								style:height={TILE}
								style:border-color={colorOf(choice)}
								style:background-color={on
									? `color-mix(in srgb, ${colorOf(choice)} 26%, white)`
									: 'white'}
								style:box-shadow={on ? `0 0 0 0.35em ${colorOf(choice)}` : 'none'}
								aria-pressed={on}
								aria-label={choice.label}
								data-sheet-face={choice.id}
								onclick={() => ontoggle(choice.id)}
							>
								{#if choice.picture}
									<img
										class="aspect-square shrink-0 object-contain"
										style:width="calc({TILE} * 0.64)"
										src={choice.picture}
										alt=""
										draggable={false}
									/>
									<span class="text-size-2 leading-none font-bold">{choice.label}</span>
								{:else}
									<!-- (Yes and No: their mark in a circle of their colour) -->
									<span
										class="flex aspect-square shrink-0 items-center justify-center rounded-full text-white"
										style:width="calc({TILE} * 0.5)"
										style:background-color={colorOf(choice)}
									>
										<ChoiceMark id={choice.id} class="size-[72%]" strokeWidth={3.5} />
									</span>
									<span class="text-size-6 leading-none font-black">{choice.label}</span>
								{/if}
								{#if on}
									<span
										class="text-size-1 absolute -top-[0.7em] -right-[0.7em] flex aspect-square h-[1.9em] items-center justify-center rounded-full border-4 border-white text-white shadow"
										style:background-color={colorOf(choice)}
										aria-hidden="true"
										data-picked-mark
									>
										<Check class="size-[70%]" strokeWidth={3.5} />
									</span>
								{/if}
							</button>
						{/each}
					</div>
				{/each}
			{/if}
		</div>

		<div class="flex h-[12%] w-full shrink-0 items-center justify-between gap-[3%] px-[2%]">
			{#if onaway}
				<!-- for adults: small, and held for a second (a tap does nothing) -->
				<span
					class="text-size-0 shrink-0"
					style:--hold-font-size="1em"
					style:--hold-min-height="2.4em"
					data-sheet-away
				>
					<HoldButton label="Not here today" onHold={onaway} />
				</span>
			{:else}
				<span></span>
			{/if}
			<button
				type="button"
				class="btn preset-filled-primary-500 text-size-4 h-full min-w-[18%] rounded-full border-2 px-[1.2em] font-black"
				data-sheet-done
				onclick={ondone}
			>
				Done
			</button>
		</div>
	</div>
</div>
