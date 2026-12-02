# Emoji icons: Google's emoji pictures

This adds Google's emoji pictures (Noto Emoji) to the **Icons** page, each with its category.
There are two kinds:

- **The guest pictures** (animals, plants, food, sports, games, art) come in **for guests**: Add
  New Guest offers them.
- **Everything else** that suits a school (faces, people, places, holidays, clothes, things,
  symbols, vehicles, sky and weather) comes in **not for guests**. They are on the Icons page and
  in Question of the Day's "Choose from Icons", and you can make some guest icons there (see
  "Making some of them guest icons" below).

| group      | pictures | category on the Icons page | for guests | added                         |
| ---------- | -------: | -------------------------- | ---------- | ----------------------------- |
| `animals`  |      132 | Animals                    | yes        | always                        |
| `plants`   |       29 | Plants                     | yes        | always                        |
| `food`     |      122 | Food & drink               | yes        | always                        |
| `sports`   |       33 | Sports                     | yes        | always                        |
| `games`    |       18 | Games & toys               | yes        | always                        |
| `art`      |        7 | Art                        | yes        | always                        |
| `vehicles` |       73 | Vehicles                   | no         | with `--all`                  |
| `sky`      |       48 | Sky & weather              | no         | with `--all`                  |
| `smileys`  |      163 | Faces                      | no         | with `--all`                  |
| `people`   |      338 | People & hands             | no         | with `--all`                  |
| `places`   |       62 | Places                     | no         | with `--all`                  |
| `events`   |       23 | Holidays & events          | no         | with `--all`                  |
| `clothing` |       46 | Clothes                    | no         | with `--all`                  |
| `objects`  |      238 | Things (clocks too)        | no         | with `--all`                  |
| `symbols`  |      117 | Symbols                    | no         | with `--all`                  |
| `flags`    |      270 | Flags                      | no         | only when you ask (see Flags) |

It never deletes an icon, and never changes one, except to fill in an empty category (see
`categorize`). It only adds the pictures whose name isn't on the Icons page yet. Upper and lower
case don't count, so "ladybug" there means Ladybug is skipped. Running it twice adds nothing the
second time.

You need Node 22 or newer (`node --version`), the same Node the app uses. There is nothing to
install. Run the commands below in a terminal, from the repo folder (the one with `DEPLOY.md` in
it). From any other folder, write the whole path to `guest-icons.mjs` instead of
`tools/guest-icons/guest-icons.mjs`.

**Which address:** the commands below use `http://127.0.0.1:8090`, PocketBase on the computer you
type them on: the classroom server, or your laptop. On a laptop on the Pi's network, use
`http://meet.lan` instead.

## 1. Download the pictures (needs the internet)

```bash
node tools/guest-icons/guest-icons.mjs download
```

This saves about 26 MB of pictures in `tools/guest-icons/png/` (21 MB without the flags; the guest
pictures alone are 5 MB). Pictures already there are skipped, so run it again if it stops halfway.
After this, steps 3 and 4 need no internet, so they work on the classroom network.

## 2. Look at them

```bash
node tools/guest-icons/guest-icons.mjs preview
```

Then open `tools/guest-icons/preview.html` in a web browser: every picture with its name, by
group, and at the end what is left out and why. `list` prints the groups and their counts, and
`list --names` every name.

## 3. Add them

First a dry run: it lists what it would add and changes nothing. Then the real thing.

**Everything but the flags** (the guest pictures for guests, the rest not):

```bash
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --all --dry-run
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --all
```

**Only the guest pictures:** the same without `--all`.

At the end it prints how many it added (for guests and not), how many it skipped (already there)
and how many failed, with the reason. If some failed or it stopped, run the same command again: it
adds only the rest.

- **Some groups only:** `--groups smileys`, or `--groups people,clothing`, instead of `--all`. Each
  group comes in as the table says: for guests or not.
- **For the calendar too:** add `--calendar` to also offer the new icons on the Calendar
  Observances page.
- **The classroom network has no internet?** Do steps 1 and 2 at home, then step 3 on the
  classroom network with the same laptop: the pictures are already in `png/`.
- **"Can't reach PocketBase"** means nothing answered at that address: PocketBase isn't running,
  or this computer isn't on that network.
- **"has the older icons"** or **"no Guests switch"** means that PocketBase doesn't have this
  version of Morning Meeting yet. Update it first (`DEPLOY.md`), then run the import again. Nothing
  was added.
- **"no categories yet"**: that PocketBase's Morning Meeting is from before the categories. The
  icons are added anyway, without a category; after the update, run step 4.
- **To be extra careful:** make a PocketBase backup first (in the PocketBase dashboard: Settings,
  then Backups). Restoring that backup takes away everything this added in one go, along with
  anything else changed since the backup.

## 4. Categories for the pictures you added before

The emoji icons added before the categories (the guest pictures, for example) have none yet: the
Icons page lists them under "My own". `categorize` gives each its group's category:

```bash
node tools/guest-icons/guest-icons.mjs categorize http://127.0.0.1:8090 --dry-run
node tools/guest-icons/guest-icons.mjs categorize http://127.0.0.1:8090
```

- It only fills in an **empty** category, of an icon **named like one of these pictures** (also by
  its old name, like "Lady Beetle"). It changes nothing else, and never changes a category you
  chose.
- Your own pictures keep an empty category: "My own".
- It prints how many it set, by category. Running it again sets 0.
- An icon of yours with a picture's name (say, your own photo named "Dog") gets that category too
  (Animals). Change it on the Icons page if you like: categorize leaves it alone from then on.

## What is left out, and why

About 200 pictures are left out on purpose, and every skin-tone and hair-colour copy of a person or
a hand: they come in the default yellow only. `list` and `preview.html` show every one with its
reason; `manifest.json` has the full list (`excluded`), and the judgement calls that stay
in (`kept`), each with a one-line reason. In short:

