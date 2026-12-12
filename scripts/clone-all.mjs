#!/usr/bin/env node
// Clones every project repo listed in projects.json that isn't on this Mac yet.
// Private repos need access: the owner adds you on GitHub first (see README → Share Hangar).
//
//   pnpm clone            clone everything missing
//   pnpm clone forge flint   clone just these (by project id or repo name)
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { config, projects } = JSON.parse(readFileSync(join(root, "projects.json"), "utf8"));
const raw = process.env.HANGAR_BASE || config.githubBase || "~/Documents/GitHub";
let base = raw.replace(/^~(?=$|\/)/, homedir());
if (!existsSync(base) && raw.startsWith("/Users/")) base = join(homedir(), "Documents", "GitHub");
mkdirSync(base, { recursive: true });

const only = process.argv.slice(2);
const todo = projects.filter((p) => p.repo && p.github && (!only.length || only.includes(p.id) || only.includes(p.repo)));

let cloned = 0, present = 0;
const failed = [];
for (const p of todo) {
  const dest = join(base, p.repo);
  if (existsSync(dest)) { present++; continue; }
  const url = `https://github.com/${config.githubUser}/${p.github}.git`;
  process.stdout.write(`Cloning ${p.name} … `);
  const r = spawnSync("git", ["clone", "--quiet", url, dest], {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } // fail fast instead of hanging on a password prompt
  });
  if (r.status === 0) { cloned++; console.log("done"); }
  else { failed.push(p); console.log("no access"); }
}

console.log(`\nInto ${base}: ${cloned} cloned, ${present} already there, ${failed.length} failed.`);
if (failed.length) {
  console.log("Failed (usually no access to a private repo, or not signed in to GitHub on this Mac):");
  for (const p of failed) console.log(`  ${p.name}  →  github.com/${config.githubUser}/${p.github}`);
  process.exitCode = 1;
}
