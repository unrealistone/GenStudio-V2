"use strict";
// Session task state. A task exists only after the user's own -go (or a bare "go" that approves
// what was just discussed). Follow-up messages continue the same task; DUR/iptal ends it.
// Quoted text, code blocks and quoted lines never carry a command.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const hash = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const dir = () => path.join(os.homedir(), ".genstudio", "sessions");
const fileFor = (platform, root, session) => path.join(dir(), hash(platform + "\0" + root + "\0" + session) + ".json");

function load(file) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } }
function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function ownText(text) {
  return String(text ?? "")
    .replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/^\s*>.*$/gm, " ")
    .replace(/"[^"\n]*"|“[^”\n]*”/g, " ");
}
const flag = (s, name) => new RegExp("(?:^|\\s)-" + name + "(?=$|\\s|[.,!?;:])", "i").test(s);
function commands(text) {
  const s = ownText(text);
  return {
    go: flag(s, "go") || /^\s*go\s*[.!]?\s*$/i.test(s),
    repo: flag(s, "repo"),
    learn: flag(s, "learn"),
    stop: /^\s*(?:dur|iptal|stop|cancel)\s*[.!]?\s*$/i.test(s),
  };
}
const body = text => String(text ?? "").replace(/(?:^|\s)-(?:go|repo|learn|uzun)(?=$|\s|[.,!?;:])/gi, " ").replace(/\s+/g, " ").trim();

// Critique-only requests ("metni oku, eleştir") must not turn into edits or production (madde 3).
function review(text) {
  const s = String(text).toLocaleLowerCase("tr");
  return /\b(?:eleştir\w*|elestir\w*|kritik|değerlendir\w*|degerlendir\w*|yorumla\w*|incele\w*)\b/.test(s)
    && !/\b(?:düzelt\w*|duzelt\w*|yeniden yaz\w*|değiştir\w*|degistir\w*|uygula\w*|üret\w*|uret\w*|yap\b|yapın|oluştur\w*|ekle\w*|sil\w*|güncelle\w*)\b/.test(s);
}

// Returns {state, started:boolean, continued:boolean}
function onPrompt(state, text, describe) {
  const next = { ...state };
  const c = commands(text);
  if (c.repo) next.repo = true;
  if (c.stop) return { state: { ...next, active: null, suspended: null, pending: [] }, started: false, continued: false };
  if (!c.go) {
    // The -go work turn ended (agent stopped): a message without -go is conversation only (madde 1).
    if (next.active?.closed) {
      next.pending = [...(next.pending ?? []), body(text)].filter(Boolean).slice(-3);
      return { state: next, started: false, continued: false };
    }
    if (next.active) return { state: next, started: false, continued: true };
    next.pending = [...(next.pending ?? []), body(text)].filter(Boolean).slice(-3);
    return { state: next, started: false, continued: false };
  }
  let request = body(text);
  if ((!request || /^go[.!]?$/i.test(request)) && next.pending?.length) request = next.pending.join("\n");
  const spec = request ? describe(request) : null;
  const critique = !spec && review(request);
  const prior = next.active?.review ? next.suspended : next.active;
  const resume = /^(?:devam|düzelt|go)$|(?:düzelt|değiştir|samimi yap|tekrar dene|kaldığımız yerden|devam et)/i.test(request);
  if (prior && !spec && !critique && (resume || (!prior.closed && !next.active?.review))) {
    next.active = prior;
    next.suspended = null;
    next.active = { ...next.active, closed: false, refinements: [...(next.active.refinements ?? []), request].slice(-10), learn: next.active.learn || c.learn };
    return { state: { ...next, pending: [] }, started: false, continued: true };
  }
  if (!request) return { state: next, started: false, continued: false };
  next.suspended = critique && prior?.production ? prior : null;
  next.active = { id: crypto.randomUUID(), text: request, learn: c.learn, started: Date.now(), production: spec ?? null,
    review: !spec && review(request), brainWrite: /\b(?:ai brain|brain|wiki|obsidian)\b[^.!?\n]{0,60}\b(?:kaydet|ekle|yaz|güncelle|guncelle|not al)/i.test(request) };
  next.pending = [];
  return { state: next, started: true, continued: false };
}

// What the hook itself saw during the task (skills read, pages fetched, failed calls, refusals).
// Append-only so parallel tool calls cannot overwrite each other. The agent cannot write it (guard.cjs).
const ledgerFile = file => file.replace(/\.json$/, ".ledger.jsonl");
function record(file, rec) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); fs.appendFileSync(ledgerFile(file), JSON.stringify({ ...rec, at: Date.now() }) + "\n", { mode: 0o600 }); } catch {}
}
function ledger(file, taskId) {
  const out = { skills: new Set(), urls: new Set(), failed: new Set(), checked: new Set(), unmet: new Map(), ran: [], read: new Set() };
  let lines = [];
  try { lines = fs.readFileSync(ledgerFile(file), "utf8").split("\n"); } catch {}
  for (const l of lines) {
    let r; try { r = JSON.parse(l); } catch { continue; }
    if (r.task !== taskId) continue;
    if (r.t === "skill") out.skills.add(r.v);
    else if (r.t === "url") out.urls.add(r.v);
    else if (r.t === "fail") out.failed.add(r.v);
    else if (r.t === "ok") out.failed.delete(r.v);
    else if (r.t === "checked") out.checked.add(r.v);
    else if (r.t === "ran") out.ran.push(r.v);
    else if (r.t === "read") out.read.add(r.v);
    else if (r.t === "unmet") out.unmet.set(r.v, r);
    else if (r.t === "met") out.unmet.delete(r.v);
  }
  return out;
}

module.exports = { hash, dir, fileFor, load, save, ownText, commands, onPrompt, record, ledger, ledgerFile };
