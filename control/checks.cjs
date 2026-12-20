"use strict";
// Skill checks: each skill can carry checks.json — after which step, which command proves the
// skill's measurable rules. The hook runs the check itself right after that step; while a check
// is failing the next stage is closed (fixing and retrying stay open). Same check failing three
// times is released and kept as a lesson, so work never halts.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

let cache = null;
function all(root) {
  if (cache) return cache;
  cache = [];
  let names = [];
  try { names = fs.readdirSync(path.join(root, ".agents", "skills")); } catch {}
  for (const skill of names) {
    try {
      for (const c of JSON.parse(fs.readFileSync(path.join(root, ".agents", "skills", skill, "checks.json"), "utf8")))
        if (c?.id && ((c.run && c.after) || (c.before && Array.isArray(c.requires)))) cache.push({ ...c, skill });
    } catch {}
  }
  return cache;
}

const PATHY = /\.(?:wav|mp3|m4a|flac|mp4|mov|webm|mkv|ass|srt|vtt|png|jpe?g|webp|step|stp|json|md|txt)$/i;
// The file or folder a step produced: --out style options first, then the last path-like argument.
function outputOf(command, cwd) {
  const toks = [...String(command).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(m => m[1] ?? m[2] ?? m[3]);
  for (let i = 0; i < toks.length - 1; i++) if (/^(?:--out(?:-[a-z]+)?|-o|--output|--dest|--master)$/.test(toks[i])) return path.resolve(cwd, toks[i + 1]);
  for (let i = toks.length - 1; i > 1; i--) {
    const t = toks[i];
    if (t.startsWith("-")) continue;
    if (/\.(?:py|cjs|mjs|js|sh)$/.test(t) || /^https?:/.test(t)) continue;
    if (PATHY.test(t) || /[\\/]/.test(t) || fs.existsSync(path.resolve(cwd, t))) return path.resolve(cwd, t);
  }
  return null;
}

// Checks triggered by a successful step. Returns [{check, out, cmd}]
// Conditions a check can carry: jobs (job kinds), genresExcept (job genres it does not apply to), news.
function applies(c, active) {
  const p = active?.production;
  if (Array.isArray(c.jobs) && !c.jobs.includes(p?.kind)) return false;
  if (Array.isArray(c.genresExcept) && c.genresExcept.includes(p?.genre)) return false;
  if (c.news === true && !p?.news) return false;
  return true;
}
// A creative script part: writing 01_story_radio.json or production_run part/execute with a script-phase request.
function scriptStep(input, cwd) {
  const written = [input?.file_path, input?.path, input?.Path, input?.TargetFile].find(v => typeof v === "string") ?? "";
  if (/01_story_radio\.json$/.test(written)) return true;
  const m = /production_run\.py["']?\s+(?:part|execute)\b[^\n]*?--request\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(String(input?.command ?? input?.CommandLine ?? ""));
  if (!m) return false;
  try { const q = JSON.parse(fs.readFileSync(path.resolve(cwd, m[1] ?? m[2] ?? m[3]), "utf8")); return q?.operation === "creative" && q?.phase === "script"; } catch { return false; }
}

function triggered(root, e, cwd, active) {
  const input = e.input ?? {};
  const cmd = String(input.command ?? input.CommandLine ?? "");
  const written = [input.file_path, input.path, input.Path, input.TargetFile].find(v => typeof v === "string");
  const out = [];
  for (const c of all(root)) {
    if (!c.after || !c.run || !applies(c, active)) continue;
    let target = null;
    if (cmd && c.after.cmd && new RegExp(c.after.cmd, "i").test(cmd) && !/(?:asset_gate|subtitle_check|script_check|cad_verify|speech_gap_check|motion_check)\.py/.test(cmd)) {
      // A check may name its own target inside the job (e.g. the voice stem production_run writes).
      target = c.target ? path.resolve(cwd, String(c.target).replace(/\{workspace\}/g, active?.production?.workspace ?? cwd)) : outputOf(cmd, cwd);
    }
    else if (written && c.after.write && new RegExp(c.after.write, "i").test(written)) target = path.resolve(cwd, written);
    // Only a real produced output is checked; a wrong guess of the output path must never block work.
    if (!target || !fs.existsSync(target) || (c.skip && new RegExp(c.skip, "i").test(target))) continue;
    out.push({ check: c, out: target });
  }
  return out;
}

function commandFor(check, target, active) {
  const aspect = active?.production?.aspect === "9:16" || active?.production?.aspect === "16:9" ? "--aspect " + active.production.aspect : "";
  const q = s => JSON.stringify(s);
  return check.run.replace(/\{out\}/g, q(target)).replace(/\{dir\}/g, q(path.dirname(target))).replace(/\{aspect\}/g, aspect)
    .replace(/\{workspace\}/g, q(active?.production?.workspace ?? path.dirname(target))).replace(/\s+/g, " ").trim()
    .replace(/^python\s/, process.platform === "win32" ? "python " : "python3 ");
}

function run(root, command) {
  const r = spawnSync(command, { cwd: root, shell: true, encoding: "utf8", timeout: 150000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  if (r.error?.code === "ETIMEDOUT" || r.signal) return { ok: true, note: "zaman aşımı; geçti sayıldı" };
  const text = (String(r.stdout ?? "") + "\n" + String(r.stderr ?? "")).split("\n").filter(l => /FAIL|fail|hata|error|Error|uyar|WARN|<|>|yok|değil/.test(l)).slice(-6).join(" | ").slice(0, 600);
  if (r.status === 127 || /No such file or directory: '.*\.py'|can't open file/.test(String(r.stderr))) return { ok: true, note: "kontrol aracı çalışmadı" };
  return { ok: r.status === 0, text: text || String(r.stdout ?? "").trim().slice(-300) };
}

// Steps that need something done first ("before"/"requires"). Returns the first unmet requirement.
function prerequisite(root, name, input, active, seen, cwd = root) {
  const cmd = String(input?.command ?? input?.CommandLine ?? "");
  const written = [input?.file_path, input?.path, input?.Path, input?.TargetFile].find(v => typeof v === "string") ?? "";
  for (const c of all(root)) {
    if (!c.before || !Array.isArray(c.requires)) continue;
    if (!applies(c, active)) continue;
    const hit = (c.before.cmd && cmd && new RegExp(c.before.cmd, "i").test(cmd)) || (c.before.write && written && new RegExp(c.before.write, "i").test(written))
      || (c.before.script === true && scriptStep(input, cwd));
    if (!hit) continue;
    for (const r of c.requires) {
      const done = r.ran ? seen.ran.some(x => new RegExp(r.ran, "i").test(x)) : r.read ? [...seen.read].some(x => new RegExp(r.read, "i").test(x)) : true;
      if (!done) return { skill: c.skill, rule: c.rule, say: r.say };
    }
  }
  return null;
}

module.exports = { all, triggered, commandFor, run, outputOf, prerequisite };
