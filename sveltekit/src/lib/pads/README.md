# Answer pads: the shared core (`#lib/pads`)

What the board's Feelings screen and the pad (`/pad`) build on. Use these modules as they are;
if one doesn't do what you need, say so rather than editing it (they are the core stream's, and
the other side uses them too). The design is `/var/tmp/mmplan/pads-design.md` (appendix C-F),
the owner's decisions `/var/tmp/mmplan/pads-decisions.md`.

| File                                   | What                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| `protocol.ts`                          | types, keys, who is invited, what a tap does, where an answer is drawn (pure)    |
| `feelings.ts`                          | the nine feelings, `LOTS_OF_FEELINGS_FROM = 4`, the Feelings question            |
| `answers.ts`                           | requests and the save queue (`answerQueue`); normally used through `LiveAnswers` |
| `liveAnswers.svelte.ts`                | today's answers, loaded and live, and taps (board and pad)                       |
| `padQuestion.svelte.ts`                | publishing a question to the pads from a presenter screen (board only)           |
| `ui/tapGuard.ts`                       | the 0.4 s double-tap rule                                                        |
| `pocketbase/pb_hooks/answers_check.js` | the server check (and its own copy of the nine ids)                              |

## The data

- **`answers`** (migration `1795344911_answer_pads.js`): one row per answerer per question per day.
  `{ date, question, person, guest, value, round, by }`. Exactly one of `person` (a student or
  teacher) and `guest` (a guest's check-in, `guest_dailies`) is set. `value` is
  `{ choices: ['happy', 'tired'] }` (the order picked, no repeats, 1 to 9) or `null` (no answer:
  every pick taken off). Never deleted by the app: a row goes with its person, or with the
  guest's check-in when it is taken back (both cascade; the live `delete` event comes either
  before or after the check-in's own). `by`: `'board' | 'helper' | 'self'`.
- **`class_dailies.pads`** (`PadsColumn`): `now` (the question the pads show, or null) and
  `revealed[key]` (the eye). Written only by presenters, through `padQuestion`. Pads read it
  with `findClassDaily` (never `getClassDaily`, which would create the record) and
  `openQuestion(classDaily, today)`.
- **The server refuses** (400): a value that isn't null or `{choices, colors?}`, more than 9 ids,
  a repeat, an id that isn't one of the nine for `feelings`, both or neither of person and
  guest, a guest answer whose date isn't its check-in's, and an update that changes date,
  question, person or guest. The core never sends any of these.

## `protocol.ts`

Types: `PadQuestion` (what `pads.now` holds), `PadQuestionSpec` (a question without `round`,
`screen`, `at`), `PadChoice`, `PadsColumn`, `AnswerValue`, `AnswerRecord`, `AnswerBy`,
`Answerer` (`{ person }` or `{ guest }`), `AnswererKey` (`'p:<person id>' | 'g:<check-in id>'`).

| Helper                                                                                              | Gives                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `answererKey(a)`, `rowKey(row)`, `identityOf(a)`                                                    | the key every map uses; a row's key; `{ person, guest }` to save                                                                                                                                                                                                                                                  |
| `invitedAnswerers(who, people, dailyMap, guestDailies)`                                             | who is invited, in board order: present students, present teachers (each group: the present ones, or while nobody is marked present, everyone not marked absent), then every guest checked in today in check-in order. `people` = everyone (the board: `[...peopleById.values()]`), `guestDailies` = today's only |
| `guestAnswerers(guestDailies, peopleById)`                                                          | just the guests (also "Guests today" in "Who are you?")                                                                                                                                                                                                                                                           |
| `listedPeople(people, dailyMap)`                                                                    | "Who are you?": `{ students, teachers, away }` (never guests; `away` = marked absent)                                                                                                                                                                                                                             |
| `findAnswerer(invited, key)`                                                                        | the invited answerer with that key (a pad: "can this answerer save?")                                                                                                                                                                                                                                             |
| `answererLook(a, peopleById, icons, thumb?)`                                                        | `{ key, name, picture, kind }`, drawn as Welcome does (`thumb`: `SMALL_PICTURE` for rows, bars, pockets)                                                                                                                                                                                                          |
| `askFor(q, name)`                                                                                   | "How does Arthur feel today?"                                                                                                                                                                                                                                                                                     |
| `currentAnswers(rows, key, round)`                                                                  | `Map<AnswererKey, AnswerValue>` from rows (no-answer rows left out). Usually `LiveAnswers.current` instead                                                                                                                                                                                                        |
| `togglePick(value, id, q)`                                                                          | the value after a tap (`null` when the last pick comes off). Usually `LiveAnswers.toggle` instead                                                                                                                                                                                                                 |
| `pocketsOf(value, q)`, `inLots(value, q)`                                                           | where the board draws one answerer: their faces (1 to 3 picks), or `[LOTS_POCKET]` (4 or more)                                                                                                                                                                                                                    |
| `tally(answers, invited, q)`                                                                        | `Map<pocket, Answerer[]>`: every face in order, then `LOTS_POCKET`; a tile's number is `.get(id)?.length ?? 0`                                                                                                                                                                                                    |
| `notAnswered(invited, answers)`                                                                     | the pictures without a check; where the Helper's Next → goes                                                                                                                                                                                                                                                      |
| `picksOf(value)`, `hasPicks(value)`, `newest(a, b)`                                                 | small utilities                                                                                                                                                                                                                                                                                                   |
| `checkQuestion(x)`, `validQuestion(x)`                                                              | is `pads.now` showable; `{ ok: false, newer: true }` means a newer version (the pad reloads once, at most every 5 min)                                                                                                                                                                                            |
| `openQuestion(classDaily, today)`, `padsColumn(raw)`, `isRevealed(pads, key)`, `roundOf(pads, key)` | reading `class_dailies.pads` safely (anything malformed is dropped)                                                                                                                                                                                                                                               |
| `drawnLayout(q)`                                                                                    | `'faces'`, `'yesno'` (the Question of the Day), or `'tiles'` for a layout this version doesn't draw                                                                                                                                                                                                               |
| `COLOR_CSS[token]`                                                                                  | the colour a choice's `color` is drawn in, the same on the board and the pads                                                                                                                                                                                                                                     |

Constants: `LOTS_POCKET` (`'*lots'`, never a choice id), `MAX_PICKS` (9), `PADS_VERSION`.

## `feelings.ts`

`FEELINGS` (the nine, in order: `{ id, label, color, picture: '/feelings/<id>.svg' }`; zones
green, yellow, blue, red), `FEELING_IDS`, `FEELINGS_KEY` (`'feelings'`), `FEELINGS_QUESTION`
(a `PadQuestionSpec`: `kind: 'many'`, `layout: 'faces'`, `lots: { from: 4, label: 'A lot of
Feelings!' }`, `who: 'present'`, `hint: 'Tap every feeling you feel.'`),
`LOTS_OF_FEELINGS_FROM` (4), `LOTS_OF_FEELINGS_LABEL`, `LOTS_OF_FEELINGS_PICTURE`
(`'/feelings/lots.svg'`). They are readonly by type: copy before putting one in `$state`.

Read the threshold from the question you have (`q.lots`), not from the constant: on a pad, that
is the published `pads.now`.

## `liveAnswers.svelte.ts`: `LiveAnswers`

```ts
// in a component's <script> (starts on mount, stops with the component):
const answers = liveAnswers({ date }); // the presenter's classDaily.date, or the pad's today
// or: const answers = new LiveAnswers({ date }); onMount(() => answers.start());
```

| Member                                         |                                                                                                                                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`                                       | `'loading' \| 'live' \| 'offline' \| 'noCollection'` (no migration: say "Feelings answers aren't set up on this server yet")                                                             |
| `ready`                                        | loaded once and the collection exists: pass it to `padQuestion`                                                                                                                          |
| `loaded`, `rows`                               | first load done; today's rows by id (replaced on every change)                                                                                                                           |
| `current(key, round)`                          | `Map<AnswererKey, AnswerValue>` as this device shows it: the live rows with this device's own taps on top (shown at once). Use with `tally` / `notAnswered` in a `$derived`              |
| `valueOf(key, answerer)`                       | one answerer's set (null: no answer): the sheet and the pad ring these                                                                                                                   |
| `toggle({ question, answerer, choiceId, by })` | a tap: picks or takes off, shows at once, saves through the queue; returns the new set. `question` is the PadQuestion (needs `key`, `kind`, `choices`, `round`). Run the tap guard first |
| `isPending(key, answerer)`                     | a tap of this device not saved yet (the pad's small dot)                                                                                                                                 |
| `unsentSince`                                  | since when (`Date.now()`) a set hasn't reached PocketBase, or null: show adults "Not connected…" once it is 10 s ago                                                                     |
| `isGone(key)`                                  | a save to this question was refused because it doesn't exist any more (deleted): the pad says "Look at the board!"                                                                       |
| `row(key, answerer)`                           | the live row                                                                                                                                                                             |
| `refetch()`, `restart()`                       | a pad's `checkLive`: load again; stop and start the live updates and load                                                                                                                |

What it does by itself: loads, follows `answers/*` live (a `delete` removes the row), retries a
failed load or subscription every 5 s, loads again when the connection comes back or the page
becomes visible, retries unsent saves (every 5 s while visible, and at once on reconnect; a
retry looks the row up first, so a correction made meanwhile wins and the unsent set is
dropped; a tap on an unsent set is sent as a retry too, and a row the retry found is shown
until the live rows have it; a row holding exactly what this device last sent is its own save
that got through after all, and later taps go on top of it), drops a set the server refuses (400) without retrying, and lets queued saves finish
after the screen is gone (the queue is module-level: → never waits).

**A deleted question:** when the server refuses a save because its question doesn't exist (a
Question of the Day deleted while the pads still showed it, with no presenter open to take it
off), `isGone(key)` turns true, and the pad (`PadLive.drawn`, which the pad page draws instead of
`shown`) says "Look at the board!" until the board publishes another question.

**After midnight** `toggle` saves nothing and reloads the page (`onDayChanged`; the presenter's
`watchDay` lets taps through while a dialog is open, so this is what keeps the board's sheet from
answering yesterday's question). The pads reload at midnight anyway.

## `padQuestion.svelte.ts` (the board)

```ts
const pad = padQuestion({
	spec: () => FEELINGS_QUESTION,
	classDaily: () => classDaily, // the presenter's live record
	write: (pads) => updateClassDailySlide('pads', pads),
	arrived: () => arrived, // +slide.svelte's flag: a person navigated here (not a load)
	ready: () => answers.ready
});
// pad.owner ('me' | 'other' | 'none'), pad.onPads (the pads show this question: the green dot),
// pad.other / pad.otherKey (another question is on the pads: "Pads are on: …" + pad.showOnPads()),
// pad.revealed (the eye, shared by every presenter), pad.setRevealed(on), pad.ready
```

It applies the publishing rules by itself (claim on arrival; adopt on a load only "no question"
or this one; release only its own when the component goes; re-claim "no question" after
0.8-1.5 s while the tab is visible; never before `ready`). Call it while the component is set up.
`PadPublisher` is the same logic without Svelte, for tests.

## `ui/tapGuard.ts`

```ts
const taps = new TapGuard();
function onFace(id: string) {
	if (!taps.tap(`face:${id}`)) return; // within 0.4 s of the last tap on this tile, or of holdAll
	answers.toggle({ question, answerer, choiceId: id, by: 'board' });
}
// when the screen changes under a finger: a new question, the Helper's next person, the sheet
// opening or closing, Show or Hide:
taps.holdAll();
```

Times, not timers (`performance.now()`): a late timer can't swallow the next real tap. Tiles
never wait for each other or for their save.

## Yes or No (the Question of the Day)

A question with `layout: 'yesno'` (`qotdQuestion` in `qotd.ts`) is drawn by these parts; Feelings
draws exactly as before (each new prop has Feelings' value as its default).

| Part                        | What                                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/ChoiceMark.svelte`      | a check for `yes`, a cross for `no` (a dot for any other choice without a picture), in the text colour: the same marks on the board, the sheet, the pads and the Helper bar |
| `ui/YesNoButtons.svelte`    | the pad's two huge buttons (Me and Helper): side by side, or one above the other on a phone held upright; a pick ringed, with "Mine!" or the person's picture and a check   |
| `ui/PromptPicture.svelte`   | `PadQuestion.picture`, small at the start of the prompt (nothing without one, or when it doesn't load)                                                                      |
| `ui/HelperBar.svelte`       | after Show, a pick without a picture shows its mark in its colour; `yesNo`: the check before Show is blue (a green one would read as Yes)                                   |
| `board/PictureRow.svelte`   | `checkColor`: the answered check's colour (the Question of the Day's is blue)                                                                                               |
| `board/AvatarPocket.svelte` | `namedLeast` (px): the names stay while the avatars can be this big (by default `POCKET_NAMED_LEAST` of `max`, as on Feelings); also `pocketLayout`'s last argument         |
| `board/YesNoColumn.svelte`  | a Yes or No column on the board: its heading and the pocket (AvatarPocket), with the count after Show                                                                       |
| `board/AnswerSheet.svelte`  | `layout="yesno"`: a big Yes and No in one row, with their marks; `label` names the choices for screen readers                                                               |
| `board/PadsRail.svelte`     | `what`: what the eye shows ("Show the answers"; Feelings: "Show the feelings")                                                                                              |

## Notes for the builders

- **Arrow keys:** every Attendance screen handles ArrowLeft / ArrowRight itself (see
  `WelcomeGuests.svelte`: `ArrowRight` → `pageRight()`). On this branch Feelings is an empty
  screen, where only the on-screen arrows work; `Feelings.svelte` must add the keys. → and ←
  are never held.
- **Reading props once:** `liveAnswers({ date: classDaily.date })` reads a prop at set-up, like
  the presenter's `todayISOString` (use `// svelte-ignore state_referenced_locally`): the date
  never changes while a page is open (it reloads at midnight).
- **Component tests** in jsdom need `vi.mock('$app/env/public', () => ({ PUBLIC_POCKETBASE_URL:
'http://pocketbase.invalid' }))`. A `LiveAnswers` takes fakes: `new LiveAnswers({ date, load,
watch, queue: new AnswerQueue({ save }), today, onDayChanged })` (see
  `liveAnswers.svelte.spec.ts`).
- **The board's lists:** `invitedAnswerers(q.who, [...peopleById.values()], personDailyMap,
guestDailies)`; the presenter already keeps them live (no new subscription). A guest leaving
  (check-in taken back) and their answer's delete can arrive in either order: `tally` and
  `notAnswered` only count invited answerers, so either one alone takes them off.
- **Pads never write `class_dailies` and never import `#lib/sounds.ts`.**
- **The empty Feelings screen** on this branch writes nothing (no `padQuestion` yet), so the
  presenter is exactly as before apart from one empty screen.
