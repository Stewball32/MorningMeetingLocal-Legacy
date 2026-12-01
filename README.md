# Morning Meeting

**Morning Meeting** is a local-network "web" app for running interactive classroom presentations, tracking attendance, and showcasing student/teacher info. Built with modern tools for easy local hosting and fast iteration.

## 🧱 Tech Stack

- **Frontend:** [SvelteKit 3](https://svelte.dev/docs/kit) (Svelte 5) + [Skeleton UI v5](https://www.skeleton.dev/) + Tailwind CSS 4
- **Backend:** [PocketBase](https://pocketbase.io/)
- **Local Dev:** Runs on Raspberry Pi or other local hardware
- **Node:** 22.22.2+ (22.x), 24.15.0+ or 26+ to install and build (`.npmrc` has engine-strict); the built app (`node build`) runs on 22.17+

## 📦 Project Structure

- `/sveltekit/`: Main SvelteKit project for the presentation frontend
- `/pocketbase/`: PocketBase backend for storing and managing student/teacher data

## 🚀 Getting Started

### 1. Clone the Repo

```bash
git clone https://github.com/Stewball32/MorningMeetingLocal-Legacy.git
cd MorningMeetingLocal-Legacy
```

### 2. Run Setup Script

```bash
./setup.sh
```

This script will:
- Download the correct PocketBase binary based on your OS/architecture
- Optionally restore sample data to `pb_data/`
- Create `.env` file in `sveltekit/` if it doesn't exist
- Run `pnpm install --frozen-lockfile` in `sveltekit/` (the committed `pnpm-lock.yaml` has the tested versions)

Config options can be modified in `setup.env` before running the script.

Packages are installed with **pnpm** (`sudo pacman -S pnpm` on CachyOS/Arch, or `corepack enable pnpm`). `package-lock.json` stays for the classroom Pi, whose update steps in `DEPLOY.md` use `npm ci`; after changing packages with npm, run `pnpm import` to bring `pnpm-lock.yaml` in step. For the classroom server on CachyOS (`http://<pc-name>.local`), see `CLASSROOM-SERVER.md`.

### 3. Dev Scripts

After setup:
- Start the frontend in dev mode:
  ```bash
  cd sveltekit
  pnpm dev
  ```

- Start the frontend in production preview mode:
  ```bash
  pnpm build
  pnpm preview
  ```
	- Test/Run on network by adding `host` at the end:
	  ```bash
	  pnpm devhost
	  pnpm previewhost
	  ```

- Start PocketBase manually:
  ```bash
  cd pocketbase
  ./pocketbase serve
  ```

	- Test/Run on Network by adding --http or --https (0.0.0.0 will accept all connections)
	  ```bash
	  ./pocketbase serve --http=0.0.0.0:8090
	  ```

### 4. Use the PocketBase UI

Visit: [http://127.0.0.1:8090/_/](http://127.0.0.1:8090/_/)
- Create an admin account
- Add `students` and `teachers` in their respective tables
	- setup scripts will add sample teachers and students if you said yes.

## 🧠 Future Plans

- Custom UI for managing student data
- More interactivity for slides
- Remote control / cast view mode

## 📜 License

This project is licensed under the [MIT License](LICENSE).

---

Push the Elevator!

