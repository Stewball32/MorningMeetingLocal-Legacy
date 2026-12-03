# Updating the classroom Pi to the new version

This version adds the People, Icons, Calendar Observances and Settings pages, the Home page, the
zoom-proof presenter and the presenter fixes. The calendar also shows birthdays, built-in holidays
can show under another name, and the class's own days can move (e.g. the 4th Thursday in November).
Icons no longer have an emoji: an icon is a picture with a name of its own. After the teachers, the
meeting now has a guest screen and a Welcome screen for the guests (see "Afterwards"). The Settings page sets
the guests' welcome song, the first day of the week, and the sounds. It changes the database with
six migrations:
1. `1795321340_created_people.js`: students and teachers move into one `people` collection.
2. `1795344906_icons_and_observances.js`: observances can use an icon or be hidden, icon pictures
   must be images, and icons can be deleted even when guests used them.
3. `1795344907_class_dailies_unique_date.js`: one class record per day (it merges duplicates first).
4. `1795344908_birthdays_and_holiday_names.js`: people can have a birthday, and a built-in holiday a
   name on the calendar. Both are new, empty fields.
5. `1795344909_icons_without_emoji.js`: icons lose their emoji, and each icon name is its own (not
   counting upper and lower case). Icons that had the same name keep it on the oldest one; the
   others get a number ("Dog", "Dog 2"). Guest check-ins and observances keep their icons.
6. `1795344910_settings.js`: a new `settings` collection with one record, the class's settings,
   made with what the slides did so far: the welcome song the guests always had, weeks starting on
   Sunday, and the built-in sounds.

The update was rehearsed end to end on a copy of a realistic database (two school years of attendance).
The answer pads (Feelings) come later, as an update of their own: see "Answer pads" at the end.
Follow the steps in order. **Read the output of every PocketBase command:** PocketBase exits with
status 0 even when something fails, so only the printed text tells you whether it worked.

Use bash for the commands below (if your shell is fish, type `bash` first), and set these once
(again whenever you come back in a new terminal, e.g. for section C weeks later):

```bash
REPO=~/MorningMeetingLocal        # the Pi's checkout (the folder with pocketbase/ and sveltekit/)
PB_URL=http://meet.lan            # the PocketBase address the classroom browsers use
BRANCH=main                       # the GitHub branch with this version
BK=~/mm-backups; mkdir -p "$BK"
```

## A. A few days before (only the optional dry run stops PocketBase, for a few seconds)

1. **Node version.** `node --version` must be **22.22.2 or newer on the 22 line, or 24.15.0 or newer**.
   (`.npmrc` has `engine-strict=true`, so older versions fail `npm ci`.) Upgrade Node first if needed.
2. **How the servers run.** Find out how PocketBase and the Node server are started, so you can stop
   and start them the same way later:
   ```bash
   ps -eo pid,user,args | grep -E '[p]ocketbase|[n]ode'
   systemctl list-units --type=service --all | grep -iE 'pocket|meet|morning|node'
   pm2 ls 2>/dev/null; tmux ls 2>/dev/null; screen -ls 2>/dev/null; crontab -l 2>/dev/null
   ```
   - **PocketBase:** note the user that owns the data (`stat -c %U "$REPO/pocketbase/pb_data"`), and run every `./pocketbase` command below as that user.
     - If PocketBase is started with `--dir`, `--migrationsDir` or `--hooksDir`, add the same flags to every `./pocketbase` command below (`migrate up`, `migrate down`).
     - Use the `--dir` folder wherever this guide says `pb_data`. Without the flags, PocketBase migrates a different, empty folder and still says `Applied`.
   - **The Node server:** `ps` only shows `node build`. Its folder and settings are in `ls -l /proc/<PID>/cwd` and `tr '\0' '\n' < /proc/<PID>/environ | grep -E '^(PORT|HOST|ORIGIN)='`.
3. **Frontend address.** `cat "$REPO/sveltekit/.env"` should show `PUBLIC_POCKETBASE_URL=http://meet.lan`.
   The address is built into the frontend by `npm run build` (step B5), so it must be right before
   building.
4. **The branch is reachable:** `git -C "$REPO" fetch origin && git -C "$REPO" rev-parse --verify "origin/$BRANCH"`
   must print a commit id. If it doesn't, point the Pi at the repository and try again:
   `git -C "$REPO" remote set-url origin https://github.com/Stewball32/MorningMeetingLocal-Legacy`.
5. **Optional dry run.** This runs the migrations on a *copy*:
   ```bash
   DRY=~/mm-dryrun; mkdir -p "$DRY"; cp "$REPO/pocketbase/pocketbase" "$DRY/"
   git -C "$REPO" archive "origin/$BRANCH" pocketbase/pb_migrations pocketbase/pb_hooks | tar -x -C "$DRY" --strip-components=1
   # stop PocketBase (see B1), then:
   cp -a "$REPO/pocketbase/pb_data" "$DRY/pb_data"
   # start PocketBase again as before, then:
   cd "$DRY" && ./pocketbase migrate up
   ```
   - **Good:**
     - a line containing `people migration: N students + M teachers -> N+M people; X + Y dailies -> X+Y people_dailies`;
     - a line containing `settings migration: made the class settings with the defaults`;
     - six `Applied ...` lines, one per migration file listed at the top;
     - the 🚀 / 📂 / 🛑 lines are normal.
   - **Worth noting, but they stop nothing:**
     - lines containing `people migration: warning:` (e.g. a missing picture: re-upload it later in /people);
     - lines containing `class_dailies migration:` (days that had two records, now merged);
     - lines containing `icons migration: renamed` (icons that had the same name: e.g. the second "Dog" is now "Dog 2"; rename it later in /icons if you like);
     - lines containing `icons migration: warning:` and `has no picture` (wherever that icon is used, guest check-in or calendar, the slides show a default picture: give it one later in /icons).
   - `No new migrations to apply.` means the copy wasn't next to `pb_migrations`: the dry run did nothing.
   - `Error: Failed to apply migration ...`: stop here and send the message to whoever maintains the app.
   - Afterwards: `rm -rf ~/mm-dryrun`.

## B. The update (after school; takes about as long as `npm ci` + build)

1. **Stop both servers first.** Do *not* run `git checkout` while PocketBase is running: it reloads
   itself when the files in `pb_hooks` change and would migrate the live data straight away, before
   the backup. Stop it the way it was started (`sudo systemctl stop <unit>`, `pm2 stop <name>`,
   Ctrl+C in its terminal, or `kill <PID>`), and the Node server too. Check with
   `pgrep -a pocketbase; pgrep -af node` that they are gone.
