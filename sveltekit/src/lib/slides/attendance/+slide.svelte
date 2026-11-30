<script lang="ts">
	import { updatePersonDaily } from '#lib/pb/index.ts';
	import type {
		ClassDaily,
		IconRecord,
		GuestDaily,
		Person,
		PersonDaily,
		VideoRecord
	} from '#lib/pb/types.ts';
	import { displayName } from '#lib/people/people.ts';
	import { isNewer } from '#lib/present/classDaily.ts';
	import { clearSaveError, reportSaveError } from '#lib/present/saveStatus.svelte.ts';
	import { onMount } from 'svelte';
	import WhoIsHere from '#lib/slides/attendance/WhoIsHere.svelte';
	import {
		ATTENDANCE_SCREENS,
		nextScreen,
		previousScreen,
		screenToShow,
		startScreen,
		type AttendanceScreen
	} from '#lib/slides/order.ts';
	import type { ClassProps, MathClassProps } from './_types';
	import PeopleAddition from './PeopleAddition.svelte';
	import PeopleSubtraction from './PeopleSubtraction.svelte';
	import GuestBoard from './GuestBoard.svelte';
	import WelcomeGuests from './WelcomeGuests.svelte';
	import Feelings from './Feelings.svelte';
	import NavArrows from '../NavArrows.svelte';

	interface SlideProps {
		students: Person[]; // shown on the student page
		teachers: Person[]; // shown on the teacher page
		guestPeople: Person[]; // the regular guests, on the guest screen
		peopleById: Map<string, Person>; // everyone, active or not
		classDaily: ClassDaily;
		personDailyMap: Map<string, PersonDaily>;
		guestDailies: GuestDaily[]; // today's check-ins (the guest screen, Welcome, How Many People?)
		guestAvatarMap: Map<string, IconRecord>;
		videoMap: Map<string, VideoRecord>; // the Videos list by id (people's welcome videos), live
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
		guestPeople = [],
		peopleById = new Map<string, Person>(),
		classDaily = $bindable({} as ClassDaily),
		personDailyMap = $bindable(new Map<string, PersonDaily>()),
		guestDailies = $bindable([]),
		guestAvatarMap = $bindable(new Map<string, IconRecord>()),
		videoMap = new Map<string, VideoRecord>(),
		slideLeft = () => {},
		slideRight = () => {},
		updateClassDailySlide = async (column: string, partialClassDaily: Partial<ClassDaily>) => {}
	}: SlideProps = $props();

	let currentPerson: Person | undefined = $state(undefined);
	let attendanceDaily = $derived(classDaily.attendance ?? ({} as ClassProps));
	// Welcome is only shown while a guest is checked in (see #lib/slides/order.ts). (The answer to
	// "Any guests today?", attendance.hasGuests, only changes what the guest screen shows.)
	let guestsCheckedIn = $derived(guestDailies.length > 0);
	// Each screen keeps its own place (a second screen doesn't jump along); it starts on the saved
	// one. A new day, or one saved before the screens had names, starts on the students
	// (startScreen). (The old page number is no longer used.)
	let screen: AttendanceScreen = $state(
		startScreen(classDaily?.attendance?.screen, guestDailies.length > 0)
	);
	// The last guest was taken back while this screen showed Welcome (e.g. on another screen):
	// it moves on to How many people by itself, and stays there if a guest is checked in again.
	let shownScreen = $derived(screenToShow(screen, guestsCheckedIn));
	$effect.pre(() => {
		if (shownScreen !== screen) screen = shownScreen;
	});
	let studentMath: MathClassProps = $derived(attendanceDaily.studentMath || ({} as MathClassProps));
	let peopleMath: MathClassProps = $derived(attendanceDaily.peopleMath || ({} as MathClassProps));
	// while Add New Guest is open on the guest screen, the arrows are hidden (they would lose it)
	let addingGuest = $state(false);
	// a person moved this screen on (its arrows or keys), rather than the page being loaded here:
	// Feelings then takes the answer pads for its question, where a load only adopts (see
	// #lib/pads/padQuestion.svelte.ts)
	let arrived = $state(false);
	let board: ReturnType<typeof GuestBoard> | undefined = $state();

	onMount(async () => {
		const personId = attendanceDaily.currentPerson; // id string
		if (personId) {
			// the student and teacher pages each only show the current person if they are theirs
			const person = peopleById.get(personId);
			if (person) {
				currentPerson = person;
			}
		}
	});

	// One person's saves go out one at a time, and each works out the toggle from the newest record
	// (the realtime map, or the previous save's result while its echo is still on the way).
	// (plain objects: nothing on screen depends on them)
	const saving: Record<string, Promise<void> | undefined> = {};
	const lastSaved: Record<string, PersonDaily | undefined> = {};
	// Once the realtime map has a save's own record (or a newer one), forget the save: otherwise a
	// record deleted later (in the dashboard) would come back as the base of the next toggle. The
	// realtime echo can come before or after the save's answer, so check at both moments.
	const forgetEchoed = (map: Map<string, PersonDaily>, personId: string) => {
		const saved = lastSaved[personId];
		const shown = map.get(personId);
		if (saved && shown && !isNewer(saved, shown)) delete lastSaved[personId];
	};
	$effect(() => {
		// read before the loop: with nothing saved yet, the loop alone wouldn't make this effect
		// follow the map (a new Map comes with every realtime event)
		const map = personDailyMap;
		for (const personId of Object.keys(lastSaved)) forgetEchoed(map, personId);
	});
	const newestDaily = (personId: string) => {
		const shown = personDailyMap.get(personId);
		const saved = lastSaved[personId];
		return saved && (!shown || isNewer(saved, shown)) ? saved : shown;
	};

	const updateAttendance = async (person: Person | undefined, isHere: boolean) => {
		if (!person) {
			console.error('No person provided to update attendance.');
			return;
		}
		// the presenter's day (a screen left open overnight reloads itself; until then it stays on
		// the day it shows)
		const date = classDaily.date;
		const save = async () => {
			const daily = newestDaily(person.id);
			let here: 'present' | 'absent' | '' = '';
			switch (daily?.here) {
				case 'present':
					here = isHere ? '' : 'absent';
					break;
				case 'absent':
					here = isHere ? 'present' : '';
					break;
				default:
					here = isHere ? 'present' : 'absent';
					break;
			}
			try {
				lastSaved[person.id] = await updatePersonDaily(person, { date, here, known: daily });
				forgetEchoed(personDailyMap, person.id);
				clearSaveError(`attendance:${person.id}`);
			} catch (error) {
				reportSaveError(
					error,
					`${displayName(person)}'s attendance`,
					false,
					`attendance:${person.id}`
				);
			}
		};
		const next = (saving[person.id] ?? Promise.resolve()).then(save);
		saving[person.id] = next;
		await next;
		if (saving[person.id] === next) delete saving[person.id];
	};

	// the saved place is the screen's name, so a later change of the order can't misread it
	const goTo = (next: AttendanceScreen) => {
		// Add New Guest belongs to the guest screen: it is gone with it, and doesn't open again by
		// itself when the guest screen comes back
		if (next !== 'guests') addingGuest = false;
		arrived = true;
		screen = next;
		updateClassDailySlide('attendance', { screen: next });
	};
	const pageLeft = () => {
		const previous = previousScreen(shownScreen, guestsCheckedIn);
		if (previous) goTo(previous);
		else slideLeft();
	};
	// → on the guest screen waits for a guest just tapped (their save, and its echo), so a tap
	// followed at once by → goes to Welcome; more presses meanwhile count as that one
	let waitingForBoard = false;
	const pageRight = async () => {
		if (shownScreen === 'guests' && board) {
			if (waitingForBoard) return;
			waitingForBoard = true;
			const ok = await board.settled().finally(() => (waitingForBoard = false));
			// a tap that failed meanwhile: stay, with its problem shown; Add New Guest was opened
			// meanwhile: stay, so what is typed in it isn't lost (or ← was pressed)
			if (!ok || addingGuest || shownScreen !== 'guests') return;
		}
		const next = nextScreen(shownScreen, guestsCheckedIn);
		if (next) goTo(next);
		else slideRight();
	};
