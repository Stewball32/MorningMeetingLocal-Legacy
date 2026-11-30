<script lang="ts">
	import { onMount } from 'svelte';
	import type { IconRecord, GuestDaily, Person } from '#lib/pb/types.ts';
	import type { ClassProps, MathClassProps } from './_types';
	import { updateSound } from '#lib/sounds.ts';
	import ResetSlide from '#lib/slides/ResetSlide.svelte';
	import MathBox from '#lib/slides/math/MathBox.svelte';
	import MathGroup from '#lib/slides/math/MathGroup.svelte';
	import MathLabel from '#lib/slides/math/MathLabel.svelte';
	import { keyStep, newOptDist, numberOptions } from '#lib/slides/math/math.ts';

	interface PeopleMathProps {
		from?: 'left' | 'right';
		peopleOne: (Person | GuestDaily)[];
		peopleOneName?: string;
		peopleTwo: (Person | GuestDaily)[];
		peopleTwoName?: string;
		resultName?: string;
		mathProps?: MathClassProps;
		mathPropsName: 'studentMath' | 'peopleMath';
		title?: string;
		subtitle?: string;
		guestAvatarMap?: Map<string, IconRecord>;
		peopleById?: Map<string, Person>; // for the pictures of regular guests
		pageLeft?: () => void;
		pageRight?: () => void;
		updateClassDailySlide: (
			column: string,
			partialClassDaily: Partial<ClassProps>
		) => Promise<void>;
	}

	let {
		peopleOne,
		peopleOneName: oneName,
		peopleTwo,
		peopleTwoName: twoName,
		resultName,
		mathProps,
		mathPropsName,
		guestAvatarMap,
		peopleById = new Map<string, Person>(),
		title,
		subtitle,
		pageLeft = () => {},
		pageRight = () => {},
		updateClassDailySlide = async (column: string, partialClassDaily: Partial<ClassProps>) => {}
	}: PeopleMathProps = $props();

	// follows the lists (attendance and People page edits arrive live), like the answers below
	const peopleResult: (Person | GuestDaily)[] = $derived(
		peopleOne.filter((p1) => !peopleTwo.some((p2) => p2.id === p1.id)).concat(peopleTwo)
	);

	let oneAnswer = $derived(peopleOne.length);
	let oneOptDist = $derived(mathProps?.oneOptDist ?? 0);
	let oneOptions: number[] = $derived(numberOptions(oneAnswer, oneOptDist));

	let twoAnswer = $derived(peopleTwo.length);
	let twoOptDist = $derived(mathProps?.twoOptDist ?? 0);
	let twoOptions: number[] = $derived(numberOptions(twoAnswer, twoOptDist));

	let resultAnswer = $derived(peopleResult.length);
	let resultOptDist = $derived(mathProps?.resultOptDist ?? 0);
	let resultOptions: number[] = $derived(numberOptions(resultAnswer, resultOptDist));

	// the hints, guesses and option offsets follow the saved state (another screen's answers show up)
	let showHintOne = $derived(mathProps?.showHintOne ?? true);
	let showHintTwo = $derived(mathProps?.showHintTwo ?? true);
	let showHintResult = $derived(mathProps?.showHintResult ?? false);

	onMount(async () => {
		let partial: Partial<ClassProps> = {};
		partial[mathPropsName] = { ...mathProps };
		let updatePartial = false;
		if (!oneOptDist) {
			oneOptDist = newOptDist();
			partial[mathPropsName].oneOptDist = oneOptDist;
			updatePartial = true;
			console.log('partialOne', partial);
		}
		if (!twoOptDist) {
			twoOptDist = newOptDist();
			partial[mathPropsName].twoOptDist = twoOptDist;
			updatePartial = true;
			console.log('partialTwo', partial);
		}
		if (!resultOptDist) {
			resultOptDist = newOptDist();
			partial[mathPropsName].resultOptDist = resultOptDist;
			updatePartial = true;
			console.log('partialResult', partial);
		}
		if (updatePartial) {
			await updateClassDailySlide('attendance', partial);
		}
	});

	// a guess: a new array (the guesses are the saved state's, never changed in place), its
	// sound, and the save (MathBox closes its popover)
	let oneGuesses: number[] = $derived(mathProps?.oneGuesses ?? []);
	let oneSelected: number | undefined = $derived(oneGuesses[0] ?? undefined);
	const updateOne = async (value: number) => {
		const updatedOneGuesses = [value, ...oneGuesses];
		oneGuesses = updatedOneGuesses;
		let partial: Partial<ClassProps> = {};
		partial[mathPropsName] = {
			...mathProps,
			oneGuesses: updatedOneGuesses
		};
		let sound = oneSelected == oneAnswer ? 'correct' : 'incorrect';
		updateSound('one-guess', sound);
		await updateClassDailySlide('attendance', partial);
	};

	let twoGuesses: number[] = $derived(mathProps?.twoGuesses ?? []);
	let twoSelected: number | undefined = $derived(twoGuesses[0] ?? undefined);
	const updateTwo = async (value: number) => {
		const updatedTwoGuesses = [value, ...twoGuesses];
		twoGuesses = updatedTwoGuesses;
		let partial: Partial<ClassProps> = {};
		partial[mathPropsName] = {
			...mathProps,
			twoGuesses: updatedTwoGuesses
		};
		let sound = twoSelected == twoAnswer ? 'correct' : 'incorrect';
		updateSound('two-guess', sound);
		await updateClassDailySlide('attendance', partial);
	};

	let resultGuesses: number[] = $derived(mathProps?.resultGuesses ?? []);
	let resultSelected: number | undefined = $derived(resultGuesses[0] ?? undefined);
	const updateResult = async (value: number) => {
		const updatedResultGuesses = [value, ...resultGuesses];
		resultGuesses = updatedResultGuesses;
		let partial: Partial<ClassProps> = {};
		partial[mathPropsName] = {
			...mathProps,
			resultGuesses: updatedResultGuesses
		};
		let sound = resultSelected == resultAnswer ? 'correct' : 'incorrect';
		updateSound('result-guess', sound);
		await updateClassDailySlide('attendance', partial);
	};

	const correctAnswers = $derived({
		one: oneAnswer,
		two: twoAnswer,
		result: resultAnswer
	});

	const toggleHint = (result: 'one' | 'two' | 'result') => {
		console.log('toggleHint', result);
		if (result === 'one') {
			showHintOne = !showHintOne;
			console.log('showHintOne', showHintOne);
		} else if (result === 'two') {
			showHintTwo = !showHintTwo;
		} else if (result === 'result') {
			showHintResult = !showHintResult;
		}
		const attendanceProps: Partial<ClassProps> = {};
		attendanceProps[mathPropsName] = {
			...mathProps,
			showHintOne,
			showHintTwo,
			showHintResult
		};
		updateClassDailySlide('attendance', attendanceProps);
	};

	const resetAllGuesses = async () => {
		oneGuesses = [];
		twoGuesses = [];
		resultGuesses = [];
		let partial: Partial<ClassProps> = {};
		partial[mathPropsName] = {
			...mathProps,
			oneGuesses: [],
			twoGuesses: [],
			resultGuesses: []
		};
		await updateClassDailySlide('attendance', partial);
	};

	function onKeydown(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		// → fills in the correct answers first to last, then leaves the page; ← clears the shown
		// answers last to first (right or wrong, so a wrong guess can't block the way back), then
		// leaves the page. (Only on this screen: nothing is saved.)
		const step = keyStep(
			event.key,
			[oneSelected, twoSelected, resultSelected],
			[correctAnswers.one, correctAnswers.two, correctAnswers.result]
		);
		if (step.kind === 'page') return event.key === 'ArrowLeft' ? pageLeft() : pageRight();
		const value = step.kind === 'fill' ? [oneAnswer, twoAnswer, resultAnswer][step.box] : undefined;
		if (step.box === 0) oneSelected = value;
		else if (step.box === 1) twoSelected = value;
		else resultSelected = value;
	}
