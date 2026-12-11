import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as db from "./projects.js";
import * as launcher from "./launcher.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = Fastify({ logger: false });
const port = Number(process.env.PORT) || db.load().config.serverPort || 7777;

await app.register(fastifyStatic, {
  root: join(__dirname, "..", "public"),
  prefix: "/"
});

/** Every project, plus whether its repo is on disk and whether it's running. */
const BOOT = Date.now().toString(36);

app.get("/api/state", async () => {
  const store = db.load();
  const cfg = store.config;
  const projects = store.projects.map((p) => ({
    ...p,
    repoExists: db.repoExists(cfg, p),
    repoPath: db.repoPath(cfg, p),
    githubUrl: db.githubUrl(cfg, p),
    effectiveDevCommand: db.devCommand(cfg, p),
    run: launcher.status(p.id)
  }));
  const counts = {
    total: projects.length,
    live: projects.filter((p) => p.status === "live").length,
    active: projects.filter((p) => p.status === "active").length,
    idea: projects.filter((p) => p.status === "idea").length,
    withRepo: projects.filter((p) => p.repoExists).length,
    running: projects.filter((p) => p.run.state === "running" || p.run.state === "starting").length
  };
  return { boot: BOOT, config: cfg, projects, counts };
});

/** Start a project's dev server on this machine. */
app.post<{ Params: { id: string } }>("/api/launch/:id", async (req, reply) => {
  const store = db.load();
  const p = store.projects.find((x) => x.id === req.params.id);
  if (!p) return reply.code(404).send({ error: "unknown project" });
  const rp = db.repoPath(store.config, p);
  if (!rp || !db.repoExists(store.config, p)) {
    return reply.code(400).send({ error: "no repo on disk for this project" });
  }
  const cmd = db.devCommand(store.config, p);
  const r = launcher.launch(p.id, rp, cmd, p.port);
  return { ok: true, state: r.state, url: r.url, command: cmd };
});

/** Stop a project's dev server. */
app.post<{ Params: { id: string } }>("/api/stop/:id", async (req) => {
  return { ok: launcher.stop(req.params.id) };
});

/** Output from a project's dev server. */
app.get<{ Params: { id: string } }>("/api/logs/:id", async (req) => {
  return { logs: launcher.logs(req.params.id) };
});

/** Open a project's folder in the configured editor (VS Code by default). */
app.post<{ Params: { id: string } }>("/api/editor/:id", async (req, reply) => {
  const store = db.load();
  const p = store.projects.find((x) => x.id === req.params.id);
  if (!p) return reply.code(404).send({ error: "unknown project" });
  const rp = db.repoPath(store.config, p);
  if (!rp || !db.repoExists(store.config, p)) {
    return reply.code(400).send({ error: "no repo on disk" });
  }
  try {
    const child = spawn(store.config.editor, [rp], { detached: true, stdio: "ignore", shell: true });
    child.unref();
    return { ok: true };
  } catch (e) {
    return reply.code(500).send({ error: String(e) });
  }
});

/** Save a per-project edit (status, port, devCommand, note) to projects.json. */
app.patch<{ Params: { id: string }; Body: Partial<db.Project> }>("/api/project/:id", async (req, reply) => {
  const store = db.load();
  const p = store.projects.find((x) => x.id === req.params.id);
  if (!p) return reply.code(404).send({ error: "unknown project" });
  const b = req.body || {};
  if (b.status && ["live", "active", "idea"].includes(b.status)) p.status = b.status;
  if ("port" in b) p.port = b.port ? Number(b.port) : null;
  if ("devCommand" in b) p.devCommand = b.devCommand ? String(b.devCommand) : null;
  if ("note" in b) p.note = String(b.note ?? "");
  db.save(store);
  return { ok: true, project: p };
});

app.listen({ port, host: "127.0.0.1" }).then(() => {
  console.log(`\n  Hangar is running → http://localhost:${port}\n`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => { launcher.stopAll(); process.exit(0); });
}
