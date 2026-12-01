<!--
	@component
	The Question of the Day's follow-up (the slide's page 1): "Do more people say Yes or No?". The
	counting screens' look (How Many People?, with the same shared parts): the pictures of the
	people who said Yes on the left and No on the right (only those who answered; with most of a
	big class on one side, more go across, smaller, so they stay above the boxes), and under them
	three "?" boxes: [Yes's count] [the sign] [No's count]. The number boxes offer four numbers
	around the answer; the middle one >, < and = with their words ("more than", "fewer than", "the
	same as"). Each is checked as on the counting screens, with the same right and wrong sounds, and
	saved with the day (class_dailies.question.followUp), so every screen shows the same guesses.
	Once all three are right, a big line says who won: "More people said Yes!", "More people said
	No!" or "The same number said Yes and No!" (0 and 0 is "the same").

	The teacher's keys are the counting screens': → fills in the right answers (Yes, No, then the
	sign), then goes on; ← takes them away, then goes back. The slide's arrows never wait.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
	import ChoiceMark from '#lib/pads/ui/ChoiceMark.svelte';
	import { NO, YES } from '#lib/pads/qotd.ts';
	import {
		COMPARE_SIGNS,
		compareSign,
		followUpLine,
		type CompareSign,
		type FollowUpProps
	} from '#lib/questions.ts';
	import { updateSound } from '#lib/sounds.ts';
	import ResetSlide from '#lib/slides/ResetSlide.svelte';
	import MathBox from '#lib/slides/math/MathBox.svelte';
	import MathGroup from '#lib/slides/math/MathGroup.svelte';
	import MathLabel from '#lib/slides/math/MathLabel.svelte';
	import { keyStep, newOptDist, numberOptions } from '#lib/slides/math/math.ts';
	import { followUpSolved } from './questionSlide.ts';

	interface Props {
		/** the question's text, under the title ('' when it is gone) */
		questionText: string;
		/** who said Yes, in the board's order: people, and guests as their check-ins */
		yes: readonly (Person | GuestDaily)[];
		/** who said No */
		no: readonly (Person | GuestDaily)[];
		/** the saved boxes (null: none yet, a new question) */
		followUp: FollowUpProps | null | undefined;
		/** saves the boxes (the whole followUp) */
		save: (followUp: FollowUpProps) => unknown;
		guestAvatarMap: Map<string, IconRecord>;
		peopleById: Map<string, Person>;
		pageLeft: () => void;
		pageRight: () => void;
	}

	let {
		questionText,
		yes,
		no,
		followUp,
		save,
		guestAvatarMap,
		peopleById,
		pageLeft,
		pageRight
	}: Props = $props();

	const saved = $derived(followUp ?? {});
	const yesAnswer = $derived(yes.length);
	const noAnswer = $derived(no.length);
	const signAnswer = $derived(compareSign(yesAnswer, noAnswer));

	let yesOptDist = $derived(saved.oneOptDist ?? 0);
	let noOptDist = $derived(saved.twoOptDist ?? 0);
	const yesOptions = $derived(numberOptions(yesAnswer, yesOptDist));
	const noOptions = $derived(numberOptions(noAnswer, noOptDist));
	const SIGNS = COMPARE_SIGNS.map((choice) => choice.sign);
	const wordsOf = (sign: CompareSign) =>
		COMPARE_SIGNS.find((choice) => choice.sign === sign)?.words ?? '';

	// the hints follow the saved state (another screen's switch shows up)
	let showHintYes = $derived(saved.showHintOne ?? true);
	let showHintNo = $derived(saved.showHintTwo ?? true);

	// a new question (or a day without the boxes yet): where the answers sit among the choices
	onMount(() => {
		if (yesOptDist && noOptDist) return;
		yesOptDist ||= newOptDist();
		noOptDist ||= newOptDist();
		save({ ...saved, oneOptDist: yesOptDist, twoOptDist: noOptDist });
	});

	// the guesses, newest first (the saved state's, never changed in place); what each box shows
	let yesGuesses: number[] = $derived(saved.oneGuesses ?? []);
	let noGuesses: number[] = $derived(saved.twoGuesses ?? []);
	let signGuesses: CompareSign[] = $derived(saved.signGuesses ?? []);
	let yesSelected: number | undefined = $derived(yesGuesses[0]);
	let noSelected: number | undefined = $derived(noGuesses[0]);
	let signSelected: CompareSign | undefined = $derived(signGuesses[0]);

	const guessYes = (value: number) => {
		yesGuesses = [value, ...yesGuesses];
		updateSound('yes-guess', yesSelected === yesAnswer ? 'correct' : 'incorrect');
		save({ ...saved, oneGuesses: yesGuesses });
	};
	const guessNo = (value: number) => {
		noGuesses = [value, ...noGuesses];
		updateSound('no-guess', noSelected === noAnswer ? 'correct' : 'incorrect');
		save({ ...saved, twoGuesses: noGuesses });
	};
	const guessSign = (value: CompareSign) => {
		signGuesses = [value, ...signGuesses];
		updateSound('sign-guess', signSelected === signAnswer ? 'correct' : 'incorrect');
		save({ ...saved, signGuesses });
	};

	const toggleHint = (box: 'yes' | 'no') => {
		if (box === 'yes') showHintYes = !showHintYes;
		else showHintNo = !showHintNo;
		save({ ...saved, showHintOne: showHintYes, showHintTwo: showHintNo });
	};

	const resetAllGuesses = () => {
		yesGuesses = [];
		noGuesses = [];
		signGuesses = [];
		save({ ...saved, oneGuesses: [], twoGuesses: [], signGuesses: [] });
	};

	const solved = $derived(
		followUpSolved(
			{ yes: yesSelected, no: noSelected, sign: signSelected },
			{ yes: yesAnswer, no: noAnswer, sign: signAnswer }
		)
	);

	const onKeydown = (event: KeyboardEvent) => {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		// (as on the counting screens: only on this screen, nothing is saved)
		const step = keyStep<number | CompareSign>(
			event.key,
			[yesSelected, noSelected, signSelected],
			[yesAnswer, noAnswer, signAnswer]
		);
		if (step.kind === 'page') return event.key === 'ArrowLeft' ? pageLeft() : pageRight();
		const fill = step.kind === 'fill';
		if (step.box === 0) yesSelected = fill ? yesAnswer : undefined;
		else if (step.box === 1) noSelected = fill ? noAnswer : undefined;
		else signSelected = fill ? signAnswer : undefined;
	};
</script>

<ResetSlide onclick={resetAllGuesses} />

<svelte:window onkeydown={onKeydown} />

<div class="h-full w-full" data-follow-up>
	<div class="flex h-[20%] w-full flex-col items-center justify-center">
		<h1 class="text-size-6 text-center leading-none font-black whitespace-nowrap">
			Do more people say Yes or No?
		</h1>
		{#if questionText}
			<p
				class="text-size-3 mt-[0.3em] line-clamp-1 w-[90%] text-center font-bold opacity-75"
				data-follow-up-question
			>
				{questionText}
			</p>
		{/if}
	</div>
	<!-- (one row, as high as its 40%: with most of a big class on one side, its pictures get
	     smaller across rather than run into the boxes) -->
	<div class="grid h-[40%] grid-cols-3 grid-rows-1 items-center justify-center">
		<MathGroup
			people={yes}
			showHint={showHintYes}
			shown={yesSelected === yesAnswer ? yesSelected : '?'}
			group="yes"
			fit
			{guestAvatarMap}
			{peopleById}
		/>
		<div
			class="flex h-full w-full flex-col items-center justify-center p-[5%]"
			data-follow-up-sign={signSelected === signAnswer ? signAnswer : '?'}
		>
			<h1 class="text-size-10 leading-none font-black">
				{signSelected === signAnswer ? signAnswer : '?'}
			</h1>
			{#if solved}
				<p
					class="text-size-3 text-success-800 mt-[0.2em] text-center leading-tight font-black text-balance"
					role="status"
					data-follow-up-line
				>
					{followUpLine(signAnswer)}
				</p>
			{/if}
		</div>
		<MathGroup
			people={no}
			showHint={showHintNo}
			shown={noSelected === noAnswer ? noSelected : '?'}
			group="no"
			fit
			{guestAvatarMap}
			{peopleById}
		/>
	</div>
	<div class="relative grid h-[38%] grid-cols-3 items-center justify-center">
		<div
			class="relative flex h-full flex-col items-center justify-between px-[2%] py-[5%]"
			data-follow-up-box="yes"
		>
			<MathLabel hint={{ checked: showHintYes, ontoggle: () => toggleHint('yes') }}>
				{@render answerName(YES, 'Yes', 'text-success-700')}
			</MathLabel>
			<MathBox
				selected={yesSelected}
				answer={yesAnswer}
				options={yesOptions}
				guesses={yesGuesses}
				onguess={guessYes}
			/>
		</div>
		<div
			class="relative flex h-full flex-col items-center justify-between px-[2%] py-[5%]"
			data-follow-up-box="sign"
		>
			<MathLabel />
			<MathBox
				selected={signSelected}
				answer={signAnswer}
				options={SIGNS}
				guesses={signGuesses}
				onguess={guessSign}
				columns={3}
			>
				{#snippet option(sign)}
					<span class="flex flex-col items-center leading-none" data-sign-option={sign}>
						<span>{sign}</span>
						<span class="text-size-0 mt-[0.15em] font-bold whitespace-nowrap">{wordsOf(sign)}</span>
					</span>
				{/snippet}
			</MathBox>
		</div>
		<div
			class="relative flex h-full flex-col items-center justify-between px-[2%] py-[5%]"
			data-follow-up-box="no"
		>
			<MathLabel hint={{ checked: showHintNo, ontoggle: () => toggleHint('no') }}>
				{@render answerName(NO, 'No', 'text-error-700')}
			</MathLabel>
			<MathBox
				selected={noSelected}
				answer={noAnswer}
				options={noOptions}
				guesses={noGuesses}
				onguess={guessNo}
			/>
		</div>
	</div>
</div>

{#snippet answerName(id: string, label: string, color: string)}
	<span class="ml-[0.4em] inline-flex items-center gap-[0.15em] {color}">
		<ChoiceMark {id} class="size-[1em]" strokeWidth={4} />
		{label}
	</span>
{/snippet}
