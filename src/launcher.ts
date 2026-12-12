import { spawn, ChildProcess } from "node:child_process";

export type RunState = "starting" | "running" | "stopped" | "error";

interface Run {
  id: string;
  child: ChildProcess;
  state: RunState;
  port: number | null;
  url: string | null;
  startedAt: number;
  logs: string[];
  exitCode: number | null;
}

const runs = new Map<string, Run>();
const MAX_LOG_LINES = 300;

const PORT_RE = /(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0)[:\s]+(\d{2,5})/i;
const PORT_WORD_RE = /\bport[:\s]+(\d{2,5})/i;

function pushLog(r: Run, chunk: string) {
  for (const raw of chunk.split("\n")) {
    const line = raw.replace(/\x1B\[[0-9;]*[A-Za-z]/g, "").trimEnd(); // strip ANSI
    if (!line) continue;
    r.logs.push(line);
    if (r.logs.length > MAX_LOG_LINES) r.logs.shift();
    if (!r.port) {
      const m = line.match(PORT_RE) || line.match(PORT_WORD_RE);
      if (m) {
        r.port = Number(m[1]);
        r.url = `http://localhost:${r.port}`;
        r.state = "running";
      }
    }
  }
}

/**
 * Start a project's dev server. `knownPort` (from projects.json) is used as the
 * URL immediately if set; otherwise the port is read from the process output.
 */
export function launch(id: string, cwd: string, command: string, knownPort: number | null): Run {
  const existing = runs.get(id);
  if (existing && (existing.state === "running" || existing.state === "starting")) {
    return existing;
  }

  const child = spawn(command, {
    cwd,
    shell: true,
    detached: true, // own process group, so the whole tree can be stopped
    env: { ...process.env, FORCE_COLOR: "0" }
  });

  const r: Run = {
    id,
    child,
    state: "starting",
    port: knownPort ?? null,
    url: knownPort ? `http://localhost:${knownPort}` : null,
    startedAt: Date.now(),
    logs: [],
    exitCode: null
  };
  runs.set(id, r);
  r.logs.push(`$ ${command}`);

  child.stdout?.on("data", (d) => pushLog(r, d.toString()));
  child.stderr?.on("data", (d) => pushLog(r, d.toString()));
  child.on("error", (e) => {
    r.state = "error";
    r.logs.push(`[hangar] couldn't start: ${e.message}`);
  });
  child.on("exit", (code, signal) => {
    r.exitCode = code ?? null;
    if (r.state !== "stopped") r.logs.push(`[hangar] process exited${code !== null ? ` with code ${code}` : signal ? ` (${signal})` : ""}`);
    // If it exited without ever serving, surface it as an error.
    r.state = r.state === "running" ? "stopped" : code && code !== 0 ? "error" : "stopped";
  });

  // With a known port, treat it as running shortly after start even if the
  // process prints nothing the port sniffer recognizes.
  if (knownPort) {
    setTimeout(() => {
      if (r.state === "starting" && r.exitCode === null) r.state = "running";
    }, 2500);
  }

  return r;
}

/** Record a failure that happened before anything could start, so the page and logs show why. */
export function fail(id: string, message: string): void {
  const prev = runs.get(id);
  if (prev && (prev.state === "running" || prev.state === "starting")) return;
  runs.set(id, {
    id, child: null as unknown as ChildProcess, state: "error", port: null, url: null,
    startedAt: Date.now(), logs: [`[hangar] ${message}`], exitCode: null
  });
}

export function stop(id: string): boolean {
  const r = runs.get(id);
  if (!r || !r.child?.pid) return false;
  try {
    process.kill(-r.child.pid, "SIGTERM"); // the whole process group
  } catch {
    try { r.child.kill("SIGTERM"); } catch { /* already gone */ }
  }
  r.state = "stopped";
  return true;
}

export function status(id: string) {
  const r = runs.get(id);
  if (!r) return { state: "stopped" as RunState, port: null, url: null, exitCode: null, startedAt: null, lastLine: null };
  return { state: r.state, port: r.port, url: r.url, exitCode: r.exitCode, startedAt: r.startedAt,
           lastLine: r.logs.length ? r.logs[r.logs.length - 1] : null };
}

export function logs(id: string): string[] {
  return runs.get(id)?.logs ?? [];
}

export function stopAll(): void {
  for (const id of runs.keys()) stop(id);
}
