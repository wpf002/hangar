#!/usr/bin/env node
// Writes a .devcontainer/devcontainer.json into each project repo so that
// "Run in Sandbox" (GitHub Codespaces) installs and starts the app by itself.
//
//   node scripts/devcontainers.mjs          every project with a GitHub repo and no hosted demo
//   node scripts/devcontainers.mjs forge    just these (project id or repo folder)
//
// Never overwrites an existing .devcontainer. Prints what it wrote and what it skipped, and why.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { config, projects } = JSON.parse(readFileSync(join(root, "projects.json"), "utf8"));
const raw = process.env.HANGAR_BASE || config.githubBase || "~/Documents/GitHub";
let base = raw.replace(/^~(?=$|\/)/, homedir());
if (!existsSync(base)) base = join(homedir(), "Documents", "GitHub");

const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
const json = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

/** Files matching a name, a few levels down, skipping dependency folders. */
function find(dir, name, depth = 4, out = []) {
  if (depth < 0) return out;
  let entries = [];
  try { entries = readdirSync(dir); } catch { return out; }
  for (const e of entries) {
    if (e === "node_modules" || e === ".git" || e === ".venv" || e === "venv" || e === "dist" || e === ".next") continue;
    const p = join(dir, e);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) find(p, name, depth - 1, out);
    else if (e === name) out.push(p);
  }
  return out;
}

function plan(dir) {
  const pkg = json(join(dir, "package.json"));
  const pyReq = existsSync(join(dir, "requirements.txt"));
  const pyProj = existsSync(join(dir, "pyproject.toml"));
  const make = read(join(dir, "Makefile")) || "";
  const targets = [...make.matchAll(/^([A-Za-z0-9_-]+):/gm)].map((m) => m[1]);
  const compose = ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"].map((f) => read(join(dir, f))).find(Boolean) || "";

  let install = [], run = null, image, features = {};

  if (pkg) {
    const pm = existsSync(join(dir, "pnpm-lock.yaml")) ? "pnpm"
      : existsSync(join(dir, "yarn.lock")) ? "yarn"
      : existsSync(join(dir, "bun.lockb")) || existsSync(join(dir, "bun.lock")) ? "bun"
      : "npm";
    image = "mcr.microsoft.com/devcontainers/javascript-node:22";
    install.push(
      pm === "pnpm" ? "(sudo corepack enable || npm i -g pnpm) && pnpm install"
      : pm === "yarn" ? "(sudo corepack enable || npm i -g yarn) && yarn install"
      : pm === "bun" ? "npm i -g bun && bun install"
      : "(npm ci || npm install)"
    );
    const scripts = pkg.scripts || {};
    const s = ["dev", "start", "serve", "preview"].find((k) => scripts[k]);
    if (s) run = pm === "npm" ? `npm run ${s}` : `${pm} ${s}`;
    if (pyReq || pyProj) features["ghcr.io/devcontainers/features/python:1"] = { version: "3.12" };
  } else if (pyReq || pyProj) {
    image = "mcr.microsoft.com/devcontainers/python:3.12";
    install.push(pyReq ? "pip install -r requirements.txt" : "pip install -e .");
  } else if (!make && !compose) {
    return { skip: "no package.json, Python project, Makefile or compose file (not a web app this can start)" };
  } else {
    image = "mcr.microsoft.com/devcontainers/base:ubuntu";
  }
  if (pyReq && pkg) install.push("pip install -r requirements.txt");

  if (!run) {
    const t = ["dev", "run", "serve", "start", "up"].find((x) => targets.includes(x));
    if (t) run = `make ${t}`;
  }
  if (!run && compose) {
    run = "docker compose up";
    features["ghcr.io/devcontainers/features/docker-in-docker:2"] = {};
  }
  if (!run) return { skip: "couldn't find a dev/start script or Makefile target to run" };

  // Databases the app expects locally.
  const prisma = find(dir, "schema.prisma");
  const wantsPg = prisma.length > 0 || /postgres/i.test(compose) || /psycopg|asyncpg|sqlalchemy/i.test(read(join(dir, "requirements.txt")) || "");
  const wantsRedis = /redis/i.test(compose) || /"(ioredis|redis|bullmq)"/.test(JSON.stringify(pkg?.dependencies || {}) + JSON.stringify(pkg?.devDependencies || {}));
  const env = {};
  if (wantsPg && !run.startsWith("docker")) {
    features["ghcr.io/itsmechlark/features/postgresql:1"] = { version: "16" };
    env.DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/app";
  }
  if (wantsRedis && !run.startsWith("docker")) {
    features["ghcr.io/itsmechlark/features/redis-server:1"] = {};
    env.REDIS_URL = "redis://localhost:6379";
  }

  // Copy example env files so the app has its defaults; Codespaces secrets (real keys) still win.
  const examples = find(dir, ".env.example", 3);
  const envCopies = examples.map((f) => {
    const rel = relative(dir, f), target = rel.replace(/\.env\.example$/, ".env");
    return `([ -f '${target}' ] || cp '${rel}' '${target}')`;
  });

  const prismaSteps = prisma.map((f) => `(cd '${dirname(relative(dir, f)) || "."}/..' && npx --yes prisma db push --skip-generate >/dev/null 2>&1 || true)`);

  return {
    config: {
      name: null, // filled in by caller
      image,
      ...(Object.keys(features).length ? { features } : {}),
      ...(Object.keys(env).length ? { containerEnv: env } : {}),
      postCreateCommand: [...envCopies, ...(env.DATABASE_URL ? ["(createdb app 2>/dev/null || true)"] : []), ...install, ...prismaSteps].join(" && "),
      postAttachCommand: run,
      otherPortsAttributes: { onAutoForward: "openBrowserOnce" },
      customizations: { codespaces: { openFiles: existsSync(join(dir, "README.md")) ? ["README.md"] : [] } }
    }
  };
}

const only = process.argv.slice(2);
const todo = projects.filter((p) => p.repo && p.github && !p.demo && (!only.length || only.includes(p.id) || only.includes(p.repo)));
const wrote = [], skipped = [];
for (const p of todo) {
  const dir = join(base, p.repo);
  if (!existsSync(dir)) { skipped.push([p.name, "repo isn't on this Mac"]); continue; }
  if (existsSync(join(dir, ".devcontainer"))) { skipped.push([p.name, "already has a .devcontainer"]); continue; }
  const r = plan(dir);
  if (r.skip) { skipped.push([p.name, r.skip]); continue; }
  r.config.name = p.name;
  mkdirSync(join(dir, ".devcontainer"), { recursive: true });
  writeFileSync(join(dir, ".devcontainer", "devcontainer.json"), JSON.stringify(r.config, null, 2) + "\n");
  wrote.push([p.name, p.repo, r.config.postAttachCommand]);
}

console.log(`Wrote ${wrote.length}:`);
for (const [n, repo, run] of wrote) console.log(`  ${n} (${repo}) → ${run}`);
console.log(`\nSkipped ${skipped.length}:`);
for (const [n, why] of skipped) console.log(`  ${n}: ${why}`);
writeFileSync(join(root, "build", "devcontainers.json"), JSON.stringify({ wrote: wrote.map((w) => w[1]), skipped }, null, 2));
