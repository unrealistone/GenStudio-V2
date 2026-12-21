"use strict";
// Skill checks: each skill can carry checks.json — after which step, which command proves the
// skill's measurable rules. The hook runs the check itself right after that step; while a check
// is failing the next stage is closed (fixing and retrying stay open). Only a successful validation clears a failure.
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

// A check that declares "outputs" validates only that kind of file, and only when its tool really ran:
// help screens and commands that merely mention the tool (cat, grep) produce nothing.
function producing(command, check) {
  const tool = new RegExp("(?:^|\\s)(?:python[\\d.]*|py|node)(?:\\.exe)?[\"']?\\s+(?:-\\S+\\s+)*[\"']?[^\\s\"']*(?:" + check.after.cmd + ")", "i");
  return String(command).split(/&&|\|\||[;|\n]/).filter(s => tool.test(s) && !/(?:^|\s)(?:-h|--help)(?:\s|$)/.test(s)).pop() ?? null;
}
// Third-party and repository folders are never something a task produced.
const NEVER_OUTPUT = /[\\/](?:node_modules|\.git)(?:[\\/]|$)/i;
// The parts of a command line that can produce something. Searching for, printing or listing a
// tool's name runs nothing. Separators inside quotes (a grep pattern) do not split.
const MENTION_ONLY = /^\s*(?:\w+=\S*\s+)*(?:echo|printf|grep|rg|cat|type|ls|dir|head|tail|less|more|sed|awk|find|wc|git|Select-String|Get-Content|Get-ChildItem|Write-Output|Write-Host)\b/i;
function executed(command) {
  const parts = String(command).match(/(?:"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^;|&\n"'\\]|&(?!&)|["'\\])+/g) ?? [];
  return parts.filter(s => !MENTION_ONLY.test(s) && !/(?:^|\s)(?:-h|--help)(?:\s|$)/.test(s));
}
// Also drops records that an earlier, wrong guess left behind (a folder or a text file as "audio").
function valid(root, u) {
  if (NEVER_OUTPUT.test(String(u.out))) return false;
  const c = all(root).find(c => c.id === u.id && c.skill === u.skill);
  return !c?.outputs || new RegExp(c.outputs, "i").test(String(u.out));
}

