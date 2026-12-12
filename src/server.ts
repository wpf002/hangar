import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as db from "./projects.js";
import * as launcher from "./launcher.js";
import { resolveCommand, onPath } from "./detect.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = Fastify({ logger: false });
const port = Number(process.env.PORT) || db.load().config.serverPort || 7777;

app.addHook("onResponse", async (req, reply) => {
  if (req.method === "GET") return; // only actions, not polling
  console.log(`[hangar] ${req.method} ${req.url} → ${reply.statusCode}`);
});

/** The page reports its own errors here so they land in Hangar's log. */
app.post<{ Body: { msg?: string } }>("/api/client-error", async (req) => {
  console.log(`[hangar] page error: ${String(req.body?.msg ?? "").slice(0, 500)}`);
  return { ok: true };
});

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
  return { boot: BOOT, config: { ...cfg, githubBase: db.baseDir(cfg) }, projects, counts };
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
  const resolved = resolveCommand(rp, p.devCommand);
  if ("error" in resolved) {
    launcher.fail(p.id, resolved.error);
    return reply.code(400).send({ error: resolved.error });
  }
  const r = launcher.launch(p.id, rp, resolved.command, p.port);
  return { ok: true, state: r.state, url: r.url, command: resolved.command };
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
  // A CLI on PATH (code, cursor, zed) runs directly; anything else opens as a Mac app.
  const ed = store.config.editor || "Visual Studio Code";
  const APP: Record<string, string> = { code: "Visual Studio Code", cursor: "Cursor", zed: "Zed" };
  const [cmd, args] = onPath(ed) ? [ed, [rp]] : ["/usr/bin/open", ["-a", APP[ed] || ed, rp]];
  const result = await new Promise<{ code: number | null; err: string }>((resolve) => {
    let err = "";
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    child.stderr?.on("data", (d) => (err += d.toString()));
    child.on("error", (e) => resolve({ code: -1, err: e.message }));
    // `open` exits right away; a CLI editor may keep running, so don't wait on it forever.
    child.on("exit", (code) => resolve({ code, err }));
    setTimeout(() => { child.unref(); resolve({ code: 0, err: "" }); }, 3000);
  });
  if (result.code !== 0) {
    return reply.code(500).send({ error: result.err.trim() || `couldn't open ${APP[ed] || ed}` });
  }
  return { ok: true };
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
  if ("demo" in b) p.demo = b.demo && /^https:\/\//.test(String(b.demo)) ? String(b.demo) : null;
  db.save(store);
  return { ok: true, project: p };
});

app.listen({ port, host: "127.0.0.1" }).then(() => {
  console.log(`\n  Hangar is running → http://localhost:${port}\n`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => { launcher.stopAll(); process.exit(0); });
}
