"use strict";
// Rule enforcement at the moment of action. Every refusal names the one correct step, which is
// always available, so the work continues on the next call; nothing is checked after the fact and
// nothing is asked of the user.
//
//   madde 1  before form approval only reading; rule/control files need repository scope
//   madde 2  messages to other sessions only to a target the user named
//   madde 3  a critique-only task does not edit or produce
//   madde 4  a tool that belongs to a skill runs only after that skill was read (system sees the read);
//            script and subtitle outputs only after their skill was read
//   madde 5  the exact call that just failed is not repeated unchanged
//   madde 6  in a news job the script is produced only when every source in claims.json was actually fetched
//   madde 8  AI Brain is written only when the user asked for it
//   madde 9  the agent does not write task/authorization records (~/.genstudio, job.json, lessons)
//   safety   force push, deleting root/home/repo
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const READ_ONLY = new Set([
  "Read", "Glob", "Grep", "LS", "ToolSearch", "ListMcpResourcesTool", "ReadMcpResourceTool", "ListSkills", "SearchSkills",
  "ListPlugins", "SearchPlugins", "AskUserQuestion", "request_user_input", "message_user.request_user_input", "ask_question", "TodoWrite", "TaskList", "TaskGet", "EnterPlanMode", "ExitPlanMode",
  "read_file", "list_directory", "grep_files", "ReadFile", "ReadMediaFile", "ListDir", "view_file", "find_by_name", "grep_search", "list_dir",
]);
const WRITES = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit", "apply_patch", "write_file", "edit_file", "WriteFile",
  "StrReplaceFile", "write_to_file", "replace_file_content", "multi_replace_file_content"]);
