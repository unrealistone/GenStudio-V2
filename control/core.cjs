const { inspectPowerShell } = require("./powershell-effects.cjs");
const { inspectBash, gitRead } = require("./bash-effects.cjs");
const { nativeRegistered, explicitEffect, antigravityMcp } = require("./native-effects.cjs");
const { makeTargets }=require("./targets.cjs");
const { verifiedCost }=require("./costs.cjs");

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
  if (platform === "claude" && type === "PreSkillShellCommand") return "local";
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

// Browser wrappers are not permissions in their own right. Classify the
// actual operation, using exact server names and inspecting every batch item.
function browserTool(name, policy) {
  if(typeof name!=="string"||!policy.browserTools)return null;
  const prefix=policy.browserTools.serverPrefixes.find(p=>name.startsWith(p));
  return prefix?name.slice(prefix.length):null;
}
function browserViolation(action,input,policy,inBatch=false) {
  const config=policy.browserTools;
  const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  if(!object(input))return "Tarayıcı girdisi doğrulanamadı.";
  if(action===config.batch){
    if(inBatch)return "İç içe tarayıcı paketi doğrulanamadı.";
    const actions=input.actions;
    if(!Array.isArray(actions)||!actions.length||actions.length>500||
       Object.keys(input).some(k=>!["actions","tabId","tab_id"].includes(k)))
      return "Tarayıcı paketi doğrulanamadı.";
    for(let i=0;i<actions.length;i++){
      const item=actions[i];
      if(!object(item)||typeof item.name!=="string"||
         Object.keys(item).some(k=>!["name","input","params"].includes(k))||
         (Object.hasOwn(item,"input")===Object.hasOwn(item,"params")))
        return "Tarayıcı paketi "+(i+1)+". adım doğrulanamadı.";
      const problem=browserViolation(item.name,item.input??item.params,policy,true);
      if(problem)return "Tarayıcı paketi "+(i+1)+". adım ("+item.name+"): "+problem;
    }
    return null;
  }
  // No file output, privilege changes, embedded code or action dispatch
  // through a secondary input field in these read/navigation operations.
  if(Object.entries(input).some(([k,v])=>
      /^(?:save_to_disk|saveToDisk|save_path|savePath|output_path|outputPath|file_path|filePath|download|upload|javascript|code|script|actions|params|bypassPermissions|dangerouslyDisableSandbox|BypassSandbox)$/i.test(k)&&v!==false&&v!==null))
    return "Dosya, kod veya ek işlem için özel onay gerekli.";
  if(action===config.computer){
    if(typeof input.action!=="string"||!config.computerActions.includes(input.action))
      return "Tarayıcı etkileşimi için özel onay gerekli: "+String(input.action??"(bilinmiyor)");
    // Provider validates ordinary gesture parameters. Explicit nested
    // dispatch, file output and script effects remain guarded above.
    if(Object.values(input).some(v=>v&&typeof v==="object"&&!Array.isArray(v)))
      return "Tarayıcı ek işlem nesnesi doğrulanamadı.";
    return null;
  }
  if(config.navigation.includes(action)){
    // The existing single-call navigate tool accepts the provider's schema;
    // for a batch require an explicit ordinary navigation target.
    if(input.url===undefined&&!inBatch)return null;
    if(typeof input.url!=="string"||!(/^(?:https?:\/\/|about:blank$)/i.test(input.url)||["back","forward"].includes(input.url.toLowerCase())))
      return "Tarayıcı hedefi normal web gezinmesi olarak doğrulanamadı.";
    return null;
  }
  if(config.read.includes(action)){
    if(Object.hasOwn(input,"action"))return "Ek tarayıcı işlemi doğrulanamadı.";
    return null;
  }
  if(config.interaction.includes(action))return null;
  return "Doğrulanmamış veya özel tarayıcı işlemi: "+action;
}
function toolCategory(name, policy) {
  if (typeof name !== "string") return null;
  const matches = Object.entries(policy.tools).filter(([, names]) => names.includes(name));
  // Ambiguous exact entries fail closed. An explicit entry always wins.
  if (matches.length) return matches.length === 1 ? matches[0][0] : null;
  const browser=browserTool(name,policy);
  if(browser!==null){
    const config=policy.browserTools;
    return config.read.includes(browser)||config.navigation.includes(browser)||config.interaction.includes(browser)||[config.batch,config.computer].includes(browser)?"web":null;
  }
  const m = /^mcp__([a-z0-9_-]+?)__([a-z][a-z0-9_]*)$/i.exec(name);
  if (!m) return null;
  const server = m[1].toLowerCase(), action = m[2].toLowerCase();
  // Read-only family matching is restricted to named Premiere servers.
  // Do not infer safety from get/list/inspect on other MCP servers, or
  // auto-approve combined read-and-mutate operations.
  const mutating = /(?:^|_)(?:delete|remove|erase|destroy|publish|upload|send|purchase|buy|pay|charge|write|save|create|update|set|modify|execute|run|reset|overwrite|commit|push|install|remember|forget)(?:_|$)/;
  if (mutating.test(action)) return null;
  for (const family of policy.readOnlyToolFamilies ?? []) {
    if (family.serverNames.includes(server) && family.toolPrefixes.some(p=>action.startsWith(p) && action.length>p.length)) return "read";
  }
  return null;
}

