<script lang="ts">
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import Plus from '@lucide/svelte/icons/plus';
	import { onDestroy, onMount, tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import EditorDialog from '#lib/editor/EditorDialog.svelte';
	import EditorHeader from '#lib/editor/EditorHeader.svelte';
	import { describeError } from '#lib/editor/errors.ts';
	import { FocusReturn } from '#lib/editor/focus.ts';
	import type { SaveOutcome } from '#lib/editor/form.ts';
	import { withNeighbours } from '#lib/editor/list.ts';
	import { LiveList } from '#lib/editor/live-list.svelte.ts';
	import LoadErrorCard from '#lib/editor/LoadErrorCard.svelte';
	import LoadingCard from '#lib/editor/LoadingCard.svelte';
	import NoticeBar from '#lib/editor/NoticeBar.svelte';
	import { Notices } from '#lib/editor/notices.svelte.ts';
	import OfflineNotice from '#lib/editor/OfflineNotice.svelte';
	import { keepScrollbarPlace } from '#lib/editor/scrollbar.ts';
	import {
		countFacets,
		dropFromView,
		isFiltered,
		makeView,
		NO_FILTER,
		placeFirst,
		subRowFor,
		syncView,
		viewTiles,
		type IconFilter,
		type IconView
	} from '#lib/icons/browse.ts';
	import {
		BULK_CONCURRENCY,
		iconCount,
		planSwitch,
		planTag,
		progressText,
		runLimited,
		switchActionLabel,
		switchResultText,
		tagActionLabel,
		tagResultText
	} from '#lib/icons/bulk.ts';
	import BulkBar, { type Failure } from '#lib/icons/BulkBar.svelte';
	import BulkDeleteConfirm, { type DeleteOutcome } from '#lib/icons/BulkDeleteConfirm.svelte';
	import BulkTagForm from '#lib/icons/BulkTagForm.svelte';
	import DeleteIconDialog from '#lib/icons/DeleteIconDialog.svelte';
	import type { IconChanges, IconFormValues } from '#lib/icons/form.ts';
	import IconFormDialog from '#lib/icons/IconFormDialog.svelte';
	import {
		ICON_ERRORS,
		joinWords,
		switchMessage,
		turnedOffMessage,
		usageParts
	} from '#lib/icons/icons.ts';
	import IconTile from '#lib/icons/IconTile.svelte';
	import IconToolbar from '#lib/icons/IconToolbar.svelte';
	import ManageTagsDialog from '#lib/icons/ManageTagsDialog.svelte';
	import {
		hasTag,
		hasTags,
		indexTags,
		NO_TAGS,
		tagLabel,
		tagsOf,
		withoutTag,
		withTag
	} from '#lib/icons/tags.ts';
	import { allOff, USES, type UseCounts, type UseField } from '#lib/icons/uses.ts';
	import {
		createIconTag,
		deleteIconTag,
		ICON_TAGS,
		listIconTags,
		renameIconTag
	} from '#lib/pb/icon-tags.ts';
	import { ICONS, listIcons, updateIcon } from '#lib/pb/icons.ts';
	import type { IconRecord, IconTag } from '#lib/pb/types.ts';

	/** Tiles shown at first, and added each time the end of the grid comes near. */
	const PAGE = 120;

	// --- Loading and live updates ------------------------------------------------------------

	const icons = new LiveList<IconRecord>({
		collection: ICONS,
		load: listIcons,
		doing: 'load the icons',
		// Live changes come in together: deleting a tag changes up to thousands of icons at once.
		batch: true,
		// The first view once the icons are in; then new icons that match join it (at the end).
		// With no icons left (all deleted elsewhere), a fresh, empty view: "No icons yet".
		onChange: (items) => {
			view =
				view && items.length > 0
					? syncView(view, items, tagIndex)
					: makeView(items, applied(filter), tagIndex);
			// The tags once the icons show that PocketBase has them (migration 11): never before.
			if (!tagsStarted && hasTags(items)) {
				tagsStarted = true;
				tagList.start();
			}
		}
	});
	/** Every icon tag, followed live (only where PocketBase has them). */
	const tagList = new LiveList<IconTag>({
		collection: ICON_TAGS,
		load: listIconTags,
		doing: 'load the icon tags',
		onChange: () => leaveGoneTags()
	});
	let tagsStarted = false;
	const notices = new Notices();

	onMount(() => icons.start());
	// Select's room for its bar (or a short filter, an icon added live) can make the page just
	// taller than the window: the scrollbar keeps its place, so the tiles never move sideways
	onMount(() => keepScrollbarPlace());
	onDestroy(() => {
		icons.stop();
		tagList.stop();
		notices.destroy();
	});

	/** Whether PocketBase has icon tags (migration 11): without, no tags anywhere. */
	const tagsOn = $derived(hasTags(icons.items));
	const tagIndex = $derived(indexTags(tagList.items));

	// --- The filter and the view (see #lib/icons/browse.ts) ----------------------------------

	let filter: IconFilter = $state.raw({ ...NO_FILTER });
	/** What the grid shows: made when the filter changes, then it only grows or marks. */
	let view: IconView | null = $state.raw(null);
	let limit = $state(PAGE);
	/**
	 * The top-level tag whose sub-tags have a second row of chips: set with each new view (a
	 * sub-tag added meanwhile doesn't add a row, which would push the grid down).
	 */
	let subRowOf: string | null = $state(null);

	/** The filter as the view uses it: no tag without tags. */
	const applied = (wanted: IconFilter): IconFilter =>
		tagsOn || wanted.tag === null ? wanted : { ...wanted, tag: null };

	const shown = $derived(
		view ? viewTiles(view, icons.items, tagIndex) : { tiles: [], shown: 0, changed: 0 }
	);
	const rendered = $derived(shown.tiles.slice(0, limit));
	const facets = $derived(countFacets(icons.items, applied(filter), tagIndex));

	/**
	 * After the tags changed: when the chosen tag (or the one with the second row) was deleted, here
	 * or in another window, back to every tag, with a fresh view (nothing is left to show under it).
	 */
	function leaveGoneTags() {
		const index = indexTags(tagList.items);
		const gone = (id: string | null) => !!id && id !== NO_TAGS && !index.byId.has(id);
		if (!gone(filter.tag) && !gone(subRowOf)) return;
		filter = { ...filter, tag: gone(filter.tag) ? null : filter.tag };
		remake();
	}

	let toolbar: HTMLElement | undefined = $state();
	let grid: HTMLElement | undefined = $state();

	/** A fresh view for the filter: from its first tiles, with the grid's top in sight. */
	async function remake() {
		const wanted = applied(filter);
		view = makeView(icons.items, wanted, tagIndex);
		subRowOf = subRowFor(tagIndex, wanted.tag);
		limit = PAGE;
		await tick();
		if (!toolbar || !grid) return;
		const below = toolbar.getBoundingClientRect().bottom + 8;
		const top = grid.getBoundingClientRect().top;
		if (top < below) window.scrollBy({ top: top - below, behavior: 'instant' });
	}

	function setFilter(change: Partial<IconFilter>) {
		filter = { ...filter, ...change };
		remake();
	}

	/**
	 * Shows more tiles as the end of the grid comes near (and again while it is still near), but
	 * only while that end is still below the window: once "Show more" is on screen (say after the
	 * End key), it waits to be pressed. Tiles added then would push it away and come under the
	 * finger about to tap it.
	 */
	function moreWhenNear(node: HTMLElement) {
		void limit; // a new observer after each page: it reports at once if the end is still near
		// A report queued before a new view (or the next page) can still come after disconnect():
		// only the current observer's count
		let current = true;
		const observer = new IntersectionObserver(
			(entries) => {
				const near = entries.some(
					(entry) => entry.isIntersecting && entry.boundingClientRect.top >= window.innerHeight
				);
				if (current && near) limit += PAGE;
			},
			{ rootMargin: '800px 0px' }
		);
		observer.observe(node);
		return () => {
			current = false;
			observer.disconnect();
		};
	}

	// --- Use switches (the pills) ------------------------------------------------------------

	const pending = new SvelteSet<string>();
	const busyFields = (id: string): UseField[] =>
		USES.map((use) => use.field).filter((field) => pending.has(`${id}:${field}`));

	/** Saves some of an icon's switches; the pills change right away and back if it fails. */
	async function saveSwitches(
		icon: IconRecord,
		changes: Partial<Record<UseField, boolean>>,
		done: (saved: IconRecord) => void
	) {
		const fields = Object.keys(changes) as UseField[];
		const keys = fields.map((field) => `${icon.id}:${field}`);
		if (fields.length === 0 || keys.some((key) => pending.has(key))) return;
		for (const key of keys) pending.add(key);
		const before = icons.find(icon.id) ?? icon;
		icons.upsert({ ...before, ...changes });
		try {
			const saved = await updateIcon(icon.id, changes);
			icons.upsert(saved);
			done(saved);
		} catch (error) {
			const problem = describeError(error, `change ${icon.name}`, ICON_ERRORS);
			const current = icons.find(icon.id);
			if (problem.notFound) icons.remove(icon.id);
			else if (current) {
				const undone = Object.fromEntries(fields.map((field) => [field, before[field]]));
				icons.upsert({ ...current, ...undone });
			}
			notices.show({ text: problem.message, tone: 'error' });
		} finally {
			for (const key of keys) pending.delete(key);
		}
	}

	function setSwitch(icon: IconRecord, field: UseField, value: boolean, undoable = true) {
		const current = icons.find(icon.id) ?? icon;
		// Guest buttons show the picture: turning Guests on for an icon without one asks for one
		// (guests who pick it would otherwise show the default picture).
		if (field === 'for_guests' && value && !current.image) {
			openEdit(current, { for_guests: true }, true);
			return;
		}
		saveSwitches(icon, { [field]: value }, (saved) =>
			notices.show({
				text: switchMessage(saved, field),
				tone: 'success',
				undo: undoable ? () => setSwitch(saved, field, !value, false) : undefined
			})
		);
	}

	/** "Turn off instead" (in the delete dialog): every switch off, with Undo. */
	function turnOff(icon: IconRecord) {
		const current = icons.find(icon.id) ?? icon;
		const changes = allOff(current);
		const fields = Object.keys(changes) as UseField[];
		if (fields.length === 0) {
			// Turned off meanwhile (say in another window): nothing to send.
			notices.show({ text: turnedOffMessage(current.name, fields), tone: 'success' });
			return;
		}
		const turnBackOn = (saved: IconRecord) =>
			saveSwitches(saved, Object.fromEntries(fields.map((field) => [field, true])), (back) =>
				notices.show({ text: `${back.name} is turned on again.`, tone: 'success' })
			);
		saveSwitches(current, changes, (saved) =>
			notices.show({
				text: turnedOffMessage(saved.name, fields),
				tone: 'success',
				undo: () => turnBackOn(saved)
			})
		);
	}

	// --- Add / edit / delete -----------------------------------------------------------------

	// Each opening of a dialog gets a new session number, so it starts with fresh content.
	let formOpen = $state(false);
	let formSession = $state(0);
	let editing: IconRecord | null = $state.raw(null);
	let formPreset: Partial<IconFormValues> = $state.raw({});
	let pictureNeeded = $state(false);

	/** Where focus goes when a dialog closes (see FocusReturn): the tile, or a neighbour's. */
	const focus = new FocusReturn({
		row: (id) => `li[data-icon="${id}"] [data-edit]`,
		group: () => '[data-add-icon]',
		fallback: '[data-add-icon]'
	});
	function rememberFocus(icon: IconRecord | null) {
		const tiles = shown.tiles.filter((tile) => tile.icon);
		focus.remember(icon ? withNeighbours(tiles, icon.id) : [], null);
	}

	function openAdd(preset: Partial<IconFormValues> = {}) {
		rememberFocus(null);
		editing = null;
		formPreset = preset;
		pictureNeeded = false;
		formSession++;
		formOpen = true;
	}

	function openEdit(icon: IconRecord, preset: Partial<IconFormValues> = {}, needsPicture = false) {
		rememberFocus(icon);
		editing = icon;
		formPreset = preset;
		pictureNeeded = needsPicture;
		formSession++;
		formOpen = true;
	}

	function onSaved(icon: IconRecord, outcome: SaveOutcome) {
		formOpen = false;
		if (outcome === 'unchanged') {
			// `icon` is the copy the form started with: keep the list's (maybe newer) record.
			notices.show({ text: `No changes to save for ${icon.name}.`, tone: 'success' });
			return;
		}
		icons.upsert(icon);
		if (outcome === 'created') {
			// First in the grid, where it is seen (it moves to its place with the next view).
			if (view) view = placeFirst(view, icon);
			focus.ids = [icon.id];
		}
		notices.show({
			text: outcome === 'created' ? `Added ${icon.name}.` : `Saved ${icon.name}.`,
			tone: 'success'
		});
	}

	let deleteOpen = $state(false);
	let deleteSession = $state(0);
	let deleteTarget: IconRecord | null = $state.raw(null);

	function openDelete(icon: IconRecord) {
		rememberFocus(icon);
		deleteTarget = icon;
		deleteSession++;
		deleteOpen = true;
	}

	/** The edit form's Delete: its dialog closes, the delete dialog asks. */
	function deleteFromForm(icon: IconRecord) {
		formOpen = false;
		openDelete(icons.find(icon.id) ?? icon);
	}

	function onDeleted(icon: IconRecord, uses: UseCounts | null, alreadyGone: boolean) {
		icons.remove(icon.id);
		if (view) view = dropFromView(view, [icon.id]);
		selected.delete(icon.id);
		deleteOpen = false;
		const parts = uses ? usageParts(uses) : [];
		notices.show({
			text: alreadyGone
				? `${icon.name} had already been deleted (in another window).`
				: parts.length > 0
					? `Deleted ${icon.name}. It was used by ${joinWords(parts)}.`
					: `Deleted ${icon.name}.`,
			tone: 'success'
		});
	}

	function onTurnOff(icon: IconRecord) {
		deleteOpen = false;
		turnOff(icon);
	}

	// --- Select several ----------------------------------------------------------------------

	let selecting = $state(false);
	const selected = new SvelteSet<string>();
	/** The last tile clicked while selecting: Shift-click selects everything from it. */
	let anchor: string | null = null;
	const selectedIcons = $derived(
		selected.size === 0 ? [] : icons.items.filter((icon) => selected.has(icon.id))
	);
	const hiddenSelected = $derived(
		selectedIcons.filter((icon) => !view?.inView.has(icon.id)).length
	);
	const shownIds = () => shown.tiles.filter((tile) => tile.icon).map((tile) => tile.id);

	let bulkProgress = $state('');
	let bulkResult = $state('');
	let failures: Failure[] = $state.raw([]);
	let bulkHeight = $state(0);

	function toggleSelecting() {
		if (selecting) stopSelecting();
		else selecting = true;
	}

	function stopSelecting() {
		selecting = false;
		selected.clear();
		anchor = null;
		bulkResult = '';
		failures = [];
	}

	function selectTile(id: string, range: boolean) {
		const ids = range && anchor ? shownIds() : [];
		const from = ids.indexOf(anchor ?? '');
		const to = ids.indexOf(id);
		const on = !selected.has(id);
		if (from >= 0 && to >= 0)
			for (const each of ids.slice(Math.min(from, to), Math.max(from, to) + 1))
				if (on) selected.add(each);
				else selected.delete(each);
		else if (on) selected.add(id);
		else selected.delete(id);
		anchor = id;
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !selecting || event.defaultPrevented) return;
		if (formOpen || deleteOpen || bulkDeleteOpen || tagOpen || manageOpen) return;
		// Escape in a search with text clears it (the browser does); the next one stops selecting.
		const target = event.target;
		if (target instanceof HTMLInputElement && target.type === 'search' && target.value) return;
		stopSelecting();
	}

	/** One icon's part of a bulk change. */
	interface BulkJob {
		icon: IconRecord;
		/** What to send. */
		changes: IconChanges;
		/** The change made to the icon on the page right away. */
		apply: (icon: IconRecord) => IconRecord;
		/** Taking it back on the page, when the save fails. */
		revert: (icon: IconRecord) => IconRecord;
		/** The pills busy meanwhile. */
		fields?: readonly UseField[];
	}

	/**
	 * Saves changes to several icons, a few at a time: the tiles change right away, and the ones
	 * that fail change back and are listed in the bar.
	 */
	async function bulkUpdate(action: string, jobs: readonly BulkJob[]): Promise<IconRecord[]> {
		failures = [];
		bulkResult = '';
		if (jobs.length === 0) return [];
		const busy = jobs.flatMap(({ icon, fields = [] }) =>
			fields.map((field) => `${icon.id}:${field}`)
		);
		for (const key of busy) pending.add(key);
		icons.upsertMany(jobs.map(({ icon, apply }) => apply(icons.find(icon.id) ?? icon)));
		bulkProgress = progressText(action, 0, jobs.length);
		const outcomes = await runLimited(
			jobs,
			BULK_CONCURRENCY,
			({ icon, changes }) => updateIcon(icon.id, changes),
			(done, total) => (bulkProgress = progressText(action, done, total))
		);
		const saved: IconRecord[] = [];
		const undone: IconRecord[] = [];
		const gone: string[] = [];
		const failed: Failure[] = [];
		for (const outcome of outcomes) {
			if (outcome.ok) {
				saved.push(outcome.value);
				continue;
			}
			const { icon, revert } = outcome.item;
			const problem = describeError(outcome.error, `change ${icon.name}`, ICON_ERRORS);
			failed.push({ id: icon.id, message: problem.message });
			const current = icons.find(icon.id);
			if (problem.notFound) gone.push(icon.id);
			else if (current) undone.push(revert(current));
		}
		icons.upsertMany([...saved, ...undone]);
		icons.removeMany(gone);
		for (const key of busy) pending.delete(key);
		bulkProgress = '';
		failures = failed;
		return saved;
	}

	/** Guests on, Calendar off, …: for the selected icons, or for `only` (Undo). */
	async function bulkSwitch(field: UseField, value: boolean, only?: readonly IconRecord[]) {
		const targets = (only ?? selectedIcons).map((icon) => icons.find(icon.id) ?? icon);
		const plan = planSwitch(targets, field, value);
		const saved = await bulkUpdate(
			switchActionLabel(field, value),
			plan.change.map((icon) => ({
				icon,
				changes: { [field]: value },
				apply: (current) => ({ ...current, [field]: value }),
				revert: (current) => ({ ...current, [field]: !value }),
				fields: [field]
			}))
		);
		bulkResult = switchResultText(plan, saved.length, plan.change.length - saved.length);
		notices.show({
			text: bulkResult,
			tone: saved.length < plan.change.length ? 'error' : 'success',
			undo: !only && saved.length > 0 ? () => bulkSwitch(field, !value, saved) : undefined
		});
	}

	// --- Tags: add or remove one for the selected icons, Manage tags ---------------------------

	let tagOpen = $state(false);
	let tagSession = $state(0);
	let tagMode: 'add' | 'remove' = $state('add');
	/** The selected icons when the dialog opened. */
	let tagTargets: IconRecord[] = $state.raw([]);
	let tagForm: ReturnType<typeof BulkTagForm> | undefined = $state();

	function openTag(mode: 'add' | 'remove') {
		tagMode = mode;
		tagTargets = selectedIcons;
		tagSession++;
		tagOpen = true;
	}

	/** A teacher's own tag, made in a dialog ("Add tag", Manage tags): in the list at once. */
	async function createTag(name: string, parent: string): Promise<IconTag> {
		const tag = await createIconTag(name, parent);
		tagList.upsert(tag);
		return tag;
	}

	/**
	 * Adds a tag to the selected icons, or takes it off ("tags+" / "tags-": nothing else of
	 * theirs changes); `only`: these icons (Undo). Undo does the opposite for the icons changed.
	 */
	async function bulkTag(mode: 'add' | 'remove', tagId: string, only?: readonly IconRecord[]) {
		tagOpen = false;
		const label = tagLabel(tagIndex, tagId) || 'the tag';
		const targets = (only ?? tagTargets).map((icon) => icons.find(icon.id) ?? icon);
		const plan = planTag(targets, mode, tagId);
		const add = mode === 'add';
		const on = (current: IconRecord) => ({ ...current, tags: withTag(tagsOf(current), tagId) });
		const off = (current: IconRecord) => ({
			...current,
			tags: withoutTag(tagsOf(current), tagId)
		});
		const saved = await bulkUpdate(
			tagActionLabel(mode, label),
			plan.change.map((icon) => ({
				icon,
				changes: { [add ? 'tags+' : 'tags-']: [tagId] },
				apply: add ? on : off,
				revert: add ? off : on
			}))
		);
		const failed = plan.change.length - saved.length;
		bulkResult = only
			? add
				? `Put “${label}” back on ${iconCount(saved.length)}.`
				: `Took “${label}” off ${iconCount(saved.length)} again.`
			: tagResultText(plan, label, saved.length, failed);
		notices.show({
			text: bulkResult,
			tone: failed > 0 ? 'error' : 'success',
			undo:
				!only && saved.length > 0 ? () => bulkTag(add ? 'remove' : 'add', tagId, saved) : undefined
		});
	}

	let manageOpen = $state(false);
	let manageSession = $state(0);

	function openManage() {
		manageSession++;
		manageOpen = true;
	}

	async function renameTag(tag: IconTag, name: string): Promise<IconTag> {
		const saved = await renameIconTag(tag.id, name);
		tagList.upsert(saved);
		return saved;
	}

	/**
	 * Deletes a tag. PocketBase deletes its sub-tags and takes them off every icon (other windows
	 * hear of each icon); this page does the same to its lists at once. The tiles stay where they
	 * are (marked when they no longer match).
	 */
	async function deleteTag(tag: IconTag) {
		const ids = [tag.id, ...(tagIndex.children.get(tag.id) ?? []).map((sub) => sub.id)];
		try {
			await deleteIconTag(tag.id);
		} catch (error) {
			if (!describeError(error, 'delete the tag').notFound) throw error;
		}
		tagList.removeMany(ids);
		const changed = icons.items.filter((icon) => ids.some((id) => hasTag(icon, id)));
		icons.upsertMany(
			changed.map((icon) => ({
				...icon,
				tags: tagsOf(icon).filter((id) => !ids.includes(id))
			}))
		);
		leaveGoneTags();
	}

	let bulkDeleteOpen = $state(false);
	let bulkDeleteSession = $state(0);
	let bulkDeleteTargets: IconRecord[] = $state.raw([]);
	let bulkDelete: ReturnType<typeof BulkDeleteConfirm> | undefined = $state();

	function openBulkDelete() {
		bulkDeleteTargets = selectedIcons;
		bulkDeleteSession++;
		bulkDeleteOpen = true;
	}

	function onBulkDeleted(outcomes: DeleteOutcome[], uses: UseCounts | null) {
		bulkDeleteOpen = false;
		const gone = outcomes.filter((outcome) => outcome.ok).map((outcome) => outcome.item.id);
		icons.removeMany(gone);
		if (view) view = dropFromView(view, gone);
		for (const id of gone) selected.delete(id);
		failures = outcomes.flatMap((outcome) =>
			outcome.ok
				? []
				: [
						{
							id: outcome.item.id,
							message: describeError(outcome.error, `delete ${outcome.item.name}`, ICON_ERRORS)
								.message
						}
					]
		);
		const parts = uses ? usageParts(uses) : [];
		bulkResult = [
			`Deleted ${iconCount(gone.length)}.`,
			parts.length > 0 ? `They were used by ${joinWords(parts)}.` : '',
			failures.length > 0 ? `${iconCount(failures.length)} couldn't be deleted (see the list).` : ''
		]
			.filter(Boolean)
			.join(' ');
		notices.show({ text: bulkResult, tone: failures.length > 0 ? 'error' : 'success' });
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div
	class="mx-auto max-w-[96rem] space-y-4 px-4 pt-10"
	style="padding-bottom: {selecting ? bulkHeight + 32 : 112}px"
>
	<EditorHeader
		title="Icons"
		description="Pictures with a name: guests pick one when they check in, and calendar days can show one."
		live={icons.status === 'ready' ? icons.live : null}
	>
		{#snippet actions()}
			<button
				type="button"
				class="btn preset-filled-primary-500 px-5 py-3 text-lg"
				disabled={icons.status !== 'ready'}
				data-add-icon
				onclick={() => openAdd()}
			>
				<ImagePlus class="size-6" aria-hidden="true" />
				Add icon
			</button>
		{/snippet}
	</EditorHeader>

	{#if icons.status === 'ready' && icons.live === 'offline'}
		<OfflineNotice />
	{/if}

	{#if icons.status === 'loading'}
		<LoadingCard text="Loading icons…" />
	{:else if icons.status === 'error'}
		<LoadErrorCard
			title="Can't load the icons"
			message={icons.loadError}
			retrying={icons.retrying}
			onRetry={icons.load}
		/>
	{:else if icons.items.length === 0}
		<section class="card bg-surface-50-950 space-y-4 p-8 text-center shadow-lg">
			<h2 class="h3">No icons yet</h2>
			<p>
				An icon is a picture with a name. Guests who visit the class pick one when they check in,
				and calendar days can show one.
			</p>
			<div class="flex flex-wrap justify-center gap-3">
				{#each USES as use, index (use.key)}
					<button
						type="button"
						class="btn {index === 0
							? 'preset-filled-primary-500'
							: 'preset-tonal-primary'} px-5 py-3 text-lg"
						onclick={() => openAdd({ [use.field]: true })}
					>
						<Plus class="size-6" aria-hidden="true" />
						{use.addLabel}
					</button>
				{/each}
			</div>
		</section>
	{:else}
		<div bind:this={toolbar} class="sticky top-0 z-30">
			<IconToolbar
				{filter}
				{facets}
				{tagsOn}
				tags={tagIndex}
				{subRowOf}
				shown={shown.shown}
				changed={shown.changed}
				filtered={isFiltered(filter)}
				{selecting}
				onFilter={setFilter}
				onClear={() => {
					filter = { ...NO_FILTER, sort: filter.sort };
					remake();
				}}
				onUpdate={remake}
				onSelect={toggleSelecting}
				onManageTags={openManage}
			/>
		</div>

		{#if shown.tiles.length === 0}
			<section class="card bg-surface-50-950 space-y-3 p-8 text-center" data-no-results>
				<p>No icons match{filter.query.trim() ? ` “${filter.query.trim()}”` : ''}.</p>
				<button
					type="button"
					class="btn preset-tonal px-4 py-2"
					onclick={() => {
						filter = { ...NO_FILTER, sort: filter.sort };
						remake();
					}}
				>
					Clear filters
				</button>
			</section>
		{/if}
		<ul
			bind:this={grid}
			class="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3"
			aria-label="Icons"
			data-icon-grid
		>
			{#each rendered as tile (tile.id)}
				<IconTile
					icon={tile.icon}
					id={tile.id}
					stale={tile.stale}
					busy={busyFields(tile.id)}
					{selecting}
					selected={selected.has(tile.id)}
					onToggle={(field, value) => {
						if (tile.icon) setSwitch(tile.icon, field, value);
					}}
					onOpen={() => {
						if (tile.icon) openEdit(tile.icon);
					}}
					onSelect={(range) => selectTile(tile.id, range)}
				/>
			{/each}
		</ul>
		{#if limit < shown.tiles.length}
			<div class="flex justify-center py-4" {@attach moreWhenNear} data-show-more>
				<button type="button" class="btn preset-tonal px-5 py-2" onclick={() => (limit += PAGE)}>
					Show more ({(shown.tiles.length - limit).toLocaleString('en-US')} more)
				</button>
			</div>
		{/if}
	{/if}
</div>

{#if selecting}
	<BulkBar
		count={selectedIcons.length}
		hidden={hiddenSelected}
		shown={shown.shown}
		{tagsOn}
		progress={bulkProgress}
		result={bulkResult}
		{failures}
		bind:height={bulkHeight}
		onSelectAll={() => {
			for (const id of shownIds()) selected.add(id);
		}}
		onClear={() => selected.clear()}
		onSwitch={bulkSwitch}
		onTag={openTag}
		onDelete={openBulkDelete}
		onDismissFailures={() => (failures = [])}
		onDone={stopSelecting}
	/>
{/if}

<IconFormDialog
	open={formOpen}
	session={formSession}
	icon={editing}
	icons={icons.items}
	preset={formPreset}
	{pictureNeeded}
	{tagsOn}
	tags={tagList.items}
	onCreateTag={createTag}
	{onSaved}
	onClose={() => (formOpen = false)}
	onDelete={deleteFromForm}
	finalFocusEl={focus.target}
/>

<DeleteIconDialog
	open={deleteOpen}
	session={deleteSession}
	icon={deleteTarget}
	onClose={() => (deleteOpen = false)}
	{onDeleted}
	{onTurnOff}
	finalFocusEl={focus.target}
/>

<EditorDialog
	open={tagOpen}
	session={tagSession}
	onClose={() => (tagOpen = false)}
	canClose={() => !(tagForm?.dismiss() ?? false)}
	initialFocusEl={() =>
		document.querySelector<HTMLElement>('[data-bulk-tag-form] [data-tag-search]')}
	class="max-w-lg"
>
	<BulkTagForm
		bind:this={tagForm}
		mode={tagMode}
		icons={tagTargets}
		tags={tagList.items}
		onCreate={createTag}
		onChoose={(tagId) => bulkTag(tagMode, tagId)}
		onCancel={() => (tagOpen = false)}
	/>
</EditorDialog>

<ManageTagsDialog
	open={manageOpen}
	session={manageSession}
	tags={tagList.items}
	icons={icons.items}
	onCreate={createTag}
	onRename={renameTag}
	onDelete={deleteTag}
	onClose={() => (manageOpen = false)}
/>

<EditorDialog
	open={bulkDeleteOpen}
	session={bulkDeleteSession}
	onClose={() => (bulkDeleteOpen = false)}
	canClose={() => bulkDelete?.canClose() ?? true}
	role="alertdialog"
	class="max-w-xl"
>
	{#if bulkDeleteTargets.length > 0}
		<BulkDeleteConfirm bind:this={bulkDelete} icons={bulkDeleteTargets} onDeleted={onBulkDeleted} />
	{/if}
</EditorDialog>

<NoticeBar {notices} bottom={selecting ? bulkHeight + 8 : 16} />
