<script lang="ts">
	import type { ClassDaily, IconRecord, GuestDaily, Person, PersonDaily } from '#lib/pb/types.ts';
	import NavArrows from '../NavArrows.svelte';
	import FindTheDate from './FindTheDate.svelte';
	import MonthView from './MonthView.svelte';
	import type { ClassProps, Month, Weekday } from './_types';
	import { dateOf } from './dates.ts';
	import { appSettings } from '#lib/settings/app-settings.svelte.ts';
	import { SETTINGS_WAIT_MS, settingsLoad } from '#lib/settings/loaded.svelte.ts';
	import { onMount } from 'svelte';
	import { SLIDES } from '../order.ts';

	interface SlideProps {
		students: Person[];
		teachers: Person[];
		classDaily: ClassDaily;
		personDailyMap: Map<string, PersonDaily>;
		guestDailies: GuestDaily[];
		guestAvatarMap: Map<string, IconRecord>;
		slideLeft: () => void;
		slideRight: () => void;
		updateClassDailySlide: (
			column: string,
			partialClassDaily: Partial<ClassDaily>
		) => Promise<void>;
	}

	let {
		students = $bindable([]),
		teachers = $bindable([]),
		classDaily = $bindable({} as ClassDaily),
		personDailyMap = $bindable(new Map<string, PersonDaily>()),
		guestDailies = $bindable([]),
		guestAvatarMap = $bindable(new Map<string, IconRecord>()),
		slideLeft = () => {},
		slideRight = () => {},
		updateClassDailySlide = async (column: string, partialClassDaily: Partial<ClassDaily>) => {}
	}: SlideProps = $props();

	// The answers follow the saved state (the presenter applies every change to it right away), so
	// they survive page changes and resets, and a second screen shows them too.
	let calendarProps: ClassProps = $derived(classDaily.calendar ?? ({} as ClassProps));
	// each screen keeps its own page; it starts on the saved one
	// svelte-ignore state_referenced_locally
	let page = $state(calendarProps?.page ?? 0);
	let currentCheck = $derived(calendarProps.currentCheck);
	let weekdayGuesses: Weekday[] = $derived(calendarProps.weekdayGuesses ?? []);
	let monthGuesses: Month[] = $derived(calendarProps.monthGuesses ?? []);
	let dayGuesses = $derived(calendarProps.dayGuesses ?? []);
	let yearGuesses = $derived(calendarProps.yearGuesses ?? []);
	let calendarGuesses = $derived(calendarProps.calendarGuesses ?? []);
	// The first day of the week, from the Settings page (it changes live).
	const startWithSunday = $derived(appSettings.weekStartsOn !== 'monday');
	// The calendar shows once the settings are loaded (or the wait is over), so it doesn't start
	// on Sunday and then jump to Monday.
	let waited = $state(false);
	onMount(() => {
		const timer = setTimeout(() => (waited = true), SETTINGS_WAIT_MS);
		return () => clearTimeout(timer);
	});
	const settingsReady = $derived(settingsLoad.done || waited);

	// The presenter's day (it reloads itself when the date changes).
	const today = dateOf(classDaily.date) ?? new Date();
	const yesterday = new Date(today);
	yesterday.setDate(today.getDate() - 1);

	const todayWeekday = today.toLocaleString('en-US', { weekday: 'long' }) as Weekday;
	const yesterdayWeekday: Weekday = yesterday.toLocaleString('en-US', {
		weekday: 'long'
	}) as Weekday;
	const todayDay = today.getDate();
	const yesterdayDay = yesterday.getDate();
	const todayMonth = today.toLocaleString('en-US', { month: 'long' }) as Month;
	const yesterdayMonth = yesterday.toLocaleString('en-US', { month: 'long' }) as Month;
	const todayYear = today.getFullYear();
	const yesterdayYear = yesterday.getFullYear();

	let weekdayBackgrounds = {
		Sunday: 'bg-red-300',
		Monday: 'bg-orange-300',
		Tuesday: 'bg-yellow-300',
		Wednesday: 'bg-green-300',
		Thursday: 'bg-blue-300',
		Friday: 'bg-indigo-300',
		Saturday: 'bg-violet-300'
	};

	let weekdayTextColors = {
		Sunday: 'text-red-300',
		Monday: 'text-orange-300',
		Tuesday: 'text-yellow-300',
		Wednesday: 'text-green-300',
		Thursday: 'text-blue-300',
		Friday: 'text-indigo-300',
		Saturday: 'text-violet-300'
	};

	let totalSlides = 2; // total number of slides
	// → on the last page goes on to the next slide (the Question of the Day), if there is one
	const lastSlide = SLIDES.indexOf('calendar') === SLIDES.length - 1;
	const pageLeft = () => {
		if (page > 0) {
			page--;
			updateClassDailySlide('calendar', { page });
		} else slideLeft();
	};
	const pageRight = () => {
		if (page < totalSlides - 1) {
			page++;
			updateClassDailySlide('calendar', { page });
		} else {
			slideRight();
		}
	};
</script>

<NavArrows
	{classDaily}
	{page}
	{totalSlides}
	rightDisabled={lastSlide && page == totalSlides - 1}
	{pageLeft}
	{pageRight}
/>

{#if !settingsReady}
	<!-- a moment, until the settings say which day the week starts on -->
{:else if page === 0}
	<FindTheDate
		{today}
		{todayWeekday}
		{yesterdayWeekday}
		{todayDay}
		{yesterdayDay}
		{todayMonth}
		{yesterdayMonth}
		{todayYear}
		{yesterdayYear}
		{currentCheck}
		{weekdayGuesses}
		{yearGuesses}
		{monthGuesses}
		{dayGuesses}
		{startWithSunday}
		{weekdayBackgrounds}
		{weekdayTextColors}
		{pageLeft}
		{pageRight}
		{updateClassDailySlide}
	/>
{:else if page === 1}
	<MonthView
		{startWithSunday}
		{calendarGuesses}
		{todayDay}
		{today}
		{weekdayBackgrounds}
		{pageLeft}
		{pageRight}
		{updateClassDailySlide}
	/>
{/if}
