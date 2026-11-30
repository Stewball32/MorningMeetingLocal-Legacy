<!--
	@component
	A counting screen's group above its "?" box: the pictures to count (students, teachers and
	today's guests), or, with the hint switched off, the number in big ("?" until the box is
	right). Taken from How Many People? (PeopleAddition).
-->
<script lang="ts">
	import type { GuestDaily, IconRecord, Person } from '#lib/pb/types.ts';
	import GuestButton from '#lib/buttons/GuestButton.svelte';
	import PersonButton from '#lib/buttons/PersonButton.svelte';
	import { guestPerson, isPerson } from '#lib/slides/people.ts';
	import { peopleGridClass } from './math.ts';

	interface Props {
		/** who to count: people, and guests as their check-ins */
		people: readonly (Person | GuestDaily)[];
		/** the hint is on: the pictures; off: the number */
		showHint: boolean;
		/** what the number shows with the hint off: the right answer once found, else '?' */
		shown: number | string;
		guestAvatarMap?: Map<string, IconRecord>;
		/** for the pictures of regular guests */
		peopleById?: Map<string, Person>;
		/** names the group for tests (data-math-group; none: no attribute) */
		group?: string;
	}

	let {
		people,
		showHint,
		shown,
		guestAvatarMap,
		peopleById = new Map<string, Person>(),
		group
	}: Props = $props();
</script>

<div class="flex w-full items-center justify-center p-[5%]" data-math-group={group}>
	{#if showHint}
		<div class={peopleGridClass(people.length)}>
			{#each people as one (one.id)}
				{#if isPerson(one)}
					<div class="aspect-square">
						<PersonButton person={one} buttonClass="aspect-square p-0" showName={false} />
					</div>
				{:else}
					<GuestButton
						guest={one}
						person={guestPerson(one, peopleById)}
						{guestAvatarMap}
						buttonClass="aspect-square p-0"
						showName={false}
					/>
				{/if}
			{/each}
		</div>
	{:else}
		<div class="flex h-full w-full items-center justify-center">
			<h1 class="text-size-10 font-black">
				{shown}
			</h1>
		</div>
	{/if}
</div>
