"use strict";

const STATUS = {
  live:   { label: "In Service",        cls: "s-live" },
  active: { label: "Flight Ready",      cls: "s-active" },
  idea:   { label: "On Drawing Board",  cls: "s-idea" }
};

let STATE = { config: {}, projects: [], fleet: {} };
let filterStatus = "all";
let filterCat = "all";
let query = "";
let grouped = true;
const openLogs = new Set();   // project ids with log drawer open
const launching = new Set();  // ids mid-launch (optimistic UI)
let catBuilt = false;

const $ = (s) => document.querySelector(s);
const el = (id) => document.getElementById(id);

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
}

/* ---------- polling ---------- */
async function poll() {
  try {
    const s = await api("/api/state");
    STATE = s;
    setConn(true);
    if (!catBuilt) buildCategories();
    el("footBase").textContent = s.config.githubBase || "—";
    render();
  } catch (e) {
    setConn(false);
  }
}
function setConn(online) {
  const c = el("conn");
  c.className = "conn " + (online ? "online" : "offline");
  el("connText").textContent = online ? "Tower Online" : "Tower Offline — is the Hangar server running?";
}

/* ---------- controls ---------- */
function buildCategories() {
  const cats = [...new Set(STATE.projects.map((p) => p.category))];
  el("catSel").innerHTML =
    `<option value="all">All Bays (${cats.length})</option>` +
    cats.map((c) => `<option value="${c}">${c}</option>`).join("");
  catBuilt = true;
}

function matches(p) {
  if (filterStatus !== "all") {
    if (filterStatus === "airborne") {
      if (!(p.flight.state === "airborne" || p.flight.state === "spinning-up")) return false;
    } else if (p.status !== filterStatus) return false;
  }
  if (filterCat !== "all" && p.category !== filterCat) return false;
  if (query) {
    const q = query.toLowerCase();
    if (!(p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) || (p.repo || "").toLowerCase().includes(q) ||
          p.tail.toLowerCase().includes(q))) return false;
  }
  return true;
}

/* ---------- gauges ---------- */
function renderGauges() {
  const f = STATE.fleet;
  const g = (key, num, lbl, cls, extra = "") =>
    `<div class="gauge ${cls} ${filterStatus === key ? "active" : ""}" data-f="${key}">
       <div class="g-spark"></div>
       <div class="g-num">${num}</div><div class="g-lbl">${lbl}</div>${extra}</div>`;
  el("gauges").innerHTML =
    g("all", f.total || 0, "Fleet", "") +
    g("live", f.live || 0, "In Service", "g-live") +
    g("active", f.active || 0, "Flight Ready", "g-active") +
    g("idea", f.idea || 0, "Drawing Board", "g-idea") +
    g("airborne", f.airborne || 0, "Airborne", "g-air" + (f.airborne ? " flying" : ""));
  el("gauges").querySelectorAll(".gauge[data-f]").forEach((n) => {
    n.onclick = () => { filterStatus = filterStatus === n.dataset.f ? "all" : n.dataset.f; render(); };
  });
}

