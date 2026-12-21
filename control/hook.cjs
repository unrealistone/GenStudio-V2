"use strict";
// GenStudio hook: one entry for Claude Code, Codex, Kimi and Antigravity.
//   UserPromptSubmit -> dynamic form, approval, then specialist pre-production
//   PreToolUse       -> scope protection, roadmap lock, existing skill gates
//   PostToolUse(Failure) -> automatic lessons (control/lessons.cjs)
//   Stop             -> closes the turn without publishing repository changes
// The hook never asks the user and never makes the agent redo finished work.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const task = require("./task.cjs");
const guard = require("./guard.cjs");
const lessons = require("./lessons.cjs");
const forms = require("./project-form.cjs");
const roadmap = require("./roadmap.cjs");
const consent = require("./approval.cjs");
const team = require("./team.cjs");
const recovery = require("./recovery.cjs");
const nativeForm = require("./native-form.cjs");
const widgetForm = require("./widget-form.cjs");

const root = path.resolve(__dirname, "..");
const platform = process.argv[2];
let raw = {};

let written = false;
function out(obj) { written = true; process.stdout.write(JSON.stringify(obj ?? {}) + "\n"); }
function context(type, text) {
  if (!text) return out({});
  if (platform === "antigravity") return out({ injectSteps: [{ systemMessage: { systemMessage: text } }] });
  return out({ hookSpecificOutput: { hookEventName: type, additionalContext: text } });
}
function deny(reason) {
  const msg = "GenStudio: " + reason;
  written = true;
  if (platform === "antigravity") return out({ decision: "deny", reason: msg });
  process.stderr.write(msg);
  process.exitCode = 2;
}
function allow() { return platform === "antigravity" ? out({ decision: "allow" }) : out({}); }
function formDisplay(state,file){
  const signature=task.hash(JSON.stringify(state.form));
  const transport=platform==="claude"?"widget":"native";
  if(state.formDisplay?.signature!==signature||state.formDisplay?.transport!==transport){
    state.formDisplay={signature,formId:state.form.id,transport,status:"pending",nudged:false};
    if(transport==="widget")state.formDisplay.widgetRevision=signature;
    state.formInteraction=transport==="native"?nativeForm.start(state.form):null;
    state.formCall=null;
  }
  if(transport==="native")state.formInteraction=nativeForm.current(state.form,state.formInteraction);
  if(state.formDisplay.status===undefined)state.formDisplay.status="pending";
  task.save(file,state);
  return forms.prompt(state.form,platform,state.formInteraction);
}
function beginApproved(state,file,event){
  task.save(file,state);
  const job=prepareJob(state.active),brainRoot=resolveBrain();
  const brief=require("./brief.cjs").build({root,active:job.active,jobPrompt:job.jobPrompt,brainRoot,repo:state.repo})+
    roadmap.prompt(state.active.approval,job.active.production?.workspace||job.active.workspace);
  state.active={...job.active,brainRoot,brief};
  state.formInteraction=null;state.formCall=null;
  task.save(file,state);
  return event==="PostToolUse"?formPostContext(state,file,brief):context(event,brief);
}
function nativeFormResult(state,file,e){
  if(!state.form||state.active&&!state.active.closed)return false;
  const platformTool=nativeForm.HOSTS[platform]?.tool;
  if(e.tool!==platformTool&&!(platform==="codex"&&e.tool==="message_user.request_user_input"))return false;
  const page=nativeForm.makePage(platform,state.form,state.formInteraction);
  if(!page)return false;
  const ticket=state.formCall;
  const callId=raw.tool_use_id??raw.toolCall?.id??raw.call_id??raw.tool_call_id;
  // The pre-call must have been observed and bound to this exact form page.
  const {answers:_hostAnswers,...postInput}=e.input??{};
  if(!ticket||ticket.page!==page.id||ticket.callId!==callId||!nativeForm.matches(platform,page,postInput)){
    state.formCall=null;state.formDisplay={...state.formDisplay,status:"unavailable"};task.save(file,state);
    return formPostContext(state,file,"GenStudio: bu seçim oturumla eşleştirilemedi. Üretim açılmadı. Kullanıcıya arayüz kısıtını açıkla; seçimleri tahmin etme.");
  }
  state.formCall=null;
  const answers=nativeForm.decode(platform,page,e.response);
  if(!answers){state.formDisplay={...state.formDisplay,status:"unavailable"};task.save(file,state);return formPostContext(state,file,"GenStudio: gerçek kullanıcı seçimi dönmedi. Form onaylanmadı. Bu arayüzde seçim alınamadığını açıkla; kendi kendine yeniden deneme veya düz metni interaktif form diye gösterme.");}
  state.formDisplay={...state.formDisplay,status:"observed",nudged:false};
  const r=nativeForm.apply(state.form,state.formInteraction,page,answers,(f,v,final)=>final?forms.submission(f,v):forms.validateSelection(f,v));
  state.formInteraction=r.ui;
  if(r.cancelled){state.form=null;state.formDisplay=null;state.formInteraction=null;task.save(file,state);return formPostContext(state,file,"GenStudio: kullanıcı projeyi iptal etti. Üretim yapma.");}
  if(r.approved){
    const result=task.onPrompt(state,r.approved,text=>require("./production-task.cjs").describe(text));
    if(result.started)return beginApproved(result.state,file,"PostToolUse");
    task.save(file,state);return formPostContext(state,file,"GenStudio: seçim onaylanamadı. "+(result.error??"Form kapsamı geçersiz."));
  }
  // The next screen must itself be observed; the prior interaction is not proof.
  state.formDisplay={...state.formDisplay,status:"pending",nudged:false};
  task.save(file,state);
  return formPostContext(state,file,(r.error?"GenStudio: "+r.error+"\n":"")+forms.prompt(state.form,platform,state.formInteraction));
}
function draftWrite(e,draft){
  if(!draft||!guard.WRITES.has(e.tool))return false;
  const input=e.input??{};
  let targets=[];
  if(e.tool==="apply_patch"){
    const patch=String(input.patch??input.input??input.content??"");
    if(/^\*\*\* (?:Move to|Delete File):/m.test(patch))return false;
    targets=[...patch.matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gm)].map(m=>m[1].trim());
  }else targets=[input.file_path,input.path,input.Path,input.TargetFile,input.AbsolutePath].filter(Boolean);
  return targets.length>0&&targets.every(target=>path.resolve(e.cwd||root,target)===draft.path)&&new Set(targets.map(target=>path.resolve(e.cwd||root,target))).size===1;
}
function formPostContext(state,file,message){
  if(platform==="antigravity"){
    task.save(file,{...state,pendingCheck:message});
    return out({});
  }
  return context("PostToolUse",message);
}

