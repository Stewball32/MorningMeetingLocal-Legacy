# The Videos list and the Question of the Day: the data

What the editors (VideoPicker, the Videos and Questions pages) and the Question slide build on, and
where each uses it (the end of this file). The spec is `/var/tmp/mmplan/qotd-spec.md` (decisions
Q1-Q7); the answer pads' core, which the Question of the Day reuses, is `#lib/pads/README.md`; the
slide is `#lib/slides/question/README.md`.

| File                                               | What                                                                                    |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `pocketbase/pb_migrations/1795344912_videos.js`    | migration 8: `videos`; people's and the settings' video fields become relations         |
| `pocketbase/pb_migrations/1795344913_questions.js` | migration 9: `questions`, `class_dailies.question`, `qotd:` keys in `answers.question`  |
| `pocketbase/pb_hooks/answers_check.js`             | the server check: a `qotd:<id>` answer names a question that exists; null, yes or no    |
| `pocketbase/pb_hooks/questions.pb.js`              | a question created without `random` gets it on                                          |
| `pocketbase/pb_hooks/videos.pb.js`                 | a video's name is saved without spaces around it (the dashboard, the API)               |
| `#lib/videos.ts`                                   | the Videos list, pure: what plays, names, search, usage, the "New video" form           |
| `#lib/pb/videos.ts`                                | PocketBase: list, map, create, update, delete, usage                                    |
| `#lib/questions.ts`                                | the questions, pure: `pickRandom`, search, media, the day's state, the follow-up's sign |
| `#lib/pb/questions.ts`                             | PocketBase: list, get, create, update, delete, `markAsked`, `askedDays`, pictures, …    |
| `#lib/pads/qotd.ts`                                | the pads' side: Yes/No, the key `qotd:<id>`, the question spec                          |
| `#lib/search.ts`                                   | `searchByText`: the guest search's matching for any list                                |

(The spec names `lib/videos.ts` and `lib/questions.ts`; as everywhere in the app, PocketBase access
is in `#lib/pb/*` and the pure helpers, tested without PocketBase, are beside them.)

## The data

- **`videos`** `{ name, youtube_id, start, end }`: one clip each. `name` is required, at most 100
  characters, unique not counting case (the index `name COLLATE NOCASE`) and never saved with
  spaces around it (the app trims, and `pb_hooks/videos.pb.js` trims a name saved in the
  dashboard or through the API; `nameKey` compares as the index does, and trims). `youtube_id`
  is what the app saves from a pasted link (`videoFieldsFromForm`); a row the migration moved keeps
  the old value even when it isn't a YouTube id (`isYouTubeVideo` is false: "Not a YouTube
  video", and the slides play nothing for it). `start`/`end` whole seconds, 0 = from the start /
  to the end. Public rules.
- **`people.video`**, **`settings.welcome_video`**, **`questions.video`**: optional single relations.
  An empty `welcome_video` plays the original song (`DEFAULT_WELCOME_CLIP`), as an empty id did.
- **Deleting a video in use** (checked on PocketBase 0.26.6): PocketBase clears every link to it
  itself (none of them is required), and sends each changed record's `update` and the video's
  `delete` live, **in no set order** (seen both ways). No hook or app code is needed; every reader
  looks a video up and treats one it can't find as none (`personClip`, `questionVideo`,
  `clipFromRecord`, the presenter's map), so either event alone takes the video off, and a dangling
  id never breaks a screen. Say what uses it first: `videoUsage(id)` + `usageText(usage)`.
- **`questions`** `{ text, random, media, image, video, last_asked }`: `text` required, at most
  200; `random` "Use for random picks" (send `true` from the page; the hook sets it for a create
  without it); `media` `'none' | 'picture' | 'video'` (`''` reads as none); `image` an image file,
  at most 5 MB; `last_asked` `YYYY-MM-DD` or `''`. Public rules.
- **`class_dailies.question`** (JSON, `QuestionDay`): `{ id, asked, page, followUp, askedBefore }`.
  Read it with `questionDayOf` (drops anything malformed, keeps unknown keys). The presenter merges
  keys into it (`updateClassDailySlide('question', …)`, like `attendance`). `askedBefore` keeps each
  question's `last_asked` from before its first pick today, so one changed for another before
  anyone answered it gets its date back (`lastAskedWanted`).
- **Answers**: key `qotd:<question id>` (`qotdKey`), value `null` or `{ choices: ['yes'] }` /
  `{ choices: ['no'] }`, no colours. Everything else is Feelings' protocol (`answers`, `LiveAnswers`,
  `tally`, `notAnswered`, guests as check-ins). `protocol.ts`'s `QUESTION_KEY` and the migration's
  pattern both take `qotd:<15 letters and digits>`; a unit test keeps them equal.

## `#lib/videos.ts`