</script>

{#if !(addingGuest && shownScreen === 'guests')}
	<NavArrows
		{classDaily}
		page={ATTENDANCE_SCREENS.indexOf(shownScreen)}
		totalSlides={ATTENDANCE_SCREENS.length}
		leftDisabled={shownScreen === ATTENDANCE_SCREENS[0]}
		raised={shownScreen === 'feelings'}
		{pageLeft}
		{pageRight}
	/>
{/if}

{#if shownScreen === 'guests'}
	<GuestBoard
		bind:this={board}
		date={classDaily.date}
		{guestPeople}
		{peopleById}
		{guestDailies}
		{guestAvatarMap}
		hasGuests={attendanceDaily.hasGuests}
		answer={(hasGuests) => updateClassDailySlide('attendance', { hasGuests })}
		bind:addingGuest
		{pageLeft}
		{pageRight}
	/>
{:else if shownScreen === 'welcome'}
	<WelcomeGuests {guestDailies} {peopleById} {guestAvatarMap} {pageLeft} {pageRight} />
{:else if shownScreen === 'students'}
	<WhoIsHere
		people={students}
		dailyMap={personDailyMap}
		videos={videoMap}
		{updateAttendance}
		bind:currentPerson
		title="Let's Take Attendance!"
		subtitle="Which students are here today?"
		prompt="Click on a student's button above."
		{pageLeft}
		{pageRight}
		{updateClassDailySlide}
	/>
{:else if shownScreen === 'studentMath'}
	<PeopleSubtraction
		peopleTogetherName="Students"
		peopleSubtracted={students.filter((s) => personDailyMap.get(s.id)?.here === 'absent')}
		peopleSubtractedName="Absent"
		peopleRemaining={students.filter((s) => personDailyMap.get(s.id)?.here === 'present')}
		peopleRemainingName="Here"
		title="How Many Students?"
		mathProps={studentMath}
		mathPropsName="studentMath"
		{pageLeft}
		{pageRight}
		{updateClassDailySlide}
	/>
{:else if shownScreen === 'teachers'}
	<WhoIsHere
		people={teachers}
		dailyMap={personDailyMap}
		videos={videoMap}
		{updateAttendance}
		bind:currentPerson
		title="Attendance: Part 2!"
		subtitle="Which teachers are here today?"
		prompt="Click on a teacher's button above."
		{pageLeft}
		{pageRight}
		{updateClassDailySlide}
	/>
{:else if shownScreen === 'peopleMath'}
	<PeopleAddition
		peopleOne={students.filter((s) => personDailyMap.get(s.id)?.here === 'present')}
		peopleOneName="Students"
		peopleTwo={[
			...teachers.filter((s) => personDailyMap.get(s.id)?.here === 'present'),
			...guestDailies
		]}
		peopleTwoName="Teachers"
		resultName="Total"
		title="How Many People?"
		mathProps={peopleMath}
		mathPropsName="peopleMath"
		{guestAvatarMap}
		{peopleById}
		{pageLeft}
		{pageRight}
		{updateClassDailySlide}
	/>
{:else if shownScreen === 'feelings'}
	<Feelings
		{peopleById}
		{personDailyMap}
		{guestDailies}
		{guestAvatarMap}
		{classDaily}
		{arrived}
		{updateAttendance}
		{updateClassDailySlide}
		{pageLeft}
		{pageRight}
	/>
{/if}
