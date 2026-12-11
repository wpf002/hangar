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
const CTL = join(__dirname, "..", "scripts", "hangarctl.sh");

await app.register(fastifyStatic, {
  root: join(__dirname, "..", "public"),
  prefix: "/"
});

/** Fleet state: every project enriched with disk + flight status. */
app.get("/api/state", async () => {
  const store = db.load();
  const cfg = store.config;
  const projects = store.projects.map((p) => {
    const flight = launcher.status(p.id);
    return {
      ...p,
      repoExists: db.repoExists(cfg, p),
      repoPath: db.repoPath(cfg, p),
      githubUrl: db.githubUrl(cfg, p),
      effectiveDevCommand: db.devCommand(cfg, p),
      flight
    };
  });
  const fleet = {
    total: projects.length,
    live: projects.filter((p) => p.status === "live").length,
    active: projects.filter((p) => p.status === "active").length,
    idea: projects.filter((p) => p.status === "idea").length,
    withRepo: projects.filter((p) => p.repoExists).length,
    airborne: projects.filter((p) => p.flight.state === "airborne" || p.flight.state === "spinning-up").length
  };
  return { config: cfg, projects, fleet };
});

/** Boot a project's dev server on this machine. */
app.post<{ Params: { id: string } }>("/api/launch/:id", async (req, reply) => {
  const store = db.load();
  const p = store.projects.find((x) => x.id === req.params.id);
  if (!p) return reply.code(404).send({ error: "unknown project" });
  const rp = db.repoPath(store.config, p);
  if (!rp || !db.repoExists(store.config, p)) {
    return reply.code(400).send({ error: "no repo on disk for this project" });
  }
  const cmd = db.devCommand(store.config, p);
  const f = launcher.launch(p.id, rp, cmd, p.port);
  return { ok: true, state: f.state, url: f.url, command: cmd };
});

/** Shut a project's dev server down. */
app.post<{ Params: { id: string } }>("/api/stop/:id", async (req) => {
  return { ok: launcher.stop(req.params.id) };
});

/** Live boot log for a project. */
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

/** Persist a per-project edit (status, port, devCommand, note) to projects.json. */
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

/**
 * Menu bar feed in SwiftBar's text format. The plugin just curls this, so all
 * the logic lives here and the plugin stays a few lines of bash.
 */
app.get("/api/menubar", async (_req, reply) => {
  const store = db.load();
  const cfg = store.config;
  const base = `http://127.0.0.1:${port}`;
  const clean = (s: string) => s.replace(/\|/g, "¦");
  const post = (path: string) =>
    `bash=/usr/bin/curl param1=-s param2=-X param3=POST param4=${base}${path} terminal=false refresh=true`;
  const ctl = (action: string, terminal = false) =>
    `bash=/bin/bash param1=${CTL} param2=${action} terminal=${terminal} refresh=true`;

  const rows = store.projects.map((p) => ({ p, f: launcher.status(p.id), onDisk: db.repoExists(cfg, p) }));
  const air = rows.filter((r) => r.f.state === "airborne" || r.f.state === "spinning-up");
  const ready = rows.filter((r) => r.onDisk && !air.includes(r));

  const L: string[] = [];
  L.push(air.length ? `✈︎ ${air.length}` : "✈︎");
  L.push("---");
  L.push(`Hangar · ${air.length} airborne | color=#37e0cf`);
  L.push(`Open Flight Line | href=http://localhost:${port}`);
  L.push("---");

  if (air.length) {
    L.push("Airborne | size=11 color=#92a7bb");
    for (const { p, f } of air) {
      const label = `${clean(p.name)}${f.port ? ` · :${f.port}` : ""}${f.state === "spinning-up" ? " (spinning up)" : ""}`;
      L.push(f.url ? `${label} | href=${f.url}` : label);
      if (f.url) L.push(`--Open | href=${f.url}`);
      L.push(`--Shut Down | ${post(`/api/stop/${p.id}`)}`);
    }
    L.push("---");
  }

  if (ready.length) {
    L.push("Launch");
    const byCat = new Map<string, typeof ready>();
    for (const r of ready) byCat.set(r.p.category, [...(byCat.get(r.p.category) || []), r]);
    for (const [cat, list] of byCat) {
      L.push(`--${clean(cat)}`);
      for (const { p } of list) L.push(`----${clean(p.name)} | ${post(`/api/launch/${p.id}`)}`);
    }
    L.push("---");
  }
  L.push(`Restart Hangar | ${ctl("restart")}`);
  L.push(`Stop Hangar | ${ctl("stop")}`);
  L.push(`View Logs | ${ctl("logs", true)}`);

  reply.type("text/plain; charset=utf-8");
  return L.join("\n") + "\n";
});

app.listen({ port, host: "127.0.0.1" }).then(() => {
  console.log(`\n  ✈  Hangar is on the flight line →  http://localhost:${port}\n`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => { launcher.stopAll(); process.exit(0); });
}
