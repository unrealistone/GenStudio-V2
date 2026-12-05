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

// Only the explicit, unquoted -go marker grants the previously proposed scope.
function hasGoMarker(prompt) {
  if (typeof prompt !== "string") return false;
  const unquoted = prompt.replace(/```[\s\S]*?(?:```|$)|`[^`\r\n]*`|"[^"\r\n]*"|“[^”\r\n]*”|‘[^’\r\n]*’|(^|[\s(])'[^'\r\n]*'(?=$|[\s.,!?;:)])/gu, " ");
  return /(?:^|[\s,.;:!?()])-go(?=$|[\s,.;:!?()])/iu.test(unquoted);
}

function approvalRoute(event, verdict, platform) {
  if (verdict.allow || !event || typeof event.session_id !== "string" || !event.session_id.trim()) return null;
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
  const allow = (next = state, context = "") => ({ allow: true, state: next, context });
  if (!event || typeof event !== "object" || typeof event.session_id !== "string" || !event.session_id.trim()) return deny("Geçersiz oturum.", empty);
  state = state && Array.isArray(state.pending) ? state : empty;
  const type = event.hook_event_name;
  if (type === "SessionStart") return allow(event.source === "compact" ? state : empty, "rules");
  if (["SessionEnd", "Interrupt", "StopFailure"].includes(type)) return allow(empty);
  if (type === "ConfigChange") return deny("GenStudio çalışırken yapılandırma değiştirilemez.");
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
    if (directive.scopes.length && (directive.explicitNew || !isCoveredByScopes(directive.scopes, state.active.scopes))) {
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
    if (!state.pending.length) return allow(empty, "no_scope");
    if (platform === "codex" && !(typeof event.turn_id === "string" && event.turn_id)) return deny("Tur kimliği eksik.", empty);
    const turn = (platform === "codex" || platform === "antigravity") && (typeof event.turn_id === "string" && event.turn_id) ? event.turn_id : null;
    return allow({ pending: [], active: { scopes: state.pending, turn, turns: turn ? [turn] : [] } }, "granted");
  }
  if (type !== "PreToolUse" && type !== "PreSkillShellCommand") return deny("Tanımsız denetim olayı.");
  if (!state.active) return deny("-go ile onaylanmış işlem yok.");
  if (platform === "codex" || platform === "antigravity") {
    const allowedTurns = getAllowedTurns(state.active);
    if (allowedTurns.length && !allowedTurns.includes(event.turn_id)) return deny("İzin bu konuşma turuna ait değil.");
  }
  const name = type === "PreSkillShellCommand" ? "Bash" : event.tool_name;
  const category = toolCategory(name, policy);
  if (!category) return deny("Bu araç için doğrulanmış yetki sınıfı yok.");
  const scopes = state.active.scopes;
  if (!(scopes.includes(category) || (category === "read" && scopes.includes("work")))) return deny("Araç onaylanan işlemin dışında.");
  const input = event.tool_input ?? {};
  if (input.run_in_background === true || input.background === true || input.IsDaemon === true) return deny("Oturum dışına taşan arka plan işlemi onaylanmadı.");
  if (["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"].includes(name)) {
    if (input.dangerouslyDisableSandbox === true || input.sandbox_permissions === "require_escalated") return deny("Denetim dışı komut çalıştırılamaz.");
    if (input.BypassSandbox === true && !scopes.includes("web")) return deny("Sandbox dışı işlem için ayrı web yetkisi gerekir.");
    const violation = explicitShellViolation(input.command ?? input.CommandLine, scopes, policy);
    if (violation) return deny(violation);
  }
  if (policy.directWrites.includes(name)) {
    const paths = writePaths(name, input);
    if (!paths.length) return deny("Yazılacak dosya doğrulanamadı.");
    for (const p of paths) {
      const parts = pathParts(p);
      if (parts.includes("..") || matchesProtected(parts, policy.protected)) return deny("Kural ve denetim dosyalarını değiştirme yetkisi yok.");
      const relative = !/^(?:[a-z]:[\\/]|[\\/])/i.test(p);
      const cwd = input.cwd ?? input.workdir ?? input.WorkingDirectory ?? event.cwd;
      const scopedPath = relative && typeof cwd === "string" ? cwd + "/" + p : p;
      if (isPersistentPath(scopedPath, policy) && !scopes.includes("memory")) return deny("Kalıcı bilgi veya yetenek değişikliği onaylanmadı.");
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

function buildRuleReminder(rulesText) {
  const clean = typeof rulesText === "string" ? rulesText.replace(/\r\n/g, "\n").trim() : "";
  if (!clean) return "";
  return "[GenStudio Zorunlu Kural Kontrolü]\nCevap veya çıktı vermeden önce aşağıdaki güncel kuralların TAMAMINI (sonradan eklenenler dahil) tek tek kontrol et. Varsayım, peşin hüküm, gereksiz uzunluk, doğrulanmamış iddia veya kapsam aşımı varsa göndermeden düzelt; iç kontrolünü kullanıcıya dökme.\n\n" + clean;
}

module.exports = { evaluate, adaptAntigravityEvent, buildRuleReminder, isRevokeCommand, isTaskCompleted, hasGoMarker, approvalRoute };