| Export                                                                                                                                                                                   | Gives                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VIDEOS`, `MAX_VIDEO_NAME` (100), `WELCOME_SONG_NAME`                                                                                                                                    | the collection; the name limit; "Welcome song"                                                                                                                                           |
| `clipOf(video)`                                                                                                                                                                          | the `VideoClip` the slides play (`youtubeEmbedUrl`), or null (no video, odd id); times as the welcome song always read them                                                              |
| `personClip(person, videos)`                                                                                                                                                             | a person's clip from the live map (or `expand.video`); the old fields on a server without migration 8                                                                                    |
| `hasVideo(person)`                                                                                                                                                                       | the People list's "video / no video"                                                                                                                                                     |
| `youtubeIdOf`, `isYouTubeVideo`, `thumbnailUrl`                                                                                                                                          | the id it plays; "Not a YouTube video" when false; `https://i.ytimg.com/vi/<id>/mqdefault.jpg` or `''`                                                                                   |
| `clipTimes(video)`, `clipLength(video)`                                                                                                                                                  | "0:14 to 0:30", "from 1:20", "the whole video"; "0:22" or `''`                                                                                                                           |
| `nameKey`, `clipName(owner)`, `questionVideoName(text)`                                                                                                                                  | the index's comparison; "Bluey's video" (≤ 100); a question's text (≤ 100)                                                                                                               |
| `numberedName(name, n)`, `uniqueName(name, taken)`                                                                                                                                       | "Sam's video 2"; the first free one, as the migration numbers                                                                                                                            |
| `videoNamed(videos, name, exceptId?)`                                                                                                                                                    | the other video with that name                                                                                                                                                           |
| `searchVideos(videos, text)`                                                                                                                                                             | by name, a word starting with it first, any case or accent                                                                                                                               |
| `applyVideoEvent(map, action, record)`                                                                                                                                                   | a realtime event applied to a map (a new Map)                                                                                                                                            |
| `VideoUsage`, `NO_USAGE`, `usageCount`, `usageParts`, `usageText`                                                                                                                        | "Used by Bluey, Ms. Kay, the welcome song and 2 questions" (`''` when unused; 4 names at most)                                                                                           |
| `videoUses(people, settings, questions)`                                                                                                                                                 | every video's usage from lists a page already has (the Videos list's "used by")                                                                                                          |
| `VideoFormValues` `{ video, start, end, name }`, `emptyVideoForm`, `videoFormFrom`, `validateVideoForm(values, videos, saved?)`, `videoFieldsFromForm`, `clipFromForm`, `VIDEO_FIELD_OF` | the "New video" / edit form: a free name, a readable link (an odd saved one is kept unchanged), m:ss or seconds, an end after the start; the preview's clip; PocketBase errors to fields |

The link box's "times from a pasted link" logic is in `#lib/settings/settings.ts` (`withVideoText`,
`withTypedTime`, `timesState`, `TimesNote`): `VideoFormValues` has the same `video`/`start`/`end`, so
those work on it (`#lib/videos/VideoForm.svelte`, the "New video" and Edit video form, uses them).

## `#lib/pb/videos.ts`

`listVideos()` (by name; `VideosMissingError` without migration 8), `getVideoMap()` (the presenter's;
empty without migration 8), `createVideo(fields)`, `updateVideo(id, fields)` (PocketBase refuses a
taken name: `validation_not_unique` on `name`), `deleteVideo(id)`, `videoUsage(id)`. For a live list:
`new LiveList({ collection: VIDEOS, load: listVideos, doing: 'load the videos' })`.

## `#lib/questions.ts`