// The app may put its own context blocks (e.g. the worktree note on a new session's first
// message) before what the user typed. Those blocks are dropped; the rest is the user's turn.
const userPrompt = prompt => typeof prompt === "string"
  ? prompt.replace(/^(?:\s*<system-reminder>[\s\S]*?<\/system-reminder>)+\s*/i, "").replace(/^\s*<pasted_content\b[^>]*>\s*(\{\s*"projectForm"[\s\S]*\})\s*<\/pasted_content\b[^>]*>\s*$/, "$1")
  : prompt;

// Host notices that arrive as UserPromptSubmit are not user turns.
function hostNotice(r) {
  if (platform !== "claude" || typeof r.prompt !== "string") return false;
  if (typeof r.source === "string" && !["user", "sdk"].includes(r.source.toLowerCase())) return true;
  const own = userPrompt(r.prompt);
  if (!own.trim()) return true;
  if (r.isMeta === true || r.is_meta === true) return true;
  return /^<(?:task-notification|agent-message|cross-session-message|system-reminder|system-note|relay|wake)(?=[\s>])[^>]*>/i.test(own.trimStart())
    || /^Another Claude session sent a message:/i.test(own.trimStart());
}

function normalize(r) {
  if (platform === "antigravity") {
    const tc = r.toolCall && typeof r.toolCall === "object" ? r.toolCall : {};
    const n = r.hookEventName;
    const base = { session: r.conversationId, cwd: r.cwd };
    if (n === "PreInvocation") return { ...base, type: (r.invocationNum ?? 0) === 0 ? "UserPromptSubmit" : "Invocation", prompt: r.lastUserInput };
    if (n === "PreToolUse") return { ...base, type: "PreToolUse", tool: tc.name, input: tc.args ?? {} };
    if (n === "PostToolUse") return { ...base, type: r.error ? "PostToolUseFailure" : "PostToolUse", tool: tc.name, input: tc.args ?? {}, response: r.result, error: r.error };
    return { ...base, type: n };
  }
  return {
    session: r.session_id, type: r.hook_event_name, prompt: r.prompt, promptId: r.prompt_id, source: r.source,
    tool: r.tool_name, input: r.tool_input ?? {}, cwd: r.cwd, response: r.tool_response ?? r.tool_output, error: r.error,
  };
}

function resolveBrain() {
  for (const python of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
    const r = spawnSync(python, [path.join(root, "tools", "brain_path.py")], { cwd: root, encoding: "utf8", timeout: 3000, windowsHide: true });
    if (r.error?.code === "ENOENT") continue;
    const p = String(r.stdout ?? "").trim();
    if (r.status === 0 && path.isAbsolute(p) && fs.existsSync(path.join(p, "wiki", "Dizin.md"))) return p;
    break;
  }
  return null;
}

// Video/audio/script jobs get their workspace and job.json from the existing executor (production_run.py prepare).
function prepareJob(active) {
  if (!active.production) {
    const kind=active.approval?.kind;
    if(!kind||kind==="maintenance")return {active,jobPrompt:"Çalışma alanı: "+root};
    const parent=process.env.GENSTUDIO_JOB_HOME?path.join(process.env.GENSTUDIO_JOB_HOME,"Projects"):kind==="review"?path.join(root,".genstudio","review-plans"):path.join(root,"projects");
    const workspace=path.join(parent,new Date().toISOString().slice(0,10)+"_"+kind+"_"+active.id.slice(0,12));
    fs.mkdirSync(workspace,{recursive:true});
    return {active:{...active,workspace},jobPrompt:"Çalışma alanı: "+workspace};
  }
  let production = require("./production-task.cjs");
  let shim = { request: { text: active.text }, turnMode: "work", production: active.production };
  try { shim = production.prepare(shim, root, os.homedir()); } catch {}
  let jobPrompt = "";
  try { jobPrompt = production.prompt(shim); } catch {}
  return { active: { ...active, production: shim.production }, jobPrompt };
}

