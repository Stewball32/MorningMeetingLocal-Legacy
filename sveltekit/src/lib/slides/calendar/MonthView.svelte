<script lang="ts">
	import type { ClassDaily } from '#lib/pb/types.ts';
	import { onMount } from 'svelte';
	import type { Weekday, AstronomyData } from './_types';
	import { updateSound } from '#lib/sounds.ts';
	import ResetSlide from '#lib/slides/ResetSlide.svelte';
	import { MONTH_NAMES } from '#lib/birthdays.ts';
	import {
		followObservances,
		getCalendarSources,
		sourcesForMonth,
		type CalendarSources,
		type Holiday
	} from '#lib/pb/calendar.ts';
	import DayInMonth from './DayInMonth.svelte';
	import { getZodiacSign } from './zodiac';
	import { MOON_PHASES, moonPhaseDays } from './moon.ts';
	import { weekLabels } from './dates.ts';
	import {
		addMonths,
		latestOnly,
		monthLabel,
		monthLayout,
		monthOf,
		notFaded,
		type YearMonth
	} from './month.ts';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Undo2 from '@lucide/svelte/icons/undo-2';

	interface MonthViewProps {
		today: Date;
		todayDay: number;
		calendarGuesses: number[];
		startWithSunday?: boolean;
		weekdayBackgrounds: Record<Weekday, string>;
		pageLeft: () => void;
		pageRight: () => void;
		updateClassDailySlide: (
			column: string,
			partialClassDaily: Partial<ClassDaily>
		) => Promise<void>;
	}

	let {
		today = new Date(),
		todayDay = today.getDate(),
		calendarGuesses = $bindable([]),
		startWithSunday = $bindable(false),
		weekdayBackgrounds,
		pageLeft = () => {},
		pageRight = () => {},
		updateClassDailySlide = async () => {}
	}: MonthViewProps = $props();

	// The month shown, as months from the presenter's month (0: this month). The ‹ / › buttons
	// change it on this screen only: it isn't saved, and opening the page again (or a reload, or
	// the presenter's new day) starts on this month.
	let monthsAway = $state(0);
	const thisMonth: YearMonth = $derived(monthOf(today));
	const shown: YearMonth = $derived(addMonths(thisMonth, monthsAway));
	const isThisMonth = $derived(monthsAway === 0);
	// The week start (set on the Settings page) can change while the month is shown: the weekday
	// headers and where the 1st sits follow it.
	const layout = $derived(monthLayout(shown, startWithSunday));
	const daysInMonth = $derived(layout.daysInMonth);
	const startDay = $derived(layout.startDay);
	const monthNames = MONTH_NAMES;

	let weekdays: Weekday[] = $derived(
		startWithSunday
			? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
			: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
	);
	const weekdayAbrs = $derived(weekdays.map((w) => w.slice(0, 3)));

	const moonImgDir = `/moons/`;
	const zodiacDir = '/zodiac/';

	/** Day of the shown month -> its moon phase and zodiac sign change, if any. */
	const astronomyData: Record<number, AstronomyData[]> = $derived.by(() => {
		const { year, month } = shown;
		const newAstronomyData: Record<number, AstronomyData[]> = {};

		// each phase on the local day the Moon reaches it (see moonPhaseDays)
		const moonDays = moonPhaseDays(year, month);
		const lastOfPrevMonth = new Date(year, month, 0); // day 0 = last day of previous month
		let prevZodiacSign = getZodiacSign(lastOfPrevMonth);

		// Loop through each day of the month: its moon phase, and a zodiac sign change
		for (let day = 1; day <= daysInMonth; day++) {
			const loopDate = new Date(year, month, day);
			const phaseIndex = moonDays.get(day);
			if (phaseIndex !== undefined) {
				const [phaseName, fileName] = MOON_PHASES[phaseIndex];
				(newAstronomyData[day] ??= []).push({ name: phaseName, imgSrc: moonImgDir + fileName });
			}

			const loopZodiacSign = getZodiacSign(loopDate);
			if (loopZodiacSign[0] !== prevZodiacSign[0]) {
				// We have a zodiac sign change on "day"
				(newAstronomyData[day] ??= []).push({
					name: loopZodiacSign[0],
					imgSrc: zodiacDir + loopZodiacSign[1]
				});
			}
			prevZodiacSign = loopZodiacSign;
		}
		return newAstronomyData;
	});

	// The observances and birthdays of every month come from the same records, loaded once when
	// the page opens and again after each change (Calendar Observances, Icons, People), so going
	// to another month asks PocketBase nothing and always shows that month's own days.
	let sources: CalendarSources | null = $state.raw(null);
	const noHolidays: ReadonlyMap<number, Holiday[]> = new Map();
	const holidayMap: ReadonlyMap<number, Holiday[]> = $derived(
		sources ? sourcesForMonth(sources, shown.year, shown.month) : noHolidays
	);
	// Only the newest load's answer is used; if it fails, what is shown stays (the next change, or
	// reconnect, tries again).
	const loadObservances = latestOnly(
		getCalendarSources,
		(loaded) => (sources = loaded),
		(error) => console.error('Could not load the calendar observances', error)
	);

	let selectedCalendar: number | undefined = $derived(calendarGuesses[0]);
	const updateCalendar = async (value: number) => {
		if (selectedCalendar == todayDay) return;
		// a new array: the guesses come from the saved state (never changed in place)
		const updatedCalendarGuesses = [value, ...(calendarGuesses ?? [])];
		calendarGuesses = updatedCalendarGuesses;
		let sound = selectedCalendar == todayDay ? 'correct' : 'incorrect';
		updateSound('find-calendar', sound);
		await updateClassDailySlide('calendar', { calendarGuesses: updatedCalendarGuesses });
	};
	// "Find today" is played on this month: in another month a day only shows what's on it.
	const showDay = () => {};

	const resetCalendar = async () => {
		calendarGuesses = [];
		await updateClassDailySlide('calendar', { calendarGuesses: [] });
	};

	onMount(() => {
		loadObservances();
		// Edits on the Calendar Observances or Icons page show up without a reload.
		return followObservances(loadObservances);
	});

	const ordinals = ['st', 'nd', 'rd', 'th', 'th', 'th'];
	// The real today, whatever month is shown.
	const todayText = $derived(
		`${today.toLocaleString('en-US', { weekday: 'long' })}, ${monthNames[today.getMonth()]} ${todayDay}, ${today.getFullYear()}`
	);

	const gridRows = () => {
		type Rows = 4 | 5 | 6;
		const gridRows = {
			4: 'grid-rows-[12%_repeat(4,_1fr)]',
			5: 'grid-rows-[12%_repeat(5,_1fr)]',
			6: 'grid-rows-[12%_repeat(6,_1fr)]'
		};
		return gridRows[layout.rows as Rows];
	};

	const weekdayBorders = (weekday: string) => {
		let wkdyClass = 'z-1 ';
		if (weekday != weekdayAbrs[0]) wkdyClass += ' border-l-2';
		if (weekday != weekdayAbrs[weekdayAbrs.length - 1]) wkdyClass += ' border-r-2';
		return wkdyClass;
	};

	const getDayClass = (day: number) => {
		let dayClass = ' ';
		let weekdayNum = (day - 1 + startDay) % 7;
		// hover background
		dayClass +=
			weekdayNum == currentHoverWeekday ? weekdayBackgrounds[weekdays[weekdayNum]] : 'bg-gray-200';
		if (day + startDay > 7) dayClass += ' border-t-2';
		if ((day + startDay) % 7 != 1) dayClass += ' border-l-2';
		if ((day + startDay) % 7 != 0) dayClass += ' border-r-2';
		if (day / 7 > 0) dayClass += ' border-t-2 ';
		return dayClass;
	};

	let currentHoverDay = $state(0);
	const hoverDay = (day: number) => {
		if (selectedCalendar == day) return (currentHoverDay = 0);
		currentHoverDay = day;
	};

	let currentHoverWeekday: number | null = $state(null);
	const hoverWeekday = (weekday: number | null) => {
		currentHoverWeekday = weekday;
	};

	// The ← / → keys move the slides as always (the month buttons are tapped, or Enter / Space).
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key === 'ArrowLeft') {
			pageLeft();
		} else if (event.key === 'ArrowRight') {
			if (selectedCalendar != todayDay) {
				// shows today being found, on this month
				monthsAway = 0;
				return updateCalendar(todayDay);
			}
			pageRight();
		}
	};

	const monthButton =
		'btn preset-filled-primary-500 absolute top-1/2 z-10 flex aspect-square h-[80%] -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border-4 border-white p-0 shadow-lg hover:scale-105 active:scale-95';