2. **Back up the database** (and the old frontend, for going back without internet):
   ```bash
   cd "$REPO/pocketbase"
   # a backup from an earlier attempt? move it away first, or cp would copy into it:
   [ -e "$BK/pb_data-before-update" ] && mv "$BK" "$BK-$(date +%F-%H%M)" && mkdir -p "$BK"
   cp -a pb_data "$BK/pb_data-before-update" && du -sh pb_data "$BK/pb_data-before-update"   # same size
   cp -a "$REPO/sveltekit/build" "$REPO/sveltekit/node_modules" "$BK/"
   git -C "$REPO" status --short > "$BK/git-status-before.txt"; cat "$BK/git-status-before.txt"
   ```
   - **Expected on the classroom Pi:**
     - ` M` for `sveltekit/src/lib/slides/attendance/GuestCheck.svelte` and for `sveltekit/src/lib/slides/calendar/DayInMonth.svelte`, `FindTheDate.svelte` and `MonthView.svelte`;
     - `??` for `pocketbase/pb_migrations/1758729111_updated_icons.js` and `1758729159_updated_icons.js`.
     - These classroom hotfixes are already in this version and in `origin/class`. (`GuestCheck.svelte` itself is gone: the guest screen and the Welcome screen replace it, with the same "Any guests today?" question and welcome song.)
   - Ask first about any other ` M` line: the next step overwrites it.
3. **Get the new code:**
   ```bash
   cd "$REPO" && git fetch origin && git checkout -f -B "$BRANCH" "origin/$BRANCH" && git log --oneline -1
   ```
