# The classroom server (CachyOS, `http://<pc-name>.local`)

This sets the app up on a CachyOS PC that other devices find by its own name plus `.local` (mDNS), with no port to type. The examples use the PC name `a1`, so the address is `http://a1.local`. The Pi at `meet.lan` stays untouched, as a fallback.

**What this branch (`classroom-server`) has:**
- the guest changes;
- Feelings and the iPad pads;
- Question of the Day and the Videos list;
- earlier visitors becoming regular guests on the People page (see "Updating later");
- the emoji pictures tool.

**When it's done:**

| What | Address |
|---|---|
| The app (presenter and editors) | `http://a1.local` |
| The iPads | `http://a1.local/pad` |
| The PocketBase dashboard | `http://a1.local/_/` |

**How it fits together:**
- Caddy (a small web server) answers on port 80, but only for that address. It passes `/api` and `/_/` to PocketBase and everything else to the app.
- PocketBase and the app only listen on the PC itself.
- Anything else on the PC, like a cloudflared tunnel, is left alone.
- **The address is set in one place,** `sveltekit/.env` (`PUBLIC_POCKETBASE_URL`). The build, the services and Caddy all read it from there.

**The commands:** all of them work in fish. Run them from the checkout folder (the one with `setup.sh` in it), e.g. `cd ~/repos/Stewball32/MorningMeetingLocal-Legacy`.

## 1. Packages

```
sudo pacman -S --needed git unzip nodejs pnpm avahi caddy
node --version
```

`node --version` must be 22.22.2+, 24.15+ or 26+. CachyOS's `nodejs` is fine.

## 2. PocketBase and the app's packages

```
bash setup.sh
```

- It downloads PocketBase **0.26.6** into `pocketbase/`. Keep that exact version: the migrations and hooks are written for it.
- **Sample data: answer N.** Y would move your own `pocketbase/pb_data` aside and put the made-up class in its place.
- **pnpm install: answer Y.** It installs exactly the tested versions.

## 3. Your data from the Pi

**Where it goes:** your copy of the Pi's data must be at `pocketbase/pb_data/data.db`.

**Make the copy safely:** stop the Pi's PocketBase first. A copy taken while it runs can be broken.

**Bring it up to date** (this never touches the Pi):

```
cd pocketbase
./pocketbase migrate up
cd ..
```

**Read the output:**
- It lists `Applied …` for each new migration: people, icons, settings, feelings, videos, questions.
- PocketBase prints an `Error` line if something fails, but still finishes as if all is well, so look for one.

**Starting empty instead:** make the dashboard login with `pocketbase/pocketbase superuser upsert you@example.com 'a-password'`.

## 4. The address, and the build

Use your PC's name; `hostnamectl hostname` shows it.

```
echo 'PUBLIC_POCKETBASE_URL=http://a1.local' > sveltekit/.env
cd sveltekit
pnpm build
cd ..
```

The address is baked into the app when it's built. If you ever change it, run `pnpm build`, then steps 5 and 6 again.

## 5. Start on boot

```
bash deploy/cachyos/install-services.sh
sudo loginctl enable-linger $USER
```

**What these do:**
- **The script** installs and starts two services for this folder and address: `morning-meeting-pocketbase` and `morning-meeting-web`.
- **Linger** makes them start at boot, without anyone logging in.

**Checks:**
- Are they running? `systemctl --user status morning-meeting-pocketbase morning-meeting-web`
- Logs: `journalctl --user -u morning-meeting-pocketbase -e` (or `-u morning-meeting-web`).

## 6. Caddy on port 80

```
sudo bash deploy/cachyos/install-caddy.sh
```

**What the script does:**
- fills in your address;
- checks the file;
- keeps your old `/etc/caddy/Caddyfile` as `/etc/caddy/Caddyfile.orig`;
- installs the new one and starts Caddy.

**Before running it for real,** `bash deploy/cachyos/install-caddy.sh --print` shows the file it would install.

## 7. The `.local` name (mDNS)

```
sudo systemctl enable --now avahi-daemon
avahi-resolve -n (hostnamectl hostname).local
```

The last line should print this PC's own address. That's fish syntax; in bash, write `$(hostnamectl hostname)`.

## 8. Firewall

If `sudo ufw status` says `active`:

```
sudo ufw allow 80/tcp
sudo ufw allow 5353/udp
```

## 9. Check it

1. On an iPad on the classroom Wi-Fi, in Safari, type the whole address: `http://a1.local`. A bare `a1.local` can turn into a web search.
2. Bookmark it.
3. Check each of these:
   - `http://a1.local/present` shows the class.
   - `http://a1.local/pad` shows "Who are you?".
   - `http://a1.local/_/` shows the PocketBase dashboard.

**Which devices find `.local` names:**
- **On their own:** iPads, iPhones, Macs and Windows 10/11.
- **Maybe not:** some Android devices and Chromebooks. The app needs the name to reach its data, so open the presenter once on the device that runs the TV.

## 10. The emoji pictures

Every school-appropriate Google emoji, each with its tag on the Icons page (like Animals › Birds or Faces › Happy):

```
node tools/guest-icons/guest-icons.mjs download
node tools/guest-icons/guest-icons.mjs tag http://127.0.0.1:8090
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --all --dry-run
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --all
```

- **Run them after the update with the icon tags** (migration `1795344915_icon_tags.js`, see "Updating later"). Before it, import still works and says the tags come later; `tag` then waits for the update.
- `download` needs internet, once: about 26 MB of pictures.
- `tag` gives the emoji pictures you added before (the guest pictures) their tag: Animals › Mammals, Food & drink › Fruit and so on. It only adds tags, never takes one off, and your own pictures get none. Running it again changes nothing. Run it once, after the update: later it would also put back emoji tags you had taken off or deleted.
- `import --all` adds the ones you don't have yet, each with its tag:
  - the guest groups (animals, plants, food, sports, games, art) **for guests**, as before;
  - everything else (faces, people, places, holidays, clothes, things, symbols, vehicles, sky) **not for guests**: on the Icons page and in "Choose from Icons", but not on Add New Guest.
