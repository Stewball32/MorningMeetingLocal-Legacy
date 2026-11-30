# Guest icons: Google's emoji pictures

This adds Google's emoji pictures (Noto Emoji) as icons for guests. Add New Guest then offers
them. The groups:

| group      | pictures | added                              |
| ---------- | -------: | ---------------------------------- |
| `animals`  |      132 | yes                                |
| `plants`   |       29 | yes                                |
| `food`     |      122 | yes                                |
| `sports`   |       33 | yes                                |
| `games`    |       18 | yes                                |
| `art`      |        7 | yes                                |
| `vehicles` |       73 | only when you ask (`--groups`)     |
| `sky`      |       48 | only when you ask: sky and weather |

It never changes or deletes an icon. It only adds the pictures whose name isn't on the Icons page
yet. Upper and lower case don't count, so "ladybug" there means Ladybug is skipped. Running it
twice adds nothing the second time.

You need Node 22 or newer, the same Node the app uses. There is nothing to install. Run the
commands below from the repo folder, the one with `DEPLOY.md` in it.

## 1. Look at them first

```bash
node tools/guest-icons/guest-icons.mjs list            # the groups and how many pictures each has
node tools/guest-icons/guest-icons.mjs list --names    # every name too
node tools/guest-icons/guest-icons.mjs preview         # writes tools/guest-icons/preview.html
```

Open `tools/guest-icons/preview.html` in a web browser to see every picture with its name. It
shows them once step 2 has downloaded them.

## 2. Download the pictures (needs the internet)

```bash
node tools/guest-icons/guest-icons.mjs download
```

This saves about 6 MB of pictures in `tools/guest-icons/png/`. Pictures already there are
skipped, so you can run it again if it stops halfway. After that, step 3 needs no internet, so it
works on the classroom network.

## 3. Add them

Try it first. A dry run lists what it would add and changes nothing:

```bash
node tools/guest-icons/guest-icons.mjs import http://meet.lan --dry-run
```

Then add them for real:

```bash
node tools/guest-icons/guest-icons.mjs import http://meet.lan
```

At the end it prints how many it added, how many it skipped (already there) and how many failed,
with the reason.

- **On the classroom Pi**, or a laptop on the classroom network, the address is `http://meet.lan`.
  If the Pi has no internet, either copy the whole `tools/guest-icons` folder (with `png/`) to it,
  or run step 3 from your laptop on the classroom network.
- **On your laptop's own PocketBase**, the address is `http://127.0.0.1:8090`.
- **Some groups only:** `--groups sports`, or `--groups animals,food,vehicles`.
- **For the calendar too:** `--calendar` also offers the new icons on the Calendar Observances
  page. Without it, they are for guests only.
- **To be extra careful:** make a PocketBase backup first (in the PocketBase dashboard: Settings,
  then Backups). Restoring that backup takes away everything this added in one go, along with
  anything else changed since the backup.

## Removing one you don't like

Open the **Icons** page in the app and find the icon. You have two choices:

- **Delete** removes it for good. Before it deletes, the page says what uses the icon.
- **Switch Guests off** keeps the icon but stops offering it to new guests.

Guests who already picked it keep their picture: Add New Guest gives each guest a copy. Running
`import` again would add a deleted icon back. To keep it out, leave that icon with Guests switched
off rather than deleting it, or leave out its group with `--groups`.

## The names

The names are Unicode's English names for the emoji, like "Red Apple". A few that a kindergarten
wouldn't say are renamed: Ladybug, Sheep, Bee, Dinosaur, Germ, Tree, Orange, Corn, Fried Egg,
Chicken Leg, Juice Box, Football, Golf and Dice. If the Icons page already has the old name (for
example "Lady Beetle"), the renamed picture is skipped too, so you don't get the same picture
twice.

Some are left out: alcohol, the kitchen knife, the water pistol (a toy gun), the slot machine and
the four card suits.
`node tools/guest-icons/guest-icons.mjs list` shows them.

## License

The pictures are Google's Noto Emoji images, under the Apache License 2.0
(https://github.com/googlefonts/noto-emoji). You may use them in class, change them, and share
them. If you pass them on to others, keep this license note with them.

## For whoever maintains this

- `manifest.json` lists every picture: its name, file, group, Unicode subgroup and emoji. It also
  lists the pictures left out (`excluded`, with the reason), the ones Noto doesn't have yet
  (`missing`) and the renames. Don't edit it by hand. `build-manifest.mjs` makes it from
  Unicode's `emoji-test.txt`. The groups, the exclusions and the renames are at the top of that
  script:
  ```bash
  node tools/guest-icons/build-manifest.mjs https://www.unicode.org/Public/emoji/latest/emoji-test.txt
  ```
  You can give it a saved copy of `emoji-test.txt` instead of the address. It checks every picture
  on Noto's server. Add `--offline` to skip that check and keep the old `missing` list.
- The pictures come from `https://fonts.gstatic.com/s/e/notoemoji/latest/<codepoints>/512.png`.
  They are 512 x 512 PNGs.
- `png/` and `preview.html` are not kept in git (see `.gitignore`). `download` gets the pictures
  again.
- `import` doesn't log in, because the `icons` collection lets anyone add icons (see
  `pocketbase/pb_migrations`).