4. **Migrate by hand and read the output:**
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate up 2>&1 | tee "$BK/migrate-up.log"
   [ "$(grep -c 'Applied ' "$BK/migrate-up.log")" = 6 ] && [ "$(grep -cE 'Applied (1795321340_created_people|1795344906_icons_and_observances|1795344907_class_dailies_unique_date|1795344908_birthdays_and_holiday_names|1795344909_icons_without_emoji|1795344910_settings)\.js' "$BK/migrate-up.log")" = 6 ] && echo MIGRATED
   ```
   You should see the `people migration: ... -> ... people` line with the real numbers (not `0 students`)
   and `MIGRATED`. The `icons migration:` lines, if any, are the ones the dry run showed (A5). If you
   see `Error: Failed to apply migration ...` instead, nothing was changed (PocketBase applies all
   six or none, even if the `people migration:`, `icons migration:` or `settings migration:` lines
   were printed): go to C1.
5. **Build the frontend:**
   ```bash
   cd "$REPO/sveltekit" && npm ci && npm run build
   ```
   It should end with adapter-node's `✔ done`. (A "Some chunks are larger than 500 kB" warning is fine.)
   If `npm ci` fails with `EBADENGINE`, Node is too old (A1): go to C1 rather than starting the old
   frontend against the new data.
6. **Start PocketBase and the Node server** exactly as before. PocketBase must print
   `Server started at ...` and no `Error:` line.
7. **Check:**
   ```bash
   curl -s "$PB_URL/api/collections/people/records?perPage=1&fields=id" | grep -o '"totalItems":[0-9]*'   # students + teachers
   curl -s -o /dev/null -w '%{http_code}\n' "$PB_URL/api/collections/students/records?perPage=1"         # 404
   curl -s -o /dev/null -w '%{http_code}\n' -G "$PB_URL/api/collections/people/records" --data-urlencode "filter=birthday != ''"   # 200 (400: no birthday field, migration 4 is missing)
   curl -s -o /dev/null -w '%{http_code}\n' -G "$PB_URL/api/collections/icons/records" --data-urlencode "filter=emoji != ''"       # 400 (200: icons still have an emoji, migration 5 is missing)
   curl -s "$PB_URL/api/collections/settings/records?fields=key" | grep -o '"totalItems":[0-9]*'   # "totalItems":1 (nothing printed: migration 6 is missing)
   ```
   - Reload every open Morning Meeting tab (Ctrl+Shift+R).
   - The Home page shows a Presenter button and tiles for People, Icons, Calendar Observances and Settings, each with a short summary. The Settings tile says `Welcome song 0:22 · Weeks start on Sunday · Built-in sounds`.
   - The attendance pages list everyone, and /people shows Teachers and Students with the right counts.
   - /icons lists the guest icons, each with its name and picture and no emoji (renamed ones as "Dog 2" and so on). /calendar lists the coming days and the built-in holidays.
   - /calendar has a Birthdays section that says "No birthdays yet" ("Can't load the birthdays" means migration 4 is missing: go to C1).
     Birthdays are set on /people. One set there shows in that section and on the calendar slide, and like the mark below, it counts as using the new version.
   - /settings shows the welcome song (from 3:21 to 3:43, "This is the original song"), the week starting on Sunday, and five sounds on Default. Press ▶ on "Right answer": it plays. Change nothing there for now.
   - The presenter starts with the students' attendance. Press → (without marking anyone) past How Many Students? and the teachers: the guest screen comes next, "Any guests today?" with Yes and No. With no answer, → goes straight to How Many People?.
     - Go back with the ← on the screen and tap **No**: it says "No guests today!", and → goes to How Many People? again. Go back once more and tap "Guests: No" (with a pencil) in the top corner: the question is back. ← from the guest screen goes back to the teachers.
     - Tap **Yes**: "Who is here?" shows up to eight guests (two rows of four), the most recent first. Tap a guest: they show "✓ Here!". → now shows the Welcome screen ("Let's welcome …!" and the welcome song, which waits for a tap on play), and → again goes to How Many People?.
     - Go back to the guests and tap that guest again to take the check-in back: their picture stays where it was.
     - Type the first letters of a guest's name in the search box under the guests (e.g. a visitor from last year): only the guests with those letters show. Tap the search box's × (or press Escape) to see the board again.
     - Type a name nobody has (e.g. "Test Guest"): it says "No guest called "Test Guest" yet." Tap **Add New Guest**: the name is already filled in, with Teacher and "No title" chosen. Tap She, tap a picture ("Other pictures" shows others; the picked one stays), then **Add Test Guest**: the board shows them as here, at the front, and /people lists Test Guest under Guests, with that picture. Tap them on the board to take them back, then delete Test Guest on /people.
     - A regular guest's check-in that is left in place, or a guest added with Add New Guest that is not deleted on /people, counts as using the new version, like the mark below.
   - Mark one student here and reload: it stays. That counts as using the new version: from then on, going back means C1 (or C2 with `MM_PEOPLE_FORCE_DOWN=1`, which throws that mark away).
   - Keep `$BK` for a few weeks.

## C. Going back

1. **Restore the backup** (always works; loses whatever was done since the update):
   1. Stop both servers (B1).
   2. Move new migration files aside:
      - Run `git -C "$REPO" status --short pocketbase/pb_migrations | grep -vxFf "$BK/git-status-before.txt"`.
      - Move every file it prints into `$BK`.
      - PocketBase writes these files when a collection's fields are changed in the admin dashboard, and the old version can't apply them.
   3. `cd "$REPO/pocketbase" && mv pb_data "$BK/pb_data-update-failed" && cp -a "$BK/pb_data-before-update" pb_data`
   4. Put the old code back and rebuild:
      - `cd "$REPO" && git checkout -f -B class origin/class`, then `cd sveltekit && npm ci && npm run build`.
      - Without internet, `npm ci` can't run: put the old `build` and `node_modules` folders from `$BK` back into `sveltekit/` instead.
   5. Start both servers; reload the browser tabs.
2. **`migrate down`** only undoes an update nobody has used yet, and only works **while the new
   code is still checked out**.
   - Stop both servers first (B1).
   - Then run:
     ```bash
     cd "$REPO/pocketbase" && ./pocketbase migrate down 6
     ```
   - It first lists the migrations it will undo and asks `(y/N)`. Answer `y` only if the list is exactly `1795344910_settings.js`, `1795344909_icons_without_emoji.js`, `1795344908_birthdays_and_holiday_names.js`, `1795344907_class_dailies_unique_date.js`, `1795344906_icons_and_observances.js` and `1795321340_created_people.js`.
     - If it lists any other file, answer `n` and use C1. (Either the old code is checked out, or the dashboard wrote a migration.)
   - **Good:** six `Reverted ...` lines. Then continue with C1 step 4 (steps 1-3 are not needed).
   - **A line containing `not rolling back`:** people (a birthday too), attendance, or check-ins of regular guests were changed since the update. Nothing was reverted: PocketBase undoes the whole command when one step refuses, so there are no `Reverted` lines and the database is exactly as it was, even if `settings migration: undoing` or `icons migration: undoing` lines were printed before it. Use C1.
     - `MM_PEOPLE_FORCE_DOWN=1 ./pocketbase migrate down 6` throws those people and attendance changes away, birthdays included. As another user, use `sudo -u <user> env MM_PEOPLE_FORCE_DOWN=1 ./pocketbase migrate down 6`. Only use it when you are sure.
   - **The emoji don't come back.** `migrate down` puts the icons' emoji field back, but empty: the old version's guest lists then show the names with no emoji, or with ❔. Icons the update renamed ("Dog 2") keep their new names. To get the emoji back, use C1.
   - **`migrate down` does not notice what was done on /icons or /calendar.** A deleted icon stays deleted, and past guests who used it show no picture. Hidden holidays, the names given to built-in holidays ("Name on the calendar"), and icons chosen for observances, are dropped. If anyone used /icons or /calendar, use C1 instead.
   - **The Settings page's settings are dropped by `migrate down`:** the welcome song, the first day of the week, sounds turned off, and the sound files uploaded there (they are deleted with the `settings` collection). The old version always plays the original song, starts weeks on Sunday and plays the built-in sounds. To keep an uploaded sound file, download it from the `settings` record in the PocketBase dashboard first.
   - **Birthdays are dropped by `migrate down` too.** Setting one changes its person, so without `MM_PEOPLE_FORCE_DOWN=1` it stops at `not rolling back` (above).

## Afterwards

- **The admin dashboard:** don't change the fields of `people`, `people_dailies`, `icons`, `calendar_observances`, `class_dailies` or `settings` there. Add and edit things at `/people`, `/icons`, `/calendar` and `/settings` instead. (If the one `settings` record is deleted there, the slides use the defaults until /settings saves it again.)
- **The old collections** stay in the database as `legacy_students`, `legacy_teachers`, `legacy_student_dailies` and `legacy_teacher_dailies` (only visible to the admin). They can be deleted later, once the new version has been in use for a while.
- **The guests now come after the teachers.** The order is: the students, How Many Students?, the teachers, Guests, Welcome, How Many People?, then the Calendar.
  - The guest screen asks "Any guests today?" first (Yes / No; every open screen shows the same answer, and "Guests: Yes" with a pencil, in the top corner, changes it). On Yes it shows up to eight guests, the most recent first: the regular guests (People page, Guest on) and every earlier visitor. Tap a guest who is here; tap again to take it back. The search box under them finds every other guest, by any part of the name. No, or no answer, means no guests: → goes on to How Many People?. A guest checked in always shows the board, and the answer can't be No until they are taken back.
  - "Add New Guest" adds someone new on one page: Teacher or Student, a title for a teacher (Mr., Mrs., Ms., Miss, Dr., No title, or another one typed in), the name, He or She (or neither), and a picture from a random set of the Icons page's guest pictures ("Other pictures" shows more). Add puts them on the People page as a regular guest, with a copy of that picture, and checks them in. Taking the check-in back leaves them on the People page, where a mistake can be fixed or the guest deleted. If an earlier visitor had the same name, it asks whether it is the same person; someone new then needs a slightly different name (a title, or e.g. "Sam B."), so the earlier visitor stays on the guest screen.
  - Welcome ("Let's welcome …!" and the welcome song) only shows when a guest is checked in; the video starts when someone presses play.
  - On a day started before the update, the attendance screens start again from the students, with that day's Yes / No answer for the guests (a day left on the Calendar still opens on the Calendar).
- **The presenter now always fills its window.** Ctrl+plus/minus no longer changes the slide size, only the corner buttons. Fullscreen (F11 or the button) gives the biggest slide.
- **Keep at most about 5 Morning Meeting tabs open in one browser.** Each tab keeps a live connection to PocketBase, and browsers allow about 6 per address. With more, the newest tab can't connect and its changes don't save.

## Answer pads (one migration)

A later, separate update: **install it only after the update above has run in class for a few days.** (The counts above stay as they are. If the two ever ship together, every "6" above becomes "7", and `1795344911_answer_pads.js` joins the lists in B4 and C2.)

It adds the **Feelings** screen, the last Attendance screen (How Many People? → Feelings → the Calendar), and the answer pads at `http://meet.lan/pad` (iPads and phones, in Safari). It changes the database with one migration:

- `1795344911_answer_pads.js`: a new `answers` collection (one record per person, or guest check-in, per question, per day, holding all their picks), and a new `class_dailies.pads` field (the question the pads show, and whether the board shows the answers). Nothing existing is changed. Answers can't be deleted through the app: they go with their person, or with a guest's check-in when it is taken back.

It also makes PocketBase quieter (`pb_hooks/_.pb.js` no longer logs every live message to every screen, which would slow the Pi with 25 pads), adds a check on every saved answer (`pb_hooks/answers.pb.js`), and lets the presenter try a live connection again when its first try failed.

