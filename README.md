# Hangar ✈

The flight line for the Foti Ventures project fleet. One local page that shows **every project** — its status, what it does, and its repo — and **launches it on your machine in one click**.

A hosted web page can't start a dev server on your Mac. Hangar can, because it runs a small local server (Fastify) that boots each project's dev command in its repo folder and tells the UI where it's serving. That's what makes **Launch** real instead of a dead link.

## What it shows

- **Fleet board** grouped into bays (categories), each project with a tail number, status light, description, and repo placard.
- **Status**, read from `projects.json` and live process state:
  - **In Service** (`live`) — shipped / deployed
  - **Flight Ready** (`active`) — repo on disk, launchable
  - **On The Drawing Board** (`idea`) — no repo yet, nothing to launch
  - **Airborne** — dev server currently running (detected live)
- **Repo truth from disk.** Projects whose repo folder isn't found are flagged, so gaps are visible both ways: list entries with no repo, and repos with no entry.

## Actions per project

| Button | What it does |
|---|---|
| **Launch** | Boots the dev command (`pnpm dev` by default) in the repo folder |
| **Open** | Opens the running app in a browser tab (port auto-detected, or set in Edit) |
| **Cockpit** | Opens the repo folder in your editor (`code` by default) |
| **Repo** | Opens the project on GitHub |
| **Shut Down** | Stops the dev server and its child processes |
| **Edit** | Set status, port, dev command, or a note — saved straight to `projects.json` |

## Run it

```bash
pnpm install
pnpm dev          # or: pnpm start
# → http://localhost:7777
```

## Keep it running (no terminal needed)

```bash
pnpm service:install     # runs Hangar from login via launchd; restarts it if it crashes
pnpm menubar:install     # ✈︎ in the menu bar (needs SwiftBar: brew install --cask swiftbar)
```

The menu bar shows how many projects are airborne, opens the flight line, launches any project with a repo (grouped by bay), and opens or shuts down running ones. It also has Restart Hangar, Stop Hangar, and View Logs.

Other controls: `bash scripts/hangarctl.sh start|stop|restart|status|logs|open|uninstall`. Logs live in `~/Library/Logs/Hangar/hangar.log`.

Run `service:install` from your normal Terminal: it captures that shell's `PATH`, so projects the service launches find `pnpm` and `node` the same way you do.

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

- **editor** — `code` for VS Code, `cursor` for Cursor, or `open -a "Some App"`.
- **defaultDevCommand** — per-project override available via **Edit** (e.g. a Python app → `uvicorn main:app --reload`).

## Regenerate the fleet list

`projects.json` is the source of truth and is version-controlled. The master list lives in `scripts/seed.mjs`; re-run it to add/rename projects. It **preserves** per-project overrides you've saved (status, port, dev command, note):

```bash
pnpm seed
```

## Stack

TypeScript · Fastify · tsx. No database — state is one committed JSON file. Local-only; binds to `127.0.0.1`.
