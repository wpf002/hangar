import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

/** Package manager for a repo, from its lockfile. */
export function packageManager(dir: string): "pnpm" | "npm" | "yarn" | "bun" {
  if (existsSync(join(dir, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(dir, "yarn.lock"))) return "yarn";
  if (existsSync(join(dir, "bun.lockb")) || existsSync(join(dir, "bun.lock"))) return "bun";
  if (existsSync(join(dir, "package-lock.json"))) return "npm";
  return "pnpm";
}

function readScripts(dir: string): Record<string, string> | null {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts ?? {};
  } catch {
    return null;
  }
}

function makeTargets(dir: string): string[] {
  try {
    const mk = readFileSync(join(dir, "Makefile"), "utf8");
    return [...mk.matchAll(/^([A-Za-z0-9_-]+):/gm)].map((m) => m[1]);
  } catch {
    return [];
  }
}

/**
 * Work out how to run a repo locally.
 * An override (set with Edit) always wins. Otherwise: package.json dev/start script,
 * then a Makefile dev/run/serve target, then docker compose. Installs dependencies first
 * when node_modules is missing.
 */
export function resolveCommand(dir: string, override: string | null): { command: string } | { error: string } {
  if (override) return { command: override };

  const scripts = readScripts(dir);
  if (scripts) {
    const pm = packageManager(dir);
    const run = pm === "npm" ? "npm run" : pm;
    const install = existsSync(join(dir, "node_modules")) ? "" : `${pm} install && `;
    for (const s of ["dev", "start", "serve", "preview"]) {
      if (scripts[s]) return { command: `${install}${run} ${s}` };
    }
    const names = Object.keys(scripts);
    return {
      error: names.length
        ? `package.json has no dev or start script (it has: ${names.slice(0, 8).join(", ")}). Use Edit to set the run command.`
        : "package.json has no scripts. Use Edit to set the run command."
    };
  }

  const targets = makeTargets(dir);
  for (const t of ["dev", "run", "serve", "start", "up"]) {
    if (targets.includes(t)) return { command: `make ${t}` };
  }
  for (const f of ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"]) {
    if (existsSync(join(dir, f))) return { command: "docker compose up" };
  }
  return { error: "Couldn't tell how to run this repo (no package.json, Makefile target or compose file). Use Edit to set the run command." };
}

/** Is this name a command on PATH? */
export function onPath(cmd: string): boolean {
  if (!/^[\w.-]+$/.test(cmd)) return false;
  return spawnSync("/bin/sh", ["-c", `command -v ${cmd}`], { stdio: "ignore" }).status === 0;
}
