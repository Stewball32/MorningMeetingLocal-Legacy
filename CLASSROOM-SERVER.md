# The classroom server (CachyOS, `meet.local`)

This sets the app up on a CachyOS machine that other devices find as **`meet.local`** (mDNS). The Pi at `meet.lan` stays untouched as a fallback.

**Branch:** `classroom-server`. It has everything:
- **the guest changes:** guests after the teachers, and Add New Guest;
- **Feelings and the iPad pads;**
- **Question of the Day and the Videos list;**
- **the emoji pictures tool** in `tools/guest-icons`.

**Addresses when it's done:**

| What | Address |
|---|---|
| The app (presenter and editors) | `http://meet.local:3000` |
| The iPads | `http://meet.local:3000/pad` |
| PocketBase (the app talks to it; the dashboard is at `/_/`) | `http://meet.local:8090` |

The commands below work in fish.

## 1. Packages

```
sudo pacman -S --needed git unzip nodejs pnpm avahi
node --version
```

`node --version` must be 22.22.2+, 24.15+ or 26+. CachyOS's `nodejs` is fine.

## 2. The code, PocketBase and the address

```
git clone -b classroom-server https://github.com/Stewball32/MorningMeetingLocal-Legacy.git ~/MorningMeeting
cd ~/MorningMeeting
bash setup.sh
echo 'PUBLIC_POCKETBASE_URL=http://meet.local:8090' > sveltekit/.env
```

**`setup.sh`:**
- it downloads PocketBase **0.26.6** into `pocketbase/`. Keep that exact version: the migrations and hooks are written for it.
- Answer **N** to the sample data, unless you want the made-up class.
- Answer **Y** to pnpm install. It installs exactly the tested versions (`pnpm-lock.yaml`).

**The `.env` line** is baked into the app when it's built. If you ever change the name or port, run `pnpm build` again.

## 3. Your data from the Pi (skip it to start empty)

1. **On the Pi:** stop PocketBase first. A copy made while it runs can be broken.
2. **Pack up** the Pi's `pocketbase/pb_data` folder, e.g. `tar czf ~/pb_data-pi.tar.gz -C ~/MorningMeetingLocal/pocketbase pb_data`.
3. **Start the Pi's PocketBase again.**
4. **On the server,** unpack it into `~/MorningMeeting/pocketbase/`, so you have `~/MorningMeeting/pocketbase/pb_data/data.db`.
5. **Update the copied data** (this never touches the Pi):

```
cd ~/MorningMeeting/pocketbase
./pocketbase migrate up
```

- **Read the output.** It lists `Applied …` for each new migration: up to 9 on top of what the Pi has (people, icons, settings, feelings, videos, questions).
- **Look for errors.** PocketBase prints an `Error` line if something fails, but still exits as if all is well.
- **Starting empty instead:** create the admin login first with `./pocketbase superuser upsert you@example.com 'a-password'`.

## 4. Build the app

```
cd ~/MorningMeeting/sveltekit
pnpm build
```

If you answered N to pnpm install in `setup.sh`, run `pnpm install --frozen-lockfile` first.

## 5. `meet.local` (mDNS)

**First, check that nothing on the network already uses the name.** Raspberry Pi OS announces `<hostname>.local` by itself, so a Pi called `meet` already **is** `meet.local`.
- **To check from the server:** `sudo systemctl enable --now avahi-daemon`, then `avahi-resolve -n meet.local`.
- **If it answers with another machine's address,** either pick another name for the server (e.g. `morning`), or rename the Pi.
- **If you pick another name,** put it in `sveltekit/.env` and in the web service's `ORIGIN`, and build again.

```
sudo hostnamectl set-hostname meet
sudo systemctl enable --now avahi-daemon
sudo systemctl restart avahi-daemon
avahi-resolve -n meet.local
```

The last command should print this server's own address.

**Firewall:** if `sudo ufw status` says active:

```
sudo ufw allow 5353/udp
sudo ufw allow 3000/tcp
sudo ufw allow 8090/tcp
```

**Which devices find `.local` names:**
- **By themselves:** iPads, iPhones, Macs and Windows 10/11.
- **Maybe not:** some Android devices and Chromebooks. The app needs the name to work, because it reaches PocketBase at `meet.local`; opening the page by IP isn't enough.
- **Check:** open the presenter once on the TV's device.

## 6. Start on boot (systemd user services)

```
mkdir -p ~/.config/systemd/user
cp ~/MorningMeeting/deploy/cachyos/morning-meeting-*.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now morning-meeting-pocketbase morning-meeting-web
sudo loginctl enable-linger $USER
```

- **Linger** starts them at boot, without anyone logging in.
- **Check them:** `systemctl --user status morning-meeting-pocketbase morning-meeting-web`.
- **Logs:** `journalctl --user -u morning-meeting-pocketbase -e`.

## 7. Check it

Open each address on a device on the classroom Wi-Fi:

1. `http://meet.local:3000/present` shows the class.
2. `http://meet.local:3000/pad` on an iPad in Safari shows "Who are you?".
3. `http://meet.local:8090/_/` shows the PocketBase dashboard.

## 8. The emoji pictures

They need internet once, for `download`:

```
cd ~/MorningMeeting
node tools/guest-icons/guest-icons.mjs download
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090 --dry-run
node tools/guest-icons/guest-icons.mjs import http://127.0.0.1:8090
```

- **What import does:** it only adds pictures, and skips names you already have.
- **Vehicles and sky:** add `--groups vehicles,sky` to an import.
- **Afterwards:** open the Icons page once, so PocketBase makes the small copies before class.

## Backups

In the dashboard (`/_/`), go to **Settings → Backups** and turn on auto backups, e.g. daily, keeping 7. They land in `pocketbase/pb_data/backups`; copy one off the machine now and then.

## Updating later

```
cd ~/MorningMeeting
git pull
cd sveltekit
pnpm install --frozen-lockfile
pnpm build
systemctl --user restart morning-meeting-pocketbase morning-meeting-web
```

- **Back up first** (the dashboard's Backups page, "Initialize new backup").
- **New migrations** apply when PocketBase restarts.

## The fallback

The Pi keeps its own copy of the data from the day you copied it. Anything entered on the new server (attendance, new guests, feelings) isn't on the Pi. That's fine for a day's fallback; to switch for good, copy the data again.
