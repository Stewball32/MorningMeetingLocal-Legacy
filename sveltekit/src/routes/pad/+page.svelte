<script lang="ts">
	// The answer pad: "Who are you?", Me mode or Helper mode (design section 3, appendix F).
	//
	// Who the pad is lives in its address (#lib/pads/identity.ts): `?me=<id>`, `?helper`,
	// `?guest=<check-in>` (that day only) or `?who`, with a copy on the device for a bare `/pad`.
	// Everything else comes from PadLive: today's question (from the board), people, attendance,
	// check-ins and answers, all live. The pad never writes anything but answers, and it is silent.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import {
		addressQuery,
		readAddress,
		readStored,
		resolveIdentity,
		startAddress,
		toStore,
		writeStored,
		type PadAddress,
		type StoredPad
	} from '#lib/pads/identity.ts';
	import { PadLive } from '#lib/pads/padLive.svelte.ts';
	import { mayReloadForNewer, NEWER_RELOAD_KEY } from '#lib/pads/padView.ts';
	import {
		answererKey,
		findAnswerer,
		guestAnswerers,
		invitedAnswerers,
		listedPeople,
		type Answerer
	} from '#lib/pads/protocol.ts';
	import HelperPad from '#lib/pads/ui/HelperPad.svelte';
	import MePad from '#lib/pads/ui/MePad.svelte';
	import WhoAreYou from '#lib/pads/ui/WhoAreYou.svelte';
	import { watchDay } from '#lib/present/dayWatch.ts';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// The pad works on the day it was loaded for; at midnight it reloads (watchDay).
	// svelte-ignore state_referenced_locally
	const live = new PadLive({ today: data.today, initial: data });

	// --- Who the pad is -------------------------------------------------------------------------

	const storage = (): Storage | undefined => {
		try {
			return window.localStorage;
		} catch {
			return undefined;
		}
	};
	/** the device's copy, as it was when the pad opened (only a bare `/pad` uses it) */
	const stored = readStored(storage());
	const start = $derived(startAddress(readAddress(page.url.searchParams), stored));
	const identity = $derived(
		resolveIdentity(start.address, {
			people: live.people,
			dailyMap: live.dailyMap,
			guestDailies: live.guestDailies,
			today: live.today
		})
	);

	/** Keeps a student, teacher or Helper as the device's copy (never a guest). */
	const keep = (copy: StoredPad | null) => {
		if (!copy) return;
		const now = readStored(storage());
		if (JSON.stringify(now) !== JSON.stringify(copy)) writeStored(storage(), copy);
	};
	/** Puts `address` in the Safari address (replacing the history entry: no Back into it). */
	const go = (address: PadAddress) =>
		goto(resolve(`/pad${addressQuery(address)}`), { replace: true });

	// a bare /pad opened from the device's copy: say it in the address, for the next reload
	onMount(() => {
		if (start.rewrite) void go(start.address);
	});
	// a student, teacher or Helper in the address (found today) becomes the device's copy, once
	// for each address (not again on every change of today's lists)
	const copy: StoredPad | null = $derived(
		identity.mode === 'helper'
			? { helper: true }
			: identity.mode === 'me' && identity.answerer.person
				? { me: identity.answerer.person.id }
				: null
	);
	const copyKey = $derived(JSON.stringify(copy));
	$effect(() => {
		void copyKey;
		untrack(() => keep(copy));
	});

	const choose = (answerer: Answerer) => {
		const address: PadAddress = answerer.guest
			? { kind: 'guest', id: answerer.guest.id }
			: { kind: 'me', id: answerer.person.id };
		// a guest only changes the address: the device keeps its own person
		keep(toStore(address));
		void go(address);
	};
	const helping = () => {
		keep({ helper: true });
		void go({ kind: 'helper' });
	};
	const notMe = () => void go({ kind: 'who' });

	// --- Today's lists ----------------------------------------------------------------------------

	const question = $derived(live.shown);
	const invited = $derived(
		invitedAnswerers(question?.who ?? 'present', live.people, live.dailyMap, live.guestDailies)
	);
	/** everyone on today's list (a person outside it gets the "not here" card) */
	const present = $derived(
		question?.who === 'present' || !question
			? invited
			: invitedAnswerers('present', live.people, live.dailyMap, live.guestDailies)
	);
	const listed = $derived(listedPeople(live.people, live.dailyMap));
	const guests = $derived(guestAnswerers(live.guestDailies, live.peopleById));
	const revealed = $derived(question ? live.revealed(question.key) : false);

	// --- Live, midnight, a newer version ------------------------------------------------------------

	onMount(() => {
		const stop = live.start();
		const stopWatchingDay = watchDay({ pageDate: live.today });
		return () => {
			stop();
			stopWatchingDay();
		};
	});

	// The board runs a newer version (its question can't be shown here): reload once, to get it.
	$effect(() => {
		if (!live.newerQuestion) return;
		try {
			if (!mayReloadForNewer(sessionStorage.getItem(NEWER_RELOAD_KEY), Date.now())) return;
			sessionStorage.setItem(NEWER_RELOAD_KEY, String(Date.now()));
		} catch {
			return;
		}
		console.warn('answer pads: the board has a newer version; reloading once');
		location.reload();
	});
</script>

{#if identity.mode === 'who'}
	<WhoAreYou
		students={listed.students}
		teachers={listed.teachers}
		{guests}
		away={listed.away}
		peopleById={live.peopleById}
		icons={live.icons}
		onChoose={choose}
		onHelper={helping}
	/>
{:else if identity.mode === 'helper'}
	<HelperPad
		{question}
		{invited}
		{revealed}
		answers={live.answers}
		status={live.status}
		peopleById={live.peopleById}
		icons={live.icons}
		today={live.today}
		onLeave={notMe}
	/>
{:else}
	{@const answerer = identity.answerer}
	{#key answererKey(answerer)}
		<MePad
			{answerer}
			{question}
			{invited}
			here={!!answerer.guest || !!findAnswerer(present, answererKey(answerer))}
			{revealed}
			answers={live.answers}
			status={live.status}
			peopleById={live.peopleById}
			icons={live.icons}
			today={live.today}
			onNotMe={notMe}
		/>
	{/key}
{/if}
