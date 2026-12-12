import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FILE = join(__dirname, "..", "projects.json");

export interface Config {
  githubBase: string;
  githubUser: string;
  editor: string;
  defaultDevCommand: string;
  serverPort: number;
}

export interface Project {
  id: string;
  name: string;
  category: string;
  description: string;
  repo: string | null;
  github: string | null;
  status: "live" | "active" | "idea";
  devCommand: string | null;
  port: number | null;
  note: string;
  /** Hosted demo URL (Railway), opened by anyone without Hangar. */
  demo?: string | null;
}

export interface Store {
  config: Config;
  projects: Project[];
}

export function load(): Store {
  return JSON.parse(readFileSync(FILE, "utf8")) as Store;
}

export function save(store: Store): void {
  writeFileSync(FILE, JSON.stringify(store, null, 2) + "\n");
}

/**
 * The folder that holds the repos on this Mac. HANGAR_BASE wins; "~" means the
 * current user's home, so the same projects.json works on anyone's machine.
 */
export function baseDir(cfg: Config): string {
  const raw = process.env.HANGAR_BASE || cfg.githubBase || "~/Documents/GitHub";
  const expanded = raw.replace(/^~(?=$|\/)/, homedir());
  // An absolute path from someone else's Mac (say /Users/willfoti/...) falls back to this user's folder.
  return existsSync(expanded) ? expanded : join(homedir(), "Documents", "GitHub");
}

/** Absolute path to a project's repo on disk, or null if it has no repo. */
export function repoPath(cfg: Config, p: Project): string | null {
  return p.repo ? join(baseDir(cfg), p.repo) : null;
}

export function repoExists(cfg: Config, p: Project): boolean {
  const rp = repoPath(cfg, p);
  return rp ? existsSync(rp) : false;
}

export function githubUrl(cfg: Config, p: Project): string | null {
  return p.github ? `https://github.com/${cfg.githubUser}/${p.github}` : null;
}

/** The command used to boot a project locally. */
export function devCommand(cfg: Config, p: Project): string {
  return p.devCommand || cfg.defaultDevCommand;
}
