# The Question of the Day slide (`qotd-slide`)

The presenter's third slide, after the Calendar (`SLIDES = ['attendance', 'calendar', 'question']`
in `#lib/slides/order.ts`: indexes 0 and 1 don't move). The spec is `/var/tmp/mmplan/qotd-spec.md`
(Q5, Q6); the data it reads is `#lib/videos-and-questions.md`, the answer pads' core
`#lib/pads/README.md`.

| File                      | What                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `+slide.svelte`           | the slide: its two pages, the day's pick (`class_dailies.question`), Random / Find / Change question, the arrows |
| `QuestionStart.svelte`    | page 0 before a question is picked (or after it was deleted): "Random question", "Find a question"               |
| `QuestionFind.svelte`     | Find, on the slide: every question (seasonal ones too), its thumbnail and when it was asked; a tap picks         |
| `QuestionThumb.svelte`    | a question's small picture in Find (its picture, its video's YouTube thumbnail, or an icon; never broken)        |
| `QuestionBoard.svelte`    | page 0 with a question: the text, its media, the picture row, Yes / No columns, the rail, the sheet, the pads    |
| `QuestionMedia.svelte`    | the question's picture or YouTube clip (start/end), with the "open on YouTube" button and the focus given back   |
| `ChangeQuestion.svelte`   | the small "Change question" control (Random again / Find), bottom left                                           |
| `ConfirmChange.svelte`    | "Bluey and 5 others answered this one. Change it?"                                                               |
| `FollowUp.svelte`         | page 1: "Do more people say Yes or No?" with the counting screens' boxes                                         |
| `questionSlide.ts`        | pure: `randomFor`, `changeLine`, `questionTextSize`, `followUpSolved`; the board's `YES_NO_*` sizes              |
| `liveQuestions.svelte.ts` | the questions, live (a LiveList), and `missing` (no migration 9)                                                 |
| `#lib/slides/math/*`      | the counting screens' shared parts (`MathBox`, `MathLabel`, `MathGroup`, `math.ts`), also How Many People?'s     |

## How it behaves

- **The day's state** is `class_dailies.question` (`QuestionDay`): `id` (today's question), `asked`
  (every pick today), `page` (0 or 1, the screen's own place, like the Calendar's), `followUp`
  (page 1's guesses) and `askedBefore` (each pick's `last_asked` from before today). A pick merges
  `pickQuestion(day, id, { lastAsked, today })` into it. Every presenter follows it live.
- **The dates (`last_asked`)**: while the slide is open, each question picked today gets what
  `lastAskedWanted` says (`markAsked`): today for today's question, or one someone answered; and
  for one changed for another before anyone answered (a Random pick rejected at once), its date
  from before, so it isn't "Asked today" and keeps its place in random picks (Random again still
  leaves it out today: it is in `asked`). It is saved until PocketBase has it: a save that
  couldn't reach PocketBase says so in the banner ("The date this question was asked wasn't
  saved: … It will be saved as soon as PocketBase is back.") and is sent again 5 s later, and
  whenever the questions load again. Every presenter on the slide does the same.
- **Random** (`randomFor`): `pickRandom` over the questions in random picks, never the one on the
  slide or one picked earlier today while there is another. **Find** searches every question.
- **Change question** asks first when someone answered the question on the slide; the old answers
  stay under their key, and the new question starts empty and hidden (its own `revealed`). The
  confirm (like the sheet and Find) stays under the slide's arrows: a tap on → or ← pages at once.
  Random again's line ("No other question is in random picks.") goes with the question it was said
  for (changed on another presenter, or deleted).
- **The pads**: `QuestionBoard` publishes `qotdQuestion(question, smallPicture)` with `padQuestion`
  while it is shown. The slide draws one board per question (`{#key question.id}`), so a new question
  is a new publisher: the old one releases its own question, the new one claims (a pick on this
  screen, or arriving here by an arrow: onto the slide, or back to page 0) or adopts (a load, or
  a question picked on another presenter: that one keeps the pads). On page 1, or with no
  question, nothing is published: the pads say "Look at the board!".
- **Sizes**: after Show the Yes and No columns draw their avatars big (`YES_NO_AVATAR`: 108 px on
  the TV, about twice Feelings'; names as big as the picture row's, kept while the avatars can be
  52 px), and the picture row keeps its size, so the children find themselves from the carpet.
  Before Show each answered picture gets a blue check (the Helper bar's too): a green one would
  look like Yes.
- **Show**: the rail's eye, per question (`pads.revealed['qotd:<id>']`). Opening page 1 turns it on,
  once per visit. With no question picked, or today's deleted, page 1 says "Pick a question first!"
  and writes nothing.
- **Page 1** counts the invited answerers who said Yes and No (`yesNoOf`), live. Its boxes are the
  math screens' (`numberOptions`, `optDist`, guesses, hints, the right / wrong sounds); the middle
  one offers `COMPARE_SIGNS`. Its groups are `MathGroup fit`: up to 20 pictures as How Many People?
  draws them (five across), and with more on one side, more across and smaller (`fittedColumns`),
  so they never run into the boxes. The keys are the math screens' (→ fills in Yes, No, then the
  sign; ← takes them away), the slide's arrows never wait.
- **→ and ←** are never held. Typing in Find's box doesn't page.
- **Without migration 9** (or the answer pads' 7) the slide says it isn't set up and writes nothing.

## Tests

`questionSlide.spec.ts` (pure), `Question.svelte.spec.ts` (the slide in jsdom with fake answers and
questions), `#lib/slides/math/math.spec.ts`. The browser suites are in
`/var/tmp/mmq1/builder-S/suites/qotd` (see its README).