</script>

<ResetSlide onclick={resetAllGuesses} />

<svelte:window on:keydown={onKeydown} />

<div class="h-full w-full">
	<div class="flex h-[20%] w-full items-center justify-center">
		<h1 class="text-size-8 font-black">{title}</h1>
	</div>
	<div class="grid h-[40%] grid-cols-3 items-center justify-center">
		<MathGroup
			people={peopleOne}
			showHint={showHintOne}
			shown={oneSelected === correctAnswers.one ? oneSelected : '?'}
			{guestAvatarMap}
			{peopleById}
		/>
		<MathGroup
			people={peopleTwo}
			showHint={showHintTwo}
			shown={twoSelected === correctAnswers.two ? twoSelected : '?'}
			{guestAvatarMap}
			{peopleById}
		/>
		<MathGroup
			people={peopleResult}
			showHint={showHintResult}
			shown={resultSelected === correctAnswers.result ? resultSelected : '?'}
			{guestAvatarMap}
			{peopleById}
		/>
	</div>
	<div class="relative grid h-[38%] grid-cols-3 items-center justify-center">
		<div class="relative flex h-full flex-col items-center justify-between px-[2%] py-[5%]">
			<MathLabel hint={{ checked: showHintOne, ontoggle: () => toggleHint('one') }}>
				{oneName}
			</MathLabel>
			<MathBox
				selected={oneSelected}
				answer={oneAnswer}
				options={oneOptions}
				guesses={oneGuesses}
				onguess={updateOne}
			/>
		</div>
		<div
			class="relative flex h-full flex-col items-center justify-between px-[2%] py-[5%] align-bottom"
		>
			<MathLabel hint={{ checked: showHintTwo, ontoggle: () => toggleHint('two') }}>
				{twoName}
			</MathLabel>
			<MathBox
				selected={twoSelected}
				answer={twoAnswer}
				options={twoOptions}
				guesses={twoGuesses}
				onguess={updateTwo}
			/>
		</div>
		<div
			class="relative flex h-full flex-col items-center justify-between px-[2%] py-[5%] align-bottom"
		>
			<MathLabel hint={{ checked: showHintResult, ontoggle: () => toggleHint('result') }}>
				{resultName}
			</MathLabel>
			<MathBox
				selected={resultSelected}
				answer={resultAnswer}
				options={resultOptions}
				guesses={resultGuesses}
				onguess={updateResult}
			/>
		</div>

		<h2
			class="text-size-8 absolute top-[60%] left-1/3 -translate-1/2 transform items-center text-center font-black"
		>
			+
		</h2>
		<h2
			class="text-size-8 absolute top-[60%] left-2/3 -translate-1/2 transform items-center text-center font-black"
		>
			=
		</h2>
	</div>
</div>
