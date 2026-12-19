"use strict";
const {outcomeSucceeded}=require("./native-evidence.cjs");
const audit=require("./audit.cjs");
// Task authorization and lifecycle only; no tool or platform permission policy.
function normalizeTr(text) {
  return String(text ?? "")
    .trim()
    .toLocaleLowerCase("tr")
    .replace(/[.!?…]+$/u, "")
    .replace(/\s+/gu, " ")
    .trim();
}

const REVOKE_COMMANDS = new Set([
  "dur",
  "stop",
  "iptal",
  "cancel",
  "kilitle",
  "lock",
  "bitir",
  "yetkiyi geri çek",
  "yetkiyi geri cek",
  "yetkiyi iptal et",
  "yetkiyi kapat",
  "yetkiyi sonlandır",
  "yetkiyi sonlandir",
  "görevi bitir",
  "gorevi bitir",
  "görevi durdur",
  "gorevi durdur",
  "görevi iptal et",
  "gorevi iptal et"
]);

// A standalone GO or explicit unquoted -go grants the agreed task, not a list of tool labels.
const NORMAL_SCOPES = ["read", "web", "work", "delegate"];
const requestContract=require("./request-contract.cjs");
const production=require("./production-task.cjs");
function hasGoMarker(prompt) { return requestContract.markers(prompt).includes("-go"); }

// Explicit learning request, not an additional work authorization marker.
function learnCommand(prompt) {
  if(typeof prompt!=="string")return null;
  const value=prompt.trim();
  if(/^-learn$/i.test(value))return "request";
  if(/^(?:-learn\s+-go|-go\s+-learn)$/i.test(value))return "review";
  return null;
}

function isRevokeCommand(prompt) {
  if (typeof prompt !== "string") return false;
  return REVOKE_COMMANDS.has(normalizeTr(prompt));
}

function isTaskCompleted(message) {
  if (typeof message !== "string") return false;
  return message.split(/\r?\n/).some(line => {
    const clean = line.trim().toLocaleLowerCase("tr").replace(/[.!?…]+$/u, "").replace(/\s+/gu, " ");
    return clean === "görev durumu: tamamlandı" || clean === "gorev durumu: tamamlandi";
  });
}

function parseScopeDirective(message, policy) {
  if (typeof message !== "string") return { scopes: [], explicitNew: false };
  const lines = message
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => /^(?:Yeni\s+)?Yetki kapsamı:\s*/iu.test(line));
  if (lines.length !== 1) return { scopes: [], explicitNew: false };
  const line = lines[0];
  const explicitNew = /^Yeni\s+Yetki kapsamı:\s*/iu.test(line);
  const rawList = line.replace(/^(?:Yeni\s+)?Yetki kapsamı:\s*/iu, "");
  const labels = rawList.split(",").map(x => x.trim());
  if (!labels.length || labels.some(x => !Object.prototype.hasOwnProperty.call(policy.scopes, x))) {
    return { scopes: [], explicitNew: false };
  }
  return { scopes: [...new Set(labels.map(x => policy.scopes[x]))], explicitNew };
}

function getAllowedTurns(active) {
  if (!active || typeof active !== "object") return [];
  if (Array.isArray(active.turns)) return active.turns.filter(t => typeof t === "string" && t);
  return typeof active.turn === "string" && active.turn ? [active.turn] : [];
}

