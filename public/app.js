"use strict";

// Send page errors to Hangar's log so they can be diagnosed without a browser console.
window.addEventListener("error", (e) => report(`${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener("unhandledrejection", (e) => report(String(e.reason && e.reason.message || e.reason)));
function report(msg) {
  try { fetch("/api/client-error", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ msg }) }); } catch {}
}

const STATUS = {
  live:   { label: "Live",  cls: "s-live" },
  active: { label: "Ready", cls: "s-active" },
  idea:   { label: "Idea",  cls: "s-idea" }
};

let STATE = { config: {}, projects: [], counts: {} };
let filterStatus = "all";
let filterCat = "all";
let query = "";
let grouped = true;
const openLogs = new Set();   // project ids with the log panel open
const starting = new Set();   // ids mid-start (optimistic UI)
let catBuilt = false;

const el = (id) => document.getElementById(id);
const isRunning = (p) => p.run.state === "running" || p.run.state === "starting";

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
}

/* ---------- polling ---------- */
let boot = null;
async function poll() {
  let next;
  try {
    next = await api("/api/state");
  } catch {
    setConn(false);
    return;
  }
  // The server restarted on new code: reload so the page and server always match.
  if (boot && next.boot && next.boot !== boot) return location.reload();
  if (next.boot) boot = next.boot;
  if (!Array.isArray(next.projects) || !next.counts || (next.projects[0] && !next.projects[0].run)) {
    setConn(false, "Server Out of Date — choose Restart Server in the ✈︎ menu");
    return;
  }
  STATE = next;
  setConn(true);
  try {
    if (!catBuilt) buildCategories();
    el("footBase").textContent = STATE.config.githubBase || "—";
    render();
  } catch (err) {
    console.error("[hangar] render failed:", err);
    report("render failed: " + (err && err.stack || err));
  }
}
function setConn(online, msg) {
  el("conn").className = "conn " + (online ? "online" : "offline");
  el("connText").innerHTML = online
    ? "Server Connected"
    : (msg || 'Server Offline — <a href="hangar://start">Start Hangar</a>');
}

/* ---------- filters ---------- */
function buildCategories() {
  const cats = [...new Set(STATE.projects.map((p) => p.category))];
  el("catSel").innerHTML =
    `<option value="all">All Categories (${cats.length})</option>` +
    cats.map((c) => `<option value="${c}">${c}</option>`).join("");
  catBuilt = true;
}

function matches(p) {
  if (filterStatus === "running") {
    if (!isRunning(p)) return false;
  } else if (filterStatus !== "all" && p.status !== filterStatus) return false;
  if (filterCat !== "all" && p.category !== filterCat) return false;
  if (query) {
    const q = query.toLowerCase();
    if (!(p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) || (p.repo || "").toLowerCase().includes(q))) return false;
  }
  return true;
}

/* ---------- counts ---------- */
function renderCounts() {
  const c = STATE.counts;
  const box = (key, n, lbl, cls) =>
    `<div class="count ${cls} ${filterStatus === key ? "active" : ""}" data-f="${key}">
       <div class="n">${n}</div><div class="lbl">${lbl}</div></div>`;
  el("counts").innerHTML =
    box("all", c.total || 0, "All Projects", "") +
    box("live", c.live || 0, "Live", "k-live") +
    box("active", c.active || 0, "Ready", "k-active") +
    box("idea", c.idea || 0, "Ideas", "k-idea") +
    box("running", c.running || 0, "Running", "k-run" + (c.running ? " on" : ""));
  el("counts").querySelectorAll(".count[data-f]").forEach((n) => {
    n.onclick = () => { filterStatus = filterStatus === n.dataset.f ? "all" : n.dataset.f; render(); };
  });
}

/* ---------- cards ---------- */
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function cardHTML(p) {
  const st = STATUS[p.status];
  const running = isRunning(p);
  const isStarting = p.run.state === "starting" || starting.has(p.id);
  const url = p.run.url || (p.port ? `http://localhost:${p.port}` : null);

  const repo = p.repoExists
    ? `<span class="rn" data-copy="${esc(p.repoPath)}" title="Copy local path">${esc(p.repo)}</span>` +
      (p.github && p.github !== p.repo ? `<span>· GitHub: ${esc(p.github)}</span>` : "")
    : (p.repo
        ? `<span class="no">Repo "${esc(p.repo)}" not found on disk</span>`
        : `<span class="no">No repo yet</span>`);

  const failed = p.run.state === "error";
  const runBadge = running
    ? `<span class="c-run"><span class="beat"></span>${isStarting ? "Starting" : "Running"}${p.run.port ? " · :" + p.run.port : ""}</span>`
    : failed
      ? `<span class="c-fail" data-logs="${p.id}" title="Show logs">Couldn't start${p.run.lastLine ? " — " + esc(p.run.lastLine.replace(/^\[hangar\] /, "")) : ""}</span>`
      : "";

  let actions = "";
  if (p.repoExists) {
    if (running) {
      actions += `<button class="act open ${url ? "" : "disabled"}" data-open="${url || ""}">Open</button>`;
      actions += `<button class="act stop" data-stop="${p.id}">Stop</button>`;
    } else {
      actions += isStarting
        ? `<button class="act run disabled"><span class="spin"></span>Starting</button>`
        : `<button class="act run" data-run="${p.id}">Run</button>`;
    }
    actions += `<button class="act ghost" data-editor="${p.id}">Editor</button>`;
  }
  if (p.demo) actions += `<button class="act ghost" data-repo="${esc(p.demo)}">Demo</button>`;
  if (p.githubUrl) actions += `<button class="act ghost" data-repo="${p.githubUrl}">GitHub</button>`;
  if (p.repoExists) actions += `<button class="act ghost" data-logs="${p.id}">Logs</button>`;

  const logs = openLogs.has(p.id)
    ? `<div class="logs" id="logs-${p.id}"><div class="empty">Loading…</div></div>`
    : "";

  return `<div class="card ${st.cls} ${running ? "running" : ""}">
    <div class="c-top">
      <span class="c-name">${esc(p.name)}</span>
      <span class="c-status"><span class="dot"></span><span class="s-lbl">${st.label}</span></span>
      <button class="edit-link" data-edit="${p.id}">Edit</button>
    </div>
    ${runBadge}
    <div class="c-desc">${esc(p.description)}</div>
    <div class="c-repo">${repo}</div>
    ${p.note ? `<div class="c-note">${esc(p.note)}</div>` : ""}
    ${actions ? `<div class="c-actions">${actions}</div>` : ""}
    ${flashHTML(p.id)}
    ${logs}
  </div>`;
}

function render() {
  renderCounts();
  const list = STATE.projects.filter(matches);
  const main = el("main");
  const sy = window.scrollY;

  if (!list.length) {
    main.innerHTML = `<div class="empty">No projects match.</div>`;
  } else if (grouped) {
    const byCat = {};
    list.forEach((p) => (byCat[p.category] = byCat[p.category] || []).push(p));
    main.innerHTML = Object.keys(byCat).map((cat) =>
      `<section class="group">
         <div class="group-head">
           <span class="group-name">${esc(cat)}</span>
           <span class="group-count">${byCat[cat].length}</span>
           <span class="group-rule"></span>
         </div>
         <div class="grid">${byCat[cat].map(cardHTML).join("")}</div>
       </section>`).join("");
  } else {
    main.innerHTML = `<div class="grid">${list.map(cardHTML).join("")}</div>`;
  }
  window.scrollTo(0, sy);
  wire();
  openLogs.forEach(refreshLogs);
}

/* ---------- actions ---------- */
function wire() {
  document.querySelectorAll("[data-run]").forEach((b) => b.onclick = () => doRun(b.dataset.run));
  document.querySelectorAll("[data-stop]").forEach((b) => b.onclick = () => doStop(b.dataset.stop));
  document.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => b.dataset.open && window.open(b.dataset.open, "_blank"));
  document.querySelectorAll("[data-repo]").forEach((b) => b.onclick = () => window.open(b.dataset.repo, "_blank"));
  document.querySelectorAll("[data-editor]").forEach((b) => b.onclick = () => doEditor(b.dataset.editor));
  document.querySelectorAll("[data-logs]").forEach((b) => b.onclick = () => toggleLogs(b.dataset.logs));
  document.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => openEdit(b.dataset.edit));
  document.querySelectorAll("[data-copy]").forEach((n) => n.onclick = () => {
    navigator.clipboard?.writeText(n.dataset.copy);
    const o = n.textContent; n.textContent = "Copied"; setTimeout(() => (n.textContent = o), 900);
  });
}