| Export                                                                              | Gives                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `QUESTIONS`, `MAX_QUESTION_TEXT` (200), `RANDOM_GAP_DAYS` (30)                      | the collection; the text limit; the 30 days                                                                                                                                                                                                    |
| `pickRandom(questions, today, rand?, avoid?)`                                       | "Random question": random-on only; never asked first; else asked longest ago (so never one asked in the last 30 days while another wasn't); `avoid` (the current one, "Random again") unless it's the only one; ties by `rand`; null when none |
| `daysSinceAsked(lastAsked, today)`, `lastAskedText`                                 | Infinity for never; "Never asked", "Asked today", "Asked yesterday", "Asked Nov 3", "Asked Dec 24, 2025"                                                                                                                                       |
| `searchQuestions(questions, text, filter?)`, `RANDOM_FILTERS`                       | by text; All / In random picks / Not in random picks                                                                                                                                                                                           |
| `questionMedia(question, videos?)`, `questionVideo`                                 | `'picture'` (with a file), `'video'` (a video that exists), else `'none'`                                                                                                                                                                      |
| `questionTextProblem(text)`, `QuestionFields`                                       | the text's check; the fields the page saves (`text`, `random`, `media`, `video`)                                                                                                                                                               |
| `QuestionDay`, `questionDayOf(raw)`, `pickQuestion(day, id, { lastAsked, today }?)` | the day's state; the keys to merge when a question is picked (listed last in `asked`, `followUp: null`, and its `last_asked` from before today kept in `askedBefore` on its first pick)                                                        |
| `lastAskedWanted(day, id, today, answered)`                                         | what a question picked today should have as `last_asked`: today for today's question or one answered; its date from before for one changed before anyone answered; else undefined (leave it)                                                   |
| `FollowUpProps`                                                                     | page 1's boxes: `MathClassProps` (one = Yes count, two = No count) + `signGuesses`                                                                                                                                                             |
| `CompareSign`, `COMPARE_SIGNS`, `compareSign(yes, no)`, `followUpLine(sign)`        | `>` "more than", `<` "fewer than", `=` "the same as"; 0 and 0 is `=`; "More people said Yes!" …                                                                                                                                                |

## `#lib/pb/questions.ts`

`listQuestions()` (by text, with `expand.video`; `QuestionsMissingError` without migration 9: the
slide says it isn't set up), `QUESTIONS_WATCH` (`{ expand: 'video' }` for a LiveList's live events),
`getQuestion(id)` (null when gone), `createQuestion(fields, image?)`, `updateQuestion(id, fields,
image?)` (`null` removes the picture), `deleteQuestion(id)` (answers stay), `markAsked(id, date)`
(sets `last_asked`: today on a pick, or back to its date from before), `askedDays(id)` (the delete
confirm: days whose `class_dailies.question` lists it and on which it was the day's question in
the end or someone answered it), `isTodaysQuestion(id, today)` (today's `class_dailies.question`
has it as the day's question: the delete confirm's warning),
`questionPictureUrl(question, thumb?)`, `iconPicture(icon)` ("Choose from Icons": the icon's file,
fetched with `fetchPicture` from `#lib/pb/people.ts`, to pass as `image`).

A video changed on the Videos page sends no question event: a page showing questions' video names
or thumbnails looks them up in a live videos map (or list), not only in `expand.video`.

## `#lib/pads/qotd.ts`

`YES`, `NO`, `YES_NO_IDS`, `YES_NO_CHOICES` (Yes green, No red; the board and pads draw the check
and cross), `QOTD_PREFIX`, `qotdKey(id)`, `questionIdOfKey(key)`, `isQotdKey`, `yesNoOf(value)`,
and `qotdQuestion(question, picture?)`: the `PadQuestionSpec` to publish with `padQuestion`
(`kind: 'one'`, `layout: 'yesno'`, `who: 'present'`, `prompt` the text, `promptFor` "{name}: <text>",
`picture` when given). `PadQuestion` gained an optional `picture` (checked to be a string).
`protocol.ts`'s `BUILT_LAYOUTS` has `'yesno'` (the slide stream): the pads draw two huge buttons
(`#lib/pads/ui/YesNoButtons.svelte`); see `#lib/slides/question/README.md` for the slide.

## Where it is used

- **The presenter** loads the Videos list (`getVideoMap`), keeps it live (`videos/*`, refetched on
  reconnect), and passes `videoMap` to the Attendance slide (`WhoIsHere` plays `personClip`) and
  to the Question slide (a question's video and its thumbnail in Find).
- **The welcome song**: `findSettings` asks for `expand: 'welcome_video'` (`SETTINGS_WATCH`), and
  `followSettings` also follows `videos/*` for the song's own video; `clipFromRecord` reads it.
- **The editors**: `#lib/videos/VideoPicker.svelte` (the chosen video, its lookup and "New video",
  which is `#lib/videos/VideoForm.svelte`; what they say and suggest is `#lib/videos/editor.ts`) in
  People (`PersonForm`, bound to `values.video`, suggesting `clipName(displayName(person))`;
  `PersonRow` uses `hasVideo`), Settings (`SettingsForm.welcomeVideo`, suggesting
  `WELCOME_SONG_NAME`; "Use the original song" is `welcomeVideo: ''`) and the Questions page's
  form (`#lib/questions/form.ts`, `QuestionForm.svelte`, the icon lookup `IconLookup.svelte`). The
  Videos page is `routes/(editor)/videos` (`VideoRow`, `DeleteVideoConfirm` with `usageText`), the
  Questions page `routes/(editor)/questions`; Home has a tile for each (`#lib/home/summary.ts`).
  A dialog's Save with a "New video" pasted but not saved adds that video first and uses it.
- **The slide** (`#lib/slides/question`) and the pads' Yes / No (`#lib/pads/ui/YesNoButtons.svelte`).
- **Without migration 8** the presenter works as before (the old fields are read), the People and
  Settings pages keep every other field and the picker says the Videos list isn't there; **without
  9** the Question slide says it isn't set up, and the Questions page and its Home tile say why
  they can't load.