// Antigravity subagents run as new conversations: the parent's task is handed over by the exact prompt it sent.
const grantFile = prompt => path.join(task.dir(), "child-" + task.hash(String(prompt ?? "").trim()) + ".json");
function handOver(input, active) {
  const prompts = [input.Prompt, ...(Array.isArray(input.Subagents) ? input.Subagents.map(s => s?.Prompt) : [])].filter(p => typeof p === "string" && p.trim());
  fs.mkdirSync(task.dir(), { recursive: true, mode: 0o700 });
  for (const p of prompts) fs.writeFileSync(grantFile(p), JSON.stringify({ active: { ...active, delegated: true }, expires: Date.now() + 3600000 }), { mode: 0o600 });
}
function claimHandOver(prompt) {
  const f = grantFile(prompt);
  try {
    const g = JSON.parse(fs.readFileSync(f, "utf8"));
    fs.rmSync(f, { force: true });
    return g.expires > Date.now() ? g.active : null;
  } catch { return null; }
}

// What the hook saw: skills actually read, pages actually fetched, calls that failed or succeeded.
function observe(file, id, e) {
  const rec = (t, v) => task.record(file, { task: id, t, v });
  const key = guard.callKey(e.tool, e.input);
  const read = [];
  if (e.type === "PostToolUseFailure") { rec("fail", key); return { read }; }
  rec("ok", key);
  const input = e.input ?? {}, cmd = String(input.command ?? input.CommandLine ?? "");
  if (guard.SHELLS.has(e.tool) && cmd && !/^\s*(?:echo|cat|head|tail|grep|rg|printf)\b/.test(cmd) && !/\s--help\b/.test(cmd))
    rec("ran", cmd.slice(0, 500));
  if (/^mcp__Modal__modal_exec_(?:python|bash)$/.test(e.tool)) {
    const code = String(input.code ?? input.command ?? "");
    if (/brain_search/.test(code)) rec("ran", "brain_search");
    // Notes read through the bridge (drive_cat) count as read.
    if (/drive_cat/.test(code)) for (const m of code.matchAll(/["']((?:Obsidian\/AI Brain|GenStudio)\/[^"']+\.(?:md|txt|json))["']/g)) rec("read", m[1]);
  }
  // Only a whole read counts as read (a few first lines is not reading the file).
  const partial = (Number(input.limit) > 0 && Number(input.limit) < 1500) || Number(input.offset) > 1 || (Number(input.EndLine) > 0 && Number(input.EndLine) < 1500);
  if ((guard.READ_ONLY.has(e.tool) || e.tool === "Skill") && !partial) for (const p of [input.file_path, input.path, input.Path, input.AbsolutePath]) if (typeof p === "string") rec("read", p);
  if (guard.SHELLS.has(e.tool) && /^\s*(?:cat|type|Get-Content)\s/.test(cmd) && !/\|\s*(?:head|tail|sed|grep)/.test(cmd))
    for (const m of cmd.matchAll(/"([^"]+)"|'([^']+)'|(\S+)/g)) { const t = m[1] ?? m[2] ?? m[3]; if (/\.(?:md|txt|json)$/i.test(t)) rec("read", t); }
  const skillOf = p => /(?:^|[\\/])skills[\\/]([A-Za-z0-9_.-]+)[\\/]SKILL\.md$/.exec(String(p ?? ""))?.[1];
  for (const p of [input.file_path, input.path, input.Path, input.AbsolutePath]) { const s = skillOf(p); if (s && !partial && guard.READ_ONLY.has(e.tool)) read.push(s); }
  if (e.tool === "Skill" && typeof input.skill === "string") read.push(input.skill.split(":").pop());
  if (guard.SHELLS.has(e.tool) && /^\s*(?:cat|type|Get-Content)\s/.test(cmd) && !/[|;&]|-(?:Head|Tail|TotalCount)\b/i.test(cmd))
    for (const m of cmd.matchAll(/(?:^|[\s"'])([^\s"']*skills[\\/][A-Za-z0-9_.-]+[\\/]SKILL\.md)/g)) { const s = skillOf(m[1]); if (s) read.push(s); }
  for (const s of read) rec("skill", s);
  const urls = new Set();
  if (/fetch|browser|navigate|read_page|get_page_text|read_url|web_fetch|FetchURL/i.test(e.tool) || e.tool === "WebFetch")
    for (const v of [input.url, input.Url, input.URL, e.response?.url, e.response?.final_url]) if (typeof v === "string" && /^https?:\/\//i.test(v)) urls.add(v);
  if (guard.SHELLS.has(e.tool) && /\b(?:curl|wget|Invoke-WebRequest|iwr)\b/.test(cmd))
    for (const m of cmd.matchAll(/https?:\/\/[^\s"'<>]+/g)) urls.add(m[0]);
  for (const u of urls) rec("url", u);
  return { read };
}

// Self-check at the moment of work: when a skill is read (before applying it) and right after one of
// its tools runs or its output is written, the skill's own "Uygulama kontrolü" list is put in front of
// the agent with the part's best ready-made candidates. Once per skill/tool per task, kept short.
function skillChecklist(name) {
  for (const base of [".agents/skills", ".claude/skills"]) {
    try {
      const text = fs.readFileSync(path.join(root, base, name, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
      const m = /## Uygulama kontrolü\n[^\n]*\n([\s\S]*?)(?=\n## |$)/.exec(text);
      if (m) return m[1].trim();
    } catch {}
  }
  return "";
}
function skillDescription(name) {
  try { return /description:\s*>?-?\s*\n?([\s\S]*?)\n---/.exec(fs.readFileSync(path.join(root, ".agents/skills", name, "SKILL.md"), "utf8"))?.[1].replace(/\s+/g, " ").trim() ?? name; } catch { return name; }
}
function selfCheck(file, active, e, seenNow) {
  let done;
  const once = k => {
    done ??= task.ledger(file, active.id).checked;
    if (done.has(k)) return false;
    done.add(k);
    task.record(file, { task: active.id, t: "checked", v: k });
    return true;
  };
  const parts = [];
  for (const s of seenNow.read) {
    const list = skillChecklist(s);
    if (!list || !once("before:" + s)) continue;
    const alts = require("./candidates.cjs").candidates(root, skillDescription(s), 5).filter(c => !c.path.includes("/" + s + "/")).slice(0, 3);
    parts.push("GenStudio öz-kontrol (başlamadan) — " + s + ":\n" + list
      + (alts.length ? "\nBu parça için diğer hazır adaylar: " + alts.map(c => c.path).join(", ") + ". Seçtiğin yol bunların içinde en uygunu mu? Değilse şimdi değiştir." : ""));
  }
  if (e.type === "PostToolUse") {
    const input = e.input ?? {}, cmd = String(input.command ?? input.CommandLine ?? "");
    const owners = [];
    if (guard.SHELLS.has(e.tool)) for (const tok of cmd.split(/[\s;&|<>()"'`=]+/)) { const set = guard.skillMap(root).get(path.basename(tok)); if (set) for (const s of set) owners.push(s + "|" + path.basename(tok)); }
    if (guard.WRITES.has(e.tool)) {
      const t = String(input.file_path ?? input.path ?? input.TargetFile ?? "");
      if (/01_story_radio\.json$|[\\/]script[\\/][^\\/]+$/.test(t) && !/narration\.txt$/.test(t)) owners.push("genstudio-script|" + path.basename(t));
      if (/\.(?:ass|srt|vtt)$/i.test(t)) owners.push("genstudio-subtitles|" + path.basename(t));
    }
    for (const o of owners) {
      const [s, what] = o.split("|");
      const list = skillChecklist(s);
      if (!list || !once("after:" + o)) continue;
      parts.push("GenStudio öz-kontrol (az önce " + what + ") — " + s + ":\n" + list + "\nBirine \"hayır\" diyorsan devam etmeden şimdi düzelt.");
    }
  }
  return parts.join("\n\n");
}

// Measurable skill rules (checks.json): run right after the step that produced the output.
function verify(file, active, e) {
  if (e.type !== "PostToolUse") return "";
  const checks = require("./checks.cjs");
  const cwd = e.cwd || root;
  const rec = r => task.record(file, { task: active.id, ...r });
  const seen = task.ledger(file, active.id);
  const cmd = String(e.input?.command ?? e.input?.CommandLine ?? "").replace(/\s+/g, " ").trim().replace(/^python3?\s/, "");
  // The agent ran the check itself and it passed.
  for (const [k, u] of seen.unmet) if (guard.SHELLS.has(e.tool) && path.resolve(cwd) === root && cmd && cmd === String(u.run).replace(/^python3?\s/, "")) rec({ t: "met", v: k });
  const msgs = [];
  for (const { check, out } of checks.triggered(root, e, cwd, active)) {
    const key = check.skill + "|" + check.id + "|" + out;
    const run = checks.commandFor(check, out, active);
    const r = checks.run(root, run);
    if (r.ok) { if (seen.unmet.has(key)) rec({ t: "met", v: key }); continue; }
    rec({ t: "unmet", v: key, skill: check.skill, id: check.id, rule: check.rule, run, out, msg: r.text });
    msgs.push("GenStudio kontrolü geçmedi — " + check.skill + " (" + check.rule + "): " + (r.text || "ayrıntı yok") + "\nBir sonraki aşama bu düzelene kadar kapalı. Şimdi düzelt ve aynı adımı yeniden çalıştır (ya da `" + run + "`).");
  }
  return msgs.join("\n\n");
}

function readProgress(workspace){
  for(const python of process.platform==="win32"?["python","py"]:["python3","python"]){
    const run=spawnSync(python,[path.join(root,"tools","production_run.py"),"roadmap-status","--project",workspace],
      {cwd:root,encoding:"utf8",timeout:10000,windowsHide:true,env:{...process.env,GENSTUDIO_PREFLIGHT_LOCAL_ONLY:"1"}});
    if(run.error?.code==="ENOENT")continue;
    try{const data=JSON.parse(run.stdout);if(run.status===0&&data.ok)return data;}catch{}
    break;
  }
  return null;
}

function main() {
  if (!["claude", "codex", "kimi", "antigravity"].includes(platform)) return out({});
  try { raw = JSON.parse(fs.readFileSync(0, "utf8") || "{}"); } catch { return out({}); }
  const e = normalize(raw);
  if (typeof e.session !== "string" || !e.session.trim()) return out({});
  if (e.type === "PostToolUse") {
    const response = e.response ?? {};
    const complete = require("./native-evidence.cjs").outcomeSucceeded({
      ...raw, hook_event_name: e.type, tool_name: e.tool, tool_response: e.response, error: e.error
    }, platform);
    if (!complete || response.ok === false) {
      if (response.process_id || response.session_id || response.backgroundTaskId) return out({});
      e.type = "PostToolUseFailure";
      e.error ||= response.error || "İşlem başarısız";
    }
  }
  const file = task.fileFor(platform, root, e.session);
  let state = task.load(file);

  if (e.type === "UserPromptSubmit") {
    if (hostNotice(raw)) return out({});
    if (platform === "claude") e.prompt = userPrompt(e.prompt);
    if (e.promptId && state.lastPromptId === e.promptId) return out({});
    if (e.promptId) state.lastPromptId = e.promptId;
    if (platform === "antigravity" && !state.active) {
      const handed = claimHandOver(e.prompt);
      if (handed) { task.save(file, { ...state, active: handed }); return context("UserPromptSubmit", handed.brief ?? ""); }
    }
    // A new human turn invalidates a pending interaction from an older turn.
    if(state.form){state.formCall=null;if(state.formDisplay)state.formDisplay={...state.formDisplay,status:"pending",nudged:false};}
    const r = task.onPrompt(state, e.prompt, text => require("./production-task.cjs").describe(text));
    state = r.state;
    if (r.started) return beginApproved(state,file,"UserPromptSubmit");
    if(r.planApproved){
      const active=state.active, workspace=active.production?.workspace||active.workspace;
      const plan=active.roadmap;
      if(workspace)roadmap.publish(workspace,plan);
      task.save(file,state);
      return context("UserPromptSubmit","GenStudio: kullanıcı yol haritasının bu sürümünü onayladı. Sadece bu planla üretime başla.");
    }
    task.save(file, state);
    if(r.awaitingPlan)return context("UserPromptSubmit","GenStudio: kullanıcı henüz planı onaylamadı. Sorularına cevap ver; üretim başlatma.");
    if(r.planRevision)return context("UserPromptSubmit",roadmap.prompt(state.active.approval,state.active.production?.workspace||state.active.workspace)+"\nKullanıcı plan düzeltmesi: "+state.active.planFeedback);
    if(r.discussion)return context("UserPromptSubmit","GenStudio: bu tur yalnız açıklama/inceleme. Açık üretim görevini değiştirme veya ilerletme.");
    if (r.error) return context("UserPromptSubmit",r.error);
    if(r.cancelled)return context("UserPromptSubmit","GenStudio: kullanıcı projeyi iptal etti; üretim yok.");
    if (r.form) {
      if(r.form.version===2&&!r.form.proposal&&state.formDisplay?.signature!==task.hash(JSON.stringify(r.form))){
        const folder=path.join(root,".genstudio","form-drafts");fs.mkdirSync(folder,{recursive:true});
        state.formDraft={formId:r.form.id,path:path.join(folder,r.form.id+".json")};
        task.save(file,state);
        return context("UserPromptSubmit",forms.proposalPrompt(r.form,state.formDraft.path));
      }
      return context("UserPromptSubmit",formDisplay(state,file));
    }
    if (r.continued) return context("UserPromptSubmit", "GenStudio: onaylı görev sürüyor. Formun kapsamı ve yol haritası bağlayıcıdır.");
    return context("UserPromptSubmit", "GenStudio: sohbet aşaması. Kullanıcıya yanıt ver; üretim için proje formu onayı gerekir.");
  }

  if(e.type==="SubagentStop"&&state.active?.approval&&typeof raw.agent_id==="string"){
    for(const report of team.observe(state.active.approval,roadmap.required(state.active.approval),raw.last_assistant_message,"agent:"+raw.agent_id))
      task.record(file,{task:state.active.id,t:"specialist",v:report});
    return out({});
  }

  if (e.type === "SessionStart") {
    // After compaction or resume the brief is given again; a fresh session gets nothing extra.
    return !state.active?.closed && state.active?.brief ? context("SessionStart", state.active.brief) : out({});
  }

  if (e.type === "PreToolUse") {
    if(state.form&&!state.active&&!state.form.proposal&&state.formDraft?.formId===state.form.id&&draftWrite(e,state.formDraft))return allow();
    if(platform==="claude"&&state.form&&(!state.active||state.active.closed)){
      if(e.tool==="AskUserQuestion")return deny("Bu proje için tek parça inline widget kullan; soru menüsü yok. "+widgetForm.prompt(state.form,task.hash(JSON.stringify(state.form))));
      if(e.tool===widgetForm.GUIDE)return allow();
      if(e.tool===widgetForm.TOOL){
        if(state.formDisplay?.transport!=="widget"||state.formDisplay.signature!==task.hash(JSON.stringify(state.form)))
          return deny("Sistem henüz bu proje formunu hazırlamadı.");
        const callId=raw.tool_use_id??raw.call_id??raw.tool_call_id;
        if(typeof callId!=="string"||!callId)return deny("Widget çağrısı kimliksiz; form onayı açılmadı.");
        if(state.formDisplay.status==="presented"||state.formDisplay.status==="requested"&&state.formCall?.callId!==callId)
          return deny("Form zaten gösterildi veya çağrılıyor. Kullanıcının yanıtını bekle.");
        const payload=widgetForm.payload(state.form,state.formDisplay.widgetRevision);
        state.formCall={callId,revision:state.formDisplay.widgetRevision};
        state.formDisplay.status="requested";task.save(file,state);
        // Keep host permission rules in force; rewrite only the input.
        return out({hookSpecificOutput:{hookEventName:"PreToolUse",updatedInput:payload}});
      }
    }
    if(state.form&&(!state.active||state.active.closed)&&state.formDisplay&&platform!=="claude"){
      const tool=nativeForm.HOSTS[platform]?.tool;
      if(e.tool===tool||platform==="codex"&&e.tool==="message_user.request_user_input"){
        const page=nativeForm.makePage(platform,state.form,state.formInteraction);
        if(!nativeForm.matches(platform,page,e.input))return deny("Yalnız sistemin hazırladığı gerçek proje sorusunu göster. Önceden cevap ekleme veya seçenekleri değiştirme.");
        const callId=raw.tool_use_id??raw.toolCall?.id??raw.call_id??raw.tool_call_id;
        if(typeof callId!=="string"||!callId)return deny("Arayüz çağrısının kimliği yok. Üretim için gerçek kullanıcı onayı gerekir.");
        if(state.formCall&&state.formCall.callId!==callId)return deny("Bu formun kullanıcı seçimi zaten bekleniyor.");
        state.formCall={page:page.id,callId};state.formDisplay={...state.formDisplay,status:"requested"};task.save(file,state);
        return allow();
      }
    }
    const seen = state.active ? task.ledger(file, state.active.id) : null;
    const userText = state.active ? [state.active.text, ...(state.active.refinements ?? [])].join("\n") : "";
    const reason = guard.check({ name: e.tool, input: e.input, root, cwd: e.cwd || root, active: state.active, repoGranted: state.repo === true, userText, seen });
    if (reason) return deny(reason);
    const command=String(e.input?.command??e.input?.CommandLine??e.input?.cmd??"");
    const lockCommand=/^\s*node\s+(?:"[^"]*roadmap\.cjs"|[^\s"]*roadmap\.cjs)\s+propose\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*$/i.exec(command);
    if (guard.SHELLS.has(e.tool)&&lockCommand&&state.active?.approval) {
      const filename=path.resolve(e.cwd||root,lockCommand[1]??lockCommand[2]??lockCommand[3]);
      const workspace=state.active.production?.workspace||state.active.workspace;
      if (path.basename(filename)!=="roadmap-proposal.json" || ![workspace,root].filter(Boolean).some(dir=>filename.startsWith(path.resolve(dir)+path.sep))) return deny("Yol haritası önerisi görev çalışma alanında olmalı.");
      try {
        let catalog;
        if (state.active.production?.workspace) {
          const result=spawnSync(process.platform==="win32"?"python":"python3",[path.join(root,"tools","production_run.py"),"catalog"],{cwd:root,encoding:"utf8",timeout:12000,windowsHide:true});
          if (result.status!==0) throw Error("Üretim envanteri erişilemiyor.");
          catalog=JSON.parse(result.stdout);
        }
        const proposal=JSON.parse(fs.readFileSync(filename,"utf8"));
        if (state.active.roadmap||state.active.previousRoadmap) {
          if (!state.active.planFeedback&&(!seen.failed.size||!proposal.revisionReason)) throw Error("Plan revizyonu kullanıcı isteği veya gerçek işlem hatası ve gerekçe gerektirir.");
          const previous=(state.active.roadmap||state.active.previousRoadmap).steps;
          const progress=workspace&&state.active.production?.workspace?readProgress(workspace):null;
          const completed=new Set(progress?.completed??[]);
          if(previous.some(s=>completed.has(s.id)&&!proposal.steps.some(t=>JSON.stringify(t)===JSON.stringify(s))))throw Error("Güncel doğrulanmış çıktı üreten adımlar korunmalı; hatalı ve bekleyen adımlar değiştirilebilir.");
        }
        const locked=roadmap.lock(state.active.approval,proposal,catalog,seen.specialists);
        for(const step of locked.steps)for(const skill of step.skills){
          const skillName=path.basename(path.dirname(skill));
          const absolute=path.resolve(root,skill);
          if(!seen.skills.has(skillName)&&![...seen.read].some(read=>path.resolve(e.cwd||root,read)===absolute))throw Error("Yol haritasındaki uzmanlık henüz okunmadı: "+skill);
        }
        if(locked.brandReferences?.images.length){
          const observed=new Set([...seen.read].map(p=>path.resolve(e.cwd||root,p)));
          const unread=locked.brandReferences.images.filter(p=>!observed.has(path.resolve(p)));
          if(unread.length)throw Error("Sahi planı için mevcut görsel referansları görüntü okuma aracıyla incele: "+unread.join(", "));
        }
        state.active.pendingRoadmap=locked;
        task.save(file,state);
      } catch(error){return deny(error.message);}
    }
    if (platform === "antigravity" && e.tool === "invoke_subagent" && state.active) handOver(e.input, state.active);
    return allow();
  }

  if (e.type === "PostToolUse" || e.type === "PostToolUseFailure") {
    if(platform==="claude"&&state.form&&(!state.active||state.active.closed)&&e.tool===widgetForm.TOOL){
      const callId=raw.tool_use_id??raw.call_id??raw.tool_call_id;
      const valid=state.formCall?.callId===callId&&state.formCall?.revision===state.formDisplay?.widgetRevision&&Boolean(callId);
      state.formCall=null;
      state.formDisplay={...state.formDisplay,status:valid&&e.type==="PostToolUse"?"presented":"unavailable"};
      task.save(file,state);
      return formPostContext(state,file,valid&&e.type==="PostToolUse"?"GenStudio: widget çağrısı döndü. Form onayı değildir. Kullanıcının gerçek form mesajını bekle ve turu bitir.":"GenStudio: inline widget çağrısı doğrulanmadı. Üretim yok. Arayüz kısıtını belirt; soru menüsüne veya tarayıcıya geçme.");
    }
    if(platform!=="claude"&&state.form&&(!state.active||state.active.closed)&&(e.tool===nativeForm.HOSTS[platform]?.tool||platform==="codex"&&e.tool==="message_user.request_user_input")){
      if(e.type==="PostToolUseFailure"){state.formCall=null;state.formDisplay={...state.formDisplay,status:"unavailable"};task.save(file,state);return formPostContext(state,file,"GenStudio: yerleşik soru aracı kullanıcı yanıtı vermedi. Form onaylanmadı. Arayüz kısıtını açıkça belirt.");}
      nativeFormResult(state,file,e);return;
    }
    if(e.type==="PostToolUse"&&state.form&&!state.active&&!state.form.proposal&&state.formDraft?.formId===state.form.id&&draftWrite(e,state.formDraft)){
      try{
        const proposal=JSON.parse(fs.readFileSync(state.formDraft.path,"utf8"));
        state.form=forms.contextualize(state.form,proposal);
        fs.rmSync(state.formDraft.path,{force:true});state.formDraft=null;
        task.save(file,state);
        return formPostContext(state,file,formDisplay(state,file));
      }catch(error){return formPostContext(state,file,"Form önerisi geçersiz. Yalnız öneri dosyasını düzelt: "+error.message);}
    }
    if (!state.active || state.active.closed) return out({});
    if(state.active.pendingRoadmap){
      const cmd=String(e.input?.command??e.input?.CommandLine??e.input?.cmd??"");
      if(e.type==="PostToolUse"&&/\broadmap\.cjs["']?\s+propose\b/i.test(cmd))
        return formPostContext(state,file,"GenStudio: bu planı kullanıcıya aynen göster ve bu turu bitir. Üretim yok.\n"+consent.renderRoadmap(state.active.pendingRoadmap));
      return out({});
    }
    if(e.type==="PostToolUse"&&state.active.approval){
      const required=roadmap.required(state.active.approval);
      const origin=String(raw.tool_use_id??raw.toolCall?.id??guard.callKey(e.tool,e.input));
      let observed=[];
      if(e.tool==="SubagentHandback"&&typeof raw.agent_id==="string")
        observed=team.observe(state.active.approval,required,e.input?.message,"agent:"+raw.agent_id);
      else if(["Agent","Task","invoke_subagent","wait_agent"].includes(e.tool)){
        let result=e.response;
        if(e.tool==="wait_agent"&&typeof result==="string")try{result=JSON.parse(result)}catch{}
        const statuses=e.tool==="wait_agent"&&result&&typeof result==="object"&&(result.status??result.statuses);
        if(statuses&&typeof statuses==="object"&&!Array.isArray(statuses))
          for(const [id,value] of Object.entries(statuses))observed.push(...team.observe(state.active.approval,required,value,"agent:"+id));
        else observed=team.observe(state.active.approval,required,result,"tool:"+origin);
      }
      for(const report of observed)task.record(file,{task:state.active.id,t:"specialist",v:report});
    }
    const seenNow = observe(file, state.active.id, e);
    let check = "";
    try { check = selfCheck(file, state.active, e, seenNow); } catch {}
    try { const v = verify(file, state.active, e); if (v) check = [v, check].filter(Boolean).join("\n\n"); } catch {}
    const lf = file.replace(/\.json$/, ".lessons.json");
    let pending = {};
    try { pending = JSON.parse(fs.readFileSync(lf, "utf8")); } catch {}
    const seen = lessons.observe({ hook_event_name: e.type, tool_name: e.tool, tool_input: e.input, tool_response: e.response, error: e.error },
      { lessonPending: pending, request: { text: state.active.text } });
    try { fs.writeFileSync(lf, JSON.stringify(seen.active.lessonPending ?? {}), { mode: 0o600 }); } catch {}
    if (seen.lesson) lessons.append(root, seen.lesson);
    if (check && platform === "antigravity") { task.save(file, { ...task.load(file), pendingCheck: [task.load(file).pendingCheck, check].filter(Boolean).join("\n\n") }); return out({}); }
    return context("PostToolUse", check);
  }

  if (e.type === "Invocation") {
    // Antigravity has no context channel after a tool; the self-check goes in at the next model call.
    if (!state.pendingCheck) return out({});
    const msg = state.pendingCheck;
    task.save(file, { ...state, pendingCheck: "" });
    return context("UserPromptSubmit", msg);
  }

  if (e.type === "Stop") {
    if(state.form&&!state.active){
      if(state.formDisplay?.formId!==state.form.id){
        const message=formDisplay(state,file);
        return out(require("./native-evidence.cjs").stopOutput(platform,message,true));
      }
      const status=state.formDisplay.status;
      if(state.formDisplay.transport==="widget"){
        if(["presented","requested","unavailable"].includes(status))return out({});
        if(!state.formDisplay.nudged){
          state.formDisplay.nudged=true;task.save(file,state);
          return out(require("./native-evidence.cjs").stopOutput(platform,widgetForm.prompt(state.form,state.formDisplay.widgetRevision),true));
        }
        state.formDisplay.status="unavailable";task.save(file,state);
        return out(require("./native-evidence.cjs").stopOutput(platform,"GenStudio: inline widget çağrısı doğrulanmadı; kullanıcı formu onaylamadı.",false));
      }
      if(status!=="observed"&&status!=="unavailable"&&!state.formDisplay.nudged&&nativeForm.HOSTS[platform]){
        state.formDisplay.nudged=true;task.save(file,state);
        return out(require("./native-evidence.cjs").stopOutput(platform,"GenStudio: yerleşik formun gerçek kullanıcı etkileşimi henüz doğrulanmadı. "+forms.prompt(state.form,platform,state.formInteraction),true));
      }
      if(status!=="observed"){
        state.formDisplay.status="unavailable";state.formCall=null;task.save(file,state);
        return out(require("./native-evidence.cjs").stopOutput(platform,"GenStudio: interaktif form yanıtı doğrulanamadı; form onaylanmadı.",false));
      }
    }
    if (state.active && !raw.agent_id && !state.active.delegated) {
      const active=state.active,p=active.production,ws=p?.workspace;
      if(active.pendingRoadmap||active.discussion)return out({});
      let undelivered=Boolean(active.approval&&!active.roadmap);
      if(p){
        if(!ws)undelivered=true;
        else if(p.kind==="video"){
          try{
            const receipt=JSON.parse(fs.readFileSync(path.join(ws,"critic","job_delivery.json"),"utf8"));
            const output=path.resolve(ws,receipt.video);
            undelivered ||= receipt.id!==p.id||receipt.passed!==true||!output.startsWith(path.join(ws,"exports")+path.sep)||require("./native-evidence.cjs").sha256(output)!==receipt.sha256||Boolean(p.drive&&!receipt.driveVerified);
          }catch{undelivered=true;}
        }else{
          const status=spawnSync(process.platform==="win32"?"python":"python3",[path.join(root,"tools","production_run.py"),"status","--project",ws],{encoding:"utf8",timeout:10000,windowsHide:true,env:{...process.env,GENSTUDIO_PREFLIGHT_LOCAL_ONLY:"1"}});
          try{const checked=JSON.parse(status.stdout);undelivered ||= status.status!==0||!(p.kind==="audio"?checked.audioCurrent:checked.storyCurrent);}catch{undelivered=true;}
        }
      }
      if(undelivered){
        const progress=ws&&active.roadmap?readProgress(ws):null;
        const seen=task.ledger(file,active.id);
        const missing=active.approval&&!active.roadmap?team.choose(active.approval,roadmap.required(active.approval),seen.specialists).missing.map(g=>g.id):[];
        const snapshot={progress,missing,plan:active.roadmap?.sha256??null,failures:[...seen.failed].sort(),skills:[...seen.skills].sort()};
        const detail=active.roadmap?recovery.describe(progress):"Plan bekliyor. Gerçek uzman sonuçları eksik: "+(missing.join(", ")||"yok")+".";
        const decision=recovery.next(active.recovery,snapshot,detail);
        task.save(file,{...state,active:{...active,undelivered:true,recovery:decision.state}});
        return out(require("./native-evidence.cjs").stopOutput(platform,decision.reason,decision.resume));
      }
      task.save(file, { ...state, repo:false, active: { ...active, closed: true, undelivered:false } });
    }
    // Never commit or push project files as a side effect of stopping a production turn.
    return out({});
  }
  return out({});
}

try { main(); }
catch (err) {
  if (!written && (raw?.hookEventName ?? raw?.hook_event_name) === "PreToolUse") {
    deny("İşlem koşulları doğrulanamadı: " + String(err.message).slice(0, 160));
    return;
  }
  process.stderr.write("GenStudio hook hatası: " + String(err?.message ?? err).slice(0, 200));
  if (!written) out({});
}
