"use strict";
// Rule enforcement at the moment of action. Every refusal names the one correct step, which is
// always available, so the work continues on the next call; nothing is checked after the fact and
// nothing is asked of the user.
//
//   madde 1  before -go only reading; rule/control files only with -repo
//   madde 2  messages to other sessions only to a target the user named
//   madde 3  a critique-only task does not edit or produce
//   madde 4  a tool that belongs to a skill runs only after that skill was read (system sees the read);
//            script and subtitle outputs only after their skill was read
//   madde 5  the exact call that just failed is not repeated unchanged
//   madde 6  in a news job the script is produced only when every source in claims.json was actually fetched
//   madde 8  AI Brain is written only when the user asked for it
//   madde 9  the agent does not write task/authorization records (~/.genstudio, job.json, lessons)
//   safety   force push, deleting root/home/repo
// A safety valve lets an identical call through on its third refusal, so a wrong rule can never freeze a task.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const READ_ONLY = new Set([
  "Read", "Glob", "Grep", "LS", "ToolSearch", "ListMcpResourcesTool", "ReadMcpResourceTool", "ListSkills", "SearchSkills",
  "ListPlugins", "SearchPlugins", "AskUserQuestion", "TodoWrite", "TaskList", "TaskGet", "EnterPlanMode", "ExitPlanMode",
  "read_file", "list_directory", "grep_files", "ReadFile", "ListDir", "view_file", "find_by_name", "grep_search", "list_dir",
]);
const WRITES = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit", "apply_patch", "write_file", "edit_file", "WriteFile",
  "StrReplaceFile", "write_to_file", "replace_file_content", "multi_replace_file_content"]);
const SHELLS = new Set(["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"]);
const PROTECTED = ["RULES.md", "CLAUDE.md", "AGENTS.md", "control", ".claude", ".codex", ".agents/hooks.json", ".git"];
const WRITE_OPS = /(?:(?:^|[^0-9&<])>>?(?!&)|\btee\b|\brm\b|\bmv\b|\bcp\b|\bsed\s+-i|\bperl\s+-[a-z]*i|\btruncate\b|\bdd\b|\bln\b|\binstall\b|\bchmod\b|\bSet-Content\b|\bAdd-Content\b|\bOut-File\b|\bRemove-Item\b|\bMove-Item\b|\bCopy-Item\b|\bNew-Item\b|\bgit\s+(?:checkout|restore|rm|mv)\b)/i;
// Executor and environment helpers are not part of any one skill.
const FREE_TOOLS = new Set(["production_run.py", "capabilities.cjs", "plan_parts.cjs", "check_env.py", "setup_env.py", "env_loader.py",
  "brain_path.py", "modal_bridge.py", "modal_job.py", "learning.cjs", "route_project.py", "init_drive_library.py", "managed_storage.py", "work_units.py"]);

const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex").slice(0, 24);
const callKey = (name, input) => sha(name + "\0" + JSON.stringify(input ?? {}, Object.keys(input ?? {}).sort()));
const cmdOf = input => String(input?.command ?? input?.CommandLine ?? input?.cmd ?? "");