function normEvidencePath(p) {
  return typeof p === "string" ? p.trim().replace(/\\/g, "/").toLowerCase() : "";
}
function mergeUploadedEvidence(existing, uploadedFiles) {
  if (!Array.isArray(uploadedFiles) || !uploadedFiles.length) return existing;
  const ev = existing && typeof existing === "object"
    ? {
        ...existing,
        uploaded: Array.isArray(existing.uploaded) ? [...existing.uploaded] : [],
        read: Array.isArray(existing.read) ? [...existing.read] : [],
        videoProduced: !!existing.videoProduced,
        videoVerified: !!existing.videoVerified,
      }
    : { uploaded: [], read: [], videoProduced: false, videoVerified: false };
  for (const f of uploadedFiles) {
    const p = normEvidencePath(f);
    if (p && !ev.uploaded.includes(p)) ev.uploaded.push(p);
  }
  return ev;
}
function recordToolEvidence(active, name, input) {
  if (!active || typeof active !== "object") return active;
  const ev = active.evidence && typeof active.evidence === "object"
    ? {
        ...active.evidence,
        uploaded: Array.isArray(active.evidence.uploaded) ? [...active.evidence.uploaded] : [],
        read: Array.isArray(active.evidence.read) ? [...active.evidence.read] : [],
        videoProduced: !!active.evidence.videoProduced,
        videoVerified: !!active.evidence.videoVerified,
      }
    : { uploaded: [], read: [], videoProduced: false, videoVerified: false };
  let changed = false;
  if (["read_file", "Read", "view_file"].includes(name)) {
    const p = normEvidencePath(input.Path ?? input.path ?? input.file_path);
    if (p && !ev.read.includes(p)) { ev.read.push(p); changed = true; }
    if (/\.(?:png|jpg|jpeg|webp)$/i.test(p) && /(?:contact_sheet|critic|keyframe|preview|onizleme)/i.test(p) && ev.videoProduced && !ev.videoVerified) {
      ev.videoVerified = true; changed = true;
    }
  }
  const cmd = String(input.CommandLine ?? input.command ?? "");
  if (["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"].includes(name) && cmd) {
    if (/\b(?:render_webcodecs|render_webgl)\b/i.test(cmd) || /\b(?:hyperframes|plugin-cli\.mjs)\b[^|;&\n]*\srender\b/i.test(cmd) || /\bffmpeg\b[^|;&\n]*\.mp4["']?\s*(?:$|[|;&\n])/i.test(cmd)) {
      if (!ev.videoProduced || ev.videoVerified) { ev.videoProduced = true; ev.videoVerified = false; changed = true; }
    }
    if (/\b(?:production_gate\.py|critic_pack\.py|preview_frames\.py|ffprobe)\b/i.test(cmd) && ev.videoProduced && !ev.videoVerified) {
      ev.videoVerified = true; changed = true;
    }
  }
  return changed ? { ...active, evidence: ev, unmet: undefined } : active;
}
function unmetCompletionChecks(active) {
  const ev = active?.evidence;
  if (!ev || typeof ev !== "object") return [];
  const unmet = [];
  const uploaded = Array.isArray(ev.uploaded) ? ev.uploaded : [];
  const read = Array.isArray(ev.read) ? ev.read : [];
  const unread = uploaded.filter(p => !read.includes(p));
  if (unread.length) unmet.push("Yüklenen dosya/medya doğrudan okunmadan tamamlandı denemez (" + unread.length + " okunmamış dosya).");
  if (ev.videoProduced && !ev.videoVerified) unmet.push("Üretilen video çıktı doğrulaması (critic_pack.py / ffprobe / kare inceleme) yapılmadan tamamlandı denemez.");
  return unmet;
}

// A worker/CLI restart is not a user decision. An open task is carried across a
// SessionStart (resume/startup) only when ALL hold: same session (state is keyed by
// session id), same rules fingerprint (checked by the hook before the state is loaded),
// the task was never closed (completion, DUR/İPTAL, Interrupt, SessionEnd delete it)
// and the activity timestamp is valid. Explicit resume of that same open task
// does not expire merely because a render ran for hours. Ambiguous startup still
// uses a short window. Special effects retain their own approval checks.
const RESUME_WINDOW_MS = 30 * 60 * 1000;
function resumableAfterRestart(event, state, now) {
  if (!["resume", "startup"].includes(event.source)) return false;
  const a = state?.active;
  if (!a || state.pendingLearn || a.learningMode) return false;
  const seen = a.lastSeen;
  return Number.isFinite(seen) && Number.isFinite(now) && now >= seen && (event.source==="resume" || now - seen <= RESUME_WINDOW_MS);
}

function transition(event, state, policy, platform, now = Date.now()) {
  const empty = { pending: [], active: null };
  const deny = (reason, next = state) => ({ allow: false, reason, state: next });
  const allow = (next = state, context = "") => ({ allow: true, state: next, context });
  if (!event || typeof event !== "object" || typeof event.session_id !== "string" || !event.session_id.trim()) return deny("Geçersiz oturum.", empty);
  state = state && Array.isArray(state.pending) ? state : empty;
  const type = event.hook_event_name;
  if (type === "SubagentStart") {
    if(!state.active||typeof event.agent_id!=="string"||!event.agent_id.trim())return allow(state);
    return allow({...state,active:{...state.active,children:{...(state.active.children??{}),[event.agent_id]:event.turn_id??null}}},"child");
  }
  if (type === "SubagentStop") {
    if(!state.active||typeof event.agent_id!=="string")return allow(state);
    const children={...(state.active.children??{})};delete children[event.agent_id];
    return allow({...state,active:{...state.active,children}});
  }
  const childEvent=typeof event.agent_id==="string"&&Object.hasOwn(state.active?.children??{},event.agent_id);
  if (type === "SessionStart") {
    if (resumableAfterRestart(event, state, now)) return allow({ pending: [], active: { ...state.active, goTurn: false, resumed: true } }, "rules");
    return allow(event.source === "compact"||childEvent ? state : empty, "rules");
  }
  if(childEvent&&["Stop","Interrupt","StopFailure","SessionEnd"].includes(type))return allow(state);
  if (type === "StopFailure") return allow(state);
  if (["SessionEnd", "Interrupt"].includes(type)) return allow(empty);
  if (type === "ConfigChange") {
    // PreToolUse guards the actual edit. A reload notification for each open
    // session must not open a second dialog for the same on-disk change.
    return allow();
  }
  if (type === "Stop") {
    if(state.active?.production&&state.active.turnMode!=="work")return allow(state);
    const msg = event.last_assistant_message ?? (platform==="kimi"?event.response_text:undefined);
    const directive = parseScopeDirective(msg, policy);
    const completed = isTaskCompleted(msg) || event.delivery_attempt === true;
    if (!state.active) {
      return allow({ pending: directive.scopes, active: null, ...(state.pendingLearn ? {pendingLearn:true} : {}) });
    }
    const issues=Array.isArray(event.completion_issues)?event.completion_issues:[];
    if (completed||issues.length) {
      const unmet = [...new Set([...(completed?unmetCompletionChecks(state.active):[]), ...issues])];
      if (unmet.length) {
        const key=JSON.stringify(unmet), attempts=Number(state.active.stopAttempts)||0;
        const retry=attempts<3 && key!==state.active.lastStopIssues && !(platform==="kimi"&&event.stop_hook_active===true) && !(event.stop_hook_active===true&&attempts===0);
        if(retry)return allow({pending:[],active:{...state.active,unmet,lastStopIssues:key,stopAttempts:attempts+1}},"unverified");
        return {...allow({pending:[],active:{...state.active,unmet,lastStopIssues:key,stopAttempts:attempts,completionRejected:true}},"verification_failed"),reason:unmet.join(" | ")};
      }
      if(completed)return allow({ pending: directive.scopes, active: null });
      return allow(state);
    }
    if (directive.scopes.length && directive.explicitNew) {
      return allow({ pending: directive.scopes, active: null });
    }
    return allow({ pending: [], active: state.active });
  }
  if (type === "UserPromptSubmit") {
    if(childEvent||event.delegated===true){
      if(!state.active)return deny("Alt görev yetkisi yok.");
      const turn=typeof event.turn_id==="string"?event.turn_id:state.active.turn;
      return allow({...state,active:{...state.active,turn,turns:turn?[turn]:[],goTurn:false}},"active");
    }
    if (typeof event.prompt !== "string") return deny("Kullanıcı mesajı doğrulanamadı.", empty);
    if (isRevokeCommand(event.prompt)) return allow(empty, "revoked");
    const learning=learnCommand(event.prompt);
    if(learning==="request")return allow({pending:[],active:null,pendingLearn:true},"learn_wait");
    if(learning==="review"||(state.pendingLearn&&hasGoMarker(event.prompt))){
      if(platform==="codex"&&!(typeof event.turn_id==="string"&&event.turn_id))return deny("Tur kimliği eksik.",empty);
      const turn=(platform==="codex"||platform==="antigravity")&&typeof event.turn_id==="string"&&event.turn_id?event.turn_id:null;
      return allow({pending:[],active:{scopes:[...NORMAL_SCOPES],turn,turns:turn?[turn]:[],goTurn:true,learningMode:"review"}},"learn_granted");
    }
    if(state.pendingLearn)return allow(state,"learn_wait");
    if (state.active) {
      if (platform === "codex" && !(typeof event.turn_id === "string" && event.turn_id)) return deny("Tur kimliği eksik.", empty);
      const hasTurn = (platform === "codex" || platform === "antigravity") && typeof event.turn_id === "string" && event.turn_id;
      const prevTurns = getAllowedTurns(state.active);
      const nextTurn = hasTurn ? event.turn_id : (state.active.turn ?? null);
      let nextTurns = hasTurn && !prevTurns.includes(event.turn_id) ? [...prevTurns, event.turn_id] : prevTurns;
      // A new -go is a new task: start a clean page, so the old task's evidence/unmet never blocks it.
      const freshGo = hasGoMarker(event.prompt) && !requestContract.controlOnly(event.prompt) && (production.isAudioRequest(event.prompt)||!(state.active.production&&(production.refinement(event.prompt)||production.affirmativeReply(event.prompt))));
      const evidence = mergeUploadedEvidence(freshGo ? null : state.active.evidence, event.uploaded_files);
      if(freshGo)nextTurns=nextTurn?[nextTurn]:[];
      const base = freshGo ? { scopes: [...NORMAL_SCOPES] } : {...state.active,stopAttempts:0,lastStopIssues:undefined,completionRejected:undefined};
      return allow({ pending: [], active: { ...base, scopes: state.active.scopes, turn: nextTurn, turns: nextTurns, goTurn: freshGo, ...(evidence ? { evidence } : {}) } }, freshGo?"granted":state.active.learningMode==="review"?"learn_active":"active");
    }
    if (!hasGoMarker(event.prompt)) return allow(empty, "locked");
    if(requestContract.controlOnly(event.prompt)&&!state.pendingUserText)return allow(empty,"locked");
    if (platform === "codex" && !(typeof event.turn_id === "string" && event.turn_id)) return deny("Tur kimliği eksik.", empty);
    const turn = (platform === "codex" || platform === "antigravity") && (typeof event.turn_id === "string" && event.turn_id) ? event.turn_id : null;
    const evidence = mergeUploadedEvidence(null, event.uploaded_files);
    return allow({ pending: [], active: { scopes: [...NORMAL_SCOPES], turn, turns: turn ? [turn] : [], goTurn: true, ...(evidence ? { evidence } : {}) } }, "granted");
  }
  if(type==="PostToolUse"||type==="PostToolUseFailure"){
    if(!state.active)return allow(state);
    if(platform==="codex"||platform==="antigravity"){
      const turns=[...getAllowedTurns(state.active),...Object.values(state.active.children??{}).filter(t=>typeof t==="string"&&t)];
      if(turns.length&&!turns.includes(event.turn_id))return allow(state);
    }
    const success=outcomeSucceeded(event,platform);
    let next=success?recordToolEvidence(state.active,event.tool_name,event.tool_input??{}):state.active;
    if(state.active.request?.text){
      const name=String(event.tool_name??""),web=(policy.tools?.web??[]).includes(name)||(policy.browserTools?.serverPrefixes??[]).some(p=>name.startsWith(p));
      next={...next,ledger:audit.update(next.ledger,event,type,{web,outcomeKnown:true,success})};
    }
    next=production.observe(next,event,success);
    return allow(next===state.active?state:{...state,active:next});
  }
  if (type !== "PreToolUse" && type !== "PreSkillShellCommand") return deny("Tanımsız denetim olayı.");
  // Asking the user a clarification is conversation, not an authorized production operation.
  if (type === "PreToolUse" && ["AskUserQuestion", "ask_question"].includes(event.tool_name)) return allow();
  if (!state.active) return deny("GO/-go ile onaylanmış görev yok. Araç çağrısını tekrarlama; kullanıcıyla konuş.");
  if (platform === "codex" || platform === "antigravity") {
    const allowedTurns = getAllowedTurns(state.active);
    const childTurns=Object.values(state.active.children??{}).filter(t=>typeof t==="string"&&t);
    if (allowedTurns.length && !allowedTurns.includes(event.turn_id) && !childTurns.includes(event.turn_id)) return deny("İzin bu konuşma turuna ait değil.");
  }
  return { ...allow(), checkTool: true };
}

// All adapters and tests use this same transition; no hook-side second grant.
function authorizeEvent(event,state,policy,platform,now=Date.now()){
  const result=transition(event,state,policy,platform,now);
  if(!event||!result.allow||!["UserPromptSubmit","Stop","SessionStart","SessionEnd","Interrupt","StopFailure"].includes(event.hook_event_name))return result;
  const next=requestContract.capture(state,result.state,event,result.context);
  const context=event.hook_event_name==="UserPromptSubmit"&&!next.active&&["granted","learn_granted","active"].includes(result.context)?"locked":result.context;
  return {...result,state:next,context};
}

module.exports = { authorizeEvent, isRevokeCommand, isTaskCompleted, hasGoMarker, recordToolEvidence, learnCommand, resumableAfterRestart, RESUME_WINDOW_MS };
