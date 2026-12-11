import { spawn, ChildProcess } from "node:child_process";

export type FlightState = "spinning-up" | "airborne" | "stopped" | "error";

interface Flight {
  id: string;
  child: ChildProcess;
  state: FlightState;
  port: number | null;
  url: string | null;
  startedAt: number;
  logs: string[];
  exitCode: number | null;
}

const flights = new Map<string, Flight>();
const MAX_LOG_LINES = 300;

const PORT_RE = /(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0)[:\s]+(\d{2,5})/i;
const PORT_WORD_RE = /\bport[:\s]+(\d{2,5})/i;

function pushLog(f: Flight, chunk: string) {
  for (const raw of chunk.split("\n")) {
    const line = raw.replace(/\x1B\[[0-9;]*[A-Za-z]/g, "").trimEnd(); // strip ANSI
    if (!line) continue;
    f.logs.push(line);
    if (f.logs.length > MAX_LOG_LINES) f.logs.shift();
    if (!f.port) {
      const m = line.match(PORT_RE) || line.match(PORT_WORD_RE);
      if (m) {
        f.port = Number(m[1]);
        f.url = `http://localhost:${f.port}`;
        f.state = "airborne";
      }
    }
  }
}

/**
 * Boot a project's dev server. `knownPort` (from projects.json) is used as the
 * URL immediately if set; otherwise we sniff the port from the process output.
 */
export function launch(id: string, cwd: string, command: string, knownPort: number | null): Flight {
  const existing = flights.get(id);
  if (existing && (existing.state === "airborne" || existing.state === "spinning-up")) {
    return existing;
  }

  // Run through a login shell so pnpm/npm/node on PATH resolve as in Terminal.
  const child = spawn(command, {
    cwd,
    shell: true,
    detached: true, // own process group, so we can kill the whole tree
    env: { ...process.env, FORCE_COLOR: "0" }
  });

  const f: Flight = {
    id,
    child,
    state: "spinning-up",
    port: knownPort ?? null,
    url: knownPort ? `http://localhost:${knownPort}` : null,
    startedAt: Date.now(),
    logs: [],
    exitCode: null
  };
  flights.set(id, f);

  child.stdout?.on("data", (d) => pushLog(f, d.toString()));
  child.stderr?.on("data", (d) => pushLog(f, d.toString()));
  child.on("error", (e) => {
    f.state = "error";
    f.logs.push(`[hangar] launch error: ${e.message}`);
  });
  child.on("exit", (code) => {
    f.exitCode = code ?? null;
    // If it exited quickly without ever serving, surface it as an error.
    f.state = f.state === "airborne" ? "stopped" : code && code !== 0 ? "error" : "stopped";
  });

  // If a known port was supplied, assume airborne shortly after boot even if
  // the process is quiet (some servers log nothing parseable).
  if (knownPort) {
    setTimeout(() => {
      if (f.state === "spinning-up" && f.exitCode === null) f.state = "airborne";
    }, 2500);
  }

  return f;
}

export function stop(id: string): boolean {
  const f = flights.get(id);
  if (!f || !f.child.pid) return false;
  try {
    process.kill(-f.child.pid, "SIGTERM"); // kill the whole group
  } catch {
    try { f.child.kill("SIGTERM"); } catch { /* already gone */ }
  }
  f.state = "stopped";
  return true;
}

export function status(id: string) {
  const f = flights.get(id);
  if (!f) return { state: "stopped" as FlightState, port: null, url: null, exitCode: null, startedAt: null };
  return { state: f.state, port: f.port, url: f.url, exitCode: f.exitCode, startedAt: f.startedAt };
}

export function logs(id: string): string[] {
  return flights.get(id)?.logs ?? [];
}

export function stopAll(): void {
  for (const id of flights.keys()) stop(id);
}