// Checks triggered by a successful step. Returns [{check, out, cmd}]
// Conditions a check can carry: jobs (job kinds), genresExcept (job genres it does not apply to), news.
// Apply the same selection in the brief and in the actual step guard.
function videoNeeds(active) {
  const p = active?.production;
  if (p?.kind !== "video") return {};
  const text = [active.text, ...(active.refinements ?? [])].join(" ").toLocaleLowerCase("tr")
    .replace(/ı/g,"i").normalize("NFD").replace(/\p{M}/gu,"");
  const short = p.genre === "shorts-kinetic";
  const editorial = p.news || (short && p.brand === "sahi");
  const silent = /\bsessiz\b|ses olmasin/.test(text);
  const wants = (term, fallback) => {
    const pattern = new RegExp("\\b(?:" + term + ")(siz|suz|\\w*)\\b(?:\\s+(istemiyorum|olmasin|kullanma|ekleme|yok))?", "g");
    let value = fallback;
    for (const m of text.matchAll(pattern)) value = !m[2] && !/^(siz|suz)$/.test(m[1]);
    return !!value;
  };
  const inferred = {
    music: !silent && wants("muzik", editorial),
    sfx: !silent && wants("ses efekt|sfx", editorial),
    captions: wants("altyazi|subtitle", short || p.news),
    motion: wants("motion|animasyon", short || p.news || p.genre === "motion-showreel"),
    footage: wants("gercek (?:goruntu|video|klip|gorsel)", p.realMedia || editorial || p.genre === "documentary-history")
  };
  const v=active.approval?.values;
  if(!v)return inferred;
  if(v.music==="yes"||v.music==="no")inferred.music=v.music==="yes";
  if(v.sfx==="yes"||v.sfx==="no")inferred.sfx=v.sfx==="yes";
  if(v.voice==="none")inferred.captions=v.deliverables?.includes("Altyazı dosyası")??false;
  if(v.visuals?.length){
    inferred.motion=v.visuals.some(x=>["Motion design","Veri görselleştirme","Taktik animasyonları","3D animasyon"].includes(x));
    inferred.footage=v.visuals.some(x=>["Gerçek fotoğraflar","Gerçek video görüntüleri"].includes(x));
  }
  return inferred;
}
// The executor runs tools internally, so there may be no shell event with the tool name.
// Only consider outputs from this job which still exist and match the recorded bytes.
function completedParts(active) {
  const result = new Set();
  const p = active?.production;
  if (!p?.workspace || !p.id) return result;
  const dir = path.join(p.workspace, "parts", ".receipts");
  if (!fs.existsSync(dir)) return result;
  for (const f of fs.readdirSync(dir)) {
    if (!/^operation-[a-zA-Z0-9_-]+\.json$/.test(f)) continue;
    try {
      const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (!r.ok || r.job !== p.id || !r.output || !r.sha256) continue;
      const file = fs.realpathSync(r.output);
      if (!file.startsWith(fs.realpathSync(p.workspace) + path.sep)) continue;
      if (!["audio","render","subtitles"].includes(r.operation)) continue;
      if (r.operation === "render" && !["web-page","web-canvas","givemotion","ft-motion","reelforge-gpu","hyperframes"].includes(r.selected)) continue;
      const hash = require("node:crypto").createHash("sha256");
      const fd = fs.openSync(file, "r"), buf = Buffer.allocUnsafe(65536);
      try {
        let n;
        while ((n = fs.readSync(fd, buf, 0, buf.length, null))) hash.update(buf.subarray(0, n));
      } finally { fs.closeSync(fd); }
      if (hash.digest("hex") !== r.sha256) continue;
      if (r.operation === "subtitles") result.add("captions");
      if (r.operation === "render") result.add("motion");
      if (r.operation === "audio") {
        if (r.music) result.add("music");
        if (r.sfx) result.add("sfx");
      }
    } catch { /* stale or incomplete result */ }
  }
  return result;
}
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
    if (cmd && c.after.cmd && new RegExp(c.after.cmd, "i").test(cmd) && !/(?:asset_gate|subtitle_check|script_check|cad_verify|speech_gap_check|motion_check|color_check|type_check|sahi_scene_check)\.py/.test(cmd)) {
      // A check may name its own target inside the job (e.g. the voice stem production_run writes).
      const ran = executed(cmd).filter(s => new RegExp(c.after.cmd, "i").test(s)).join(" ; ");
      const step = !ran ? null : c.outputs ? producing(ran, c) : ran;
      if (step) target = c.target ? path.resolve(cwd, String(c.target).replace(/\{workspace\}/g, active?.production?.workspace ?? cwd)) : outputOf(step, cwd);
      if (target && c.outputs && !new RegExp(c.outputs, "i").test(target)) target = null;
    }
    else if (written && c.after.write && new RegExp(c.after.write, "i").test(written)) target = path.resolve(cwd, written);
    // Only a real produced output is checked; a wrong guess of the output path must never block work.
    if (!target || NEVER_OUTPUT.test(target) || !fs.existsSync(target) || (c.skip && new RegExp(c.skip, "i").test(target))) continue;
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
  if (r.error?.code === "ETIMEDOUT" || r.signal) return { ok: false, text: "Kontrol tamamlanmadı (zaman aşımı veya kesinti)" };
  const text = (String(r.stdout ?? "") + "\n" + String(r.stderr ?? "")).split("\n").filter(l => /FAIL|fail|hata|error|Error|uyar|WARN|<|>|yok|değil/.test(l)).slice(-6).join(" | ").slice(0, 600);
  if (r.status === 127 || /No such file or directory: '.*\.py'|can't open file/.test(String(r.stderr))) return { ok: false, text: "Kontrol aracı çalışmadı: " + command.split(" ").slice(0,2).join(" ") };
  return { ok: r.status === 0, text: text || String(r.stdout ?? "").trim().slice(-300) };
}

// Steps that need something done first ("before"/"requires"). Returns the first unmet requirement.
function prerequisite(root, name, input, active, seen, cwd = root) {
  const cmd = String(input?.command ?? input?.CommandLine ?? "");
  const written = [input?.file_path, input?.path, input?.Path, input?.TargetFile].find(v => typeof v === "string") ?? "";
  let produced;
  for (const c of all(root)) {
    if (!c.before || !Array.isArray(c.requires)) continue;
    if (!applies(c, active)) continue;
    const hit = (c.before.cmd && cmd && new RegExp(c.before.cmd, "i").test(cmd)) || (c.before.write && written && new RegExp(c.before.write, "i").test(written))
      || (c.before.script === true && scriptStep(input, cwd));
    if (!hit) continue;
    for (const r of c.requires) {
      if (r.need && !videoNeeds(active)[r.need]) continue;
      const done = r.ran ? seen.ran.some(x => new RegExp(r.ran, "i").test(x)) : r.read ? [...seen.read].some(x => new RegExp(r.read, "i").test(x)) : true;
      if (!done && r.need && (produced ??= completedParts(active)).has(r.need)) continue;
      if (!done) return { skill: c.skill, rule: c.rule, say: r.say };
    }
  }
  return null;
}

module.exports = { valid, videoNeeds, all, triggered, commandFor, run, outputOf, prerequisite };