- The tools make the tags they need, once each, and find them again after you rename them. A tag of yours with the same name (say "Birds") is left alone; the emoji's is then "Birds (emoji)".
- **Your own tags:** on the Icons page, **Manage tags** adds, renames and deletes tags and sub-tags (Winter, Our class, Halloween…), Edit tags one icon ("Add tag", or "New tag" on the spot), and **Select**, then **Add tag…** or **Remove tag…**, tags many at once. The emoji's tags can be renamed or deleted like yours; deleting a tag takes it off its icons and keeps the icons.
- **To make some of them guest icons:** on the Icons page, pick a tag, press **Select**, tick them, then **Guests on**.
- Import only adds pictures, and skips names you already have. Without `--all`, only the guest groups.
- **Flags** come only when you ask: `--groups flags` instead of `--all`. Whether and which is yours to decide; delete any you don't want.
- **Left out on purpose:** alcohol, tobacco, drugs and needles, weapons, gambling, death, rude gestures, kissing couples, anything sexualised, toilet humour, religious symbols and places of worship. `tools/guest-icons/README.md` has the list and the reasons, and how to look at every picture first (`preview`).

## Backups

1. In the dashboard (`http://a1.local/_/`), turn on **Settings → Backups → auto backups**, e.g. daily, keeping 7.
2. They land in `pocketbase/pb_data/backups`. Copy one off the PC now and then.

## Updating later

```
git pull
cd sveltekit
pnpm install --frozen-lockfile
pnpm build
cd ..
systemctl --user restart morning-meeting-pocketbase morning-meeting-web
```

- **First, make a backup:** on the dashboard's Backups page, "Initialize new backup".
- **New migrations** apply when PocketBase restarts.

### Earlier visitors become regular guests

The update with `1795344914_guests_to_people.js` changes data, so **make the backup first** and wait until it's listed.

**Update after school,** when no guest is checked in today: the restart converts today's check-ins too, and two visitors with one name on one day become one (see below), so during the meeting Welcome could greet one guest fewer.

**What it does** when PocketBase restarts:
- Every old guest check-in without a People record (an "earlier visitor") becomes a regular guest on the People page, one per name, so you can edit them.
- Each is made from their latest check-in:
  - the name, with a Mr., Mrs., Ms., Miss or Dr. at the start moved to the title;
  - Teacher, Guest and Active on;
  - the latest He or She;
  - a copy of the latest icon's picture.
- A name a regular guest already has joins that guest instead.
- Two check-ins of one person on one day become one, and the answers move to it.
  - **Two visitors with the same name on one day** (like two Moms) count as one person too, so they become one check-in. If both answered a question, the first one's answer stays.
  - The line of that person says `check-ins with different icons on … were made one` when their icons differed.
- Two long names that only differ after 60 letters stay two people, with the same name cut to 60 letters. Their lines say so; rename one on the People page.
- DEPLOY.md, "Earlier visitors become regular guests", has the details.

**What it did:** `journalctl --user -u morning-meeting-pocketbase | grep 'guests to people'` shows a summary, then one line per person.

**Going back:** PocketBase would convert them again whenever it starts, so the file has to go too:

```
systemctl --user stop morning-meeting-pocketbase
cd pocketbase
./pocketbase migrate down 1
mv pb_migrations/1795344914_guests_to_people.js ~/
cd ..
systemctl --user start morning-meeting-pocketbase
```

- `migrate down 1` asks first. Answer `y` only if it lists exactly `1795344914_guests_to_people.js`.
- **Good:** `Reverted 1795344914_guests_to_people.js`. Every check-in is back as it was, and the guests it added are deleted, with their pictures.
- **`not rolling back`:** the new guests were used since (edited, checked in, given answers), and nothing was changed. Then do the same steps without `migrate down`, and restore the backup on the dashboard's Backups page; that loses everything since the backup. Or force it: `env MM_GUESTS_FORCE_DOWN=1 ./pocketbase migrate down 1`. Their later check-ins then stay as one-off visitors.
- **To convert them again later:** `git checkout pocketbase/pb_migrations/1795344914_guests_to_people.js`, then restart PocketBase.

### Icon tags

The update with `1795344915_icon_tags.js` lets icons have tags (Animals, Animals › Birds, Faces, your own Winter…), for the new Icons page's filters. It only adds an empty `icon_tags` collection and an empty `tags` field on icons: nothing else changes.

- PocketBase adds them when it restarts. Then tag the emoji pictures you already have: `tag` in step 10.
- Your own pictures start without tags. Give one some with Edit on the Icons page ("Add tag" finds one or makes a new one), or several at once with Select, then "Add tag…". "Manage tags" adds tags and sub-tags (Snow days under Winter), renames and deletes them.
- **Going back:** stop PocketBase, `cd pocketbase && ./pocketbase migrate down 1` (answer `y` only if it lists exactly `1795344915_icon_tags.js`), move that file out of `pb_migrations/`, and start PocketBase. The Icons page then works without tags. Every tag is gone, your own too: copy `pb_data` first if you might want them back.

## The fallback

- **The Pi keeps its own copy of the data,** from the day you copied it.
- **Anything entered on this PC isn't on the Pi:** attendance, new guests, feelings.
- That's fine for a day's fallback. To switch for good, copy the data again.
