import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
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
  tail: string;
  name: string;
  category: string;
  description: string;
  repo: string | null;
  github: string | null;
  status: "live" | "active" | "idea";
  devCommand: string | null;
  port: number | null;
  note: string;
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

/** Absolute path to a project's repo on disk, or null if it has no repo. */
export function repoPath(cfg: Config, p: Project): string | null {
  return p.repo ? join(cfg.githubBase, p.repo) : null;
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