Use the same `REPO`, `PB_URL` and `BRANCH` as at the top, and a backup folder of its own:

```bash
PK=~/mm-backups/pads; mkdir -p "$PK"
```

### A few days before

1. **The devices.** Every iPad on **iOS 16.4 or newer** (Settings → General → About). `http://meet.lan/pad` opens in **Safari**, in a normal tab (not Private). On the iPads a child will use alone, Guided Access is on (Settings → Accessibility → Guided Access), with **Display Auto-Lock → Never**. The Wi-Fi access point is fine with about 30 devices.
2. **A1-A4 still hold:** the Node version, how the servers run (the user that owns `pb_data`, and any `--dir`/`--migrationsDir`/`--hooksDir` flags: add them to every `./pocketbase` command below), the frontend address in `.env`, and the branch.
3. **Optional, read-only: feelings logged by the very first version.** On a copy of `pb_data` (e.g. the backup from the update above), not the live one:
   ```bash
   sqlite3 -readonly "$BK/pb_data-before-update/data.db" "select id,name,short from feelings; select count(*) from people_dailies where feelings not in ('[]','') and feelings is not null"
   ```
   Any rows there are left alone by this update (they could be copied in later).

### The update (after school)

1. **Stop both servers** (PocketBase and the Node server), as in B1. The new hooks would otherwise reload PocketBase in the middle of the checkout.
2. **Back up** `pb_data`, the old frontend, and which version this is (C1 and C0 below rely on them):
   ```bash
   cd "$REPO/pocketbase"
   [ -e "$PK/pb_data-before-pads" ] && mv "$PK" "$PK-$(date +%F-%H%M)" && mkdir -p "$PK"
   cp -a pb_data "$PK/pb_data-before-pads" && du -sh pb_data "$PK/pb_data-before-pads"   # same size
   cp -a "$REPO/sveltekit/build" "$REPO/sveltekit/node_modules" "$PK/"
   git -C "$REPO" rev-parse HEAD > "$PK/commit-before-pads.txt"
   git -C "$REPO" status --short > "$PK/git-status-before.txt"; cat "$PK/git-status-before.txt"
   ```
   Ask first about any ` M` line: the next step overwrites it.
3. **Get the new code:**
   ```bash
   cd "$REPO" && git fetch origin && git checkout -f -B "$BRANCH" "origin/$BRANCH" && git log --oneline -1
   ```
4. **Migrate by hand** (as PocketBase's user, with the same flags PocketBase is started with) **and read the output.** Expect exactly one `Applied` line:
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate up 2>&1 | tee "$PK/pads-up.log"
   [ "$(grep -c 'Applied ' "$PK/pads-up.log")" = 1 ] && grep -q 'Applied 1795344911_answer_pads.js' "$PK/pads-up.log" && echo MIGRATED
   ```
   - **Good:** `answer pads migration: added answers and class_dailies.pads` and `MIGRATED`.
   - `answer pads migration: a collection named "answers" already exists` (or `class_dailies already has a field named "pads"`): nothing was changed. Someone made one in the dashboard: ask whoever maintains the app before renaming anything. Meanwhile go back with C1.
   - `Error: Failed to apply migration ...`: nothing was changed. Go to C1.
5. **Build the frontend:** `cd "$REPO/sveltekit" && npm ci && npm run build` (as B5).
6. **Start PocketBase and the Node server** exactly as before (B6). PocketBase must print `Server started at ...` and no `Error:` line.
7. **Check:**
   ```bash
   curl -s "$PB_URL/api/collections/answers/records?perPage=1" | grep -o '"totalItems":[0-9]*'   # "totalItems":0
   ```
   - Reload every open Morning Meeting tab (Ctrl+Shift+R).
   - On `/present`, check in two guests on the guest screen: one regular guest (or add one with Add New Guest), and one earlier visitor if the guest screen shows any. Walk on: **Feelings comes right after How Many People?**. Both guests' pictures are at the end of the row, after the teachers, in the order you checked them in.
   - Give one person two feelings on the board (tap their picture, two faces, Done). Open `http://meet.lan/pad?helper` in Safari on a phone: that person has a check; tap their face, and both picks are ringed.
   - In the Helper, give the regular guest one feeling, and a third person four feelings.
   - On a second device, open `http://meet.lan/pad`: the two guests are under "Guests today". Pick the earlier visitor (or the regular guest, if there was no visitor), then "Yes, that's me!", and give them one feeling. The address is now `/pad?guest=…`.
   - Tap the eye (**Show**) on the board: the first person is on both their faces, each guest on theirs, and the third person only in **"A lot of Feelings!"**, with a 1. Tap that avatar: the sheet rings all four picks. Take one off: their avatar moves back onto their three faces.
   - Press → with everyone else unanswered: it goes on to the Calendar at once. Press ← on the Calendar's first page: Feelings is back, as it was.
   - **Clean up, and check that a guest's answers go with their check-in:** go back to the guest screen and take both test guests back. Their pictures leave Feelings' row, the second device shows "Who are you?", and
     ```bash
     curl -sG "$PB_URL/api/collections/answers/records" --data-urlencode 'filter=guest != ""' | grep -o '"totalItems":[0-9]*'   # "totalItems":0
     ```
     A guest added with Add New Guest for this check stays on /people: delete them there, as in B7. Then tap the other two people's test picks off on the board (their records stay, with no answer: answers can't be deleted).
8. **Reload the TV and any open pads.** Keep `$PK` for a few weeks.

### Going back, cheapest first

0. **C0, code only (recommended):** the old version ignores the answers and the `pads` field, so the database can stay as it is. Stop both servers, then
   ```bash
   cd "$REPO" && git checkout -f "$(cat "$PK/commit-before-pads.txt")" && cd sveltekit && npm ci && npm run build
   ```
   (without internet: put the old `build` and `node_modules` folders from `$PK` back into `sveltekit/` instead), and start both servers. Nothing is lost: the answers stay on the Pi, unused. A day left on Feelings opens on the students.
1. **C1, restore the backup** (always works; loses whatever was done since the update, attendance too):
   1. Stop both servers (B1).
   2. Move new migration files aside: run `git -C "$REPO" status --short pocketbase/pb_migrations | grep -vxFf "$PK/git-status-before.txt"` and move every file it prints into `$PK`.
   3. `cd "$REPO/pocketbase" && mv pb_data "$PK/pb_data-pads-failed" && cp -a "$PK/pb_data-before-pads" pb_data`
   4. Put the old code back: C0's commands.
   5. Start both servers; reload the browser tabs.
