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

// Returns {state, started:boolean, continued:boolean}
function onPrompt(state, text, describe) {
  const next = { ...state };
  const c = commands(text);
  if (c.repo) next.repo = true;
  if (c.stop) return { state: { ...next, active: null, pending: [] }, started: false, continued: false };
  if (!c.go) {
    if (next.active) return { state: next, started: false, continued: true };
    next.pending = [...(next.pending ?? []), body(text)].filter(Boolean).slice(-3);
    return { state: next, started: false, continued: false };
  }
  let request = body(text);
  if (request.length < 12 && next.pending?.length) request = next.pending.join("\n");
  const spec = request ? describe(request) : null;
  // "devam -go", "metni düzelt -go" ... on a running job keep the same job and its workspace.
  if (next.active && !spec) {
    next.active = { ...next.active, refinements: [...(next.active.refinements ?? []), request].slice(-10), learn: next.active.learn || c.learn };
    return { state: { ...next, pending: [] }, started: false, continued: true };
  }
  if (!request) return { state: next, started: false, continued: false };
  next.active = { id: crypto.randomUUID(), text: request, learn: c.learn, started: Date.now(), production: spec ?? null };
  next.pending = [];
  return { state: next, started: true, continued: false };
}

module.exports = { hash, dir, fileFor, load, save, ownText, commands, onPrompt };