function stripWorktreeContainer(p) {
  const normalized = p.replace(/\\/g, "/");
  if (/(?:^|\/)\.\.(?:\/|$)/.test(normalized)) return normalized;
  return normalized.replace(/(^|\/)\.claude\/worktrees\/[a-z0-9_-][a-z0-9_.-]*(?=\/)/gi, "$1");
}
function pathParts(p) {
  return stripWorktreeContainer(p).toLowerCase().split("/").filter(x => x && x !== ".");
}
function shellCheckPath(command) {
  // Only a literal initial cd into a worktree is stripped. The worktree
  // directory itself remains protected from modification/deletion.
  if (/(?:^|[\/\s"'])\.\.(?:\/|[\s"']|$)/.test(command)) return command;
  const withoutCd = command.replace(/^(?:cd|Set-Location)\s+(?:"[^"\r\n]+\/\.claude\/worktrees\/[^\/"\r\n]+"|'[^'\r\n]+\/\.claude\/worktrees\/[^\/'\r\n]+'|[^\s;&|<>]+\/\.claude\/worktrees\/[^\/\s;&|<>]+)\s*(?:&&|;|$)/i,"");
  return stripWorktreeContainer(withoutCd);
}
function isLiteralReadCommand(command) {
  // No substitutions, redirection, shell composition or execution/output
  // options in this read-only exception. Native policies still apply.
  if (/[;&|<>\x60$\r\n()]/.test(command)) return false;
  if (/(?:^|\s)(?:--exec|--output|--ext-diff|--textconv|--open-files-in-pager|--pre|--pre-glob|--glob-file|--pager|--no-index|-O|-o|-L|-FollowSymlink)(?=\s|=|$)/i.test(command)) return false;
  return /^(?:cat|head|tail|ls|dir|type|Get-Content|Get-Item|Get-ChildItem|Test-Path|Select-String|grep|rg|git\s+(?:status|diff|log|show|ls-files|rev-parse))\s+/i.test(command.trim());
}
function maskSkillScriptOperand(command, shellName) {
  // Existing scripts in installed/project skills are execution inputs,
  // not write targets. The same applies to Claude plugin skill bundles.
  // Do not mask other arguments or an arbitrary command mentioning a skill.
  const s=command.replace(/\\/g,"/");
  if (/[<>\x60$()\r\n;&|]/.test(s.replace(/^\s*&\s+/,""))) return s;
  const re=/^(\s*(?:&\s+)?(?:"[^"]+"|'[^']+'|[^\s"']+)\s+(?:(?:-u|-B|-I|-s|-S|-NoProfile|-NonInteractive|-File)\s+)*)(?:"([^"]+)"|'([^']+)'|([^\s"']+))(?=\s|$)/i;
  const match=re.exec(s);
  if (!match) return s;
  const launcher=match[1].trim().replace(/^&\s+/,"").match(/^(?:"([^"]+)"|'([^']+)'|([^\s"']+))/);
  if (!launcher) return s;
  const exe=(launcher[1]??launcher[2]??launcher[3]).split("/").pop().toLowerCase().replace(/\.exe$/,"");
  const script=match[2]??match[3]??match[4];
  if (!/^(?:python(?:[23](?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell)$/.test(exe)) return s;
  // The path must be an actual skill entry, not a file in a similarly
  // named directory, a hidden rule file, traversal or a settings path.
  if (/(?:^|\/)\.\.(?:\/|$)/.test(script)||/[<>:*?"|]/.test(script.replace(/^[a-z]:/i,""))) return s;
  const skill=/(?:^|\/)(?:\.claude\/(?:skills\/|plugins\/(?:cache|marketplaces)\/[^:\r\n]+?\/skills\/)|\.agents\/skills\/)([^\/]+)\/(.+)$/i.exec(script);
  if (!skill || !/^[a-z0-9_.-]+$/i.test(skill[1])) return s;
  const file=skill[2];
  if (!/^[a-z0-9_./ -]+\.(?:py|js|cjs|mjs|sh|ps1)$/i.test(file)) return s;
  if (/(?:^|\/)(?:\.[^/]+|control|memory|memories|learned|learning|knowledge|wiki|brands|playbooks)(?:\/|$)/i.test(file)) return s;
  if (/^(?:python(?:[23](?:\.\d+)?)?|py)$/.test(exe) && !/\.py$/i.test(file)) return s;
  if (exe==="node" && !/\.(?:js|cjs|mjs)$/i.test(file)) return s;
  if (["bash","sh"].includes(exe)&& !/\.sh$/i.test(file)) return s;
  if (["pwsh","powershell"].includes(exe)&&(!/\.ps1$/i.test(file)||!/\s-File\s*$/i.test(match[1]))) return s;
  if (/^\s*&/.test(s) && shellName!=="PowerShell") return s;
  const tail=s.slice(match[0].length);
  // The exception is only for the interpreter's input script. A skill
  // path passed as an output argument, an edit/delete, inline code or a
  // command chain is still examined by the existing guards.
  return match[1]+"<skill-input>"+tail;
}
function maskSequentialSkillOperands(command, shellName) {
  const s=command.replace(/\\/g,"/");
  if (/[\x60$<>]/.test(s)) return s;
  const segments=[];
  let start=0, quote="";
  for(let i=0;i<s.length;i++){
    const ch=s[i];
    if(quote){
      if(ch===quote) quote="";
      continue;
    }
    if(ch==="'"||ch==='"'){quote=ch;continue;}
    if(ch==="("||ch===")"||ch==="{"||ch==="}"||ch==="|")return s;
    const separator=ch===";"||ch==="\n"?1:ch==="&"&&s[i+1]==="&"?2:0;
    if(separator){
      segments.push(maskSkillScriptOperand(s.slice(start,i),shellName),s.slice(i,i+separator));
      i+=separator-1;
      start=i+1;
    }
  }
  if(quote)return s;
  return segments.join("")+maskSkillScriptOperand(s.slice(start),shellName);
}
function explicitSkillOutputViolation(command, policy) {
  // Only test explicit destination options, so reading a brand or wiki as
  // an input does not become a permanent-write approval. Existing generic
  // shell protections continue to cover other visible writes.
  const options=/(?:^|\s)(?:--(?:out|output|output-file|output-dir|dest|destination|save|save-to|target)|-o)(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/gi;
  for(const m of command.matchAll(options)){
    const p=m[1]??m[2]??m[3];
    if(matchesProtected(pathParts(p),policy.protected)||isPersistentPath(p,policy)||pathParts(p).includes(".."))return true;
  }
  return false;
}
function isLiteralPowerShellInvocation(command, i) {
  const before = command.slice(0,i).trimEnd();
  if (before && !before.endsWith(";")) return false;
  return /^\s*(?:'[^'\r\n$()]+\.exe'|"[^"\r\n$()]+\.exe"|[a-z0-9_.:/\\-]+)(?=\s|$)/i.test(command.slice(i+1));
}
function isSimpleTemporaryCleanup(command) {
  const normalized = command.replace(/\\/g,"/").trim().replace(/^mkdir\s+-p\s+(?:work|tmp|temp|\.cache)\s*&&\s*/i,"");
  return /^(?:rm(?:\s+-f)?|Remove-Item(?:\s+-LiteralPath)?)\s+(?:"(?:\.\/)?(?:work|tmp|temp|\.cache)\/[a-z0-9_.\/ -]+\.[a-z0-9]+"|'(?:\.\/)?(?:work|tmp|temp|\.cache)\/[a-z0-9_.\/ -]+\.[a-z0-9]+'|(?:\.\/)?(?:work|tmp|temp|\.cache)\/[a-z0-9_.\/-]+\.[a-z0-9]+)$/i.test(normalized)
    && !/(?:^|\/)\.\.(?:\/|$)/.test(normalized) && !/[\r\n;&|<>\x60$*?]/.test(normalized);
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
function legacyShellViolation(command, scopes, policy, shellName) {
  if (typeof command !== "string" || !command.trim()) return "Komut doğrulanamadı.";
  const masked = maskSequentialSkillOperands(command,shellName);
  const normalized = shellCheckPath(masked);
  if(masked.includes("<skill-input>") && explicitSkillOutputViolation(command.replace(/\\/g,"/"),policy))
    return "Skill çıktısının korunan veya kalıcı kayıt hedefine yazılması için özel onay gerekli.";
  const repoCheck = /^(?:node(?:\.exe)?\s+(?:\.\/)?control\/(?:test|sync-rules)\.cjs|git\s+(?:status(?:\s+(?:-sb|--short))?|diff(?:\s+--stat)?|log(?:\s+-1)?(?:\s+--oneline)?))$/i.test(normalized.trim());
  if (repoCheck || isLiteralReadCommand(command)) return null;
  for (const item of policy.protected) {
    const escaped = item.split(".").join("\\.");
    if (new RegExp("(?:^|[^a-z0-9_.-])" + escaped + "(?:$|[^a-z0-9_.-])", "i").test(normalized))
      return "Korunan dosya veya ayar yolu için özel onay gerekli; yalnız mevcut skill betiğinin normal çalıştırılması ve salt okuma istisnadır.";
  }
  if (!scopes.includes("memory") && explicitPersistentShellWrite(normalized, policy)) return "Kalıcı bilgi veya yetenek değişikliği için ayrı kalıcı kayıt yetkisi gerekir.";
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
    if (ch === "&" && command[i - 1] !== ">" && command[i + 1] !== ">") {
      if (shellName === "PowerShell" && isLiteralPowerShellInvocation(command, i)) continue;
      return "Arka plan veya dolaylı kabuk işlemi yetkilendirilmedi.";
    }
  }
  if (/\b(?:nohup|disown|Start-Job|Start-Process|setsid)\b/i.test(command)) return "Arka plan işlemi yetkilendirilmedi.";
  return null;
}

function explicitShellViolation(command, scopes, policy, shellName, cwd, environment, targets) {
  if (typeof command !== "string" || !command.trim()) return "Komut doğrulanamadı.";
  const ps = shellName === "PowerShell" ||
    /(?:^|[;\r\n])\s*(?:Set-Location|Get-ChildItem|Get-Content|Copy-Item|Set-Content|Test-Path|Where-Object|ForEach-Object)\b/i.test(command) ||
    /\$env:[a-z_]/i.test(command);
  const checks={
    rooted:!!targets,
    gitRead,
    rootTarget:p=>!!targets&&targets.isRoot(p),
    unresolved:p=>!!targets&&!targets.paths(p).length,
    protected:p=>targets?targets.protected(p):matchesProtected(pathParts(p),policy.protected),
    persistent:p=>!scopes.includes("memory")&&(targets?targets.persistent(p):isPersistentPath(p,policy)),
    legacy:part=>legacyShellViolation(part,scopes,policy,"PowerShell")
  };
  if (ps) {
    const result=inspectPowerShell(command,checks,cwd,environment);
    if(result.handled)return result.reason;
  }
  if(!ps){
    const result=inspectBash(command,checks,cwd,environment);
    if(result.handled)return result.reason;
  }
  // Unresolved sensitive references still need review. Ordinary calls are
  // passed to the platform, never positively auto-approved by GenStudio.
  return legacyShellViolation(command,scopes,policy,shellName);
}

function evaluate(event, state, policy, platform, options={}) {
  const empty = { pending: [], active: null };
  const deny = (reason, next = state) => ({ allow: false, reason, state: next });
  const ask = reason => ({ allow: false, ask: true, reason, state });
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
    if (event.source === "policy_settings") return allow();
    return deny("Yapılandırma yeniden yüklenmedi; onaylı değişiklik için oturumu yeniden başlat.");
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
  const name = type === "PreSkillShellCommand" ? (event.tool_name === "PowerShell" ? "PowerShell" : "Bash") : event.tool_name;
  let category = toolCategory(name, policy);
  if(typeof name!=="string"||!name.trim())return deny("Araç kimliği doğrulanamadı.");
  const scopes = state.active.scopes;
  const input = event.tool_input ?? {};
  const cwd=input.cwd??input.workdir??input.WorkingDirectory??event.cwd??options.repoRoot;
  const targets=options.repoRoot?makeTargets({root:options.repoRoot,cwd,home:options.home,brain:options.brain,canonical:options.canonical}):null;
  const protectedTarget=p=>targets?targets.protected(p):matchesProtected(pathParts(p),policy.protected);
  const persistentTarget=p=>targets?targets.persistent(p):isPersistentPath(p,policy);
  // Only a provider-recorded child of this active task can receive
  // internal task messages. External targets still require user approval.
  if(category==="message"){
    const to=input.to??input.recipient??input.Recipient??input.agent_id??input.id??input.target;
    if(typeof to==="string"&&(Object.hasOwn(state.active.children??{},to)||options.internalRecipient===to))category="delegate";
  }
  const agMcp=platform==="antigravity"?antigravityMcp({...event,tool_name:name,tool_input:input},options.antigravityMcp):null;
  const includedImage=platform==="antigravity"&&name==="generate_image"&&
    typeof event.tool_use_id==="string"&&event.tool_use_id&&
    verifiedCost(options.costRecords,"antigravity-native","generate_image",options.now);
  if(category==="metered"){
    if(!includedImage)return ask("Görsel üretim maliyeti doğrulanmalı. Yalnız mevcut kotaya dahilse ve AI Credit Overages = Never (API faturası yok) ise onayla. Her görselde sormamak için kullanıcı terminalinde node control/costs.cjs --confirm-antigravity çalıştırılabilir.");
    if(typeof input.ImageName!=="string"||!input.ImageName.trim()||input.ImageName.length>128||/[\\/:*?"<>|\x00-\x1f]/.test(input.ImageName)||input.ImageName.includes("..")||/[. ]$/.test(input.ImageName)||(/\.[^.]+$/.test(input.ImageName)&&!/\.(?:png|jpe?g|webp|gif|bmp|tiff?)$/i.test(input.ImageName)))return ask("Görsel çıktı adı doğrulanamadı.");
    if(Object.keys(input).some(k=>!["Prompt","ImageName","ImagePaths"].includes(k)))return ask("Görsel üretim girdileri doğrulanamadı.");
    category="work";
  }
  if(category&&!(scopes.includes(category) || (category === "read" && scopes.includes("work")))) return ask("Bu özel işlem için açık onay gerekiyor.");
  if(name==="schedule")return ask("Zamanlanmış/tekrarlı görev ayrı onay gerektirir.");
  const shell=["Bash","PowerShell","exec_command","shell_command","run_command","Shell"].includes(name);
  if(!shell&&browserTool(name,policy)===null&&!policy.directWrites.includes(name)&&category!=="delegate"&&!includedImage){
    const effect=explicitEffect(agMcp?agMcp.tool:name,agMcp?agMcp.args:input,{
      protected:protectedTarget,
      persistent:p=>!scopes.includes("memory")&&persistentTarget(p)
    },category,!!agMcp?.local);
    if(effect)return ask(effect);
  }
  if(!category&&!agMcp&&!nativeRegistered(event,platform))return ask("Aracın kaynağı veya yetkisi doğrulanamadı: "+name);
  const browser=browserTool(name,policy);
  if(browser!==null){
    const violation=browserViolation(browser,input,policy);
    if(violation)return ask(violation);
  }
  if ((input.IsDaemon===true||input.detached===true||input.detach===true)&&category!=="delegate")return ask("Oturum dışına taşan arka plan işlemi için açık onay gerekli.");
  if (["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"].includes(name)) {
    if (input.dangerouslyDisableSandbox === true || input.sandbox_permissions === "require_escalated") return ask("Sandbox dışı komut için açık onay gerekli; platform kısıtları geçerlidir.");
    if (input.BypassSandbox === true) return ask("Sandbox dışı erişim için platform onayı gerekli; web araştırması yetkisiyle ilgisi yok. Kullanıcıya belirtilen proje klasörü ve işlem için onay sun.");
    const violation = explicitShellViolation(input.command ?? input.CommandLine ?? event.command, scopes, policy, name, cwd, options.environment,targets);
    if (violation) return violation === "Komut doğrulanamadı." ? deny(violation) : ask(violation);
  }
  if (policy.directWrites.includes(name)) {
    const paths = writePaths(name, input);
    if (!paths.length) return deny("Yazılacak dosya doğrulanamadı.");
    for (const p of paths) {
      if(targets){
        if(!targets.paths(p).length)return ask("Yazma hedefi doğrulanamadı.");
        if(protectedTarget(p)||targets.isRoot(p))return ask("Kural ve denetim dosyası değişikliği için açık onay gerekli.");
        if(persistentTarget(p)&&!scopes.includes("memory"))return ask("Kalıcı bilgi veya yetenek değişikliği için açık onay gerekli.");
      }else{
        const parts=pathParts(p);
        const relative=!/^(?:[a-z]:[\\/]|[\\/])/i.test(p);
        const scopedPath=relative&&typeof cwd==="string"?cwd+"/"+p:p;
        if(parts.includes("..")||matchesProtected(pathParts(scopedPath),policy.protected)||matchesProtected(parts,policy.protected))return ask("Kural ve denetim dosyası değişikliği için açık onay gerekli.");
        if(isPersistentPath(scopedPath,policy)&&!scopes.includes("memory"))return ask("Kalıcı bilgi veya yetenek değişikliği için açık onay gerekli.");
      }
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
    return { event: { session_id, hook_event_name: "PreToolUse", tool_name: tc.name, tool_input: tc.args ?? {}, tool_use_id: tc.id, turn_id: turnId, cwd: raw.cwd }, skip: false };
  }
  if (name === "Stop") {
    if (["USER_CANCELED", "ERROR", "MAX_INVOCATIONS", "MAX_FORCED_INVOCATIONS", "MAX_TOKEN_BUDGET_EXCEEDED", "TERMINAL_CUSTOM_HOOK"].includes(raw.terminationReason))
      return { event: { session_id, hook_event_name: "Interrupt" }, skip: false };
    return { event: { session_id, hook_event_name: "Stop", last_assistant_message: raw.fullyIdle===false ? "" : (transcriptInfo.lastAssistantMessage ?? "") }, skip: false };
  }
  return { event: { session_id, hook_event_name: name }, skip: false };
}

// Normal calls keep the platform's existing permission mode and hooks.
// GenStudio never returns a positive native permission override.
function claudeToolDecision(){return null;}

module.exports = { evaluate, adaptAntigravityEvent, isRevokeCommand, isTaskCompleted, hasGoMarker, approvalRoute, claudeToolDecision };