- **Out:** alcohol, tobacco, drugs and needles (the syringe and the pill), blood, weapons (guns of
  any kind, knives, swords, the dagger, the bomb, the bow and arrow, the ninja's sword), gambling,
  death and graves, violence (the fight cloud), rude gestures (the middle finger, the sign of the
  horns), the swearing face, kissing couples and couples with a heart, the lips and the kiss mark,
  anything sexualised (the biting lip, the "bunny girl" dancers, the love hotel), the pile of poo
  and the vomiting face, the woozy (drunk-looking) face, devils (the two horned faces, and the
  ogre, which Noto draws as a red devil with horns and fangs), religious symbols and places of
  worship, star signs, the symbols that are words or buttons rather than pictures, and smaller
  copies of a shape (the large square and diamond are in).
- **In, as holiday decorations:** the Christmas tree, Santa, the menorah, the diya lamp, the
  jack-o-lantern, the red envelope, the firecracker. The menorah and the diya lamp are under
  Holidays & events.
- **In, as judgement calls:** the skull, the ghost, the goblin mask (no horns), vampires and
  zombies (Halloween), the money bag, the axe (a woodcutter's tool), the face with a halo, the
  folded hands ("please", "thank you"), the tongue (taste). `kept` in `manifest.json` has the rest.
- **Devils out, the baby angel in:** the devils are left out as a costume many schools ask
  children not to wear, not as religion. The baby angel stays as a Christmas decoration, like the
  menorah. If you see it differently, delete the angel on the Icons page. To let the devils in
  instead, delete their three `DEVIL` lines in `rules.mjs` and rebuild the list (see "For whoever
  maintains this").

Don't want one? Delete it on the Icons page (it comes back if you run `import` again for its
group), or leave its group out with `--groups`.

## Flags

The 270 flags (every country, plus the chequered, pirate, rainbow and transgender flags) come only
when you name them:

```bash
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --groups flags --dry-run
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --groups flags
```

Nothing is left out of the flags: whether your class wants them, and which, is yours to decide.
Look at them in `preview.html` first, and delete any you don't want on the Icons page.

## Making some of them guest icons

The pictures that came in not for guests (faces, people, vehicles and so on) aren't offered on
Add New Guest. To offer some:

1. Open the **Icons** page and pick the category (for example Vehicles), or search.
2. Press **Select**, tick the ones you want (or "Select all shown").
3. Press **Guests on**.

One at a time works too: switch Guests on for that icon.

## Removing one you don't like

Open the **Icons** page and find the icon. You have two choices:

- **Delete** removes it for good. Before it deletes, the page says what uses the icon.
- **Switch Guests off** keeps the icon but stops offering it to new guests.

Guests who already picked it keep their picture: Add New Guest gives each guest a copy. Running
`import` again would add a deleted icon back. To keep it out, leave that icon with Guests switched
off rather than deleting it, or leave out its group with `--groups`.

## The names

The names are Unicode's English names for the emoji, like "Red Apple" or "Woman's Hat". A few that
a kindergarten wouldn't say are renamed: Ladybug, Sheep, Bee, Dinosaur, Germ, Tree, Orange, Corn,
Fried Egg, Chicken Leg, Juice Box, Football, Golf, Dice, Hugging Face, Yummy Face, Silly Face,
Flip-flop (Unicode's "Thong Sandal"), Capital Letters, Lowercase Letters, Numbers, ABC, and
Number 0 to Number 10. If the Icons page already has the old name (for example "Lady Beetle"), the
renamed picture is skipped too, so you don't get the same picture twice.

## License

The pictures are Google's Noto Emoji images, under the Apache License 2.0
(https://github.com/googlefonts/noto-emoji). You may use them in class, change them, and share
them. If you pass them on to others, keep this license note with them.

## For whoever maintains this

- `manifest.json` lists every picture: its name, file, group, Unicode subgroup and emoji. It also
  lists the pictures left out (`excluded`, with the reason), the judgement calls kept (`kept`, with
  the reason), the ones Noto doesn't have yet (`missing`) and the renames. Don't edit it by hand.
  `build-manifest.mjs` makes it from Unicode's `emoji-test.txt`, with the rules in `rules.mjs`: the
  groups, the exclusions, the judgement calls and the renames are at the top of that file.
  ```bash
  node tools/guest-icons/build-manifest.mjs https://www.unicode.org/Public/emoji/latest/emoji-test.txt
  ```
  You can give it a saved copy of `emoji-test.txt` instead of the address. It checks every picture
  on Noto's server. Add `--offline` to skip that check and keep the old `missing` list.
- A new Unicode subgroup stops the build until `rules.mjs` gives it a group, so nothing new comes
  in unreviewed. Newer emoji whose names say a weapon, alcohol or tobacco are left out by
  themselves. Look at a rebuild in `preview.html` before committing it.
- The tests: `node --test tools/guest-icons/rules.test.mjs` (Node 22, nothing to install). With
  `EMOJI_TEST=<emoji-test.txt>` they also check the manifest is what the rules make of that file.
- The groups' keys are the Icons page's categories (`icons.category`, migration
  `1795344915_icon_categories.js`; their names are in `sveltekit/src/lib/icons/categories.ts`).
  Keep the two in step.
- The pictures come from `https://fonts.gstatic.com/s/e/notoemoji/latest/<codepoints>/512.png`.
  They are 512 x 512 PNGs.
- `png/` and `preview.html` are not kept in git (see `.gitignore`). `download` gets the pictures
  again.
- `import` and `categorize` don't log in, because the `icons` collection lets anyone add and
  change icons (see `pocketbase/pb_migrations`).
