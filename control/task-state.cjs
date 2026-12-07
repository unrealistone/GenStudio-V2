"use strict";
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
function hasGoMarker(prompt) {
  if (typeof prompt !== "string") return false;
  if (/^go[.!]?$/iu.test(prompt.trim())) return true;
  const unquoted = prompt.replace(/```[\s\S]*?(?:```|$)|`[^`\r\n]*`|"[^"\r\n]*"|“[^”\r\n]*”|‘[^’\r\n]*’|(^|[\s(])'[^'\r\n]*'(?=$|[\s.,!?;:)])/gu, " ");
  return /(?:^|[\s,.;:!?()])-go(?=$|[\s,.;:!?()])/iu.test(unquoted);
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

function authorizeEvent(event, state, policy, platform) {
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
  if (type === "SessionStart") return allow(event.source === "compact"||childEvent ? state : empty, "rules");
  if(childEvent&&["Stop","Interrupt","StopFailure","SessionEnd"].includes(type))return allow(state);
  if (["SessionEnd", "Interrupt", "StopFailure"].includes(type)) return allow(empty);
  if (type === "ConfigChange") {
    // PreToolUse guards the actual edit. A reload notification for each open
    // session must not open a second dialog for the same on-disk change.
    return allow();
  }
  if (type === "Stop") {
    const msg = event.last_assistant_message ?? (platform==="kimi"?event.response_text:undefined);
    const directive = parseScopeDirective(msg, policy);
    const completed = isTaskCompleted(msg);
    if (!state.active) {
      return allow({ pending: directive.scopes, active: null });
    }
    if (completed) {
      return allow({ pending: directive.scopes, active: null });
    }
    if (directive.scopes.length && directive.explicitNew) {
      return allow({ pending: directive.scopes, active: null });
    }
    return allow({ pending: [], active: state.active });
  }
  if (type === "UserPromptSubmit") {
    if(childEvent)return allow(state,"active");
    if (typeof event.prompt !== "string") return deny("Kullanıcı mesajı doğrulanamadı.", empty);
    if (state.active) {
      if (isRevokeCommand(event.prompt)) return allow(empty, "revoked");
      if (platform === "codex" && !(typeof event.turn_id === "string" && event.turn_id)) return deny("Tur kimliği eksik.", empty);
      const hasTurn = (platform === "codex" || platform === "antigravity") && typeof event.turn_id === "string" && event.turn_id;
      const prevTurns = getAllowedTurns(state.active);
      const nextTurn = hasTurn ? event.turn_id : (state.active.turn ?? null);
      const nextTurns = hasTurn && !prevTurns.includes(event.turn_id) ? [...prevTurns, event.turn_id] : prevTurns;
      return allow({ pending: [], active: { ...state.active, scopes: state.active.scopes, turn: nextTurn, turns: nextTurns } }, "active");
    }
    if (!hasGoMarker(event.prompt)) return allow(empty, "locked");
    if (platform === "codex" && !(typeof event.turn_id === "string" && event.turn_id)) return deny("Tur kimliği eksik.", empty);
    const turn = (platform === "codex" || platform === "antigravity") && (typeof event.turn_id === "string" && event.turn_id) ? event.turn_id : null;
    return allow({ pending: [], active: { scopes: [...NORMAL_SCOPES], turn, turns: turn ? [turn] : [] } }, "granted");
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

module.exports = { authorizeEvent, isRevokeCommand, isTaskCompleted, hasGoMarker };
