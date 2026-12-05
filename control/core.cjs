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

function approvalRoute(event, verdict, platform) {
  if (verdict.allow || !event || typeof event.session_id !== "string" || !event.session_id.trim()) return null;
  // Missing task authorization, mismatched turns and malformed calls must not produce repeated approval widgets.
  if (verdict.ask !== true) return null;
  const type = event.hook_event_name;
  if (type === "PreToolUse" && typeof event.tool_name === "string" && event.tool_name.trim()) {
    if (platform === "claude") return "claude";
    if (platform === "antigravity") return "antigravity";
    if (platform === "codex" || platform === "kimi") return "local";
  }
  if (platform === "claude" && (type === "PreSkillShellCommand" || type === "ConfigChange")) return "local";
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

function parseScope(message, policy) {
  return parseScopeDirective(message, policy).scopes;
}

function isCoveredByScopes(requested, activeScopes) {
  return requested.every(s => activeScopes.includes(s) || (s === "read" && activeScopes.includes("work")));
}

function getAllowedTurns(active) {
  if (!active || typeof active !== "object") return [];
  if (Array.isArray(active.turns)) return active.turns.filter(t => typeof t === "string" && t);
  return typeof active.turn === "string" && active.turn ? [active.turn] : [];
}

function toolCategory(name, policy) {
  const matches = Object.entries(policy.tools).filter(([, names]) => names.includes(name));
  return matches.length === 1 ? matches[0][0] : null;
}

function pathParts(p) {
  return p.replace(/\\/g, "/").toLowerCase().split("/").filter(x => x && x !== ".");
}

function matchesProtected(parts, protectedList) {
  for (const item of protectedList) {
    const segs = pathParts(item);
    if (!segs.length) continue;
    for (let i = 0; i <= parts.length - segs.length; i++) {
      if (segs.every((s, j) => parts[i + j] === s)) return true;
    }
  }
  return false;
}

function isPersistentPath(p, policy) {
  const parts = pathParts(p);
  return parts.some(x => ["memory", "memories", "learned", "learning"].includes(x)) ||
    matchesProtected(parts, policy.persistentWrites ?? []);
}

function explicitPersistentShellWrite(command, policy) {
  const normalized = command.replace(/\\/g, "/");
  if (/\bwiki\.py["']?\s+index(?:\s|$)/i.test(normalized)) return true;
  const mutates = /\b(?:Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Copy-Item|mkdir|rmdir|rm|mv|cp|del|ren|writeFileSync|writeFile|write_text|write_bytes|unlink)\b|>{1,2}(?!=)/i.test(normalized);
  if (!mutates) return false;
  const tokens = normalized.toLowerCase().split(/["'\s;|()<>=]+/).flatMap(s=>s.split("/"));
  return tokens.includes("brands") || tokens.includes("playbooks") || tokens.includes("knowledge") || tokens.includes("wiki") ||
    normalized.toLowerCase().includes(".agents/skills") || normalized.toLowerCase().includes("ai brain");
}

function writePaths(name, input) {
  if (!input || typeof input !== "object") return [];
  if (name === "apply_patch") {
    const patch = input.command ?? input.patch ?? input.patch_text;
    if (typeof patch !== "string") return [];
    return [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map(m => m[1].trim());
  }
  const p = input.file_path ?? input.path ?? input.Path ?? input.notebook_path;
  return typeof p === "string" && p.trim() ? [p] : [];
}


// Explicit command guard, not OS isolation. Hidden program side effects are not inspected.
function explicitShellViolation(command, scopes, policy) {
  if (typeof command !== "string" || !command.trim()) return "Komut doğrulanamadı.";
  const normalized = command.replace(/\\/g, "/");
  const repoCheck = /^(?:node(?:\.exe)?\s+(?:\.\/)?control\/(?:test|sync-rules)\.cjs|git\s+(?:status(?:\s+(?:-sb|--short))?|diff(?:\s+--stat)?|log(?:\s+-1)?(?:\s+--oneline)?))$/i.test(normalized.trim());
  if (repoCheck) return null;
  for (const item of policy.protected) {
    const escaped = item.split(".").join("\\.");
    if (new RegExp("(?:^|[^a-z0-9_.-])" + escaped + "(?:$|[^a-z0-9_.-])", "i").test(normalized))
      return "Korunan dosyaya kabuk üzerinden erişilemez. Okuma gerekiyorsa dosya okuma aracını kullan.";
  }
  if (!scopes.includes("memory") && explicitPersistentShellWrite(command, policy)) return "Kalıcı bilgi veya yetenek değişikliği için ayrı kalıcı kayıt yetkisi gerekir.";
  if (!scopes.includes("memory") && /(?:^|[\/\s"'=])(?:memory|memories|learned|learning)(?:[\/\s"'=]|$)/i.test(normalized))
    return "Kalıcı kayıt yetkisi yok.";
  if (!scopes.includes("web") && /(?:\b(?:https?|ftp):\/\/|\b(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|rclone|gwscli|ssh|scp)\b|\b(?:git\s+(?:fetch|pull|push|clone)|(?:npm|pnpm|yarn)\s+(?:install|add|publish)|pip(?:3)?\s+install)\b)/i.test(command))
    return "Açık ağ işlemi için ayrı web yetkisi gerekir.";
  let quote = "", escaped = false;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (escaped) { escaped = false; continue; }
    if (ch === "\\" && quote !== "'") { escaped = true; continue; }
    if (quote) { if (ch === quote) quote = ""; continue; }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === "&" && command[i + 1] === "&") { i++; continue; }
    if (ch === "&" && command[i - 1] !== ">" && command[i + 1] !== ">") return "Arka plan veya dolaylı kabuk işlemi yetkilendirilmedi.";
  }
  if (/\b(?:nohup|disown|Start-Job|Start-Process|setsid)\b/i.test(command)) return "Arka plan işlemi yetkilendirilmedi.";
  return null;
}

function evaluate(event, state, policy, platform) {
  const empty = { pending: [], active: null };
  const deny = (reason, next = state) => ({ allow: false, reason, state: next });
  const ask = reason => ({ allow: false, ask: true, reason, state });
  const allow = (next = state, context = "") => ({ allow: true, state: next, context });
  if (!event || typeof event !== "object" || typeof event.session_id !== "string" || !event.session_id.trim()) return deny("Geçersiz oturum.", empty);
  state = state && Array.isArray(state.pending) ? state : empty;
  const type = event.hook_event_name;
  if (type === "SessionStart") return allow(event.source === "compact" ? state : empty, "rules");
  if (["SessionEnd", "Interrupt", "StopFailure"].includes(type)) return allow(empty);
  if (type === "ConfigChange") return ask("GenStudio yapılandırması değişiyor; açık onay gerekli.");
  if (type === "Stop") {
    const msg = event.last_assistant_message;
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
    if (typeof event.prompt !== "string") return deny("Kullanıcı mesajı doğrulanamadı.", empty);
    if (state.active) {
      if (isRevokeCommand(event.prompt)) return allow(empty, "revoked");
      if (platform === "codex" && !(typeof event.turn_id === "string" && event.turn_id)) return deny("Tur kimliği eksik.", empty);
      const hasTurn = (platform === "codex" || platform === "antigravity") && typeof event.turn_id === "string" && event.turn_id;
      const prevTurns = getAllowedTurns(state.active);
      const nextTurn = hasTurn ? event.turn_id : (state.active.turn ?? null);
      const nextTurns = hasTurn && !prevTurns.includes(event.turn_id) ? [...prevTurns, event.turn_id] : prevTurns;
      return allow({ pending: [], active: { scopes: state.active.scopes, turn: nextTurn, turns: nextTurns } }, "active");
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
    if (allowedTurns.length && !allowedTurns.includes(event.turn_id)) return deny("İzin bu konuşma turuna ait değil.");
  }
  const name = type === "PreSkillShellCommand" ? "Bash" : event.tool_name;
  const category = toolCategory(name, policy);
  if (!category) return ask("Bu araç için doğrulanmış yetki sınıfı yok.");
  const scopes = state.active.scopes;
  if (!(scopes.includes(category) || (category === "read" && scopes.includes("work")))) return ask("Bu özel işlem için açık onay gerekiyor.");
  const input = event.tool_input ?? {};
  if ((input.run_in_background === true || input.background === true || input.IsDaemon === true) && category !== "delegate") return ask("Oturum dışına taşan arka plan işlemi için açık onay gerekli.");
  if (["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"].includes(name)) {
    if (input.dangerouslyDisableSandbox === true || input.sandbox_permissions === "require_escalated") return ask("Sandbox dışı komut için açık onay gerekli; platform kısıtları geçerlidir.");
    if (input.BypassSandbox === true) return ask("Sandbox dışı işlem için açık onay gerekli; platform kısıtları geçerlidir.");
    const violation = explicitShellViolation(input.command ?? input.CommandLine, scopes, policy);
    if (violation) return violation === "Komut doğrulanamadı." ? deny(violation) : ask(violation);
  }
  if (policy.directWrites.includes(name)) {
    const paths = writePaths(name, input);
    if (!paths.length) return deny("Yazılacak dosya doğrulanamadı.");
    for (const p of paths) {
      const parts = pathParts(p);
      if (parts.includes("..") || matchesProtected(parts, policy.protected)) return ask("Kural ve denetim dosyası değişikliği için açık onay gerekli.");
      const relative = !/^(?:[a-z]:[\\/]|[\\/])/i.test(p);
      const cwd = input.cwd ?? input.workdir ?? input.WorkingDirectory ?? event.cwd;
      const scopedPath = relative && typeof cwd === "string" ? cwd + "/" + p : p;
      if (isPersistentPath(scopedPath, policy) && !scopes.includes("memory")) return ask("Kalıcı bilgi veya yetenek değişikliği için açık onay gerekli.");
    }
  }
  return allow();
}

function adaptAntigravityEvent(raw, state, transcriptInfo = {}) {
  if (!raw || typeof raw !== "object") return { event: raw, skip: false };
  const session_id = raw.conversationId;
  const name = raw.hookEventName;
  if (name === "SessionStart") return { event: { session_id, hook_event_name: "SessionStart" }, skip: false };
  if (name === "PreInvocation") {
    const turnId = transcriptInfo.turnId ?? (raw.invocationNum != null ? "inv:" + raw.invocationNum : null);
    if (state && state.active && !isRevokeCommand(raw.lastUserInput) && turnId && state.active.turn === turnId) {
      return { event: null, skip: true };
    }
    return { event: { session_id, hook_event_name: "UserPromptSubmit", prompt: raw.lastUserInput, turn_id: turnId }, skip: false };
  }
  if (name === "PreToolUse") {
    const tc = raw.toolCall && typeof raw.toolCall === "object" ? raw.toolCall : {};
    const turnId = transcriptInfo.turnId ?? (state && state.active ? state.active.turn : null);
    return { event: { session_id, hook_event_name: "PreToolUse", tool_name: tc.name, tool_input: tc.args ?? {}, turn_id: turnId }, skip: false };
  }
  if (name === "Stop") {
    if (["USER_CANCELED", "ERROR", "MAX_INVOCATIONS", "MAX_FORCED_INVOCATIONS", "MAX_TOKEN_BUDGET_EXCEEDED", "TERMINAL_CUSTOM_HOOK"].includes(raw.terminationReason))
      return { event: { session_id, hook_event_name: "Interrupt" }, skip: false };
    return { event: { session_id, hook_event_name: "Stop", last_assistant_message: transcriptInfo.lastAssistantMessage ?? "" }, skip: false };
  }
  return { event: { session_id, hook_event_name: name }, skip: false };
}

// Do not turn every native permission prompt into a blanket override.
// Only a checked normal call receives a positive Claude decision. Explicit
// user/managed ask/deny rules and sandbox restrictions remain in force.
function claudeToolDecision(event, verdict, policy) {
  if (!verdict.allow || event.hook_event_name !== "PreToolUse") return null;
  if (["AskUserQuestion","ask_question","ExitPlanMode","EnterPlanMode"].includes(event.tool_name)) return null;
  if (!verdict.state?.active) return null;
  const category = toolCategory(event.tool_name, policy);
  if (!NORMAL_SCOPES.includes(category)) return null;
  const input = event.tool_input ?? {};
  if (["Bash","PowerShell"].includes(event.tool_name)) {
    const command = input.command ?? input.CommandLine ?? "";
    // Leave destructive, publishing and elevated commands to native review.
    if (/\b(?:rm|rmdir|del|erase|Remove-Item|Stop-Process|kill|taskkill|sudo|runas|chmod|chown|format|diskpart|regedit|reg|sc|schtasks|shutdown|Restart-Computer|Stop-Computer)\b|\bgit\s+(?:push|reset|clean|rebase|checkout|switch|branch|restore)\b|\b(?:npm|pnpm|yarn)\s+publish\b|\b(?:curl|wget)\b.*(?:--data|-d\b|-X\s*(?:POST|PUT|DELETE|PATCH)|--upload-file)|\bInvoke-RestMethod\b.*-Method\s+(?:Post|Put|Delete|Patch)/i.test(command)) return null;
  }
  return {hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"allow",permissionDecisionReason:"GenStudio: onaylı görevde denetimden geçen normal işlem."}};
}

module.exports = { evaluate, adaptAntigravityEvent, isRevokeCommand, isTaskCompleted, hasGoMarker, approvalRoute, claudeToolDecision };
