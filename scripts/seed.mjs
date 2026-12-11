// Regenerates projects.json from the master fleet list.
// Run:  node scripts/seed.mjs   (or: pnpm seed)
// Safe to re-run: it preserves per-project overrides (status, port, devCommand, note)
// already saved in projects.json.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, "..", "projects.json");

const CONFIG = {
  githubBase: "/Users/willfoti/Documents/GitHub",
  githubUser: "wpf002",
  editor: "code",              // swap to "cursor" if you use Cursor
  defaultDevCommand: "pnpm dev",
  serverPort: 7777
};

// [name, category, description, repo(folder)|null, github(if differs)|null, status]
const DATA = [
["Field & Ledger","Agriculture","Schedule-F-native integer-cents farm accounting app with grounded AI assistant","field-and-ledger","acreflow","active"],
["Brindle","Agriculture","Self-serve livestock auction platform; genetics a first-class lot type with native EPDs","brindle",null,"active"],
["Stud","Agriculture","Dog breeding platform","stud",null,"active"],
["Flint","AI Infrastructure","Vendor-neutral TypeScript AI seam layer used across all projects","flint",null,"active"],
["Trident","AI Infrastructure","Multi-model AI orchestration; parallel + chain, verdict scoring","trident",null,"live"],
["Prophet","AI Infrastructure","Time-series forecasting service, benchmarks models, live on Railway","prophet",null,"live"],
["Forge","AI Infrastructure","Autonomous app builder that generates full-stack apps and hardens them before ship","forge",null,"active"],
["Nexus","AI Infrastructure","Standalone MCP server for shared persistent memory and tool access across models","nexus",null,"active"],
["Helm","AI Infrastructure","Custom macOS terminal merging a real shell and the Claude agent loop","helm",null,"active"],
["Anvil","AI Infrastructure","Adversarial invariant engine plus lesson substrate",null,null,"idea"],
["Temper","AI Infrastructure","Recursive harness refinement for Claude Code agents; control probes, canary gate",null,null,"idea"],
["Satchel","AI Infrastructure","Local low-storage vector index (LEANN-style); CLI, MCP server, Nexus backend",null,null,"idea"],
["Lattice","AI Infrastructure","Typed, branchable graph memory for agents; three-way merge, hybrid retrieval",null,null,"idea"],
["Almanac","AI Infrastructure","Local self-writing wiki from your docs and agent research; every claim verified","almanac",null,"active"],
["Guild","AI Infrastructure","Expert marketplace for AI training data and evals; vetting, task queue, leaderboards",null,null,"idea"],
["Hoard","AI Infrastructure","One second brain for you and your agents; markdown vault, handoffs, lesson promotion",null,null,"idea"],
["Outrider","AI Infrastructure","External gateway between an agent and its tools; six fail-closed gates, hash-chained audit",null,null,"idea"],
["Mockup","AI Infrastructure","Local model writes Blender scenes, a geometric critic flags bad parts, model revises","mockup",null,"active"],
["Bellwether","Business Intel","Industry-aware market intelligence; auditable pipeline over web/news/social",null,null,"idea"],
["STRATA","Business Intel","Real estate intelligence platform, a Bloomberg Terminal for real estate; web and mobile","strata",null,"active"],
["Graft","Business Intel","(needs description)",null,null,"idea"],
["Linchpin","Business Intel","Franchise fragility engine scoring which characters/creators actually carry an IP","linchpin",null,"active"],
["Civic","Civic Tech","Issue-first voter guide showing where candidates stand; built for first-time voters","civic",null,"active"],
["BetterMan Reader","Client Work","Reading app surfacing three publications with push notifications","betterman",null,"active"],
["Guru","Client Work","LinkedIn GTM engine built for Drew","guru",null,"active"],
["BidWright","Construction","AI bid-response platform for subcontractors; ITB PDFs into structured editable bids","bidwright","bid_wright","active"],
["Plumb","Construction","QuickBooks-connected cash forecast, per-job margin, bid/no-bid call for commercial subs","dnrd",null,"active"],
["Rafter","Construction","Fixed-price roof quoting with mandatory variance-attributed closeout feeding a price model","rafter",null,"active"],
["Trace","Design & Engineering","Hand-drawn sketch + a stated scale into exact DXF/SVG/STEP via vision + confirmed dims","trace",null,"active"],
["Flyover","Developer Tools","Plug in any codebase, get a 3D map you can fly through, shaped uniquely per repo","flyover",null,"active"],
["Hangar","Developer Tools","Local flight line for the whole fleet; status, repo, one-click Launch, menu bar control","hangar",null,"active"],
["Keel","Developer Tools","AI production engineer; reads merged PRs, generates monitors, triages breaks, remediates","keel",null,"active"],
["Roto","Developer Tools","Claude Code skill that films a reference animation and rebuilds it in your stack",null,null,"idea"],
["Schematic","Developer Tools","Claude skill + TS kit that explains an idea as a live isometric machine","schematic",null,"active"],
["Waggle","Developer Tools","Wide terminal canvas steered by hand gestures and voice; starts coding agents",null,null,"idea"],
["Writ","Developer Tools","Governed plan state for coding agents; evidence-gated criteria; standalone + in Nexus","writ",null,"active"],
["Zenith","Developer Tools","In-house GitHub star tracker; ranks AI repos by 4-week star growth",null,null,"idea"],
["Shindig","Events","Reads a Pinterest board's look and matches it to local venues and vendors; DFW first","shindig",null,"active"],
["Church Diagnostic","Faith","Church health/discipleship diagnostic platform (BHIS)","bhis",null,"active"],
["Cairn","Faith","Christian parenting app for BetterMan","cairn",null,"active"],
["Koine","Faith","Open monorepo for low-resource Bible translation; Winnow + Ford","koine",null,"active"],
["Mellow","Faith","Web3 Christian community platform","mellow",null,"active"],
["Moonstitch","Family","Native iOS bedtime story generator; profiles, illustrated stories, read-aloud, library","nightlight",null,"active"],
["Scamper","Family","Native iOS app for parents to find playgrounds and family-friendly places nearby","scamper",null,"active"],
["Flapdoodle","Family","Native iOS lift-the-flap picture books for toddlers; code-drawn art, offline","flapdoodle",null,"active"],
["Tuckaway Town","Family","Browser 3D toy-town driving game for small kids; grown-up play timer",null,null,"idea"],
["Syntrackr","Finance","Tax-loss harvesting platform; runs swaps without losing exposure","syntrackr",null,"active"],
["Bloomberg Terminal","Finance","Self-hosted Bloomberg-style terminal; equities, options, crypto, futures, FX, macro","bloomberg",null,"active"],
["Vantage","Finance","Financial intelligence platform; three-layer divergence index, Monte Carlo + regime switching","vantage",null,"active"],
["Project Meridian","Finance","Scores, ranks and stress-tests an equity watchlist, builds a portfolio, retunes itself","meridian",null,"active"],
["Tulip","Finance","Personal finance platform that prescribes where the next marginal dollar goes","tulip",null,"active"],
["Touchstone","Finance","Deterministic accounting-divergence detection on SEC EDGAR XBRL vs each filer's history","ledgerline",null,"active"],
["Conduit","Finance","BYO-key market data client library with failover, quota accounting, symbology","conduit",null,"active"],
["Sluice","Finance","Port of a broken global liquidity tracker to the standard stack","sentinel",null,"active"],
["Project Hype","Finance","Live speculative FX dashboard; hype scoring, NLP catalysts, spike alerts","project_hype",null,"live"],
["Haul","Food","Recipe in, needed items added to your shopping app cart (no checkout)","haul",null,"active"],
["Scoop Lab","Food","(needs description)",null,null,"idea"],
["Mise","Food","Cooking app; recipes from random ingredients, dinner from a fridge photo","mise",null,"active"],
["Fauna","Fun & Education","Exploration-first animal compendium on GBIF/IUCN/Wikidata","fauna",null,"active"],
["PHYSICA","Fun & Education","Interactive physics sandbox, Lab/Theoretical/Impossible tiers, confidence meter","physica",null,"active"],
["ASCLEPIUS","Fun & Education","Sci-fi interactive 3D anatomy scanner; toggle systems, click any structure","asclepius",null,"active"],
["Inkling","Fun & Education","Consent-first behavioral game; six rounds, then a Big Five profile tied to what you did","inkling",null,"active"],
["Brain Buffet","Fun & Education","Personalized daily microlearning app; Flutter + Firebase","brain_buffet",null,"active"],
["Genesis","Fun & Education","Deterministic civilization simulation with CALIBRATED/ESTIMATED/INVENTED gate","genesis",null,"active"],
["Tempo","Fun & Education","Chess coach that watches Chess.app and Lichess; Stockfish + Claude explanations","tempo",null,"active"],
["Fingerling","Fun & Education","Browser fish tank steered by your hand through a phone camera; MediaPipe",null,null,"idea"],
["Flatpack","Fun & Education","Name anything and it builds itself from tens of thousands of 3D parts in one HTML file",null,null,"idea"],
["Quincunx","Fun & Education","Browser 3D Galton board showing the Central Limit Theorem","quincunx",null,"active"],
["Fall Quarter","Games","Louisiana Tech's Ruston campus as a multiplayer browser RPG",null,null,"idea"],
["Fray","Games","Deterministic combat simulator with Factor[] provenance on every fight event","fray",null,"active"],
["Have You Met...?","Games","Pass-the-phone connection card game, offline-first PWA","hym",null,"active"],
["Kiln","Games","Describe a build, models race to build it in voxels; Minecraft RCON/.schem export",null,null,"idea"],
["Lantern","Games","Rules-authoritative solo tabletop RPG engine; LLM only narrates","dnd",null,"active"],
["Runway","Games","Native iOS runner satirizing the solo-founder arc","runway",null,"active"],
["Learner's Permit","Games","RL agent that learns to drive a free Mac racing game via an injected memory hook",null,null,"idea"],
["Mulligan Island","Games","Nine-hole low-poly browser mini golf with its own ball physics and a solver bot","mulligan-island",null,"active"],
["Lowflight","Games","Browser hovercraft combat racer; any city from OpenStreetMap","lowflight",null,"active"],
["Rumpus","Games","Browser game console with the phone as a motion remote",null,null,"idea"],
["Hush, Colossus","Games","3D browser adventure; climb moving stone giants and ring them to sleep","hush",null,"active"],
["Proxy War","Games","AI models fight each other in headless 0 A.D.; logged, replayable, cost-scored","proxy-war",null,"active"],
["Skeleton Key","Hardware","ESP32 keychain showing MRR/costs/signups; hold to talk, Claude Code picks it up",null,null,"idea"],
["Latch","Hardware","Tamper-evidence pod writing a hash-chained signed log, fully offline",null,null,"idea"],
["Spotter","Health & Fitness","Passkey-login gym and body-weight tracker; progression engine that explains targets","spotter",null,"active"],
["Sanguine","Health & Fitness","Consumer lab-report reader; blood test PDF in, plain-English results and trends",null,null,"idea"],
["GateSmart","Horse Racing","AI-powered horse racing betting intelligence platform","gate_smart",null,"active"],
["Furlong","Horse Racing","Racehorse buyer intelligence; Python ML on Keeneland/Fasig-Tipton data","furlong",null,"active"],
["TrackSense","Horse Racing","HISA compliance platform for thoroughbred tracks; identity, vet records, workouts","tracksense",null,"active"],
["Harrow","Horse Racing","Standardized racing surface measurement; versioned per-surface index, validation-gated","harrow",null,"active"],
["Tote","Horse Racing","Racing accounting platform; double-entry ledger, partnership-level purse splits","tote",null,"active"],
["IDIP","Marketplaces","ID-scanning app for door staff; 50-state fraud+age check, ALLOW/REVIEW/DENY","idip",null,"active"],
["Seat Swap","Marketplaces","In-venue mid-event seat upgrade marketplace; venues + fans",null,null,"idea"],
["Neighbrd","Marketplaces","Personal CRM that surfaces who you're losing touch with by check-in cadence","neighbrd",null,"active"],
["Drobe","Marketplaces","Social fashion / closet-sharing app",null,null,"idea"],
["Splice","Media","Claude-driven video production: analyze, clean, cut as a HyperFrames timeline, render",null,null,"idea"],
["Page","Personal Agents","Personal agent you text; builds durable context, reaches out first","page",null,"active"],
["Relay","Personal Agents","Multi-model SMS front door; text ChatGPT/Claude/Perplexity through one number","replay",null,"active"],
["Ember","Personal Agents","Voice assistant with a 3D face, run by Claude Code on the Mac; asks before acting","ember",null,"active"],
["Quire","Publishing","AI-native publishing platform for indie authors; discoverability engine is the moat","quire",null,"active"],
["Canon","Publishing","Fiction format where prose is compile-gated against a pinned deterministic simulation",null,null,"idea"],
["Fulcrum","Real Estate","Two-sided real estate intelligence predicting likely sellers, matching consented buyers","fulcrum",null,"active"],
["Foyer","Real Estate","Phased renovation-brief engine with ranged local-cost estimates and a cost-data flywheel","foyer",null,"active"],
["Plat","Real Estate","Generative site planning; typologies auto-fill parcels under zoning with live yield",null,null,"idea"],
["Predicate","Regulatory","Drafts FDA 510(k) Summaries from openFDA records and scores them blind","predicate",null,"active"],
["Enigma","Research","Clinical-trial contradiction engine; conflicts surviving an 8-dimension comparability gate","enigma",null,"active"],
["Flume","Research","Fluid-sim papers rerun in the browser; paper into a locked spec, solver, gated verdict","flume",null,"active"],
["Paradox","Research","Citation-verified registry of legal-architectural incompatibilities in seven shapes","bind",null,"active"],
["Quorum","Research","Accuracy-scored forecasting panel testing whether an outside signal beats operator judgment",null,null,"idea"],
["Levy","Research","Deterministic claim adjudication for nonpayment disputes; INDETERMINATE a first-class output",null,null,"idea"],
["Trajectory","Research","AI development scenario forecaster","trajectory",null,"active"],
["Ventris","Research","Persistent world where AI agents decipher a language and govern settlements","ventris",null,"active"],
["Meno","Research","Moves a fact from one LLM into another with a single rotation; swap lab, layer maps",null,null,"idea"],
["Wide Margin","Research","Private board of Lean 4 math problems for the agent fleet; sandboxed checker, human review",null,null,"idea"],
["Infiltr","Security / OSINT","Python offensive-security platform wrapping pentest tools in one framework","infiltr",null,"active"],
["TDE Playbook","Security / OSINT","Threat detection library; 821 ATT&CK-mapped rules, native queries for 10 SIEMs","tdl",null,"active"],
["VIGIL","Security / OSINT","AI-native, SIEM-agnostic SOC platform; persistent deterministic attack-state narratives","vigil",null,"active"],
["Scout","Security / OSINT","Scope-gated OSINT investigation platform, authorization enforced not assumed","scout",null,"active"],
["Guardian","Security / OSINT","Child-safety detection kernel + NCMEC reporting; four surfaces","guardian",null,"active"],
["Assay","Security / OSINT","Cryptographic bill-of-materials engine ranking post-quantum migration urgency","assay",null,"active"],
["Warden","Security / OSINT","AI SOC pipeline: logs to deterministic detection to RAG to analysis to dashboard","warden",null,"active"],
["Quarry","Security / OSINT","Autonomous bug-bounty engine; recon/report autonomous, active scan human-gated","quarry",null,"active"],
["Probe","Security / OSINT","Reverse-engineering / binary-analysis tool (MCP + CLI) scoped to authorized targets","probe",null,"active"],
["Craze","Security / OSINT","From-scratch coverage-guided fuzzer; fork server, swarm + live dashboard","craze",null,"active"],
["Contrail","Security / OSINT","Acoustic geolocation from aircraft Doppler + public ADS-B; authorized-use only",null,null,"idea"],
["Reckoning","Security / OSINT","Live world situation globe; per-country stress score with factors, replay, cyber tab","reckoning",null,"active"],
["Sifter","Security / OSINT","Verified OSS vuln finding; every finding gated by build+ASan reproduction",null,null,"idea"],
["Hive","Sports & Analytics","Distributed bot orchestration platform; Redis-stream routing, seven-role swarm","hive",null,"active"],
["IceSight","Sports & Analytics","NHL analytics report generator; pre-game scouting and post-game debriefs, coach-editable","ice_sight",null,"active"],
["Slip","Sports & Analytics","Defensive boxing telemetry",null,null,"idea"],
["Cageside","Sports & Analytics","Counts strikes in fight footage from pose estimation + geometry; overlay, log, benchmark",null,null,"idea"],
["Shards of Time","Stories","Mobile-first narrative anthology game; 13 modules, 942 nodes, content finished","shard",null,"active"],
["The Unbroken","Stories","Epic fantasy series, nine Parts, seven volumes outlined; protagonist Will, age 6 to 33",null,null,"idea"],
["Recast","Utilities","Any-to-any file converter; 71 formats, chains tools when no single one can convert",null,null,"idea"],
["Killjoy","Utilities","macOS menu bar critter that closes Instagram tabs when you doomscroll",null,null,"idea"],
["Spaghettify","Utilities","Ghostty shader break timer; a ray-traced black hole swallows the screen","spaghettify",null,"active"],
["Deja View","Utilities","Mac app that finds duplicate photos, near-takes, long videos, blurry shots; on-device","deja-view",null,"active"],
["Familiar","Utilities","Mac desktop companion that prompts eye breaks; focus sessions, reminders","familiar",null,"active"],
["Armada","Uncategorized","Discipleship relationship management for Armada Discipleship (Dallas)","armada",null,"active"],
["The Atlas","Uncategorized","3D campus with 40 specialist residents","atlas",null,"active"],
["Beza","Uncategorized","Business with Amanda Brefach; creative studio with AI assistant Chandler","beza",null,"active"],
["GridSense","Uncategorized","AI-data-center land radar scoring US counties","grid_sense",null,"active"],
["Golden Egg","Uncategorized","Parallel-markets research tool","golden-egg",null,"active"],
["OncoSignal","Uncategorized","Cancer research monitor","onco_signal",null,"active"],
["Palisade","Uncategorized","Consumer privacy stack","palisade",null,"active"],
["Survivor","Uncategorized","Survival-skills practice app","survivor",null,"active"],
["Wanderlust","Uncategorized","Vacation planner","wanderlust",null,"active"],
["Waymark","Uncategorized","Terrain-intelligence product (ranch-first); sensing + planning, driving removed","waymark",null,"active"],
["Lens","Uncategorized","Codebase knowledge-graph tool (Understand Anything clone)","lens",null,"active"],
["Whisper Number","Uncategorized","Kalshi prediction-market project","whisper-number",null,"active"],
["Loupe","Uncategorized","Photo-library sorter build for Amanda","loupe",null,"active"],
["Reel","Uncategorized","Custom YouTube connector (remote MCP server)","reel",null,"active"],
["Claude Battery","Uncategorized","Swift menu bar app showing Claude Code quota as a battery","claude-battery",null,"active"],
["Holdline","Uncategorized","Airline crew PBS bidding helper (QuickBid-style)","holdline",null,"active"],
["Gantry","Uncategorized","Repo on disk — purpose not yet recorded","gantry",null,"active"],
["Mentat","Uncategorized","Repo on disk — purpose not yet recorded","mentat",null,"active"],
["Ultronview","Uncategorized","Repo on disk — purpose not yet recorded","ultronview",null,"active"],
["Vault","Uncategorized","Placeholder: 120 mini-apps under one account","vault",null,"active"]
];

const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

// preserve existing overrides
let prev = {};
if (existsSync(OUT)) {
  try {
    const old = JSON.parse(readFileSync(OUT, "utf8"));
    for (const p of old.projects || []) prev[p.id] = p;
  } catch {}
}

// Tail numbers are permanent: existing projects keep theirs, new ones get the next free number.
let nextTail = 0;
for (const p of Object.values(prev)) {
  const n = parseInt(String(p.tail || "").replace("FV-", ""), 10);
  if (n > nextTail) nextTail = n;
}
const projects = DATA.map(([name, category, description, repo, github, status]) => {
  const id = slug(name);
  const o = prev[id] || {};
  return {
    id,
    tail: o.tail || "FV-" + String(++nextTail).padStart(3, "0"),
    name,
    category,
    description,
    repo: repo || null,
    github: github || repo || null,
    status: o.status || status,
    devCommand: o.devCommand || null, // null => config.defaultDevCommand
    port: o.port || null,
    note: o.note || ""
  };
});

writeFileSync(OUT, JSON.stringify({ config: CONFIG, projects }, null, 2) + "\n");
console.log(`Wrote ${projects.length} projects to projects.json`);