// Run opens a tab right away (in the click, so it isn't blocked). That tab starts the
// project, shows its output while it boots, and turns into the app once it's serving.
function doRun(id) {
  const tab = window.open(`/go.html?id=${encodeURIComponent(id)}`, "_blank");
  starting.add(id); render();
  if (!tab) {
    // Pop-up blocked: start it from here and show the logs on the card instead.
    openLogs.add(id);
    api(`/api/launch/${id}`, { method: "POST" }).catch(() => {}).finally(() => { starting.delete(id); poll(); });
    return;
  }
  setTimeout(() => { starting.delete(id); poll(); }, 1500);
}
async function doStop(id) { try { await api(`/api/stop/${id}`, { method: "POST" }); } catch {} setTimeout(poll, 300); }
async function doEditor(id) {
  try { await api(`/api/editor/${id}`, { method: "POST" }); flash(id, "Opening in editor…"); }
  catch (e) { flash(id, "Couldn't open the editor: " + e.message, true); }
}
function toggleLogs(id) { openLogs.has(id) ? openLogs.delete(id) : openLogs.add(id); render(); }
async function refreshLogs(id) {
  const box = el(`logs-${id}`); if (!box) return;
  try {
    const { logs } = await api(`/api/logs/${id}`);
    box.innerHTML = logs.length
      ? logs.slice(-120).map((l) => `<div class="ln">${esc(l)}</div>`).join("")
      : `<div class="empty">No output yet. Click Run.</div>`;
    box.scrollTop = box.scrollHeight;
  } catch {}
}

