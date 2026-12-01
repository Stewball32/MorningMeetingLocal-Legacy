# The classroom server (CachyOS, `http://meet.local`)

This sets the app up on a CachyOS PC that other devices find as **`meet.local`** (mDNS), with no port to type. The Pi at `meet.lan` stays untouched, as a fallback.

**This branch (`classroom-server`) has everything:**
- the guest changes;
- Feelings and the iPad pads;
- Question of the Day and the Videos list;
- the emoji pictures tool.

**When it's done:**

| What | Address |
|---|---|
| The app (presenter and editors) | `http://meet.local` |
| The iPads | `http://meet.local/pad` |
| The PocketBase dashboard | `http://meet.local/_/` |

**How it's wired:** Caddy (a small web server) answers on port 80. It passes `/api` and `/_/` to PocketBase and everything else to the app. PocketBase and the app only listen on the PC itself.

**Commands:** all of them work in fish. Run them from the checkout folder (the one with `setup.sh` in it), e.g. `cd ~/repos/Stewball32/MorningMeetingLocal-Legacy`, unless a step says otherwise.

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

Your copy of the Pi's data must be at `pocketbase/pb_data/data.db`. Make the copy with the Pi's PocketBase stopped; a copy taken while it runs can be broken. Then bring it up to date. This never touches the Pi:

```
cd pocketbase
./pocketbase migrate up
cd ..
```

- **Read the output.** It lists `Applied …` for each new migration: people, icons, settings, feelings, videos, questions.
- **Check for errors.** PocketBase prints an `Error` line if something fails, but still finishes as if all is well.
- **Starting empty instead:** make the dashboard login with `pocketbase/pocketbase superuser upsert you@example.com 'a-password'`.

## 4. Build the app

```
echo 'PUBLIC_POCKETBASE_URL=http://meet.local' > sveltekit/.env
cd sveltekit
pnpm build
cd ..
```

The address is baked into the app when it's built. If you ever change it, build again.

## 5. Start on boot

```
bash deploy/cachyos/install-services.sh
sudo loginctl enable-linger $USER
```

- **The script** installs and starts two services for this folder: `morning-meeting-pocketbase` and `morning-meeting-web`.
- **Linger** starts them at boot, without anyone logging in.
- **If something seems off:**
  - Check: `systemctl --user status morning-meeting-pocketbase morning-meeting-web`.
  - Logs: `journalctl --user -u morning-meeting-pocketbase -e` (or `-u morning-meeting-web`).

## 6. Caddy on port 80

```
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.orig
sudo cp deploy/cachyos/Caddyfile /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

`validate` should end with `Valid configuration`. The file has an optional part, switched off, that also puts BlueMap at `http://<this PC's IP>` with no port; its comments say how to turn it on.

## 7. The name `meet.local` (mDNS)

**First, check that nothing on the network already has the name.** Raspberry Pi OS announces `<hostname>.local` by itself, so a Pi called `meet` already **is** `meet.local`.

```
sudo systemctl enable --now avahi-daemon
avahi-resolve -n meet.local
```

**If it answers with another machine's address,** either rename the Pi, or pick another name for this PC, e.g. `morning`. With another name, use it in `sveltekit/.env` (then build again), in `deploy/cachyos/Caddyfile` and in `deploy/cachyos/morning-meeting-web.service` (`ORIGIN`). Then run steps 5 and 6 again.

**Then name this PC:**

```
sudo hostnamectl set-hostname meet
sudo systemctl restart avahi-daemon
avahi-resolve -n meet.local
```

The last line should print this PC's own address.

**BlueMap after the rename:**
- The PC's old `.local` name stops working, so open BlueMap at the PC's IP with its port (`http://<IP>:8100`), or at `http://meet.local:8100`.
- To use the IP with no port, turn on the BlueMap part of the Caddy file (step 6).

## 8. Firewall

If `sudo ufw status` says `active`:

```
sudo ufw allow 80/tcp
sudo ufw allow 5353/udp
```

## 9. Check it

On an iPad on the classroom Wi-Fi, in Safari, type the whole `http://meet.local`. A bare `meet.local` can turn into a web search. Bookmark it, then check:

1. `http://meet.local/present` shows the class.
2. `http://meet.local/pad` shows "Who are you?".
3. `http://meet.local/_/` shows the PocketBase dashboard.

**Devices:** iPads, iPhones, Macs and Windows 10/11 find `.local` names by themselves. Some Android devices and Chromebooks don't, and the app needs the name to reach its data. Open the presenter once on the device that runs the TV.

## 10. The emoji pictures

The first command needs internet once:

```
node tools/guest-icons/guest-icons.mjs download
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --dry-run
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090
```

- It only adds pictures, and skips names you already have.
- Add `--groups vehicles,sky` for those too.
- Afterwards, open the Icons page once, so PocketBase makes the small copies before class.

## Backups

In the dashboard (`http://meet.local/_/`), turn on **Settings → Backups → auto backups**, e.g. daily, keeping 7. They land in `pocketbase/pb_data/backups`; copy one off the PC now and then.

## Updating later

```
git pull
cd sveltekit
pnpm install --frozen-lockfile
pnpm build
cd ..
systemctl --user restart morning-meeting-pocketbase morning-meeting-web
```

- Make a backup first: the dashboard's Backups page, "Initialize new backup".
- New migrations apply when PocketBase restarts.

## The fallback

The Pi keeps its own copy of the data, from the day you copied it. Anything entered on this PC isn't on the Pi: attendance, new guests, feelings. That's fine for a day's fallback; to switch for good, copy the data again.
