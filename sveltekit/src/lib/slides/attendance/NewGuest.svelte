<!--
	@component
	"+ New guest": adds someone who isn't on the guest board yet, one step at a time, and checks
	them in. 1. their name, 2. a picture, 3. he / she (or skip), 4. Add. Back and Cancel work at
	every step, and problems are said here, in plain words.

	It covers the slide (so it is scaled with it) and keeps the keyboard: the arrow keys move the
	caret instead of flipping the slide (the board doesn't listen while this is open), Escape
	cancels, and Tab stays inside, wherever the focus is (a tap beside the controls leaves it
	where it was).
-->
<script lang="ts">
	import type { IconRecord } from '#lib/pb/types.ts';
	import { pronounLabel } from '#lib/people/people.ts';
	import {
		checkNewGuestName,
		cleanGuestName,
		DEFAULT_AVATAR,
		guestIconOptions,
		GUEST_NAME_MAX,
		samePictureProblem,
		type GuestCheckInFields,
		type GuestTile
	} from '#lib/slides/people.ts';
	import { tick } from 'svelte';
	import { fade } from 'svelte/transition';

	interface Props {
		/** every icon by id (the presenter's live map): the ones for guests are offered */
		icons: Map<string, IconRecord>;
		/** the pictures on the board, to find a name that is there already */
		tiles: GuestTile[];
		/** checks the new guest in; resolves to what went wrong, or undefined once they are in */
		add: (fields: GuestCheckInFields) => Promise<string | undefined>;
		/** taps a picture on the board instead (a regular guest, or an earlier visitor) */
		checkIn: (tile: GuestTile) => Promise<string | undefined>;
		/** closes the dialog (after Cancel, or once the guest is in) */
		close: () => void;
	}

	let { icons, tiles, add, checkIn, close }: Props = $props();

	const STEPS = ['name', 'picture', 'pronoun', 'ready'] as const;
	type Step = (typeof STEPS)[number];

	let step: Step = $state('name');
	let typed = $state('');
	let iconId = $state('');
	let pronoun: GuestCheckInFields['pronoun'] = $state('');
	let pronounPicked = $state(false);
	/** what is wrong, shown on the step it is about */
	let problem = $state('');
	/** a picture on the board with the typed name: tap it instead */
	let onBoard = $state<GuestTile | undefined>(undefined);
	/** an earlier visitor had this name: the teacher said it is someone new */
	let someoneNew = $state(false);
	let saving = $state(false);

	const name = $derived(cleanGuestName(typed));
	// A long name is shown once, beside its picture: the buttons (and step 4's title) then say
	// "her" (or him, them), so it all fits on a small screen.
	const LONG_NAME = 24;
	const isLong = (text: string) => [...text].length > LONG_NAME;
	const whom = (value: string) => (value === 'he' ? 'him' : value === 'she' ? 'her' : 'them');
	const longName = $derived(isLong(name));
	const addWhom = $derived(longName ? whom(pronoun) : name);
	/** "check in Grandma Rose", or "check her in" for a long name */
	const checkInWords = (tile: GuestTile) =>
		isLong(tile.label) ? `check ${whom(tile.fields.pronoun)} in` : `check in ${tile.label}`;
	const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
	// follows the Icons page live
	const choices = $derived(guestIconOptions(icons, 'full'));
	const picked = $derived(choices.find((choice) => choice.value === iconId));
	// the picked icon was deleted, or turned off for guests, meanwhile
	const pickedGone = $derived(!!iconId && !picked);
	const stepNumber = $derived(STEPS.indexOf(step) + 1);
	// the board's picture for this name may change meanwhile (e.g. checked in on another screen)
	const boardTile = $derived(
		onBoard && (tiles.find((tile) => tile.key === onBoard!.key) ?? onBoard)
	);

	let dialog: HTMLElement | undefined = $state();

	// each step starts on its main control (the name box, the picked picture, ...)
	$effect(() => {
		void step;
		tick().then(() => dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus());
	});

	const go = (next: Step) => {
		problem = '';
		step = next;
	};

	const nameTyped = (value: string) => {
		typed = value;
		problem = '';
		onBoard = undefined;
		someoneNew = false;
	};

	const nameDone = () => {
		const check = checkNewGuestName(typed, tiles);
		if (!check.ok) {
			problem = check.problem;
			onBoard = check.tile;
			return;
		}
		if (check.visitor && !someoneNew) {
			onBoard = check.visitor;
			problem = '';
			return;
		}
		onBoard = undefined;
		go('picture');
	};

	const pick = (id: string) => {
		// a guest with the same name has this picture: the two couldn't be told apart
		const clash = samePictureProblem(name, id, tiles);
		if (clash) {
			problem = clash;
			return;
		}
		iconId = id;
		go('pronoun');
	};

	const pickPronoun = (value: GuestCheckInFields['pronoun']) => {
		pronoun = value;
		pronounPicked = true;
		go('ready');
	};

	const checkInInstead = async (tile: GuestTile) => {
		if (saving) return;
		saving = true;
		const error = await checkIn(tile);
		saving = false;
		if (error) problem = error;
		else close();
	};

	const addGuest = async () => {
		if (saving) return; // a double tap on Add saves the guest once
		// the People page or another screen may have changed the board meanwhile
		const check = checkNewGuestName(typed, tiles);
		if (!check.ok) {
			step = 'name';
			problem = check.problem;
			onBoard = check.tile;
			return;
		}
		if (pickedGone) return;
		const clash = samePictureProblem(check.name, iconId, tiles);
		if (clash) {
			step = 'picture';
			problem = clash;
			return;
		}
		saving = true;
		const error = await add({ name: check.name, pronoun, avatar: iconId, person: '' });
		saving = false;
		if (error) problem = error;
		else close();
	};

	// (on the window: the focus may be on the page, e.g. after a tap on the backdrop)
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			close();
		} else if (event.key === 'Tab' && dialog) {
			// keep Tab inside the dialog: the board behind it is inert, but the presenter's Home and
			// fullscreen buttons aren't. From anywhere else (the dialog itself, the page), Tab goes
			// to the first control and Shift+Tab to the last.
			const focusable = [
				...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href]')
			];
			if (focusable.length === 0) return;
			const at = focusable.indexOf(document.activeElement as HTMLElement);
			const to = event.shiftKey
				? at <= 0
					? focusable.length - 1
					: undefined
				: at === -1 || at === focusable.length - 1
					? 0
					: undefined;
			if (to === undefined) return;
			event.preventDefault();
			focusable[to].focus();
		}
	};

	// A tap beside the controls (the backdrop, a title) leaves the focus where it was, so the
	// on-screen keyboard stays up while the name is typed.
	const keepFocus = (event: MouseEvent) => {
		const target = event.target as Element | null;
		if (!target?.closest('button, input, a[href], label')) event.preventDefault();
	};

	// a picture that doesn't load (e.g. PocketBase is down) shows the default one instead
	const showDefault = (event: Event) => {
		const img = event.currentTarget as HTMLImageElement;
		if (!img.src.endsWith(DEFAULT_AVATAR)) img.src = DEFAULT_AVATAR;
	};
	const PRONOUNS: [GuestCheckInFields['pronoun'], string][] = [
		['he', 'He'],
		['she', 'She'],
		['', 'Skip']
	];
	const footerButton =
		'btn preset-tonal-surface text-size-2 rounded-full border px-[1.2em] py-[0.4em] font-semibold';
	// (a long name wraps inside the dialog, at its spaces, or anywhere if it has none)
	const bigButton =
		'btn text-size-3 max-w-full rounded-full border-2 px-[1.2em] py-[0.4em] text-center leading-tight font-bold [overflow-wrap:anywhere] whitespace-normal disabled:opacity-50';
