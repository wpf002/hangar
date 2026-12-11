# Hangar

One local page that shows **every Foti Ventures project**: its status, what it does, and its repo. It also **runs any project on your machine in one click**.

A hosted web page can't start a dev server on your Mac. Hangar can, because it runs a small local server (Fastify) that starts each project's dev command in its repo folder and tells the page where it's serving.

## What it shows

- **Every project** grouped by category, with its status, description, and repo.
- **Status**, from `projects.json` plus live process state:
  - **Live** (`live`): shipped or deployed
  - **Ready** (`active`): repo on disk, can run
  - **Idea** (`idea`): no repo yet, nothing to run
  - **Running**: dev server is up right now
- **Repo status read from disk.** Projects whose repo folder isn't found are flagged, so gaps show both ways: list entries with no repo, and repos with no entry.

## Card buttons

| Button | What it does |
|---|---|
| **Run** | Starts the dev command (`pnpm dev` by default) in the repo folder |
| **Open** | Opens the running app in a new tab (port detected automatically, or set with Edit) |
| **Editor** | Opens the repo folder in your editor (`code` by default) |
| **GitHub** | Opens the repo on GitHub |
| **Stop** | Stops the dev server and everything it started |
| **Logs** | Shows the dev server's output |
| **Edit** | Change status, port, dev command, or note. Saves to `projects.json` |

## Install

```bash
pnpm install
pnpm app:install
```

`app:install` builds **Hangar.app**, installs it to `~/Applications`, and starts it. It lives in the menu bar as ✈︎, runs the server, restarts it if it crashes, and opens at login. The page is at **http://localhost:7777**.

The server runs in watch mode, so it restarts itself when Hangar's code changes, and the page reloads to match. If the server is ever down, the page shows a **Start Hangar** link. That link (and `hangar://open` from anywhere) launches Hangar.app and starts the server.

The ✈︎ menu shows how many projects are running, opens Hangar, runs any project with a repo (grouped by category), and opens or stops running ones. It also has Restart Server, Open Logs, Open At Login, and Quit Hangar.

The first time, macOS asks whether Hangar can access your Documents folder. Click **Allow**. Your repos live there, and the projects Hangar runs inherit that permission.

Why an app instead of a background service: macOS blocks background services from reading `~/Documents`. An app gets a one-time permission prompt instead.

With Xcode's command line tools installed (`swiftc`), you get the menu bar app. Without them, `app:install` builds an AppleScript version that keeps the server running and opens at login, but has no menu bar icon.

Run `app:install` from your normal terminal. It saves that shell's `PATH` so projects Hangar runs find `pnpm` and `node` the same way you do. Re-run it after changing your Node setup. Logs are in `~/Library/Logs/Hangar/hangar.log`, and the install output is in `build/install.log`.

To work on Hangar itself without the app: `pnpm dev`.

## Configure

Edit the `config` block at the top of `projects.json`:

```json
{
  "githubBase": "/Users/willfoti/Documents/GitHub",
  "githubUser": "wpf002",
  "editor": "code",
  "defaultDevCommand": "pnpm dev",
  "serverPort": 7777
}
```

- **editor**: `code` for VS Code, `cursor` for Cursor, or `open -a "Some App"`.
- **defaultDevCommand**: override per project with Edit (for example, a Python app → `uvicorn main:app --reload`).

## Update the project list

`projects.json` is the source of truth and is version-controlled. The master list lives in `scripts/seed.mjs`. Re-run it to add or rename projects. It **keeps** the per-project changes you've saved (status, port, dev command, note):

```bash
pnpm seed
```

## Stack

TypeScript, Fastify, tsx, and a small Swift menu bar app. No database: state is one committed JSON file. Local only; the server listens on `127.0.0.1`.
