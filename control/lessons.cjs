"use strict";
// Automatic lessons: when a tool call fails and the same tool later succeeds in the same task,
// the hook (not the agent) records "this failed, this fixed it". The playbook loads relevant
// lessons at the next -go. Local file only; the agent has no write path to it.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const FILE = ["knowledge", "lessons.jsonl"];
const fileOf = root => process.env.GENSTUDIO_LESSONS_FILE || path.join(root, ...FILE);
const MAX_KEEP = 400;
const one = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const cmdOf = e => one(e.tool_input?.command ?? e.tool_input?.CommandLine ?? e.tool_input?.file_path ?? e.tool_input?.url ?? "", 220);
// "It failed" without a cause, a missing file or a hook refusal teaches nothing.
const EMPTY = /^(?:İşlem başarısız|Exit code \d+|File does not exist\b|PreToolUse:)/;
const LOOKING = /^(?:cd\s+\S+\s*(?:;|&&)\s*)?(?:cat|grep|rg|sed|ls|head|tail|find|git|Get-Content|Get-ChildItem|Select-String)\b|^[A-Za-z]:\\[^ ]*$/;
// The fix has to concern the same program or script, not just be the next thing that worked.
const subjects = c => new Set((c.match(/[\w.-]+\.(?:py|cjs|mjs|js|sh|ps1)\b/g) ?? []).concat(c.replace(/^cd\s+\S+\s*(?:;|&&)\s*/, "").split(/\s+/)[0]));
const useful = (failed, error, fixed) => !EMPTY.test(error) && !LOOKING.test(failed)
  && [...subjects(failed)].some(x => subjects(fixed).has(x));
function errOf(e) {
  const r = e.tool_response ?? e.tool_output ?? {};
  const raw = e.error ?? (typeof r === "string" ? r : r.stderr ?? r.error ?? r.message ?? "");
  return one(typeof raw === "string" ? raw : JSON.stringify(raw), 300);
}
// Returns {active, lesson|null}. Never throws.
function observe(event, active) {
  try {
    const type = event.hook_event_name, tool = String(event.tool_name ?? "");
    if (!active || !tool || event.delegated) return { active, lesson: null };
    const pending = { ...(active.lessonPending ?? {}) };
    if (type === "PostToolUseFailure") {
      pending[tool] = { cmd: cmdOf(event), error: errOf(event) };
      return { active: { ...active, lessonPending: pending }, lesson: null };
    }
    if (type === "PostToolUse" && pending[tool]) {
      const failed = pending[tool];
      delete pending[tool];
      const fixed = cmdOf(event);
      if (!failed.error || !fixed || fixed === failed.cmd || !useful(failed.cmd, failed.error, fixed)) return { active: { ...active, lessonPending: pending }, lesson: null };
      return { active: { ...active, lessonPending: pending }, lesson: { tool, failed: failed.cmd, error: failed.error, fixed, task: one(active.request?.text, 120), ts: new Date().toISOString() } };
    }
  } catch {}
  return { active, lesson: null };
}
function append(root, lesson) {
  try {
    const file = fileOf(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const id = crypto.createHash("sha256").update(lesson.tool + lesson.failed + lesson.fixed).digest("hex").slice(0, 12);
    let lines = [];
    try { lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean); } catch {}
    if (lines.some(l => l.includes('"id":"' + id + '"'))) return false;
    lines.push(JSON.stringify({ id, ...lesson }));
    fs.writeFileSync(file, lines.slice(-MAX_KEEP).join("\n") + "\n");
    return true;
  } catch { return false; }
}
function relevant(root, request, limit = 5) {
  try {
    const words = new Set((String(request ?? "").toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{3,}/gu) ?? []));
    const rows = fs.readFileSync(fileOf(root), "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(r => r && useful(String(r.failed), String(r.error), String(r.fixed)));
    const score = r => (String(r.task + " " + r.failed + " " + r.fixed + " " + r.error).toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(w => words.has(w)).length;
    return rows.map(r => ({ r, s: score(r) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || b.r.ts.localeCompare(a.r.ts)).slice(0, limit).map(x => x.r);
  } catch { return []; }
}
module.exports = { observe, append, relevant };