const SHELLS = new Set(["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"]);
const PROTECTED = ["RULES.md", "CLAUDE.md", "AGENTS.md", "control", ".claude", ".codex", ".agents", ".git", "brands", "modal_app", "managed",
  // the executor and every checker: an agent must not loosen the test its own output has to pass
  ...["production_run.py", "production_gate.py", "tts_natural.py", "audio_master.py", "voice_integrity.py", "voice_pipeline.py", "script_check.py", "asset_gate.py",
    "givemotion_render.py", "motion_engines.py", "subtitle_check.py", "motion_check.py", "speech_gap_check.py", "critic_pack.py", "cut_boundary_check.py", "cad_verify.py", "color_check.py", "type_check.py", "sahi_scene_check.py", "design_check.py",
    "capabilities.cjs", "plan_parts.cjs", "brain_path.py", "modal_bridge.py", "modal_job.py", "creative_work.py", "work_units.py",
    "production_inputs.py", "input_contract.py", "brand_signature.py", "learning.cjs", "route_project.py", "roadmap.cjs", "roadmap_guard.py"].map(f => "tools/" + f)];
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
// Reading, listing or committing a tool file is not running it. Anything piped into an interpreter still counts.
const READER = /^\s*(?:cat|head|tail|grep|rg|ls|wc|stat|du|diff|sed|git|type|Get-Content|Select-String|Get-ChildItem|findstr)(?=\s|$)/i;
function runTokens(c) {
  if (/\|\s*(?:python[\d.]*|py|node|bash|sh|powershell|pwsh)\b/i.test(c)) return shellTokens(c);
  const code = c.replace(/^(\s*cat\b[^\n|]*<<-?\s*['"]?(\w+)['"]?[^\n|]*)\n[\s\S]*?\n\2[ \t]*$/gm, "$1");
  return code.split(/&&|\|\||[;|\n]/).filter(seg => !READER.test(seg)).flatMap(shellTokens);
}
// A real voice synthesis call, not a file or search that only mentions it.
const VOICE_CALL = /(?:^|[;&|\n])\s*(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+)*["']?[^\s;&|]*(?:python[\d.]*|py)(?:\.exe)?["']?\s+[^;&|\n]*production_run\.py["']?\s+voice\b/i;
// The paths a shell command writes to (redirections and the target arguments of file-changing commands).
// Running a protected tool is not writing it; only these targets count.
function shellWriteTargets(c) {
  const out = [];
  for (const m of c.matchAll(/(?:^|[^0-9&<>])>>?\s*["']?([^\s;&|"'<>]+)/g)) out.push(m[1]);
  for (const seg of c.split(/&&|\|\||[;|\n]/)) {
    const toks = [...seg.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(m => m[1] ?? m[2] ?? m[3]).filter(t => !/^[A-Z_]+=/.test(t));
    while (toks[0] === "sudo" || toks[0] === "env") toks.shift();
    const [cmd, ...args] = toks, files = args.filter(a => !a.startsWith("-"));
    if (!cmd) continue;
    const name = cmd.split(/[\\/]/).pop();
    if (/^(?:rm|rmdir|unlink|truncate|chmod|chown|touch)$/.test(name)) out.push(...files);
    else if (/^(?:mv|cp|install|ln|rsync)$/.test(name) && files.length) out.push(files[files.length - 1], ...(name === "mv" ? files.slice(0, -1) : []));
    else if (name === "tee") out.push(...files);
    else if (/^(?:sed|perl)$/.test(name) && args.some(a => /^-[a-zA-Z]*i/.test(a)) && files.length) out.push(files[files.length - 1]);
    else if (name === "dd") { for (const a of args) if (a.startsWith("of=")) out.push(a.slice(3)); }
    else if (name === "git" && /^(?:checkout|restore|rm|mv|apply)$/.test(args[0] ?? "")) out.push(...files.slice(1));
    else if (/^(?:Set-Content|Add-Content|Out-File|Remove-Item|Move-Item|Copy-Item|New-Item)$/i.test(name)) out.push(...files);
  }
  return out;
}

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
    for (const tok of runTokens(cmdOf(input))) {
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
  const norm = u => String(u).replace(/#.*$/, "").replace(/\/+$/, "");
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
  if (active.production?.workspace||active.workspace) {
    const rel = path.relative(active.production?.workspace||active.workspace, abs).split(path.sep).join("/");
    if (rel === "job.json" || rel === "roadmap.lock.json" || rel.startsWith("parts/.receipts/") || rel === "critic/job_delivery.json" || active.roadmap?.steps.some(s=>s.operations.length===1&&s.operations[0]==="plan"&&s.outputs.includes(rel))) return true;
  }
  return relInRoot(root, cwd, p) === "knowledge/lessons.jsonl";
}

// Returns null (allow) or a reason. `seen` is the hook's own ledger for this task.
function decide({ name, input = {}, root, cwd, active, repoGranted, userText = "", seen }) {
  const c = cmdOf(input);
  if (!active || active.closed || active.pendingRoadmap || active.discussion) {
    if(READ_ONLY.has(name))return null;
    if(SHELLS.has(name)&&/^\s*(?:cat|head|tail|rg|ls|wc|stat|du|diff|type|Get-Content|Get-ChildItem|Select-String|git\s+(?:status|log|diff|show|rev-parse))\b/i.test(c)&&!/[;&|><`\r\n]|\$\(|\b(?:--no-index|--output|-i)\b/.test(c))return null;
    return active?.pendingRoadmap?"Plan kullanıcı onayı bekliyor. Planı göster ve dur.":active?.discussion?"Bu tur yalnız açıklama/inceleme için.":"Onaylı proje formu yok. Proje formunu kullanıcıya sun.";
  }
  const writes = WRITES.has(name) ? writeTargets(name, input) : [];
  const shellTargets = SHELLS.has(name) ? shellWriteTargets(c) : [];
  const shellWrite = shellTargets.length > 0;

  if (SHELLS.has(name)) { const d = shellDanger(c, root, cwd); if (d) return d; }
  if(active.approval) {
    const planning=!active.roadmap;
    const plannedFile=t=>/[/\\]roadmap-proposal\.json$|^roadmap-proposal\.json$/i.test(String(t));
    const preparing=/\broadmap\.cjs["']?\s+propose\b/i.test(c);
    if(planning&&(productionStep(name,c)||(writes.length&&!writes.every(plannedFile))||(shellWrite&&!shellTargets.every(plannedFile))||/\b(?:npm\s+(?:install|run)|pip\s+install|git\s+(?:push|commit|clone)|ffmpeg\s+-i|blender\s+-b)\b/i.test(c)))
      return "Üretim öncesinde uzmanlık yol haritasını tamamla ve roadmap-proposal.json üzerinden kilitle.";
    if(planning&&/generate_image|generate_video|imagegen|tts|render/i.test(name)&&!READ_ONLY.has(name))return "Üretim için önce yol haritasını kilitle.";
    if(active.roadmap) {
      const workspace=active.production?.workspace||active.workspace||root;
      const declared=active.roadmap.steps.flatMap(s=>s.outputs).map(p=>({absolute:path.resolve(workspace,p),directory:p.endsWith("/")}));
      const partInputs=active.production?.workspace?path.resolve(workspace,"parts")+path.sep:null;
      const permittedFile=t=>{
        const absolute=absOf(cwd,t);
        return plannedFile(t)||declared.some(d=>absolute===d.absolute||d.directory&&absolute.startsWith(d.absolute+path.sep))||
          Boolean(partInputs&&absolute.startsWith(partInputs)&&!absolute.startsWith(path.join(partInputs,".receipts")+path.sep));
      };
      if(writes.some(t=>!permittedFile(t)))return "Dosya hedefi kilitli yol haritasındaki çıktılarda yok. Etkilenen adımın kapsamını kontrol et.";
    }
    const toolCall=String(name)+" "+c;
    if(/(?:image_cloud\.py|generate_image|generate_video|imagegen|elevenlabs|runway.*generate|higgsfield.*generate)/i.test(toolCall)){
      const subscription=/^(?:image_gen__imagegen|generate_image|imagegen)$/i.test(name)&&active.roadmap?.steps.some(s=>s.provider==="subscription"&&s.maxCost===0&&s.operations.includes("native")&&s.tool===name);
      if(!subscription){
        if(!(active.approval.values.budget>0&&active.approval.values.paid.includes("other")))return "Form bu ücretli üretim aracına izin vermiyor. Yerel veya mevcut aboneliğe dahil aday seç.";
        const planned=active.roadmap?.steps.find(s=>s.maxCost>0&&s.provider!=="gemini"&&s.operations.includes("native")&&(toolCall.toLowerCase().includes(String(s.provider).toLowerCase())||toolCall.toLowerCase().includes(path.basename(String(s.tool)).toLowerCase())));
        if(!planned)return "Ücretli sağlayıcı ve üst maliyet kilitli yol haritasında yer almalı.";
      }
    }
    if(active.production&&productionStep(name,c)&&!preparing&&!/production_run\.py["']?\s+(?:execute|voice|assemble|finish)\b/.test(c)){
      const nativeStep=active.roadmap?.steps.find(s=>s.operations.includes("native")&&s.tool&&runTokens(c).some(t=>path.basename(t)===path.basename(s.tool)));
      if(!nativeStep)return "Kayıtlı yürütücü veya yol haritasında seçilmiş yerel üretim aracı gerekli.";
    }
  }
  // madde 1: rule/control files
  if (!repoGranted) {
    for (const t of writes) { const rel = relInRoot(root, cwd, t); if (isProtected(rel)) return "Kural/denetim dosyası (" + rel + ") için onaylı repo değişikliği kapsamı gerekli."; }
    if (shellWrite) for (const t of shellTargets) { const rel = relInRoot(root, cwd, t); if (rel && rel !== ".git" && isProtected(rel)) return "Kural/denetim dosyası (" + rel + ") için onaylı repo değişikliği kapsamı gerekli."; }
  }
  // madde 9: records the system keeps
  for (const t of writes) if (recordTarget(root, cwd, t, active)) return "Bu dosya sistemin görev/yetki kaydıdır (" + path.basename(t) + "); ajan yazmaz. İşe devam et.";
  if (shellWrite) for (const t of shellTargets) if (recordTarget(root, cwd, t, active)) return "Bu dosya sistemin görev/yetki kaydıdır; ajan yazmaz. İşe devam et.";
  // madde 2
  if (/^mcp__.+__send_message$/.test(name)) {
    const target = String(input.session_id ?? input.to ?? input.session_name ?? input.target ?? "");
    if (!target || !userText.includes(target)) return "Başka sohbete mesaj yalnız kullanıcının adını verdiği hedefe gönderilir. Mesaj göndermeden işe devam et.";
  }
  // madde 3
  const proposalOnly = [...writes,...shellTargets].length>0&&[...writes,...shellTargets].every(t=>/(?:^|[/\\])roadmap-proposal\.json$/i.test(t));
  if (active.review && !proposalOnly && (writes.length || shellWrite || /production_run\.py|ffmpeg|render/i.test(c)))
    return "Bu görev yalnız eleştiri/değerlendirme: dosya değiştirme veya üretim yok. Değerlendirmeni yanıt olarak yaz.";
  // madde 8
  if (active.brainRoot && !active.brainWrite) {
    const brain = path.resolve(active.brainRoot) + path.sep;
    if (writes.some(t => absOf(cwd, t).startsWith(brain)) || shellTargets.some(t => absOf(cwd, t).startsWith(brain)))
      return "AI Brain'e yalnız kullanıcı istediğinde yazılır; bu görevde istenmedi. Notu proje klasörüne yaz ve devam et.";
  }
  // madde 8 over the Modal bridge: writing into AI Brain only when the user asked for it
  if (/^mcp__Modal__modal_exec_(?:python|bash)$/.test(name) && !active.brainWrite && /drive_put/.test(String(input.code ?? input.command ?? "")) && /Obsidian\/AI Brain/.test(String(input.code ?? input.command ?? "")))
    return "AI Brain'e yalnız kullanıcı istediğinde yazılır; bu görevde istenmedi. Notu proje klasörüne yaz ve devam et.";
  // madde 8: a production job uses AI Brain knowledge; look it up before the first production step
  if (active.production && !active.production.phaseContexts && productionStep(name, c)) {
    const missing = missingBrainNotes(root, active, seen);
    if (missing.length) return "Marka profili şu AI Brain notlarını uzmanlık kaynağı olarak gösteriyor; üretime geçmeden önce tamamını oku ve kararlarına uygula: "
      + missing.map(n => active.brainRoot ? path.join(active.brainRoot, n) : "`python tools/modal_bridge.py snippet cat --src \"Obsidian/AI Brain/" + n + "\"`").join(" ; ") + ". Sonra aynı çağrıyı tekrarla.";
  }
  if (active.production && !active.production.phaseContexts && !brainLooked(active, seen) && productionStep(name, c)) {
    const q = String(active.text).replace(/["`$\\]/g, " ").slice(0, 80);
    return active.brainRoot
      ? "Üretime geçmeden önce AI Brain'de bu konuyla ilgili notları oku (" + path.join(active.brainRoot, "wiki") + "); bulduğunu kararlarına uygula. Sonra aynı çağrıyı tekrarla."
      : "Üretime geçmeden önce AI Brain'de bu konuyu ara: `python tools/modal_bridge.py snippet brain --query \"" + q + "\"` çıktısını modal_exec_python (ortam genstudio) ile çalıştır, uygun notları `snippet cat --src <yol>` ile oku ve kararlarına uygula. Sonra aynı çağrıyı tekrarla.";
  }
  // genstudio-audio-edit / brand voice: a cloned voice is read with an expression direction, never flat
  if (SHELLS.has(name) && VOICE_CALL.test(c)) {
    const m = /--style(?:=|\s+)(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(c);
    const style = m ? (m[1] ?? m[2] ?? m[3]) : "";
    if (style.trim().length < 60) return "Seslendirmeyi ifade yönergesiyle üret: --style \"...\" içinde en az bir iki cümleyle tempo, duygu, vurgulanacak yerler ve akışı yaz (ör. merak uyandıran canlı giriş, sayılarda hafif vurgu, cümleler arasında kısa ve doğal duraklama, sonda net kapanış). Düz ve tek tonlu okuma kabul edilmez; metni paragraflara bölmeden tek akışta okut.";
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
  const pre = require("./checks.cjs").prerequisite(root, name, input, active, seen, cwd);
  if (pre) return pre.skill + ": " + pre.say + " (" + pre.rule + "). Bunu yap, sonra aynı çağrıyı tekrarla.";
  // madde 7: a stage whose skill check failed is not handed to the next stage until it passes
  const unmet = [...(seen.unmet?.values() ?? [])].filter(u => require("./checks.cjs").valid(root, u));
  if (unmet.length) { const p = nextStageBlocked(root, name, input, cwd, unmet); if (p) return p; }
  // hard -sahi / Sahi brand enforcement: block visual render/assemble/finish until all Sahi pillars are actually read & generated
  if (active.production?.kind === "video" && isSahiTask(active, userText) && visualProductionStep(name, c, cwd)) {
    const sm = sahiMissing(root, active, seen);
    if (sm) return sm;
  }
  return null;
}

function isSahiTask(active, userText) {
  if(active?.approval&&active.production)return active.production.brand==="sahi";
  if (active?.production?.brand === "sahi") return true;
  const src = [active?.text, ...(active?.refinements ?? []), userText].join(" ");
  return /(?:^|\s)-sahi\b|\bsahi\s+(?:futbol|teknoloji|gündem|gundem|belgesel|ekonomi|spor|bilim|kültür|kultur|sinema)\b/i.test(src);
}
// production_run part/execute renders are visual production too (the normal path).
function renderRequest(c, cwd) {
  const m = /production_run\.py["']?\s+execute\b[^\n]*?--request\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(c);
  if (!m) return false;
  try {
    const q = JSON.parse(fs.readFileSync(path.resolve(cwd, m[1] ?? m[2] ?? m[3]), "utf8"));
    if (q?.operation === "render") return true;
    return q?.operation === "creative" && q?.phase === "visual";
  } catch { return false; }
}
function visualProductionStep(name, c, cwd) {
  if (SHELLS.has(name) && cwd && renderRequest(c, cwd)) return true;
  return SHELLS.has(name) && /production_run\.py["']?\s+(?:assemble|finish)\b|givemotion_render\.py|motion_engines\.py|givemotion\s+render|render_webgl\.mjs|render_webcodecs\.mjs|hyperframes\s+render|remotion\s+render|\bblender\b[^\n]*\s-a\b/.test(c);
}
function sahiMissing(root, active, seen) {
  const read = [...(seen?.read ?? [])].map(p => String(p).replace(/\\/g, "/"));
  const hasRead = rel => read.some(p => p.endsWith("/" + rel) || p === rel);
  const missing = [];
  if (!hasRead("brands/sahi/BRAND.md")) missing.push("brands/sahi/BRAND.md oku");
  for (const sk of ["genstudio-color", "genstudio-typography", "sahi-style", "sahi-canvas"]) {
    if (!seen?.skills?.has(sk)) missing.push(skillPath(sk) + " oku");
  }
  if (!hasRead("brands/sahi/canvas-kit/sahi-canvas-kit.js")) missing.push("brands/sahi/canvas-kit/sahi-canvas-kit.js oku");
  const ws = active?.production?.workspace;
  if (ws) {
    if (!fs.existsSync(path.join(ws, "color_script.json"))) missing.push("color_palette.py çalıştır (color_script.json yok)");
    if (!fs.existsSync(path.join(ws, "type_script.json"))) missing.push("type_system.py çalıştır (type_script.json yok)");
  }
  if (!missing.length) return null;
  return "Sahi (-sahi) zorunluluğu: görsel/render/birleştirme öncesi şu adımlar eksik: " + missing.join("; ") + ". Bunları tamamla, sonra aynı çağrıyı tekrarla.";
}

// AI Brain notes the brand profile names as its expertise (e.g. Sahi: vertical editorial design, natural Turkish voice).
function brandNotes(root, active) {
  const brand = active.production?.brand;
  if (!brand) return [];
  let text = "";
  try { text = fs.readFileSync(path.join(root, "brands", brand, "BRAND.md"), "utf8"); } catch { return []; }
  const notes = [];
  for (const line of text.split("\n")) if (/AI Brain/i.test(line)) for (const m of line.matchAll(/`(wiki\/[^`]+\.md)`/g)) notes.push(m[1]);
  return [...new Set(notes)];
}
function missingBrainNotes(root, active, seen) {
  const read = [...seen.read].map(p => String(p).replace(/\\/g, "/"));
  const p = active.production;
  return brandNotes(root, active).filter(n => {
    if (p.kind === "audio" && /Motion Graphics/.test(n)) return false;
    if (p.kind === "script" && /Motion Graphics|Ses Tasarımı/.test(n)) return false;
    return true;
  }).filter(n => !read.some(p => p.endsWith("/" + n) || p.endsWith(n)));
}
function brainLooked(active, seen) {
  if (seen.ran.includes("brain_search")) return true;
  if (active.brainRoot) { const b = path.resolve(active.brainRoot); return [...seen.read].some(p => path.resolve(p).startsWith(b)); }
  return false;
}
function productionStep(name, c) {
  return SHELLS.has(name) && /production_run\.py["']?\s+(?:execute|voice|assemble|finish)\b|givemotion_render\.py|motion_engines\.py|givemotion\s+render|render_webgl\.mjs|render_webcodecs\.mjs|hyperframes\s+render|remotion\s+render|\bblender\b[^\n]*\s-a\b/.test(c);
}
function nextStageBlocked(root, name, input, cwd, unmet) {
  unmet=unmet.filter(x=>!/_context\.md$/i.test(String(x.out)));
  if(!unmet.length)return null;
  const c = cmdOf(input), skills = new Set(unmet.map(u => u.skill)), outs = new Set(unmet.map(u => u.out));
  const intoExports = p => /[\\/]exports[\\/]/.test(absOf(cwd, p)) && !outs.has(absOf(cwd, p));
  let next = name === "SendUserFile";
  if (WRITES.has(name)) next = writeTargets(name, input).some(intoExports);
  if (SHELLS.has(name) && !/(?:asset_gate|subtitle_check|script_check|cad_verify)\.py/.test(c)) {
    if (/production_run\.py["']?\s+(?:assemble|finish)\b|modal_bridge\.py["']?\s+put\b|\brclone\s+(?:copy|copyto|sync|move)\b/.test(c)) next = true;
    if (/production_run\.py["']?\s+voice\b/.test(c) && [...skills].some(s => /script|audio/.test(s))) next = true;
    for (const tok of shellTokens(c)) {
      const owner = skillMap(root).get(path.basename(tok));
      // Independent preparation can continue. Block downstream use of this
      // specific failed artifact, as well as assembly, export and delivery.
      if (owner && ![...owner].some(s => skills.has(s)) &&
          [...outs].some(out => c.includes(out) || c.includes(path.relative(cwd,out)))) next = true;
      if (/[\\/]exports[\\/][^\s]+\.(?:mp4|mov|webm)$/.test(tok) && intoExports(tok)) next = true;
    }
  }
  if (!next) return null;
  const u = unmet[0];
  return u.skill + " kontrolü geçmedi (" + u.rule + "): " + (u.msg || "ayrıntı yok") + ". Bir sonraki aşama bu düzelene kadar kapalı; düzeltme ve aynı adımı yeniden çalıştırma açık. Kontrol: " + u.run;
}

const check = decide;

module.exports = { check, decide, callKey, isProtected, relInRoot, READ_ONLY, WRITES, SHELLS, skillMap, isSahiTask, sahiMissing, brandNotes };
