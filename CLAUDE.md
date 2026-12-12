# Hangar

One local page that shows every Foti Ventures project: its status, what it does, and its repo. It also runs any project on your machine in one click.

## Stack
- Node (pnpm), Fastify, TypeScript, Swift

## Commands
- `pnpm dev`: `tsx watch src/server.ts`
- `pnpm start`: `tsx src/server.ts`
- `pnpm build`: `tsc -p tsconfig.json`
- `pnpm typecheck`: `tsc -p tsconfig.json --noEmit`
- `pnpm app:install`: `bash scripts/build-app.sh`
- `pnpm seed`: `node scripts/seed.mjs`
- `pnpm service:uninstall`: `bash scripts/hangarctl.sh uninstall`
- `swift build` / `xcodebuild` (see project)

## Layout
- `app/`
- `public/`
- `scripts/`
- `src/`
- Root config: `package.json`, `tsconfig.json`

## Decisions
- _(add as they're made)_
<!-- claude-state:start -->
## Current State
_Snapshot 2026-12-12, generated from the repo. Update this section at the end of every session._

- Branch: `main` · remote: `https://github.com/wpf002/hangar.git`
- Uncommitted changes at snapshot: 0 file(s)
- Recent commits:
  - 2026-12-11 Run opens a live tab, smarter run commands, Editor via VS Code app, keeper job
  - 2026-12-11 Plain language across Hangar; server watch mode, hangar:// start link
  - 2026-12-11 fix: resolve tsx's real JS entry (pnpm installs a shell shim)
  - 2026-12-11 feat: Hangar.app menu bar app; replaces launchd agent blocked from ~/Documents
  - 2026-12-11 feat: Hangar — local flight line with one-click launch and menu bar control
- Working on now: _(next session fills this in)_
- Broken / blocked: _(next session fills this in)_
- Next steps: _(next session fills this in)_

## Session Protocol
- On start: read this file, then run `git log -10 --oneline` and `git status`. Don't re-explore the whole codebase unless the task needs it.
- On end (or when Will says "wrap up" / "handoff"): rewrite **Current State** with what changed, what's broken, decisions made, and the next 1–3 steps. Keep it short. Commit it with the work.
- Record lasting decisions (stack choices, naming, constraints) under **Decisions** so they aren't re-litigated.
<!-- claude-state:end -->