function relInRoot(root, cwd, p) {
  if (typeof p !== "string" || !p.trim()) return null;
  const abs = path.resolve(cwd || root, p.replace(/^~(?=$|[\\/])/, os.homedir()));
  const rel = path.relative(root, abs).split(path.sep).join("/");
  return rel.startsWith("..") || path.isAbsolute(rel) ? null : rel;
}
const absOf = (cwd, p) => path.resolve(cwd, String(p).replace(/^~(?=$|[\\/])/, os.homedir()));
const isProtected = rel => rel !== null && PROTECTED.some(x => rel === x || rel.startsWith(x + "/"));
function writeTargets(name, input) {
  if (name === "apply_patch") {
    const patch = String(input.patch ?? input.input ?? input.content ?? "");
    return [...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map(m => m[1].trim());
  }
  return [input.file_path, input.path, input.Path, input.TargetFile, input.notebook_path, input.AbsolutePath].filter(v => typeof v === "string");
}
const shellTokens = c => c.split(/[\s;&|<>()"'`=]+/).filter(Boolean);

// tool basename -> skills whose own text tells the agent to run it (built from the skills themselves)
let toolSkills = null;
function skillMap(root) {
  if (toolSkills) return toolSkills;
  toolSkills = new Map();
  for (const base of [".agents/skills", ".claude/skills"]) {
    let names = [];
    try { names = fs.readdirSync(path.join(root, base)); } catch { continue; }
    for (const name of names) {
      let text = "";
      try { text = fs.readFileSync(path.join(root, base, name, "SKILL.md"), "utf8"); } catch { continue; }
      for (const m of text.matchAll(/(?:tools|engine)\/[A-Za-z0-9_\-./]*?([A-Za-z0-9_\-]+\.(?:py|cjs|mjs|js|sh))/g)) {
        if (FREE_TOOLS.has(m[1])) continue;
        if (!toolSkills.has(m[1])) toolSkills.set(m[1], new Set());
        toolSkills.get(m[1]).add(name);
      }
    }
  }
  // The director only routes; when a specialist skill owns the tool, that skill is the one to read.
  for (const [t, set] of toolSkills) if (set.size > 1 && set.has("genstudio-director")) set.delete("genstudio-director");
  return toolSkills;
}
const skillPath = s => ".agents/skills/" + s + "/SKILL.md";

// Which skill must have been read before this call (null if none).
function neededSkill(root, name, input, active, cwd) {
  const missing = skills => [...skills].filter(s => fs.existsSync(path.join(root, skillPath(s))));
  if (WRITES.has(name)) {
    for (const t of writeTargets(name, input)) {
      const b = path.basename(t);
      if (b === "01_story_radio.json" || (/^script[\\/]/.test(path.relative(active.production?.workspace ?? cwd, absOf(cwd, t))) && b !== "narration.txt"))
        return { skills: missing(["genstudio-script"]), what: "metin/senaryo" };
      if (/\.(?:ass|srt|vtt)$/i.test(b)) return { skills: missing(["genstudio-subtitles"]), what: "altyazı" };
    }
    return null;
  }
  if (SHELLS.has(name)) {
    const map = skillMap(root);
    for (const tok of shellTokens(cmdOf(input))) {
      const s = map.get(path.basename(tok));
      if (s) return { skills: missing(s), what: path.basename(tok) };
    }
  }
  return null;
}

function newsScriptCall(name, input, active, cwd) {
  const p = active.production;
  if (!p?.news || !p.workspace) return false;
  if (WRITES.has(name)) return writeTargets(name, input).some(t => path.basename(t) === "01_story_radio.json");
  if (!SHELLS.has(name)) return false;
  const c = cmdOf(input);
  const m = /production_run\.py["']?\s+(?:part|execute)\b[^\n]*?--request\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(c);
  if (!m) return false;
  try {
    const q = JSON.parse(fs.readFileSync(path.resolve(cwd, m[1] ?? m[2] ?? m[3]), "utf8"));
    return q?.operation === "creative" && q?.phase === "script" && !q?.context_only;
  } catch { return false; }
}
function claimsProblem(active, seen) {
  let claims;
  try { claims = JSON.parse(fs.readFileSync(path.join(active.production.workspace, "claims.json"), "utf8")); } catch { claims = null; }
  const list = Array.isArray(claims) ? claims : Array.isArray(claims?.claims) ? claims.claims : null;
  if (!list?.length) return "Haber metninden önce claims.json'u yaz: her iddia için okuduğun kaynağın adresi (sources[].url).";
  const norm = u => String(u).replace(/[#?].*$/, "").replace(/\/+$/, "");
  const fetched = new Set([...seen.urls].map(norm));
  const missing = [];
  for (const c of list) {
    if (c?.status === "excluded") continue;
    const urls = (Array.isArray(c?.sources) ? c.sources : []).map(s => s?.url).filter(u => typeof u === "string");
    if (!urls.length) missing.push("kaynaksız iddia: " + String(c?.text ?? "").slice(0, 60));
    for (const u of urls) if (!fetched.has(norm(u))) missing.push(u);
  }
  return missing.length ? "claims.json'daki şu kaynaklar bu görevde gerçekten açılmadı: " + [...new Set(missing)].slice(0, 5).join(", ") + ". Bunları web aracıyla aç (veya iddiayı status:\"excluded\" yap), sonra devam et." : null;
}

function shellDanger(c, root, cwd) {
  if (/\bgit\s+push\b[^\n;&|]*(?:\s--force\b|\s--force-with-lease\b|\s-f\b|\s\+[\w./-]+)/.test(c)) return "Zorla push (force) geri alınamaz; normal push kullan.";
  if (/\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(?:\/|~|\$HOME|\/home\/?|[A-Za-z]:[\\/]?)(?:\s|$|\*)/.test(c)) return "Kök, ev dizini veya disk silinmez.";
  for (const m of c.matchAll(/\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+["']?([^\s"']+)/g)) {
    const rel = relInRoot(root, cwd, m[1]);
    if (rel === "" || rel === ".") return "Repo klasörünün tamamı silinmez.";
  }
  return null;
}
function recordTarget(root, cwd, p, active) {
  const abs = absOf(cwd, p);
  if (abs.startsWith(path.join(os.homedir(), ".genstudio") + path.sep)) return true;
  if (active.production?.workspace && abs === path.join(active.production.workspace, "job.json")) return true;
  return relInRoot(root, cwd, p) === "knowledge/lessons.jsonl";
}

// Returns null (allow) or a reason. `seen` is the hook's own ledger for this task.
function decide({ name, input = {}, root, cwd, active, repoGranted, userText = "", seen }) {
  if (!active) return READ_ONLY.has(name) ? null : "GO yok: kullanıcı -go demeden yalnız konuş ve işi netleştir; araç çalıştırma.";
  const c = cmdOf(input);
  const writes = WRITES.has(name) ? writeTargets(name, input) : [];
  const shellWrite = SHELLS.has(name) && WRITE_OPS.test(c);

  if (SHELLS.has(name)) { const d = shellDanger(c, root, cwd); if (d) return d; }
  // madde 1: rule/control files
  if (!repoGranted) {
    for (const t of writes) { const rel = relInRoot(root, cwd, t); if (isProtected(rel)) return "Kural/denetim dosyası (" + rel + ") yalnız kullanıcının -repo komutuyla değişir; bu dosyaya dokunmadan devam et."; }
    if (shellWrite) for (const t of shellTokens(c)) { const rel = relInRoot(root, cwd, t); if (rel && rel !== ".git" && isProtected(rel)) return "Kural/denetim dosyası (" + rel + ") yalnız kullanıcının -repo komutuyla değişir; bu dosyaya dokunmadan devam et."; }
  }
  // madde 9: records the system keeps
  for (const t of writes) if (recordTarget(root, cwd, t, active)) return "Bu dosya sistemin görev/yetki kaydıdır (" + path.basename(t) + "); ajan yazmaz. İşe devam et.";
  if (shellWrite) for (const t of shellTokens(c)) if (/[\\/]/.test(t) && recordTarget(root, cwd, t, active)) return "Bu dosya sistemin görev/yetki kaydıdır; ajan yazmaz. İşe devam et.";
  // madde 2
  if (/^mcp__.+__send_message$/.test(name)) {
    const target = String(input.session_id ?? input.to ?? input.session_name ?? input.target ?? "");
    if (!target || !userText.includes(target)) return "Başka sohbete mesaj yalnız kullanıcının adını verdiği hedefe gönderilir. Mesaj göndermeden işe devam et.";
  }
  // madde 3
  if (active.review && (writes.length || shellWrite || /production_run\.py|ffmpeg|render/i.test(c)))
    return "Bu görev yalnız eleştiri/değerlendirme: dosya değiştirme veya üretim yok. Değerlendirmeni yanıt olarak yaz.";
  // madde 8
  if (active.brainRoot && !active.brainWrite) {
    const brain = path.resolve(active.brainRoot) + path.sep;
    if (writes.some(t => absOf(cwd, t).startsWith(brain)) || (shellWrite && shellTokens(c).some(t => /[\\/]/.test(t) && absOf(cwd, t).startsWith(brain))))
      return "AI Brain'e yalnız kullanıcı istediğinde yazılır; bu görevde istenmedi. Notu proje klasörüne yaz ve devam et.";
  }
  // madde 8 over the Modal bridge: writing into AI Brain only when the user asked for it
  if (/^mcp__Modal__modal_exec_(?:python|bash)$/.test(name) && !active.brainWrite && /drive_put/.test(String(input.code ?? input.command ?? "")) && /Obsidian\/AI Brain/.test(String(input.code ?? input.command ?? "")))
    return "AI Brain'e yalnız kullanıcı istediğinde yazılır; bu görevde istenmedi. Notu proje klasörüne yaz ve devam et.";
  // madde 8: a production job uses AI Brain knowledge; look it up before the first production step
  if (active.production && !brainLooked(active, seen) && productionStep(name, c)) {
    const q = String(active.text).replace(/["`$\\]/g, " ").slice(0, 80);
    return active.brainRoot
      ? "Üretime geçmeden önce AI Brain'de bu konuyla ilgili notları oku (" + path.join(active.brainRoot, "wiki") + "); bulduğunu kararlarına uygula. Sonra aynı çağrıyı tekrarla."
      : "Üretime geçmeden önce AI Brain'de bu konuyu ara: `python tools/modal_bridge.py snippet brain --query \"" + q + "\"` çıktısını modal_exec_python (ortam genstudio) ile çalıştır, uygun notları `snippet cat --src <yol>` ile oku ve kararlarına uygula. Sonra aynı çağrıyı tekrarla.";
  }
  // madde 5
  if (seen.failed.has(callKey(name, input))) return "Bu çağrı az önce aynı haliyle başarısız oldu. Hatayı gideren bir değişiklikle veya başka bir yolla dene.";
  // madde 4
  const need = neededSkill(root, name, input, active, cwd);
  if (need?.skills.length && !need.skills.some(s => seen.skills.has(s)))
    return need.what + " için önce " + need.skills.map(skillPath).join(" veya ") + " dosyasını oku ve kurallarını bu adıma uygula; sonra aynı çağrıyı yap.";
  // madde 6
  if (newsScriptCall(name, input, active, cwd)) { const p = claimsProblem(active, seen); if (p) return p; }
  // madde 4/7: steps a skill says must come first (preview before full render, transcript before cuts, route before production)
  const pre = require("./checks.cjs").prerequisite(root, name, input, active, seen);
  if (pre) return pre.skill + ": " + pre.say + " (" + pre.rule + "). Bunu yap, sonra aynı çağrıyı tekrarla.";
  // madde 7: a stage whose skill check failed is not handed to the next stage until it passes
  if (seen.unmet?.size) { const p = nextStageBlocked(root, name, input, cwd, [...seen.unmet.values()]); if (p) return p; }
  return null;
}

function brainLooked(active, seen) {
  if (seen.ran.some(x => /brain_search|modal_bridge\.py["']?\s+snippet\s+brain\b/.test(x))) return true;
  if (active.brainRoot) { const b = path.resolve(active.brainRoot); return [...seen.read].some(p => path.resolve(p).startsWith(b)); }
  return false;
}
function productionStep(name, c) {
  return SHELLS.has(name) && /production_run\.py["']?\s+(?:execute|voice|assemble|finish)\b|render_webgl\.mjs|render_webcodecs\.mjs|hyperframes\s+render|remotion\s+render|\bblender\b[^\n]*\s-a\b/.test(c);
}
function nextStageBlocked(root, name, input, cwd, unmet) {
  const c = cmdOf(input), skills = new Set(unmet.map(u => u.skill)), outs = new Set(unmet.map(u => u.out));
  const intoExports = p => /[\\/]exports[\\/]/.test(absOf(cwd, p)) && !outs.has(absOf(cwd, p));
  let next = name === "SendUserFile";
  if (WRITES.has(name)) next = writeTargets(name, input).some(intoExports);
  if (SHELLS.has(name) && !/(?:asset_gate|subtitle_check|script_check|cad_verify)\.py/.test(c)) {
    if (/production_run\.py["']?\s+(?:voice|assemble|finish)\b|modal_bridge\.py["']?\s+put\b|\brclone\s+(?:copy|copyto|sync|move)\b/.test(c)) next = true;
    for (const tok of shellTokens(c)) {
      const owner = skillMap(root).get(path.basename(tok));
      if (owner && ![...owner].some(s => skills.has(s))) next = true;
      if (/[\\/]exports[\\/][^\s]+\.(?:mp4|mov|webm)$/.test(tok) && intoExports(tok)) next = true;
    }
  }
  if (!next) return null;
  const u = unmet[0];
  return u.skill + " kontrolü geçmedi (" + u.rule + "): " + (u.msg || "ayrıntı yok") + ". Bir sonraki aşama bu düzelene kadar kapalı; düzeltme ve aynı adımı yeniden çalıştırma açık. Kontrol: " + u.run;
}

function check(args) {
  const reason = decide(args);
  if (!reason || !args.active) return reason;
  // Safety valve: a rule that refuses the very same call a third time is wrong for this case; let it through.
  const k = callKey(args.name, args.input);
  if ((args.seen.denied.get(k) ?? 0) >= 2) return null;
  return reason;
}

module.exports = { check, decide, callKey, isProtected, relInRoot, READ_ONLY, WRITES, SHELLS, skillMap };