/* ---------- cards ---------- */
function cardHTML(p) {
  const st = STATUS[p.status];
  const flying = p.flight.state === "airborne" || p.flight.state === "spinning-up";
  const spinning = p.flight.state === "spinning-up" || launching.has(p.id);
  const url = p.flight.url || (p.port ? `http://localhost:${p.port}` : null);

  const placard = p.repoExists
    ? `<span class="rn" data-copy="${p.repoPath}" title="Copy local path">${p.repo}</span>` +
      (p.github && p.github !== p.repo ? `<span class="gh">· gh:${p.github}</span>` : "")
    : (p.repo
        ? `<span class="no">repo "${p.repo}" not found on disk</span>`
        : `<span class="no">no airframe — on the drawing board</span>`);

  const airPill = flying
    ? `<span class="c-air"><span class="beat"></span>${spinning ? "Spinning Up" : "Airborne"}${p.flight.port ? " · :" + p.flight.port : ""}</span>`
    : "";

  // actions
  let actions = "";
  if (p.repoExists) {
    if (flying) {
      actions += `<button class="act open ${url ? "" : "disabled"}" data-open="${url || ""}">→ Open</button>`;
      actions += `<button class="act stop" data-stop="${p.id}">■ Shut Down</button>`;
    } else {
      actions += `<button class="act launch" data-launch="${p.id}">${spinning ? '<span class="spin"></span> Spinning Up' : "▲ Launch"}</button>`;
    }
    actions += `<button class="act ghost" data-editor="${p.id}">⌨ Cockpit</button>`;
  } else {
    actions += `<span class="drawing">▲ Launch unavailable — no repo yet</span>`;
  }
  if (p.githubUrl) actions += `<button class="act ghost" data-repo="${p.githubUrl}">↗ Repo</button>`;
  const everLaunched = p.flight.state !== "stopped" || openLogs.has(p.id) || (p.flight.exitCode !== null);
  if (p.repoExists) actions += `<button class="act ghost" data-logs="${p.id}">▣ Logs</button>`;
  actions += `<button class="act edit" data-edit="${p.id}">Edit</button>`;

  const logLines = openLogs.has(p.id)
    ? `<div class="logs open" id="logs-${p.id}"><div class="empty">Loading…</div></div>`
    : "";

  return `<div class="card ${st.cls} ${flying ? "flying" : ""}" data-id="${p.id}">
    <div class="c-top">
      <span class="c-tail">${p.tail}</span>
      <span class="c-name">${p.name}</span>
      <span class="c-light"><span class="dot"></span><span class="s-lbl">${st.label}</span></span>
    </div>
    ${airPill}
    <div class="c-desc">${p.description}</div>
    <div class="c-placard">${placard}</div>
    ${p.note ? `<div class="c-note">✎ ${esc(p.note)}</div>` : ""}
    <div class="c-actions">${actions}</div>
    ${logLines}
  </div>`;
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function render() {
  renderGauges();
  const list = STATE.projects.filter(matches);
  const main = el("main");
  const sy = window.scrollY;

  if (!list.length) {
    main.innerHTML = `<div class="empty">No aircraft match that filter.</div>`;
  } else if (grouped) {
    const byCat = {};
    list.forEach((p) => (byCat[p.category] = byCat[p.category] || []).push(p));
    main.innerHTML = Object.keys(byCat).map((cat, i) =>
      `<section class="bay">
         <div class="bay-head">
           <span class="bay-tag">BAY ${String(i + 1).padStart(2, "0")}</span>
           <span class="bay-name">${cat}</span>
           <span class="bay-count">${byCat[cat].length}</span>
           <span class="bay-rule"></span>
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
  document.querySelectorAll("[data-launch]").forEach((b) => b.onclick = () => doLaunch(b.dataset.launch));
  document.querySelectorAll("[data-stop]").forEach((b) => b.onclick = () => doStop(b.dataset.stop));
  document.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => b.dataset.open && window.open(b.dataset.open, "_blank"));
  document.querySelectorAll("[data-repo]").forEach((b) => b.onclick = () => window.open(b.dataset.repo, "_blank"));
  document.querySelectorAll("[data-editor]").forEach((b) => b.onclick = () => doEditor(b.dataset.editor));
  document.querySelectorAll("[data-logs]").forEach((b) => b.onclick = () => toggleLogs(b.dataset.logs));
  document.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => openEdit(b.dataset.edit));
  document.querySelectorAll("[data-copy]").forEach((n) => n.onclick = () => {
    navigator.clipboard?.writeText(n.dataset.copy);
    const o = n.textContent; n.textContent = "copied ✓"; setTimeout(() => (n.textContent = o), 900);
  });
}

async function doLaunch(id) {
  launching.add(id); render();
  try { await api(`/api/launch/${id}`, { method: "POST" }); }
  catch (e) { alert("Launch failed: " + e.message); }
  finally { launching.delete(id); setTimeout(poll, 400); }
}
async function doStop(id) { try { await api(`/api/stop/${id}`, { method: "POST" }); } catch {} setTimeout(poll, 300); }
async function doEditor(id) {
  try { await api(`/api/editor/${id}`, { method: "POST" }); }
  catch (e) { alert("Couldn't open the editor: " + e.message + "\nSet config.editor in projects.json (e.g. \"cursor\")."); }
}
function toggleLogs(id) { openLogs.has(id) ? openLogs.delete(id) : openLogs.add(id); render(); }
async function refreshLogs(id) {
  const box = el(`logs-${id}`); if (!box) return;
  try {
    const { logs } = await api(`/api/logs/${id}`);
    box.innerHTML = logs.length
      ? logs.slice(-120).map((l) => `<div class="ln">${esc(l)}</div>`).join("")
      : `<div class="empty">No output yet. Hit Launch.</div>`;
    box.scrollTop = box.scrollHeight;
  } catch {}
}

/* ---------- edit modal ---------- */
let editId = null;
function openEdit(id) {
  const p = STATE.projects.find((x) => x.id === id); if (!p) return;
  editId = id;
  el("editTitle").textContent = `${p.tail} · ${p.name}`;
  el("eStatus").value = p.status;
  el("ePort").value = p.port || "";
  el("eCmd").value = p.devCommand || "";
  el("eNote").value = p.note || "";
  el("editBk").classList.add("open");
}
async function saveEdit() {
  const body = {
    status: el("eStatus").value,
    port: el("ePort").value.trim(),
    devCommand: el("eCmd").value.trim(),
    note: el("eNote").value.trim()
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

/* ---------- chrome ---------- */
el("q").oninput = (e) => { query = e.target.value; render(); };
el("catSel").onchange = (e) => { filterCat = e.target.value; render(); };
el("groupBtn").onclick = (e) => {
  grouped = !grouped;
  e.target.textContent = "Bays: " + (grouped ? "On" : "Off");
  render();
};
el("howBtn").onclick = () => el("howBk").classList.add("open");
el("howClose").onclick = () => el("howBk").classList.remove("open");
el("editCancel").onclick = () => el("editBk").classList.remove("open");
el("editSave").onclick = saveEdit;
document.querySelectorAll(".modal-bk").forEach((bk) => bk.onclick = (e) => { if (e.target === bk) bk.classList.remove("open"); });

function tick() {
  const d = new Date();
  el("clock").textContent = d.toLocaleTimeString("en-US", { hour12: false });
}
setInterval(tick, 1000); tick();

poll();
setInterval(poll, 2500);