/* ---------- edit ---------- */
let editId = null;
function openEdit(id) {
  const p = STATE.projects.find((x) => x.id === id); if (!p) return;
  editId = id;
  el("editTitle").textContent = p.name;
  el("eStatus").value = p.status;
  el("ePort").value = p.port || "";
  el("eCmd").value = p.devCommand || "";
  el("eNote").value = p.note || "";
  el("eDemo").value = p.demo || "";
  el("editBk").classList.add("open");
}
async function saveEdit() {
  const body = {
    status: el("eStatus").value,
    port: el("ePort").value.trim(),
    devCommand: el("eCmd").value.trim(),
    note: el("eNote").value.trim(),
    demo: el("eDemo").value.trim()
  };
  try {
    await api(`/api/project/${editId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    el("editBk").classList.remove("open");
    poll();
  } catch (e) { alert("Save failed: " + e.message); }
}

/* ---------- page ---------- */
el("q").oninput = (e) => { query = e.target.value; render(); };
el("catSel").onchange = (e) => { filterCat = e.target.value; render(); };
el("groupBtn").onclick = (e) => {
  grouped = !grouped;
  e.target.textContent = "Group: " + (grouped ? "Category" : "Off");
  render();
};
el("howBtn").onclick = () => el("howBk").classList.add("open");
el("howClose").onclick = () => el("howBk").classList.remove("open");
el("editCancel").onclick = () => el("editBk").classList.remove("open");
el("editSave").onclick = saveEdit;
document.querySelectorAll(".modal-bk").forEach((bk) => bk.onclick = (e) => { if (e.target === bk) bk.classList.remove("open"); });

function tick() { el("clock").textContent = new Date().toLocaleTimeString("en-US", { hour12: false }); }
setInterval(tick, 1000); tick();

poll();
setInterval(poll, 2500);

/* ---------- short status line on a card (survives re-renders) ---------- */
const flashes = new Map(); // id -> { msg, bad, until }
function flash(id, msg, bad) {
  flashes.set(id, { msg, bad: !!bad, until: Date.now() + (bad ? 10000 : 3000) });
  render();
  setTimeout(render, (bad ? 10000 : 3000) + 50);
}
function flashHTML(id) {
  const f = flashes.get(id);
  if (!f) return "";
  if (Date.now() > f.until) { flashes.delete(id); return ""; }
  return `<div class="c-flash${f.bad ? " bad" : ""}">${esc(f.msg)}</div>`;
}