2. **C2, `migrate down 1`** removes the answers and the `pads` field. Only **while the new code is still checked out**, with both servers stopped:
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate down 1
   ```
   - Answer `y` only if it lists exactly `1795344911_answer_pads.js`.
   - **Good:** `Reverted 1795344911_answer_pads.js`. Then continue with C0.
   - **A line containing `not rolling back: N saved answers`:** feelings were saved since the update, and nothing was changed. Use C0 (keeps them) or C1. To throw them away: `sudo -u <user> env MM_PADS_FORCE_DOWN=1 ./pocketbase migrate down 1`.

### Afterwards

- **The new code without the migration** (or after C2 with the new code still in place): the presenter works as before, and Feelings says its answers aren't set up on this server yet; → goes on as everywhere. The pads say the same.
- **Debugging live updates:** start PocketBase with `MM_LOG_REALTIME=1` to get the old per-message log lines back. Only for a moment: with many pads it slows the Pi.
- **Don't change the fields of `answers`** in the admin dashboard (like the collections listed above). Answers can only be removed with their person, or with a guest's check-in.

## Question of the Day and the Videos list (two migrations)

Another later, separate update: **install it after the answer pads have run in class for a few days.** (If it ever ships together with the answer pads, the three migrations go up in one `migrate up`: expect three `Applied` lines in step 4, and `migrate down 3` in C2.)

It adds the **Question of the Day** (a third slide, after the Calendar: a yes-or-no question with a picture or a video, answered on the board or the pads, then "Do more people say Yes or No?"), the **Questions** page, and a **Videos** list: YouTube clips with a name, which people's welcome videos, the guests' welcome song and the questions pick from. It changes the database with two migrations:

- `1795344912_videos.js`: a new `videos` collection (a name, the YouTube video, where it starts and ends). Each person's welcome video and the Settings page's welcome song move into it: every different clip becomes one video, named "Welcome song" or after its person ("Ms. Kay's video", "Bluey's video"; a clip several people share is named after the first of them by name; a name already taken gets a number, "Sam's video 2"). People and the settings then point at their video: `people.video_id`, `video_start`, `video_end` and `settings.welcome_video_id`, `welcome_start`, `welcome_end` are removed.
- `1795344913_questions.js`: a new `questions` collection (the question, "Use for random picks", a picture or a video, the day it was last asked), a new `class_dailies.question` field (the day's question and the follow-up's guesses), and answers can be saved for a Question of the Day (`answers.question` takes `qotd:<question id>`).

It also teaches the answer check (`pb_hooks/answers.pb.js`) the Question of the Day's answers (Yes or No, for a question that exists), and adds `pb_hooks/questions.pb.js` (a question added in the dashboard is in random picks unless switched off) and `pb_hooks/videos.pb.js` (a video's name saved in the dashboard loses the spaces around it, as the app saves names).

**The new code and these two migrations go together.** Change both in the same stop (steps 3 to 6 below, with both servers stopped the whole time), and go back with both (C1, or C2 which puts the old code back too). The new code on a database without the two migrations is safe (see Afterwards); the old code on the migrated database is not (C0 below): never start the old version against a database these migrations have changed.

Use the same `REPO`, `PB_URL` and `BRANCH` as at the top, and a backup folder of its own:

```bash
QK=~/mm-backups/qotd; mkdir -p "$QK"
```

### A few days before

1. **A1-A4 still hold:** the Node version, how the servers run (the user that owns `pb_data`, and any `--dir`/`--migrationsDir`/`--hooksDir` flags: add them to every `./pocketbase` command below), the frontend address in `.env`, and the branch.
2. **Dry run** on a copy, exactly as in A5 (worth it here: this update moves data). Expect two `Applied` lines (`1795344912_videos.js`, `1795344913_questions.js`), one `videos migration: made "…"` line per video (with what uses it), and `videos migration: added the Videos list: N videos for M people and the welcome song`.
   - Lines containing `videos migration: warning:` and `doesn't look like a YouTube video id` are worth noting: that person's video id was typed oddly (e.g. in the dashboard), so their video never played. It is kept as it is; the Videos page marks it "Not a YouTube video" until a real link is pasted there.

### The update (after school)

1. **Stop both servers** (PocketBase and the Node server), as in B1.
2. **Back up** `pb_data`, the old frontend, and which version this is (C1 relies on them):
   ```bash
   cd "$REPO/pocketbase"
   [ -e "$QK/pb_data-before-qotd" ] && mv "$QK" "$QK-$(date +%F-%H%M)" && mkdir -p "$QK"
   cp -a pb_data "$QK/pb_data-before-qotd" && du -sh pb_data "$QK/pb_data-before-qotd"   # same size
   cp -a "$REPO/sveltekit/build" "$REPO/sveltekit/node_modules" "$QK/"
   git -C "$REPO" rev-parse HEAD > "$QK/commit-before-qotd.txt"
   git -C "$REPO" status --short > "$QK/git-status-before.txt"; cat "$QK/git-status-before.txt"
   ```
   Ask first about any ` M` line: the next step overwrites it.
3. **Get the new code:**
   ```bash
   cd "$REPO" && git fetch origin && git checkout -f -B "$BRANCH" "origin/$BRANCH" && git log --oneline -1
   ```