</script>

<svelte:window onkeydown={onKeydown} />

<ResetSlide onclick={resetCalendar} />

<div class="h-full w-full">
	<div class="relative flex h-[15%] items-center justify-center">
		<button
			type="button"
			data-month-previous
			class="{monthButton} left-[1%]"
			aria-label="Previous month: {monthLabel(layout.previous)}"
			title="Previous month: {monthLabel(layout.previous)}"
			onclick={() => monthsAway--}
		>
			<ChevronLeft class="size-[75%]" strokeWidth={3} aria-hidden="true" />
		</button>
		<img
			src={`/months/${monthNames[shown.month]}.png`}
			alt={monthNames[shown.month]}
			class="m-0 h-11/12 rounded-full p-0"
			onerror={(e) => {
				(e.currentTarget as HTMLImageElement).src = '/defaults/calendar.png';
			}}
		/>
		<h2 class="text-size-7 font-bold" data-month-shown={isThisMonth ? 'this' : 'other'}>
			{monthLabel(shown)}
		</h2>
		<button
			type="button"
			data-month-next
			class="{monthButton} right-[4%]"
			aria-label="Next month: {monthLabel(layout.next)}"
			title="Next month: {monthLabel(layout.next)}"
			onclick={() => monthsAway++}
		>
			<ChevronRight class="size-[75%]" strokeWidth={3} aria-hidden="true" />
		</button>
	</div>
	<div
		role="presentation"
		onmouseleave={() => hoverWeekday(null)}
		class="flex h-[74%] items-center justify-center"
	>
		<div class={`grid h-full w-[6%] ${gridRows()}  py-[.5%] text-center font-bold`}>
			{#each weekLabels(startDay, daysInMonth) as i, row (row)}
				{#if i == null}
					<div class=""></div>
				{:else}
					<div class="flex h-full w-full items-center justify-center">
						<span class="text-size-4">{i + 1}</span>
						<span class="text-size-2">{ordinals[i]}</span>
					</div>
				{/if}
			{/each}
		</div>
		<div
			class={`grid h-full w-[93%] grid-cols-7 ${gridRows()} overflow-clip rounded-4xl border-4 bg-white text-center`}
		>
			{#each weekdayAbrs as dayName, i (dayName)}
				<div
					role="columnheader"
					tabindex={i}
					onmouseenter={() => hoverWeekday(i)}
					class={`${weekdayBorders(dayName)} ${weekdayBackgrounds[weekdays[i]]} text-size-5 border-b-2 font-bold`}
				>
					{dayName}
				</div>
			{/each}
			{#each Array.from({ length: startDay }, (_, i) => i) as i (i)}
				<div
					class="relative flex items-center justify-center overflow-hidden border bg-gray-200 select-none"
				>
					<span class="text-size-0 absolute top-0 right-[0%] rounded-bl-xl text-gray-500 italic">
						{layout.daysInPrevious - startDay + i + 1}
					</span>

					<span
						class="text-size-0 absolute top-[25%] w-full truncate text-center text-gray-500 italic"
					>
						{monthNames[layout.previous.month]}
					</span>
					<img
						src={`/months/${monthNames[layout.previous.month]}.png`}
						alt={monthNames[layout.previous.month]}
						class="disabled m-0 h-full rounded-full p-0 opacity-15"
						onerror={(e) => {
							(e.currentTarget as HTMLImageElement).src = '/defaults/calendar.png';
						}}
					/>
				</div>
			{/each}
			<!-- new days for each month: a day's picture and moon timers start again with its own data -->
			{#key monthLabel(shown)}
				{#each Array.from({ length: daysInMonth }, (_, i) => i + 1) as day (day)}
					<DayInMonth
						{day}
						month={monthNames[shown.month]}
						year={shown.year}
						holidays={holidayMap.get(day) ?? []}
						astronomyData={astronomyData[day] ?? []}
						{currentHoverDay}
						inPast={notFaded(shown, day, today)}
						inCurrentMonth={isThisMonth}
						wasSelected={isThisMonth && selectedCalendar == day}
						isToday={isThisMonth && day == todayDay}
						todayChosen={selectedCalendar == todayDay}
						isDisabled={isThisMonth &&
							selectedCalendar != todayDay &&
							calendarGuesses.includes(day)}
						onHover={hoverDay}
						onClick={isThisMonth ? updateCalendar : showDay}
						{getDayClass}
					/>
				{/each}
			{/key}
			{#each Array.from({ length: layout.endDays }, (_, i) => i) as i (i)}
				<div
					class="relative flex items-center justify-center overflow-hidden border bg-gray-200 select-none"
				>
					<span
						class="text-size-0 absolute top-0 right-[0%] z-10 rounded-bl-xl px-[2%] leading-none text-gray-500 italic"
					>
						{i + 1}
					</span>

					<span
						class="text-size-0 absolute top-[25%] w-full truncate text-center text-gray-500 italic"
					>
						{monthNames[layout.next.month]}
					</span>
					<img
						src={`/months/${monthNames[layout.next.month]}.png`}
						alt={monthNames[layout.next.month]}
						class="disabled m-0 h-full rounded-full p-0 opacity-15"
						onerror={(e) => {
							(e.currentTarget as HTMLImageElement).src = '/defaults/calendar.png';
						}}
					/>
				</div>
			{/each}
		</div>
	</div>
	<div class="flex h-[10%] w-full items-center justify-center">
		{#if !isThisMonth}
			<button
				type="button"
				data-month-back
				class="btn preset-filled-primary-500 text-size-3 flex h-[85%] touch-manipulation items-center gap-[0.4em] rounded-full border-4 border-white px-[1em] font-bold shadow-lg hover:scale-105 active:scale-95"
				aria-label="Back to this month: {monthLabel(thisMonth)}"
				onclick={() => (monthsAway = 0)}
			>
				<Undo2 class="size-[1.1em]" strokeWidth={3} aria-hidden="true" />
				Back to this month
			</button>
		{:else if selectedCalendar == todayDay}
			<span class="text-size-5 text-center font-bold">Today is {todayText}!</span>
		{:else if selectedCalendar != 0}
			<h1 class="text-size-5 text-center font-bold">Let's find today on the calendar!</h1>
		{/if}
	</div>
</div>
