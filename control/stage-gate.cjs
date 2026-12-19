"use strict";
// Stage-entry gate for GenStudio video projects.
// Pure decision module: it never asks the user. A violation is returned as a
// plain "deny" text so the agent prepares the missing record and continues the
// same task. It runs BEFORE money/time is spent (paid API call, render,
// delivery), not after.
//
// Rules covered mechanically:
//   3 scope        -> plan.json: scope + go_basis
//   4 method       -> plan.json: tools[] with part/tool/why/alternatives
//   5 cost/limit   -> plan.json: paid_calls[] declared + max_calls enforced by ledger
//   6 research     -> claims.json: every claim has >=2 independent source hosts
//   script         -> voice (TTS) call needs critic/script_pass.json for the current radio_cut_text
//   7 honesty      -> delivery_report.json: unverified[] must exist
//   delivery       -> production gate pass bound to the video's sha256
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const nativeEvidence=require("./native-evidence.cjs");

const SHELLS = ["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"];
const PAID = [
  [/generativelanguage\.googleapis\.com\/[^\s"']*interactions/i, "gemini-interactions"],
  [/api\.elevenlabs\.io/i, "elevenlabs"],
  [/api\.openai\.com/i, "openai"],
  [/api\.replicate\.com/i, "replicate"],
  [/(?:^|[^a-z])fal\.run/i, "fal"],
  // SDK use is a paid call even without a URL in the text (a Gemini TTS call slipped through this way).
  // Scripts that call require_no_extra_cost / cost_guard are skipped by paidProvider below.
  [/(?:from\s+google\s+import\s+genai|google\.genai|google\.generativeai|genai\.Client)/i, "gemini-api"],
  [/(?:import\s+openai|from\s+openai\s+import|OpenAI\s*\()/, "openai"],
  [/(?:import\s+elevenlabs|from\s+elevenlabs\s+import)/i, "elevenlabs"],
  [/(?:import\s+replicate|replicate\.run\s*\()/i, "replicate"],
  [/(?:import\s+anthropic|from\s+anthropic\s+import)/, "anthropic"],
  // Modal cloud jobs: in a project the plan.json paid_calls budget applies; the central ledger
  // (tools/modal_job.py: user-attested evidence, monthly cap, per-job cap) always applies too.
  [/modal_job\.py["']?\s+submit\b/i, "modal"],
];
const RENDER = /(render_scene|render_webgl|render_webcodecs|hyperframes\s+render|remotion\s+render|manim\s)/i;
const FFMPEG_EXPORT = /ffmpeg[^\n]*[\\/]exports[\\/][^\s"']+\.(?:mp4|mov|mkv|webm)/i;
const VIDEO_EXT = /\.(?:mp4|mov|mkv|webm)$/i;
// Windows drive paths (C:\..., /c/... in Git Bash) AND plain POSIX paths (Linux, macOS, cloud
// sessions: /tmp/x/Projects/demo, ~/Drive/GenStudio/Projects/demo).
const PROJECT_RE = /((?:(?:[A-Za-z]:|\/[a-z])[\\/]|\/)(?:[^\\/\n]+[\\/])*?(?:GenStudio )?Projects[\\/][^\\/\s"'`;|&]+)/;

// Git-Bash style /c/Users/... means C:/Users/... only on Windows; on POSIX a one-letter first
// directory is just a directory.
function toFsPath(p) {
  if (process.platform !== "win32") return p;
  const m = /^\/([a-z])[\\/]/i.exec(p);
  return m ? m[1].toUpperCase() + ":/" + p.slice(3) : p;
}
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return null; }
}
function sha256(file) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(file));
  return h.digest("hex");
}
function projectOf(...texts) {
  // A POSIX match can start at any slash of a command line, so try every start and prefer a
  // project folder that exists; otherwise keep the first candidate (previous behaviour).
  let first = null;
  for (const t of texts) {
    if (typeof t !== "string") continue;
    const re = new RegExp(PROJECT_RE.source, "g");
    let m;
    while ((m = re.exec(t))) {
      const p = path.resolve(toFsPath(m[1]));
      if (first === null) first = p;
      try { if (fs.statSync(p).isDirectory()) return p; } catch {}
      re.lastIndex = m.index + 1;
    }
  }
  return first;
}
function scriptPaths(command, cwd, root) {
  const out = [];
  const re = /(?:python3?|py|node)(?:\.exe)?\s+(?:-[A-Za-z-]+\s+)*"?([^\s"|;&]+\.(?:py|mjs|cjs|js))/gi;
  let m;
  while ((m = re.exec(command))) {
    for (const base of [cwd, root, ""]) {
      if (base === undefined || base === null) continue;
      const p = path.resolve(toFsPath(base || "."), toFsPath(m[1]));
      if (fs.existsSync(p)) { out.push(p); break; }
    }
  }
  return out;
}
function paidProvider(command, cwd, root, {trustGuard=true}={}) {
  for (const [re, name] of PAID) if (re.test(command)) return name;
  for (const p of scriptPaths(command, cwd, root)) {
    let src = "";
    try { if (fs.statSync(p).size < 400000) src = fs.readFileSync(p, "utf8"); } catch { continue; }
    if (trustGuard && /require_no_extra_cost|cost_guard/.test(src)) continue; // legacy diagnostic path only
    for (const [re, name] of PAID) if (re.test(src)) return name;
  }
  return null;
}

function planProblems(root, learningOptions={}) {
  const job=readJson(path.join(root,"job.json"));
  if(job?.workflow===2)return typeof job.brief==="string"&&job.brief.trim()&&job.id&&job.workspace===root?[]:["Sistem görev kaydı geçersiz"];
  const plan = readJson(path.join(root, "plan.json"));
  if (!plan) return ["plan.json yok"];
  const p = [];
  if (typeof plan.scope !== "string" || plan.scope.trim().length < 20) p.push("scope (kullanıcının istediği işin tek cümlelik kapsamı)");
  if (typeof plan.go_basis !== "string" || !plan.go_basis.trim()) p.push("go_basis (görevi yetkilendiren kullanıcı isteği/-go)");
  const tools = Array.isArray(plan.tools) ? plan.tools : [];
  if (!tools.length) p.push("tools[] (iş parçası başına seçilen repo aracı/skill)");
  tools.forEach((t, i) => {
    if (!t || !t.part || !t.tool || typeof t.why !== "string" || t.why.trim().length < 10 ||
        !Array.isArray(t.alternatives_considered) || !t.alternatives_considered.length)
      p.push(`tools[${i}] (part, tool, why>=10 karakter, alternatives_considered>=1)`);
  });
  const learning=require("../tools/learning.cjs").planProblems(plan,undefined,{project:root,...learningOptions});
  return [...(p.length ? ["plan.json eksik: " + p.join("; ")] : []),...learning];
}
function claimsProblems(root, plan, ledger) {
  if (!plan || plan.needs_claims !== true) return [];
  const claims = readJson(path.join(root, "claims.json"));
  if (!Array.isArray(claims) || !claims.length) return ["claims.json yok/boş (plan.needs_claims=true)"];
  const bad = [];
  claims.forEach((c, i) => {
    if (c && c.status === "excluded") return;
    const seen=ledger?.scopeSource==="user"?new Set(ledger.sourceUrls??[]):Array.isArray(ledger?.sourceUrls)&&ledger.sourceUrls.length?new Set(ledger.sourceUrls):null;
    const audit=require("./audit.cjs");
    const sources=(Array.isArray(c?.sources)?c.sources:[]).filter(s=>{
      if(!s||typeof s.url!=="string"||seen&&!seen.has(audit.urlList(s.url)[0]))return false;
      if(ledger?.sourceScopeVersion!==1)return true; // historical diagnostic API
      const quote=audit.normalizeQuote(s.quote);
      return quote.length>=12&&typeof ledger.readSources?.[s.url]==="string"&&ledger.readSources[s.url].includes(quote);
    });
    const hosts = new Set(sources.map(s => { try { return new URL(s.url).hostname.replace(/^www\./, ""); } catch { return null; } }).filter(Boolean));
    if (!c?.text || hosts.size < 2) bad.push(`claims[${i}]`);
  });
  return bad.length ? ["claims.json: iki bağımsız okunmuş kaynak ve her biri için gerçek içerikte bulunan quote gerekli (arama bağlantısı tek başına yeterli değil): " + bad.join(", ")] : [];
}
function ledgerCount(root, provider) {
  try {
    return fs.readFileSync(path.join(root, "cost_ledger.jsonl"), "utf8").split("\n")
      .filter(Boolean).map(l => JSON.parse(l)).filter(r => r.provider === provider).length;
  } catch(e) { if(e.code==="ENOENT")return 0; throw e; }
}
function paidProblems(root, plan, provider) {
  const calls = Array.isArray(plan?.paid_calls) ? plan.paid_calls : [];
  const entry = calls.find(c => c && c.provider === provider);
  if (!entry || !entry.operation || !entry.basis || !entry.estimated_cost || !Number.isInteger(entry.max_calls) || entry.max_calls < 1)
    return [`plan.json paid_calls[] içinde '${provider}' için {provider, operation, basis, estimated_cost, max_calls} yok (kural 5: maliyet doğrulanmadan ücretli çağrı yok)`];
  const used = ledgerCount(root, provider);
  if (used >= entry.max_calls) return [`'${provider}' için bildirilen max_calls=${entry.max_calls} doldu (${used}); mevcut görev bütçesi doldu; ek harcama yapma`];
  return [];
}
// Seslendirme metni genstudio-script kontrolünden geçmeden ses üretilmez.
const VOICE_PROVIDERS = new Set(["gemini-interactions", "elevenlabs"]);
function scriptProblems(root) {
  const story = readJson(path.join(root, "01_story_radio.json"));
  const text = typeof story?.radio_cut_text === "string" ? story.radio_cut_text : "";
  if (!text.trim()) return ["01_story_radio.json içinde radio_cut_text yok (seslendirilecek metin önce genstudio-script skill'iyle yazılır)"];
  const pass = readJson(path.join(root, "critic", "script_pass.json"));
  if (!pass || pass.passed !== true) return [`critic/script_pass.json yok/geçmedi (python tools/script_check.py "${root}" --final)`];
  const norm = text.replace(/\r\n?/g, "\n").trim();
  const sha = crypto.createHash("sha256").update(norm, "utf8").digest("hex");
  if (pass.text_sha256 !== sha) return ["script_pass.json bu radio_cut_text metnine ait değil (metin değişti; kontrolü yeniden çalıştır)"];
  return [];
}
function renderProblems(root) {
  const p = [];
  const master = path.join(root, "audio", "master_48k.wav");
  if (fs.existsSync(master)) {
    const rep = readJson(path.join(root, "audio", "voice_report.json"));
    if (!rep || rep.noise_gate_passed !== true) p.push("audio/voice_report.json noise_gate_passed:true değil");
  }
  return p;
}
function deliveryProblems(file) {
  const m = PROJECT_RE.exec(file.replace(/\\/g, "/").replace(/^([A-Za-z]):/, "$1:"));
  const root = projectOf(file);
  if (!root || !fs.existsSync(file)) return [];
  const p = [];
  const pass = readJson(path.join(root, "critic", "production_gate_pass.json"));
  if (!pass || pass.passed !== true) p.push("critic/production_gate_pass.json yok/geçmedi (production_gate.py çalıştır)");
  else if (pass.video_sha256 !== sha256(file)) p.push("production_gate_pass.json bu video sürümüne ait değil (video değişti; kapıyı yeniden çalıştır)");
  const rep = readJson(path.join(root, "delivery_report.json"));
  if (!rep || !Array.isArray(rep.unverified)) p.push("delivery_report.json içinde unverified[] yok (kural 7: doğrulanamayanlar yazılmalı, boşsa [])");
  if(readJson(path.join(root,"job.json"))?.workflow!==2)p.push(...require("../tools/learning.cjs").planProblems(readJson(path.join(root,"plan.json")),undefined,{project:root,requireLoad:true}));
  return p.map(x => x + (m ? "" : ""));
}

function fmt(stage, root, problems) {
  return `GenStudio aşama kapısı (${stage}): ${problems.join(" | ")}. Onay sorma; eksik kaydı `
    + `${root} içinde hazırla ve aynı çağrıyı tekrarla. Gerçek, kaynaklı bilgi yaz; uydurma kayıt kapıyı geçmez.`;
}

// Returns null (allow) or a deny reason string.
function check({ name, input = {}, cwd, ledger, active }) {
  try {
    if (name === "SendUserFile") {
      for (const f of Array.isArray(input.files) ? input.files : []) {
        if (typeof f !== "string" || !VIDEO_EXT.test(f)) continue;
        const abs = path.resolve(toFsPath(cwd || "."), toFsPath(f));
        const p = [...nativeEvidence.auditFile(abs),...deliveryProblems(abs)];
        if (p.length) return fmt("teslim", projectOf(abs) || abs, p);
      }
      return null;
    }
    // Rule 3/4/6: writing the story/script needs the scope, method and sourced claims first.
    if (["Write", "Edit", "MultiEdit", "write_file", "edit_file", "write_to_file", "replace_file_content"].includes(name)) {
      const target = input.file_path ?? input.path ?? input.Path ?? "";
      const base = path.basename(String(target));
      const proj = typeof target === "string" ? (nativeEvidence.projectRoot(path.resolve(cwd||".",toFsPath(target)))||projectOf(target)) : null;
      if (proj && /^(?:01_story|.*(?:script|senaryo|narration|voiceover)).*\.(?:json|md|txt)$/i.test(base) && !/^(?:plan|claims)\.json$/i.test(base)) {
        const plan = readJson(path.join(proj, "plan.json"));
        const p = [...planProblems(proj,{stages:["research","writing"],requireLoad:true}), ...claimsProblems(proj, plan, ledger)];
        if (p.length) return fmt("metin/senaryo", proj, p);
      }
      return null;
    }
    // Rule 5: sub-agent count is declared up front and enforced.
    if (name === "Agent" || name === "Task") {
      const proj = projectOf(String(input.prompt ?? ""), cwd);
      if (!proj || !fs.existsSync(proj)) return null;
      if(readJson(path.join(proj,"job.json"))?.workflow===2)return null;
      const plan = readJson(path.join(proj, "plan.json"));
      if (!plan) return fmt("alt ajan", proj, ["plan.json yok"]);
      if (!(plan.max_subagents >= 0)) return fmt("alt ajan", proj, ["plan.json içinde max_subagents (sayı) yok"]);
      if (ledgerCount(proj, "subagent") >= plan.max_subagents) return fmt("alt ajan", proj, [`max_subagents=${plan.max_subagents} doldu; gerekçeyle plan.json'da artır`]);
      fs.appendFileSync(path.join(proj, "cost_ledger.jsonl"), JSON.stringify({ ts: new Date().toISOString(), provider: "subagent" }) + "\n");
      return null;
    }
    if (!SHELLS.includes(name)) return null;
    const command = input.command ?? input.CommandLine ?? "";
    if (typeof command !== "string" || !command) return null;
    const renderCall=nativeEvidence.renderAttempt({tool_name:name,tool_input:input,cwd});
    const output=renderCall?nativeEvidence.videoPaths(command,cwd).at(-1):null;
    const root = (output&&nativeEvidence.projectRoot(output))||(cwd&&nativeEvidence.projectRoot(cwd))||projectOf(command,cwd);
    if (!root || !fs.existsSync(root)) {
      // Rule 5 in every task, not only video projects: a paid call needs a project plan.json budget.
      // The gate's own test files mention paid URLs as fixtures; they are not calls.
      const isControl = p => /[\\/]control[\\/][^\\/]+\.cjs$/i.test(p);
      let paidAny = null;
      for (const [re, name] of PAID) if (name !== "modal" && re.test(command)) { paidAny = name; break; }
      if (!paidAny) for (const p of scriptPaths(command, cwd, cwd)) {
        if (isControl(p)) continue;
        let src = "";
        try { if (fs.statSync(p).size < 400000) src = fs.readFileSync(p, "utf8"); } catch { continue; }
        if (/require_no_extra_cost|cost_guard/.test(src)) continue;
        for (const [re, name] of PAID) if (name !== "modal" && re.test(src)) { paidAny = name; break; }
        if (paidAny) break;
      }
      return paidAny ? "GenStudio kapı (kural 5): ücretli çağrı (" + paidAny + ") yalnız bir proje klasöründe, plan.json paid_calls bütçesiyle yapılır. Proje klasöründe plan.json'a maliyeti yaz, sonra çağır." : null;
    }
    // In the conversational route the actual native web/connector result
    // ledger is still the source authority. The common writer no longer
    // relies on agent-authored reviewer PASS files.
    if(active?.production?.native_host&&active.production.news&&path.resolve(root)===path.resolve(active.production.workspace)&&scriptPaths(command,cwd,root).some(p=>path.resolve(p)===path.resolve(__dirname,"../tools/production_run.py"))){
      const operation=/production_run\.py["']?\s+(part|execute|voice|finish)\b/.exec(command)?.[1];
      let needs=operation==="voice"||operation==="finish";
      if(operation==="part"||operation==="execute"){
        const request=/--request\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/.exec(command);
        if(request){
          const rel=request[1]??request[2]??request[3];const file=path.resolve(root,rel);
          if(file.startsWith(path.resolve(root)+path.sep)){
            const q=readJson(file);
            if(q?.operation==="creative"&&!q.context_only&&q.phase==="script")needs=true;
            if(q?.operation==="creative"&&operation==="execute")needs=true;
            if(["voice","finish"].includes(q?.operation))needs=true;
          }
        }
      }
      if(needs){const problems=claimsProblems(root,{needs_claims:true},ledger);if(problems.length)return fmt("kaynak",root,problems);}
    }
    const paid = paidProvider(command, cwd, root);
    const render = (RENDER.test(command) && !/\bstills\b/.test(command)) || FFMPEG_EXPORT.test(command)||renderCall;
    if (!paid && !render) return null;
    const plan = readJson(path.join(root, "plan.json"));
    // Only classify clearly identified paid operations. The existing cost
    // guard is unchanged; unrelated later stages never gate an earlier call.
    const paidOperation=String(plan?.paid_calls?.find(c=>c?.provider===paid)?.operation??"");
    const paidStages=paid==="elevenlabs"||/\b(?:tts|voice|speech|seslendirme)\b/i.test(paidOperation)?["research","writing","voice"]:/\b(?:image|görsel|illustration)\b/i.test(paidOperation)?["visual-research","design"]:[];
    const learningOptions=render?{stages:require("../tools/learning.cjs").STAGES.filter(s=>s!=="quality"),requireLoad:true}:{stages:paidStages,requireLoad:paidStages.length>0};
    const problems = [...planProblems(root,learningOptions), ...claimsProblems(root, plan, ledger)];
    if (paid) {
      const managedModal=paid==="modal"&&active?.production?.workspace&&path.resolve(active.production.workspace)===path.resolve(root)&&scriptPaths(command,cwd,root).some(p=>path.resolve(p)===path.resolve(__dirname,"../tools/modal_job.py"));
      if(!managedModal)problems.push(...paidProblems(root, plan, paid));
      // A model-written budget never establishes permission to spend.
      // The Modal controller independently enforces the central credit/caps.
      if(active&&paid!=="modal"&&!require("./paid-intent.cjs").permitsPaid(active,paid)){
        const evidence=readJson(process.env.GENSTUDIO_COST_EVIDENCE_FILE||path.join(require("node:os").homedir(),".genstudio","verified-costs.json"));
        const provider=require("./paid-intent.cjs").canonicalProvider(paid);
        const operation=plan?.paid_calls?.find(c=>c?.provider===paid)?.operation;
        if(!require("./costs.cjs").verifiedCost(evidence?.records,provider,operation))problems.push("Bu ücretli sağlayıcı mevcut kullanıcı görevi için yetkilendirilmemiş: "+paid);
      }
    }
    if (paid && VOICE_PROVIDERS.has(paid)) problems.push(...scriptProblems(root));
    if (render) problems.push(...renderProblems(root));
    if (problems.length) return fmt(paid ? "ücretli çağrı" : "üretim", root, problems);
    if (paid) {
      fs.appendFileSync(path.join(root, "cost_ledger.jsonl"), JSON.stringify({ ts: new Date().toISOString(), provider: paid }) + "\n");
    }
    return null;
  } catch(e) {
    return "GenStudio aşama denetimi çalışmadı; çağrı yürütülmedi. Onay isteme; denetim hatasını bildir: "+String(e.message).slice(0,250);
  }
}

module.exports = { check, projectOf, paidProvider, planProblems, claimsProblems, scriptProblems };