</script>

<svelte:window onkeydown={onKeydown} />

<!-- covers the whole slide; the backdrop doesn't close it (a slip of the finger would lose the name) -->
<div
	class="bg-surface-50/80 absolute inset-0 z-30 flex items-center justify-center backdrop-blur-sm"
	role="presentation"
	onmousedown={keepFocus}
	in:fade={{ duration: 120 }}
>
	<div
		bind:this={dialog}
		role="dialog"
		aria-modal="true"
		aria-labelledby="new-guest-title"
		tabindex="-1"
		class="card preset-filled-primary-50-950 flex h-[92%] w-[88%] flex-col gap-[2%] rounded-3xl border-2 p-[2.5%] shadow-xl"
		data-new-guest
	>
		<header class="flex items-baseline justify-between gap-4">
			<!-- (a long name wraps: at its spaces, or anywhere if it has none) -->
			<h2 id="new-guest-title" class="text-size-4 min-w-0 font-black [overflow-wrap:anywhere]">
				{#if step === 'name'}
					Who is visiting?
				{:else if step === 'picture'}
					Pick a picture for {name}
				{:else if step === 'pronoun'}
					Do we say “he” or “she” for {name}?
				{:else}
					Ready to add {addWhom}?
				{/if}
			</h2>
			<p class="text-size-1 shrink-0 opacity-80" aria-live="polite">
				Step {stepNumber} of {STEPS.length}
			</p>
		</header>

		<!-- (on a small screen, what doesn't fit scrolls: it never covers the title) -->
		<div
			class="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-[3%] overflow-y-auto"
		>
			{#if step === 'name'}
				<label class="flex w-[80%] flex-col gap-2" for="new-guest-name">
					<span class="text-size-2 font-semibold">Their name</span>
					<!-- no maxlength: it counts an emoji as two characters; Next says when it is too long -->
					<input
						id="new-guest-name"
						class="input text-size-4 rounded-2xl border-2 px-[0.6em] py-[0.3em]"
						type="text"
						value={typed}
						placeholder="e.g. Grandma Rose"
						autocomplete="off"
						autocapitalize="words"
						spellcheck="false"
						enterkeyhint="next"
						aria-invalid={!!problem}
						aria-describedby="new-guest-problem"
						data-autofocus
						oninput={(event) => nameTyped(event.currentTarget.value)}
						onkeydown={(event) => {
							if (event.key === 'Enter') {
								event.preventDefault();
								nameDone();
							}
						}}
					/>
					<!-- (while typing: it gives way to a question or a problem, for room) -->
					{#if !boardTile && !problem}
						<span class="text-size-0 opacity-70">Up to {GUEST_NAME_MAX} letters.</span>
					{/if}
				</label>
				{#if boardTile && !problem}
					<!-- a guest with this name is on the board: the question beside their picture, then the
					     answers in a row (so it fits on a small screen) -->
					<div class="flex w-full flex-col items-center gap-[0.6em]" role="status">
						<div class="flex max-w-full items-center gap-[0.6em]">
							<img
								class="aspect-square h-[3.5em] shrink-0 rounded-full object-cover"
								src={boardTile.picture || DEFAULT_AVATAR}
								alt=""
								onerror={showDefault}
							/>
							<p class="text-size-2 min-w-0 [overflow-wrap:anywhere]">
								<b>{boardTile.label}</b>
								{boardTile.checkIn
									? 'is already here today. Is this someone else with the same name?'
									: 'has visited before. Is it the same person?'}
							</p>
						</div>
						<div class="flex flex-wrap justify-center gap-3">
							{#if boardTile.checkIn}
								<button
									type="button"
									class="{bigButton} preset-filled-primary-500"
									onclick={() => {
										someoneNew = true;
										nameDone();
									}}
								>
									Yes, someone else
								</button>
							{:else}
								<button
									type="button"
									class="{bigButton} preset-filled-success-500"
									disabled={saving}
									onclick={() => checkInInstead(boardTile)}
								>
									Yes, {checkInWords(boardTile)}
								</button>
								<button
									type="button"
									class="{bigButton} preset-tonal-surface"
									onclick={() => {
										someoneNew = true;
										nameDone();
									}}
								>
									No, someone new
								</button>
							{/if}
						</div>
					</div>
				{/if}
			{:else if step === 'picture'}
				{#if choices.length === 0}
					<p class="text-size-2 w-[80%] text-center">
						There are no pictures for guests yet. (Add some on the Icons page and turn on “For
						guests”.) {name} can have the plain picture for now.
					</p>
					<button
						type="button"
						class="{bigButton} preset-filled-primary-500 flex items-center gap-3"
						data-autofocus
						onclick={() => pick('')}
					>
						<img class="size-[1.6em] rounded-full" src={DEFAULT_AVATAR} alt="" />
						Use the plain picture
					</button>
				{:else}
					<div
						class="grid h-full w-full auto-rows-[minmax(0,48%)] grid-cols-6 gap-[2%] overflow-y-auto p-[1%]"
						role="group"
						aria-label="Pictures for guests"
					>
						{#each choices as choice, index (choice.value)}
							<button
								type="button"
								class="btn {choice.value === iconId
									? 'preset-filled-primary-500'
									: 'preset-tonal-surface'} flex h-full w-full flex-col items-center gap-[4%] rounded-2xl border-2 p-[6%] whitespace-normal"
								aria-pressed={choice.value === iconId}
								data-autofocus={choice.value === iconId || (!picked && index === 0)
									? ''
									: undefined}
								onclick={() => pick(choice.value)}
							>
								<img
									class="aspect-square h-[72%] max-w-full rounded-full object-cover"
									src={choice.picture}
									alt=""
									draggable={false}
									onerror={showDefault}
								/>
								<span class="text-size-0 line-clamp-1 w-full text-center font-semibold break-all">
									{choice.label}
								</span>
							</button>
						{/each}
					</div>
				{/if}
			{:else if step === 'pronoun'}
				<div class="flex w-full justify-center gap-[5%]">
					{#each PRONOUNS as [value, text], index (value)}
						{@const chosen = pronounPicked && pronoun === value}
						<button
							type="button"
							class="{bigButton} text-size-5 min-w-[22%] {chosen
								? 'preset-filled-primary-500'
								: 'preset-tonal-surface'}"
							aria-pressed={chosen}
							data-autofocus={chosen || (!pronounPicked && index === 0) ? '' : undefined}
							onclick={() => pickPronoun(value)}
						>
							{text}
						</button>
					{/each}
				</div>
				<p class="text-size-1 opacity-80">Skip it if you're not sure.</p>
			{:else}
				<div class="flex h-[55%] w-[85%] items-center justify-center gap-[4%]">
					<img
						class="aspect-square h-full shrink-0 rounded-full border-4 object-cover"
						src={picked?.picture ?? DEFAULT_AVATAR}
						alt=""
						onerror={showDefault}
					/>
					<div class="flex min-w-0 flex-col gap-2">
						<p
							class="{longName ? 'text-size-4' : 'text-size-5'} font-black [overflow-wrap:anywhere]"
						>
							{name}
						</p>
						<!-- (what was picked on step 3, to check; nothing when it was skipped) -->
						{#if pronoun}
							<p class="text-size-2" data-new-guest-pronoun>{pronounLabel(pronoun)}</p>
						{/if}
					</div>
				</div>
				{#if pickedGone}
					<p class="text-size-2 text-error-700 font-semibold" role="alert">
						That picture was just removed on the Icons page. Tap Back to pick another one.
					</p>
				{/if}
				<button
					type="button"
					class="{bigButton} preset-filled-success-500 text-size-4"
					disabled={saving || pickedGone}
					data-autofocus
					onclick={addGuest}
				>
					{saving ? `Adding ${addWhom}…` : `Add ${addWhom}`}
				</button>
			{/if}

			<!-- what went wrong (always there, so screen readers hear it when it appears) -->
			<div
				id="new-guest-problem"
				class="flex max-w-full flex-col items-center gap-2"
				aria-live="assertive"
			>
				{#if problem}
					<p
						class="text-size-2 text-error-700 max-w-full text-center font-semibold [overflow-wrap:anywhere]"
						role="alert"
					>
						{problem}
					</p>
					{#if step === 'name' && boardTile?.kind === 'regular' && !boardTile.checkIn}
						<button
							type="button"
							class="{bigButton} preset-filled-success-500"
							disabled={saving}
							onclick={() => checkInInstead(boardTile)}
						>
							{capitalized(checkInWords(boardTile))}
						</button>
					{/if}
				{/if}
			</div>
		</div>

		<footer class="flex items-center justify-between gap-4">
			<div class="flex gap-3">
				<button type="button" class={footerButton} onclick={close}>Cancel</button>
				{#if step !== 'name'}
					<button
						type="button"
						class={footerButton}
						onclick={() => go(STEPS[stepNumber - 2])}
						disabled={saving}
					>
						← Back
					</button>
				{/if}
			</div>
			{#if step === 'name'}
				<button
					type="button"
					class="{bigButton} preset-filled-primary-500 text-size-2"
					onclick={nameDone}
				>
					Next →
				</button>
			{/if}
		</footer>
	</div>
</div>
