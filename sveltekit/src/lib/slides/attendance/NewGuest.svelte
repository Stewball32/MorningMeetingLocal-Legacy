<!--
	@component
	"Add New Guest": adds someone the guest screen doesn't have yet, all on one page, and checks
	them in: their name, he or she (optional), and a picture from a random set of the guest icons
	("Other pictures" deals another). Add or Cancel. Problems are said here, in plain words.

	It covers the slide (so it is scaled with it) and keeps the keyboard: the arrow keys move the
	caret instead of flipping the slide (the guest screen doesn't listen while this is open),
	Escape cancels, and Tab stays inside, wherever the focus is (a tap beside the controls leaves
	it where it was).
-->
<script lang="ts">
	import type { IconRecord } from '#lib/pb/types.ts';
	import {
		checkNewGuestName,
		cleanGuestName,
		dealPictures,
		DEFAULT_AVATAR,
		GUEST_NAME_MAX,
		newGuestPictures,
		PICTURES_AT_ONCE,
		samePictureProblem,
		topUpPictures,
		type GuestCheckInFields,
		type GuestTile
	} from '#lib/slides/people.ts';
	import { onMount, tick, untrack } from 'svelte';
	import { fade } from 'svelte/transition';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';

	interface Props {
		/** every icon by id (the presenter's live map): the ones for guests with a picture are offered */
		icons: Map<string, IconRecord>;
		/** every guest the guest screen has, to find a name that is there already */
		tiles: GuestTile[];
		/** icons in use today (check-ins, and the board): the pictures offered are others first */
		inUse?: ReadonlySet<string>;
		/** the name to start with (what the search has) */
		name?: string;
		/** like Math.random: which pictures are shown (for tests) */
		random?: () => number;
		/** checks the new guest in; resolves to what went wrong, or undefined once they are in */
		add: (fields: GuestCheckInFields) => Promise<string | undefined>;
		/** checks in a guest the screen has instead (a regular guest, or an earlier visitor) */
		checkIn: (tile: GuestTile) => Promise<string | undefined>;
		/** closes the popup: after Cancel (or Escape), or once the guest is in (`checkedIn`) */
		close: (checkedIn?: boolean) => void;
	}

	let {
		icons,
		tiles,
		inUse = new Set(),
		name: startName = '',
		random = Math.random,
		add,
		checkIn,
		close
	}: Props = $props();

	// svelte-ignore state_referenced_locally
	let typed = $state(startName);
	let pronoun: GuestCheckInFields['pronoun'] = $state('');
	let iconId = $state('');
	/** what is wrong (shown above Add) */
	let problem = $state('');
	/** an earlier visitor had this name: the teacher said it is someone new */
	let someoneNew = $state(false);
	let saving = $state(false);

	const name = $derived(cleanGuestName(typed));
	const tooLong = $derived([...name].length > GUEST_NAME_MAX);
	// the regular guest with this name, or an earlier visitor with it (live: e.g. checked in on
	// another screen meanwhile)
	const check = $derived(checkNewGuestName(typed, tiles));
	const regular = $derived(!check.ok ? check.tile : undefined);
	const visitor = $derived(check.ok && !someoneNew ? check.visitor : undefined);

	// A long name is shown once, beside its picture: the buttons then say "her" (or him, them).
	const LONG_NAME = 24;
	const isLong = (text: string) => [...text].length > LONG_NAME;
	const whom = (value: string) => (value === 'he' ? 'him' : value === 'she' ? 'her' : 'them');
	const addWhom = $derived(!name ? '' : isLong(name) ? whom(pronoun) : name);
	/** "check in Grandma Rose", or "check her in" for a long name */
	const checkInWords = (tile: GuestTile) =>
		isLong(tile.label) ? `check ${whom(tile.fields.pronoun)} in` : `check in ${tile.label}`;
	const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

	// --- The pictures --------------------------------------------------------------------------

	// follows the Icons page live
	const choices = $derived(newGuestPictures(icons));
	const byId = $derived(new Map(choices.map((choice) => [choice.value, choice])));
	const deal = (previous: readonly string[] = [], keep?: string) =>
		dealPictures({
			choices: choices.map((choice) => choice.value),
			inUse,
			previous,
			keep,
			random
		});
	/** the pictures dealt (a new random set each time the popup opens) */
	let dealt: readonly string[] = $state.raw(deal());
	/** those that are still there (one deleted on the Icons page meanwhile is gone) */
	const shownPictures = $derived(dealt.flatMap((id) => byId.get(id) ?? []));
	// Pictures turned on for guests while it is open (e.g. on the Icons page, one at a time) are
	// added until the grid is full; one deleted meanwhile makes room for another. The pictures
	// there stay where they are.
	$effect(() => {
		const ids = choices.map((choice) => choice.value);
		untrack(() => {
			const next = topUpPictures({ dealt, choices: ids, inUse, random });
			if (next !== dealt) dealt = next;
		});
	});
	const picked = $derived(byId.get(iconId));
	// the picked icon was deleted, or turned off for guests, meanwhile
	const pickedGone = $derived(!!iconId && !picked);
	const morePictures = $derived(choices.length > PICTURES_AT_ONCE);
	// five rows of five (on a small screen they keep a size you can see and tap, and the grid
	// scrolls: see the grid's class)
	const gridRows = $derived(Math.ceil(shownPictures.length / 5));

	/** 🔄 Other pictures: a new set, the picked one kept in its place */
	const otherPictures = () => {
		dealt = deal(
			shownPictures.map((choice) => choice.value),
			picked ? iconId : undefined
		);
	};

	const pick = (id: string) => {
		// a guest with the same name has this picture: the two couldn't be told apart
		const clash = samePictureProblem(name, id, tiles);
		if (clash) {
			problem = clash;
			return;
		}
		iconId = id;
		problem = '';
	};

	// --- Name and pronoun ----------------------------------------------------------------------

	let dialog: HTMLElement | undefined = $state();
	let nameBox: HTMLInputElement | undefined = $state();

	onMount(() => {
		// an empty name: the box (and the on-screen keyboard); a name from the search: the popup
		tick().then(() => (typed ? dialog : nameBox)?.focus());
	});

	const nameTyped = (value: string) => {
		typed = value;
		problem = '';
		someoneNew = false;
	};

	const togglePronoun = (value: 'he' | 'she') => {
		pronoun = pronoun === value ? '' : value;
	};

	// --- Add, or check in instead ----------------------------------------------------------------

	const checkInInstead = async (tile: GuestTile) => {
		if (saving) return;
		saving = true;
		const error = await checkIn(tile);
		saving = false;
		if (error) problem = error;
		else close(true);
	};

	/** moves the keyboard to the question about the name (it says what is needed) */
	const toNameQuestion = () =>
		tick().then(() => dialog?.querySelector<HTMLElement>('[data-name-question] button')?.focus());

	const addGuest = async () => {
		if (saving) return; // a double tap on Add saves the guest once
		// (the People page or another screen may have changed the guests meanwhile)
		if (!check.ok) {
			if (check.tile) {
				problem = '';
				return toNameQuestion();
			}
			problem = check.problem;
			nameBox?.focus();
			return;
		}
		if (check.visitor && !someoneNew) {
			problem = check.visitor.checkIn
				? `${check.visitor.label} is already here today. If this is someone else, tap “Yes, someone else” above.`
				: `${check.visitor.label} has been here before: is it the same person? Tap an answer above.`;
			return toNameQuestion();
		}
		if (pickedGone) {
			problem = 'That picture was just removed on the Icons page. Please pick another one.';
			return;
		}
		if (choices.length > 0 && !iconId) {
			problem = `Pick a picture for ${addWhom || 'them'} first.`;
			return;
		}
		const clash = samePictureProblem(check.name, iconId, tiles);
		if (clash) {
			problem = clash;
			return;
		}
		problem = '';
		saving = true;
		const error = await add({ name: check.name, pronoun, avatar: iconId, person: '' });
		saving = false;
		if (error) problem = error;
		else close(true);
	};

	// --- Keys --------------------------------------------------------------------------------------

	// (on the window: the focus may be on the page, e.g. after a tap on the backdrop)
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			// (not while Add saves, like Cancel: what goes wrong is said here)
			if (!saving) close();
		} else if (event.key === 'Tab' && dialog) {
			// keep Tab inside the popup: the screen behind it is inert, but the presenter's Home and
			// fullscreen buttons aren't. From anywhere else (the popup itself, the page), Tab goes to
			// the first control and Shift+Tab to the last.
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

	// (a long name wraps inside the popup, at its spaces, or anywhere if it has none)
	const bigButton =
		'btn text-size-2 max-w-full rounded-full border-2 px-[1em] py-[0.35em] text-center leading-tight font-bold [overflow-wrap:anywhere] whitespace-normal disabled:opacity-50';
	const label = 'text-size-2 font-semibold';
</script>

<svelte:window onkeydown={onKeydown} />

<!-- the picture picked (the plain one when there are no pictures for guests), or a "?" -->
{#snippet previewPicture()}
	{#if picked || choices.length === 0}
		<img
			class="aspect-square h-[2.4em] shrink-0 object-contain"
			src={picked?.picture ?? DEFAULT_AVATAR}
			alt={picked ? picked.label : 'the plain picture'}
			onerror={showDefault}
		/>
	{:else}
		<span
			class="flex aspect-square h-[2.4em] shrink-0 items-center justify-center rounded-full border-2 border-dashed font-bold opacity-60"
			aria-hidden="true"
		>
			?
		</span>
	{/if}
{/snippet}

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
		class="card preset-filled-primary-50-950 flex h-[95%] w-[95%] gap-[2.5%] rounded-3xl border-2 p-[1.8%] shadow-xl"
		data-new-guest
	>
		<!-- who: the name, he or she, what is wrong, and Add (the pictures get the whole height) -->
		<div class="flex w-[40%] min-w-0 flex-col gap-[0.6em]">
			<!-- (on a small screen, what doesn't fit scrolls here: Add stays in sight below) -->
			<div class="flex min-h-0 flex-1 flex-col gap-[0.6em] overflow-y-auto pr-[0.5%]">
				<div class="flex items-start justify-between gap-[0.5em]">
					<h2 id="new-guest-title" class="text-size-3 leading-tight font-black">Add New Guest</h2>
					<button
						type="button"
						class="btn preset-tonal-surface text-size-1 shrink-0 rounded-full border-2 px-[0.8em] py-[0.15em] font-semibold disabled:opacity-50"
						disabled={saving}
						onclick={() => close()}
					>
						Cancel
					</button>
				</div>

				<label class="flex flex-col gap-[0.2em]" for="new-guest-name">
					<span class={label}>Name</span>
					<!-- no maxlength: it counts an emoji as two characters; Add says when it is too long -->
					<input
						bind:this={nameBox}
						id="new-guest-name"
						class="input text-size-3 rounded-2xl border-2 px-[0.6em] py-[0.25em]"
						type="text"
						value={typed}
						placeholder="e.g. Grandma Rose"
						autocomplete="off"
						autocapitalize="words"
						spellcheck="false"
						enterkeyhint="done"
						aria-invalid={tooLong || (!!problem && !name)}
						aria-describedby="new-guest-name-hint new-guest-problem"
						oninput={(event) => nameTyped(event.currentTarget.value)}
						onkeydown={(event) => {
							if (event.key === 'Enter') {
								event.preventDefault();
								addGuest();
							}
						}}
					/>
					<!-- (it gives way to a question about the name, for room) -->
					{#if tooLong || !(regular || visitor)}
						<span
							id="new-guest-name-hint"
							class="text-size-0 {tooLong ? 'text-error-700 font-semibold' : 'opacity-70'}"
						>
							{tooLong
								? `Too long: up to ${GUEST_NAME_MAX} letters, please.`
								: `Up to ${GUEST_NAME_MAX} letters.`}
						</span>
					{/if}
				</label>

				<!-- a guest with this name is there already: check them in instead? -->
				{#if regular}
					<div class="flex flex-col items-start gap-[0.4em]" role="status" data-name-question>
						<p class="text-size-1 leading-tight [overflow-wrap:anywhere]">
							{check.ok ? '' : check.problem}
						</p>
						{#if !regular.checkIn}
							<button
								type="button"
								class="{bigButton} preset-filled-success-500 text-size-1"
								disabled={saving}
								onclick={() => checkInInstead(regular)}
							>
								{capitalized(checkInWords(regular))}
							</button>
						{/if}
					</div>
				{:else if visitor}
					<div class="flex flex-col items-start gap-[0.4em]" role="status" data-name-question>
						<div class="text-size-1 flex max-w-full items-center gap-[0.5em]">
							<img
								class="aspect-square h-[2.2em] shrink-0 rounded-full object-contain"
								src={visitor.picture || DEFAULT_AVATAR}
								alt=""
								onerror={showDefault}
							/>
							<p class="min-w-0 leading-tight [overflow-wrap:anywhere]">
								<b>{visitor.label}</b>
								{visitor.checkIn
									? 'is already here today. Is this someone else with the same name?'
									: 'has been here before. Is it the same person?'}
							</p>
						</div>
						<div class="flex flex-wrap gap-[0.5em]">
							{#if visitor.checkIn}
								<button
									type="button"
									class="{bigButton} preset-filled-primary-500 text-size-1"
									onclick={() => {
										someoneNew = true;
										// (Add's "tap “Yes, someone else” above" is done)
										problem = '';
									}}
								>
									Yes, someone else
								</button>
							{:else}
								<button
									type="button"
									class="{bigButton} preset-filled-success-500 text-size-1"
									disabled={saving}
									onclick={() => checkInInstead(visitor)}
								>
									Yes, {checkInWords(visitor)}
								</button>
								<button
									type="button"
									class="{bigButton} preset-tonal-surface text-size-1"
									onclick={() => {
										someoneNew = true;
										problem = '';
									}}
								>
									No, someone new
								</button>
							{/if}
						</div>
					</div>
				{/if}

				<div class="flex flex-col gap-[0.3em]" role="group" aria-labelledby="new-guest-pronoun">
					<p id="new-guest-pronoun" class={label}>
						He or she? <span class="font-normal opacity-80">(optional)</span>
					</p>
					<div class="flex gap-[0.6em]">
						{#each [['he', 'He'] as const, ['she', 'She'] as const] as [value, text] (value)}
							<button
								type="button"
								class="{bigButton} text-size-3 min-w-[30%] {pronoun === value
									? 'preset-filled-primary-500'
									: 'preset-tonal-surface'}"
								aria-pressed={pronoun === value}
								data-pronoun={value}
								onclick={() => togglePronoun(value)}
							>
								{text}
							</button>
						{/each}
					</div>
				</div>

				<div class="mt-auto flex flex-col gap-[0.4em]">
					<!-- The guest as they will be, right above Add: the picture picked (never lost when other
					pictures are dealt) and the whole name. (Not while there is a question about the name:
					it needs the room, and shows who has that name. On a small screen: beside Add.) -->
					{#if !(regular || visitor)}
						<div
							class="text-size-2 hidden min-w-0 items-center gap-[0.5em] rounded-2xl border-2 border-dashed px-[0.6em] py-[0.3em] lg:flex"
							data-new-guest-preview
						>
							{@render previewPicture()}
							<span
								class="line-clamp-2 min-w-0 leading-tight font-semibold [overflow-wrap:anywhere] {name
									? ''
									: 'opacity-60'}"
								data-new-guest-preview-name
							>
								{name || 'New guest'}
							</span>
						</div>
					{/if}

					<!-- what went wrong (always there, so screen readers hear it when it appears) -->
					<div id="new-guest-problem" class="flex flex-col gap-[0.4em]" aria-live="assertive">
						{#if pickedGone}
							<p class="text-size-1 text-error-700 leading-tight font-semibold" role="alert">
								That picture was just removed on the Icons page. Please pick another one.
							</p>
						{/if}
						{#if problem}
							<p
								class="text-size-1 text-error-700 leading-tight font-semibold [overflow-wrap:anywhere]"
								role="alert"
								data-new-guest-problem
							>
								{problem}
							</p>
						{/if}
					</div>
				</div>
			</div>

			<div class="flex shrink-0 items-center gap-[0.5em]">
				<!-- (a small screen has no room for the preview above: the picture is here, and Add says
				the name) -->
				<div
					class="text-size-2 flex shrink-0 items-center rounded-2xl border-2 border-dashed px-[0.4em] py-[0.3em] lg:hidden"
					data-new-guest-preview-small
				>
					{@render previewPicture()}
				</div>
				<button
					type="button"
					class="{bigButton} preset-filled-success-500 min-w-0 flex-1"
					disabled={saving || pickedGone}
					data-new-guest-add
					onclick={addGuest}
				>
					{saving ? `Adding${addWhom ? ` ${addWhom}` : ''}…` : `Add${addWhom ? ` ${addWhom}` : ''}`}
				</button>
			</div>
		</div>

		<!-- the pictures -->
		<div class="flex min-h-0 min-w-0 flex-1 flex-col gap-[1.5%]">
			<div class="flex items-center justify-between gap-[1em]">
				<p class={label}>Pick a picture</p>
				{#if choices.length > 0}
					<button
						type="button"
						class="btn preset-tonal-primary text-size-1 flex items-center gap-[0.4em] rounded-full border-2 px-[0.9em] py-[0.2em] font-semibold disabled:opacity-50"
						disabled={!morePictures}
						title={morePictures ? undefined : 'These are all the pictures for guests.'}
						data-other-pictures
						onclick={otherPictures}
					>
						<RefreshCw class="size-[1em]" aria-hidden="true" strokeWidth={2.5} />
						Other pictures
					</button>
				{/if}
			</div>
			{#if choices.length === 0}
				<div
					class="flex min-h-0 flex-1 flex-col items-center justify-center gap-[0.6em] text-center"
				>
					<img class="aspect-square h-[25%] rounded-full" src={DEFAULT_AVATAR} alt="" />
					<p class="text-size-2 w-[85%]">
						There are no pictures for guests yet, so {addWhom || 'they'} will have the plain picture.
					</p>
					<p class="text-size-1 w-[85%] opacity-80">
						To add some, open the Icons page and turn on “For guests” for icons with a picture.
					</p>
				</div>
			{:else}
				<div
					class="text-size-00 grid min-h-0 flex-1 grid-cols-5 [grid-template-rows:repeat(var(--rows),minmax(6.5em,1fr))] gap-[1.2%] overflow-y-auto p-[0.6%] lg:[grid-template-rows:repeat(var(--rows),minmax(0,1fr))]"
					style:--rows={gridRows}
					role="group"
					aria-label="Pictures for guests"
					data-picture-grid
				>
					{#each shownPictures as choice (choice.value)}
						<button
							type="button"
							class="btn {choice.value === iconId
								? 'preset-filled-primary-500'
								: 'preset-tonal-surface'} flex h-full min-h-0 w-full min-w-0 flex-col items-center justify-center gap-[3%] rounded-2xl border-2 p-[5%] whitespace-normal"
							aria-pressed={choice.value === iconId}
							title={choice.label}
							data-picture={choice.value}
							onclick={() => pick(choice.value)}
						>
							<span class="flex min-h-0 w-full flex-1 justify-center">
								<img
									class="aspect-square h-full max-w-full object-contain"
									src={choice.picture}
									alt=""
									draggable={false}
									onerror={showDefault}
								/>
							</span>
							<span class="w-full shrink-0 truncate text-center leading-tight font-semibold">
								{choice.label}
							</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	</div>
</div>
