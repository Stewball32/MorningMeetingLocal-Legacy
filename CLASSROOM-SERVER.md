# The classroom server (CachyOS, `http://<pc-name>.local`)

This sets the app up on a CachyOS PC that other devices find by its own name plus `.local` (mDNS), with no port to type. The examples use the PC name `a1`, so the address is `http://a1.local`. The Pi at `meet.lan` stays untouched, as a fallback.

**What this branch (`classroom-server`) has:**
- the guest changes;
- Feelings and the iPad pads;
- Question of the Day and the Videos list;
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

```
node tools/guest-icons/guest-icons.mjs download
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --dry-run
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090
```

- `download` needs internet, once.
- Import only adds pictures, and skips names you already have.
- Add `--groups vehicles,sky` for those groups too.
- Afterwards, open the Icons page once, so PocketBase makes the small copies before class.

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

## The fallback

- **The Pi keeps its own copy of the data,** from the day you copied it.
- **Anything entered on this PC isn't on the Pi:** attendance, new guests, feelings.
- That's fine for a day's fallback. To switch for good, copy the data again.
