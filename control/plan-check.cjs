"use strict";
// Per-part tool planning check. The system, not the agent, produces the candidate list for each part
// of the job from the real inventory; the agent's plan must pick from it, name real alternatives and
// say why. Writing a brand-new tool ("yeni: ...") is allowed only after the system's top candidates
// were explicitly weighed and rejected. Mechanical checks only (existence, membership, length).
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const KINDS = new Set(["skill", "script", "engine", "playbook"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "projects", "__pycache__"]);
const rel = (root, p) => path.relative(root, p).split(path.sep).join("/");

function words(text) {
  return [...new Set(String(text ?? "").toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 30).join(" ");
}
function candidates(root, need, limit = 8) {
  const run = spawnSync(process.execPath, [path.join(root, "tools", "capabilities.cjs"), "--query", words(need), "--limit", String(limit * 3)],
    { cwd: root, encoding: "utf8", timeout: 6000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (run.status !== 0) return [];
  try {
    return (JSON.parse(run.stdout).items ?? [])
      .filter(i => KINDS.has(i.kind) && String(i.entry ?? "").startsWith(root))
      .map(i => ({ kind: i.kind, name: i.name, path: rel(root, i.entry), description: String(i.description ?? "").replace(/\s+/g, " ").slice(0, 140) }))
      .slice(0, limit);
  } catch { return []; }
}
function walk(root, dir, out, depth = 0) {
  if (depth > 4) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { out.push(rel(root, full)); walk(root, full, out, depth + 1); } else out.push(rel(root, full));
  }
}
let indexCache = null;
function inventory(root) {
  if (indexCache?.root === root) return indexCache.list;
  const list = [];
  for (const d of ["tools", "engine", "playbooks", ".agents/skills"]) walk(root, path.join(root, d), list);
  indexCache = { root, list };
  return list;
}
// "tools/x.py" | "x.py" | "genstudio-subtitles" | "engine/subtitle-kit" -> repo-relative path or null
function resolveRef(root, ref) {
  const r = String(ref ?? "").trim().replace(/^\.\//, "").replace(/\/+$/, "");
  if (!r || r.includes("..")) return null;
  const list = inventory(root);
  if (list.includes(r)) return r;
  const skill = ".agents/skills/" + r + "/SKILL.md";
  if (list.includes(skill)) return skill;
  const base = r.split("/").pop();
  const hits = list.filter(p => p.split("/").pop() === base && (p.startsWith("tools/") || p.startsWith("engine/") || p.startsWith("playbooks/")));
  return hits.length === 1 ? hits[0] : null;
}
const isRunnable = p => /\.(?:py|cjs|mjs|js|sh)$/.test(p) || /^engine\/[^/]+$/.test(p);
const isNew = c => /^\s*yeni\s*:/i.test(String(c ?? ""));

function check(root, file) {
  const errors = [];
  let plan;
  try { plan = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return { ok: false, errors: ["Plan dosyası okunamadı/JSON değil: " + path.basename(file)], parts: [] }; }
  const parts = Array.isArray(plan?.parts) ? plan.parts : [];
  if (!parts.length) errors.push("parts[] boş: işi parçalara böl");
  const out = [];
  parts.forEach((p, i) => {
    const tag = "parça " + (i + 1) + (p?.part ? " (" + String(p.part).slice(0, 30) + ")" : "");
    const text = k => String(p?.[k] ?? "").trim();
    if (text("part").length < 3 || text("need").length < 8) { errors.push(tag + ": part ve need (ne gerekiyor, ≥8 karakter) yaz"); return; }
    const alts = Array.isArray(p.alternatives) ? p.alternatives.map(a => String(a)) : [];
    const cands = candidates(root, p.need);
    const candPaths = cands.map(c => c.path);
    const list = cands.map(c => c.path).join(", ") || "yok";
    const choiceNew = isNew(p.choice);
    let choice = null;
    if (!choiceNew) {
      choice = resolveRef(root, p.choice);
      if (!choice) { errors.push(tag + ": seçtiğin '" + p.choice + "' envanterde yok. Sistemin adayları: " + list); return; }
    }
    const resolvedAlts = alts.map(a => resolveRef(root, a));
    if (resolvedAlts.some(a => !a)) { errors.push(tag + ": alternatiflerden biri envanterde yok: " + alts.filter((a, j) => !resolvedAlts[j]).join(", ")); return; }
    if (choice && resolvedAlts.includes(choice)) { errors.push(tag + ": seçtiğin araç alternatif listesinde de var"); return; }
    const others = candPaths.filter(c => c !== choice);
    if (choiceNew) {
      if (text("why").length < 100) errors.push(tag + ": yeni araç yazacaksan neden hiçbir kurulu aday yetmiyor, ≥100 karakter yaz");
      const top = others.slice(0, 2).filter(c => !resolvedAlts.includes(c));
      if (top.length) errors.push(tag + ": yeni araçtan önce sistemin en iyi adaylarını alternatiflere yazıp neden olmadığını açıkla: " + top.join(", "));
    } else {
      if (text("why").length < 60) errors.push(tag + ": why ≥60 karakter olmalı (neden bu, diğerleri neden değil)");
      if (others.length && !resolvedAlts.some(a => candPaths.includes(a))) errors.push(tag + ": alternatiflerden en az biri sistemin bu ihtiyaç için bulduğu adaylardan olmalı: " + list);
    }
    out.push({ part: text("part"), choice: choiceNew ? String(p.choice).trim() : choice, runnable: !choiceNew && isRunnable(choice) });
  });
  return { ok: errors.length === 0, errors, parts: out };
}
module.exports = { candidates, check, resolveRef, isRunnable };