4. **Migrate by hand** (as PocketBase's user, with the same flags PocketBase is started with) **and read the output.** Expect exactly two `Applied` lines:
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate up 2>&1 | tee "$QK/qotd-up.log"
   [ "$(grep -c 'Applied ' "$QK/qotd-up.log")" = 2 ] && grep -q 'Applied 1795344912_videos.js' "$QK/qotd-up.log" && grep -q 'Applied 1795344913_questions.js' "$QK/qotd-up.log" && echo MIGRATED
   grep 'videos migration:' "$QK/qotd-up.log"
   ```
   - **Good:** `MIGRATED`, the `videos migration: made "…"` lines (the same as the dry run's), `videos migration: added the Videos list: …`, and `questions migration: added questions, …`.
   - `videos migration: a collection named "videos" already exists`, `questions migration: a collection named "questions" already exists`, or `… already has a field named …`: nothing was changed. Someone made one in the dashboard: ask whoever maintains the app before renaming anything. Meanwhile go back with C1.
   - `Error: Failed to apply migration ...`: nothing was changed (PocketBase applies both or neither, even if `videos migration:` lines were printed). Go to C1.
5. **Build the frontend:** `cd "$REPO/sveltekit" && npm ci && npm run build` (as B5).
6. **Start PocketBase and the Node server** exactly as before (B6). PocketBase must print `Server started at ...` and no `Error:` line.
7. **Check:**
   ```bash
   curl -s "$PB_URL/api/collections/videos/records?perPage=1&fields=id" | grep -o '"totalItems":[0-9]*'      # the number of "made" lines
   curl -s "$PB_URL/api/collections/questions/records?perPage=1" | grep -o '"totalItems":[0-9]*'             # "totalItems":0
   curl -s -o /dev/null -w '%{http_code}\n' -G "$PB_URL/api/collections/people/records" --data-urlencode "filter=video != ''"   # 200 (400: migration 8 is missing)
   curl -s "$PB_URL/api/collections/settings/records?expand=welcome_video" | grep -o '"name":"Welcome song"'  # "name":"Welcome song" (nothing: the settings record was deleted earlier, or had no song)
   ```
   - Reload every open Morning Meeting tab (Ctrl+Shift+R).
   - On `/present`, tap a student who had a welcome video: their video shows, from the same time as before. Tap one without: their picture.
   - Check in a guest: Welcome plays the same welcome song as before (the Settings page's).
   - → past Feelings and the Calendar: the Question of the Day comes next.
   - `/settings` shows the welcome song ("Welcome song", with its times). `/people` shows "video" for the people who had one.
   - Clean up: take the test guest back on the guest screen.
8. **Reload the TV and any open pads.** Keep `$QK` for a few weeks.

### Going back, cheapest first

0. **C0, code only: don't.** The old version reads the welcome videos and the welcome song from the fields this update removed. On the migrated database it opens and nothing crashes, but:
   - nobody's welcome video plays (their picture shows instead), and the guests hear the original song, whatever the Settings page chose;
   - `/people` says "no video" for everyone, and a link typed into a person's video box is "saved" without a word and kept nowhere;
   - `/settings` shows the original song in its link box, and a song typed there is dropped the same way (the rest of the page saves; the videos chosen before stay in the database);
   - there is no Question of the Day: a day the presenter left on it opens on the first slide (Attendance), and the Calendar is the end again.

   Go back with C2 (it then puts the old code back) or with C1.
1. **C1, restore the backup** (always works; loses whatever was done since the update, attendance and answers too):
   1. Stop both servers (B1).
   2. Move new migration files aside: run `git -C "$REPO" status --short pocketbase/pb_migrations | grep -vxFf "$QK/git-status-before.txt"` and move every file it prints into `$QK`.
   3. `cd "$REPO/pocketbase" && mv pb_data "$QK/pb_data-qotd-failed" && cp -a "$QK/pb_data-before-qotd" pb_data`
   4. Put the old code back: `cd "$REPO" && git checkout -f "$(cat "$QK/commit-before-qotd.txt")" && cd sveltekit && npm ci && npm run build` (without internet: put the old `build` and `node_modules` folders from `$QK` back into `sveltekit/` instead).
   5. Start both servers; reload the browser tabs.
2. **C2, `migrate down 2`**, only **while the new code is still checked out**, with both servers stopped:
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate down 2
   ```
   - Answer `y` only if it lists exactly `1795344913_questions.js` and `1795344912_videos.js`.
   - **Good:** `Reverted 1795344913_questions.js` and `Reverted 1795344912_videos.js`. Every person and the settings get their video back in the old fields, from the video they point at (with the times it has now). Then put the old code back: C1 step 4, and start both servers.
   - **Lost by C2:** the names given to the videos, videos nothing uses (the `videos migration: undoing` line lists them), and the questions.
   - **A line containing `not rolling back: N questions and M answers`:** questions were added (or answered) since the update, and nothing was changed. Use C1, or, to throw the questions and their answers away: `sudo -u <user> env MM_QOTD_FORCE_DOWN=1 ./pocketbase migrate down 2`.

### Afterwards

- **The new code without the two migrations** (or after C2 with the new code still in place): the presenter works as before (welcome videos and the welcome song from the old fields), and the Question of the Day says it isn't set up on this server yet; → goes on as everywhere.
- **Deleting a video** (on the Videos page, or in the dashboard) takes it off whatever used it: that person has no welcome video, the guests hear the original song, a question shows no video. The Videos page says what uses a video before it is deleted.
- **Don't change the fields of `videos` or `questions`** in the admin dashboard (like the collections listed above).

## Earlier visitors become regular guests (one migration)

Another later, separate update: **install it after the Question of the Day.** (If it ever ships together with it, the three migrations go up in one `migrate up`: expect three `Applied` lines in step 4, and `migrate down 3` in C2.)

Before the guest screen's Add New Guest made People records, a guest was only a check-in: a name, an icon and He or She. Those older check-ins ("earlier visitors") show on the guest screen, but not on the People page, so they can't be edited. This update makes every one of them a **regular guest on the People page**, as if Add New Guest had added them. It changes the database with one migration, and no app code:

- `1795344914_guests_to_people.js`:
  - **One regular guest per name.** Names are compared the way the guest screen compared them: upper and lower case and extra spaces don't count, so "Mom", "mom" and " MOM " are one person. Accents do count ("José" and "Jose" are two). Names that only differ in the title's dot ("Mr Lopez", "Mr. Lopez") are one person too. Names are compared in full: two long names that only differ after 60 letters are two people (with the same name once cut, see below).
  - **Made from their most recent check-in:**
    - **the name.** A Mr., Mrs., Ms., Miss or Dr. at the start becomes the title, written as Add New Guest writes it ("mrs smith" becomes Mrs. smith). A name longer than Add New Guest's 60 letters is cut to 60; when two guests end up with the same name that way, their lines say so.
    - **Teacher**, with Guest and Active on;
    - **the most recent He or She** (from an older check-in if the newest has none);
    - **a copy of the icon's picture**, their own file, as Add New Guest copies it. If that icon was deleted, has no picture, or its picture file is missing or can't be copied, the icon of the check-in before is used, and so on. Without any, no picture.
  - **A name a regular guest already has** (with the title, e.g. "Grandma Rose"; "Mr. Lopez" matches a guest saved as "Mr Lopez" too): nobody new is added, and the check-ins go to that guest. A name a student or teacher has still makes a guest, as Add New Guest allows.
  - **Two check-ins of one person on one day** (possible for visitors, not for regular guests): the earliest stays, and the others are deleted. Their Feelings and Question of the Day answers move to the one that stays, unless it already has an answer to that question; then that one stays. An empty answer of the one that stays (every pick taken off) makes way for a real one.
    - **Two visitors with the same name on one day** (two Moms) are one person by this rule, so they become one check-in too. The person's line says `check-ins with different icons on … were made one` when their icons differed. This includes **today's check-ins**, so update after school: during the meeting, Welcome would greet one guest fewer.
  - **Each check-in keeps the name, icon and He or She it was saved with.** The slides show the person's name and picture, as for any regular guest.
  - Check-ins with no name are left as they are.
  - A new collection, `legacy_guest_conversion`, only visible in the admin dashboard, records exactly what was changed, so `migrate down` can undo it. It is only made when there is something to change.

Use the same `REPO`, `PB_URL` and `BRANCH` as at the top, and a backup folder of its own:

```bash
GK=~/mm-backups/guests; mkdir -p "$GK"
```

### A few days before

1. **A1-A4 still hold:** the Node version, how the servers run (the user that owns `pb_data`, and any `--dir`/`--migrationsDir`/`--hooksDir` flags: add them to every `./pocketbase` command below), the frontend address in `.env`, and the branch.
2. **Dry run** on a copy, exactly as in A5 (worth it: this update moves data). Expect one `Applied 1795344914_guests_to_people.js` line and these, each starting with `guests to people migration:`:
   - `N earlier visitors (M check-ins) became regular guests: X added to the People page, Y linked to a regular guest already there`;
   - `… check-ins linked; … same-day check-ins merged into the one kept (… answers moved, … answers dropped: the kept check-in already had one)`;
   - `pictures: … copied, … without (no icon with a picture), … not copied (see their lines)`;
   - `names: … titles moved to the title, … cut to 60 letters, … names written two ways made one person`;
   - maybe `… days with same-name check-ins that had different icons, made one (maybe two people with one name, like two Moms)`: look for `different icons` in the lines;
   - **one line per person:** `added "Mrs. smith" (from "mrs smith"; 3 check-ins, the last on 2026-05-14; title Mrs. split off; she; picture copied from the icon "Owl")`, or `linked "grandma rose" to the regular guest Grandma Rose (…)`. Read them: a name you'd rather write differently, or a note like `a student on the People page is also called Bluey` or `1 other added guest has this name too, once cut to 60 letters`, can be fixed on /people after the update.
   - Worth noting, but they stop nothing: `no picture: the icon "Sun": its picture file is missing` (that person gets no picture: give them one on /people), `picture copied from the icon "Fox" (not from the icon "Sun": …)` (an older icon's picture), and `warning: … check-ins point at a person who is gone` (left as they are).
   - `no earlier visitors: nothing to change`: there are none (the dry run copy may be from after the update).

### The update (after school)

1. **Stop both servers** (PocketBase and the Node server), as in B1.
2. **Back up** `pb_data`, the old frontend, and which version this is (C1 relies on them):
   ```bash
   cd "$REPO/pocketbase"
   [ -e "$GK/pb_data-before-guests" ] && mv "$GK" "$GK-$(date +%F-%H%M)" && mkdir -p "$GK"
   cp -a pb_data "$GK/pb_data-before-guests" && du -sh pb_data "$GK/pb_data-before-guests"   # same size
   cp -a "$REPO/sveltekit/build" "$REPO/sveltekit/node_modules" "$GK/"
   git -C "$REPO" rev-parse HEAD > "$GK/commit-before-guests.txt"
   git -C "$REPO" status --short > "$GK/git-status-before.txt"; cat "$GK/git-status-before.txt"
   ```
   Ask first about any ` M` line: the next step overwrites it.
3. **Get the new code:**
   ```bash
   cd "$REPO" && git fetch origin && git checkout -f -B "$BRANCH" "origin/$BRANCH" && git log --oneline -1
   ```
4. **Migrate by hand** (as PocketBase's user, with the same flags PocketBase is started with) **and read the output.** Expect exactly one `Applied` line:
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate up 2>&1 | tee "$GK/guests-up.log"
   [ "$(grep -c 'Applied ' "$GK/guests-up.log")" = 1 ] && grep -q 'Applied 1795344914_guests_to_people.js' "$GK/guests-up.log" && echo MIGRATED
   grep 'guests to people migration:' "$GK/guests-up.log"
   ```
   - **Good:** `MIGRATED`, and the `guests to people migration:` lines (the same as the dry run's, if nothing was checked in since).
   - `Error: Failed to apply migration ...`: nothing was changed, not even a picture (the copies are taken back, also when another migration of the same update failed). Go to C1.
5. **Build the frontend:** `cd "$REPO/sveltekit" && npm ci && npm run build` (as B5).
6. **Start PocketBase and the Node server** exactly as before (B6). PocketBase must print `Server started at ...` and no `Error:` line.
7. **Check:**
   ```bash
   curl -s -G "$PB_URL/api/collections/guest_dailies/records" --data-urlencode "filter=person = ''" --data-urlencode perPage=1 | grep -o '"totalItems":[0-9]*'   # only check-ins without a name: usually 0
   curl -s -G "$PB_URL/api/collections/people/records" --data-urlencode "filter=is_guest = true" --data-urlencode perPage=1 | grep -o '"totalItems":[0-9]*'   # the regular guests before, plus the "added" lines
   ```
   - Reload every open Morning Meeting tab (Ctrl+Shift+R).
   - `/people` lists them under Guests, with their pictures. Open one and Cancel: don't change anything yet (see C2).
   - On `/present`, the guest screen shows the same guests as before, the most recent first: they are regular guests now. The search finds them. Typing one of their names into Add New Guest offers "Check in …" instead of adding someone.
   - Don't check anyone in for the test (a check-in counts as using them, see C2).
8. **Reload the TV and any open pads.** Keep `$GK` for a few weeks.

### Going back, cheapest first

0. **C0, code only: not needed.** This update has no app changes, and the version before it shows regular guests the same way. To undo the conversion itself, use C2 or C1.
1. **C1, restore the backup** (always works; loses whatever was done since the update, attendance and answers too):
   1. Stop both servers (B1).
   2. Move new migration files aside: run `git -C "$REPO" status --short pocketbase/pb_migrations | grep -vxFf "$GK/git-status-before.txt"` and move every file it prints into `$GK`.
   3. `cd "$REPO/pocketbase" && mv pb_data "$GK/pb_data-guests-failed" && cp -a "$GK/pb_data-before-guests" pb_data`
   4. Put the old code back: `cd "$REPO" && git checkout -f "$(cat "$GK/commit-before-guests.txt")" && cd sveltekit && npm ci && npm run build` (without internet: put the old `build` and `node_modules` folders from `$GK` back into `sveltekit/` instead). Without this, PocketBase would convert the guests again when it starts.
   5. Start both servers; reload the browser tabs.
2. **C2, `migrate down 1`**, only **while the new code is still checked out**, with both servers stopped:
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate down 1
   ```
   - Answer `y` only if it lists exactly `1795344914_guests_to_people.js`.
   - **Good:** `Reverted 1795344914_guests_to_people.js`, after a `guests to people migration: undoing: …` line. The check-ins are earlier visitors again, exactly as before: the deleted same-day check-ins and their answers are back, and the people it added are deleted with their pictures. Then put the old code back (C1 step 4: without it, PocketBase converts them again when it starts), and start both servers. (`nothing to undo: there is no legacy_guest_conversion` instead of `undoing`: it had found no earlier visitors, or that record was deleted, see "Afterwards".)
   - **A line containing `not rolling back: the guests it made were used since`**, e.g. `1 added guest was edited` or `1 added guest was checked in again`: nothing was changed. Someone edited one of the new guests (name, title, picture, birthday, video), checked one in, gave one answers or attendance, or deleted one. Use C1. To roll back anyway: `sudo -u <user> env MM_GUESTS_FORCE_DOWN=1 ./pocketbase migrate down 1`. Their later check-ins then stay as one-off visitors, with the person's name; whatever else was done with those people (a new name, a birthday) is lost.

### Afterwards

- **The People page's Guests group is longer now.** Switch Active off for guests who won't come back (they leave the guest screen, their history stays), or delete them (that deletes their check-ins and answers too).
- **`legacy_guest_conversion`** stays in the database, only visible in the admin dashboard. Don't change it: C2 reads it. Once there's no going back, it can be deleted there; `migrate down` then leaves the guests as they are and only marks the migration undone.

## Icon tags and the new Icons page (one migration)

Another later, separate update: **install it after "Earlier visitors become regular guests".** (If it ever ships together with it, the two migrations go up in one `migrate up`: expect two `Applied` lines in step 4, and `migrate down 2` in C2.)

The Icons page is now a grid that handles a few thousand icons: a search, "Used for" (All, Guests, Calendar, Not used), the icons' tags (a row of chips, and under a tag with sub-tags a second row: Animals, then Birds, Bugs…), a sort, and "Select" to change many at once (Guests or Calendar on and off, Add tag…, Remove tag…, Delete…). An icon can have several tags; "Manage tags" adds, renames and deletes them, and the edit dialog can make a new one on the spot. Flipping a pill or changing an icon's tags never moves anything. Question of the Day's "Choose from Icons" shows the first 48 with a search and a tag; the calendar's "Show all icons" the first 48 with a search. One migration, and one new hook:

- `1795344915_icon_tags.js`: a new collection `icon_tags` (a name, unique not counting upper and lower case; an optional parent, one level deep: deleting a tag deletes its sub-tags; the emoji tool's `key` and `sort` for the tags it makes), and `icons.tags`, any number of tags per icon (deleting a tag takes it off its icons). Every icon starts without tags. Nothing existing is read or changed.
- `pocketbase/pb_hooks/icon_tags.pb.js` (with `icon_tags_check.js`): a tag saved through the API loses the spaces around its name, and a sub-tag of a sub-tag is refused.
- **The emoji tool tags its pictures** (`tools/guest-icons/README.md`): `import` makes the tags it needs (Animals, Animals › Birds…) and tags the icons it adds, and `tag` adds them to the emoji pictures added before this update. Pictures the teachers added themselves start without tags; the Icons page's Edit, or Select and "Add tag…", gives them some, and "Manage tags" makes the class's own (Winter, Our class…).

Use the same `REPO`, `PB_URL` and `BRANCH` as at the top, and a backup folder of its own:

```bash
TK=~/mm-backups/tags; mkdir -p "$TK"
```

### The update (after school)

1. **A1-A4 still hold** (the user that owns `pb_data`, and any `--dir`/`--migrationsDir`/`--hooksDir` flags: add them to every `./pocketbase` command below). No dry run is needed: the migration only adds a new, empty collection and an empty field.
2. **Stop both servers** (B1: the new hook would otherwise reload PocketBase in the middle of the checkout), and **back up** as for the earlier updates:
   ```bash
   cd "$REPO/pocketbase"
   [ -e "$TK/pb_data-before-tags" ] && mv "$TK" "$TK-$(date +%F-%H%M)" && mkdir -p "$TK"
   cp -a pb_data "$TK/pb_data-before-tags" && du -sh pb_data "$TK/pb_data-before-tags"   # same size
   cp -a "$REPO/sveltekit/build" "$REPO/sveltekit/node_modules" "$TK/"
   git -C "$REPO" rev-parse HEAD > "$TK/commit-before-tags.txt"
   ```
3. **Get the new code:** `cd "$REPO" && git fetch origin && git checkout -f -B "$BRANCH" "origin/$BRANCH" && git log --oneline -1`
4. **Migrate by hand** (as PocketBase's user, with the same flags) **and read the output.** Expect exactly one `Applied` line:
   ```bash
   cd "$REPO/pocketbase" && ./pocketbase migrate up 2>&1 | tee "$TK/tags-up.log"
   [ "$(grep -c 'Applied ' "$TK/tags-up.log")" = 1 ] && grep -q 'Applied 1795344915_icon_tags.js' "$TK/tags-up.log" && echo MIGRATED
   ```
   - `Error: Failed to apply migration ...`, with `a collection named "icon_tags" already exists` or `the icons already have a field named "tags"`: someone made one in the dashboard. Nothing was changed; rename or remove it there, then migrate again.
5. **Build and start** as B5 and B6, then reload every open Morning Meeting tab.
6. **Tag the emoji pictures** already there: `tag` in `tools/guest-icons/README.md` (dry run first). Then open the Icons page: the tags show above the grid.

### Going back, cheapest first

0. **C0, code only:** the version before ignores `icon_tags` and `icons.tags`, so the old code works on the migrated database: put the old code back (C1 step 4) and start both servers. The tags stay in the database for when the new code comes back.
1. **C1, restore the backup** as for the earlier updates (`$TK/pb_data-before-tags`, `$TK/commit-before-tags.txt`); it loses whatever was done since.
2. **C2, `migrate down 1`**, with both servers stopped. **Copy `pb_data` first:** `$TK/pb_data-before-tags` was made before the update, so it has no tags at all, and this copy is the only place the class's own tags (and which icons had them) are kept:
   ```bash
   cd "$REPO/pocketbase"
   cp -a pb_data "$TK/pb_data-before-rollback" && du -sh pb_data "$TK/pb_data-before-rollback"   # same size
   ./pocketbase migrate down 1
   ```
   Answer `y` only if it lists exactly `1795344915_icon_tags.js`. **Good:** `icon tags migration: undoing: 52 tags (3 of them the teachers' own) are removed, and 2000 icons lose their tags, once the whole rollback succeeds` (with your numbers), then `Reverted 1795344915_icon_tags.js`. Every tag is gone: `tag` puts the emoji's back after a later `migrate up`, but the class's own tags and what was tagged with them survive only in `$TK/pb_data-before-rollback`, so prefer C0. Then put the old code back (C1 step 4) before starting PocketBase: with the new code checked out, PocketBase adds the tags again when it starts (to keep the new code without tags, move `pocketbase/pb_migrations/1795344915_icon_tags.js` out of the folder first; the Icons page then shows no tags).
