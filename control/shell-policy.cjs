"use strict";
// Shared visible shell-effect checks. These are not an OS sandbox.
const { inspectPowerShell } = require("./powershell-effects.cjs");
const { inspectBash, inspectBashJobs, gitRead, gitPush } = require("./bash-effects.cjs");
const { normalRepoAddition } = require("./targets.cjs");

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
  const mutates = /\b(?:Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Copy-Item|mkdir|rmdir|rm|mv|cp|del|ren|writeFileSync|writeFile|write_text|write_bytes|unlink)\b|(?<!>)>{1,2}(?![=>]|&(?:\d+|-)(?=$|[\s;|&)]))/i.test(normalized);
  if (!mutates) return false;
  const tokens = normalized.toLowerCase().split(/["'\s;|()<>=]+/).flatMap(s=>s.split("/"));
  return tokens.includes("brands") || tokens.includes("playbooks") || tokens.includes("knowledge") || tokens.includes("wiki") ||
    normalized.toLowerCase().includes(".agents/skills") || normalized.toLowerCase().includes("ai brain");
}

function patchPaths(input) {
  const patch = input?.command ?? input?.patch ?? input?.patch_text;
  if (typeof patch !== "string") return [];
  return [...patch.matchAll(/^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/gm)]
    .map(([, operation, path]) => ({ operation, path: path.trim() }));
}

function writePaths(name, input) {
  if (!input || typeof input !== "object") return [];
  if (name === "apply_patch") return patchPaths(input).map(entry => entry.path);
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
  const mutation=/\b(?:writeFileSync|writeFile|write_text|write_bytes|WriteAllText|WriteAllBytes|Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Copy-Item|mkdir|rmdir|rm|mv|cp|del|ren|unlink|chmod|chown|tee|truncate|Set-Item|Set-Variable|Invoke-Expression|iex|eval|exec|apply_patch|git\s+(?:config|checkout|switch|reset|clean|add|commit|push|pull|merge|rebase))\b|(?:^|\s)(?:--out(?:put)?(?:-dir|-file)?|--dest(?:ination)?|-o)(?:\s|=)|(?<!>)>{1,2}(?![=>]|&(?:\d+|-)(?=$|[\s;|&)]))|\bopen\s*\([^\r\n]*?['"][wax][b+t]*['"]|(?:^|\s)sed\s+[^\r\n]*?(?:-i|--in-place)|\bfind\b[^\r\n]*?(?:-delete|-exec|-fprint)|\b(?:rg|grep)\b[^\r\n]*?(?:--pre(?:=|\s)|--exec(?:=|\s))|\.(?:Delete|Replace|MoveTo|CopyTo|WriteAllText|WriteAllBytes|Create|AppendText|SetLength)\s*\(/i.test(normalized);
  if(mutation)for (const item of policy.protected) {
    const escaped = item.split(".").join("\\.");
    if (new RegExp("(?:^|[^a-z0-9_.-])" + escaped + "(?:$|[^a-z0-9_.-])", "i").test(normalized))
      return effectRetry("Komutun metninde korunan bir yol ve yazma belirtisi birlikte bulunuyor; gerçek hedef ayrıştırılamadı.");
  }
  if (/\bwiki\.py["']?\s+index(?:\s|$)/i.test(normalized))return "Wiki indeksini kalıcı değiştirmek için özel onay gerekli.";
  if (!scopes.includes("memory") && explicitPersistentShellWrite(normalized, policy)) return effectRetry("Kalıcı yol ile yazma belirtisi birlikte bulundu; gerçek hedef ayrıştırılamadı.");
  if (mutation && !scopes.includes("memory") && /(?:^|[\/\s"'=])(?:memory|memories|learned|learning)(?:[\/\s"'=]|$)/i.test(normalized))
    return effectRetry("Kalıcı yol ile yazma belirtisi birlikte bulundu; gerçek hedef ayrıştırılamadı.");
  if (!scopes.includes("web") && /(?:\b(?:https?|ftp):\/\/|\b(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|rclone|gwscli|ssh|scp)\b|\b(?:git\s+(?:fetch|pull|push|clone)|(?:npm|pnpm|yarn)\s+(?:install|add|publish)|pip(?:3)?\s+install)\b)/i.test(command))
    return "Açık ağ işlemi için ayrı web yetkisi gerekir.";
  const jobs=shellName==="PowerShell"?null:inspectBashJobs(command);
  if(jobs?.reason)return jobs.reason;
  if(!jobs?.handled){
  let quote = "", escaped = false;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (escaped) { escaped = false; continue; }
    if (ch === "\\" && quote !== "'") { escaped = true; continue; }
    if (quote) { if (ch === quote) quote = ""; continue; }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === "&" && command[i + 1] === "&") { i++; continue; }
    if (ch === "&" && command[i - 1] !== ">" && command[i + 1] !== ">") {
      if ((shellName === "PowerShell" || shellName === "run_command") && isLiteralPowerShellInvocation(command, i)) continue;
      return "Arka plan veya dolaylı kabuk işlemi yetkilendirilmedi.";
    }
  }
  }
  // Preserve explicit detach checks even in opaque launcher commands, but
  // don't mistake inert heredoc text for a shell process.
  if (/\b(?:nohup|disown|Start-Job|Start-Process|setsid)\b/i.test(jobs?.syntax??command)) return "Arka plan işlemi yetkilendirilmedi.";
  return null;
}

// Distinguish recoverable working-directory ambiguity from an explicit
// special effect. Do not request a user decision for an agent-correctable
// launch location. The native sandbox remains the real access boundary.
function effectRetry(detail){
  return {kind:"retry-effect",message:"İşlem biçimi düzeltmesi: "+detail+" Kullanıcıdan varsayımsal onay isteme. Normal işi ayrı, açık giriş/çıkış hedefli çağrılarla yetkili proje veya geçici dizinde yap. Gerçek kalıcı yazma amaçlanıyorsa açık hedefli özel işlem olarak onaya sun."};
}
function workspaceRetry(at){
  return {kind:"retry-workdir",message:"Çalışma dizini düzeltmesi: "+String(at??"belirsiz").slice(0,180)+". Kullanıcıdan onay isteme. Aynı yetkili normal işlemi proje veya geçici görev klasöründen yeniden dene; kaynakları mutlak yolla belirt. Gerçek kalıcı değişiklik amaçlanıyorsa hedefi gizleme, açık yazma işlemi olarak onaya sun."};
}
function optionRole(flag){
  const name=String(flag??"").toLowerCase().replace(/_/g,"-");
  if(/^--(?:out|output|dest|destination|save|target|export|scratch|cache|log|result|write|report)(?:-(?:file|dir|directory|path|folder|to|root))?$/.test(name)||name==="-o")return "write";
  if(/^--(?:ref|refs|reference|references|input|source|font|fonts|asset|assets|template)(?:-(?:file|dir|directory|path))?$/.test(name))return "read";
  if(/^--(?:query|list-values|search|prompt|text|title|name|description|tagline|sector|audience|attributes|competitors|sentence|nav|cta)$/.test(name))return "text";
  return "other";
}
const isWriteOption=flag=>optionRole(flag)==="write";
function explicitShellViolation(command, scopes, policy, shellName, cwd, environment, targets, verifyReadOnlyScript, repoEntryExists, repoEntryIgnored, strictRepoWrites=false) {
  if (typeof command !== "string" || !command.trim()) return "Komut doğrulanamadı.";
  const ps = shellName === "PowerShell" ||
    /(?:^|[;\r\n])\s*(?:Set-Location|Get-ChildItem|Get-Content|Copy-Item|Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Rename-Item|Test-Path|Select-String|Where-Object|ForEach-Object|Expand-Archive|Compress-Archive|Measure-Object|Resolve-Path)\b/i.test(command) ||
    /(?:^|[;\r\n])\s*&\s+['"][^'"\r\n$()]+\.exe['"]/i.test(command) ||
    /\$env:[a-z_]/i.test(command);
  const checks={
    rooted:!!targets,
    gitRead, gitPush, optionRole, isWriteOption, retryWorkdir:workspaceRetry,
    // A command that modifies preload settings cannot inherit this contract.
    readOnlyScript:typeof verifyReadOnlyScript==="function"&&!/\bNODE_OPTIONS\b/i.test(command)?verifyReadOnlyScript:()=>false,
    rootTarget:p=>!!targets&&targets.isRoot(p),
    repoWrite:p=>strictRepoWrites&&!!targets?.inRepo(p)&&!targets.paths(p,undefined,false).every(x=>repoEntryIgnored?.(x)===true),
    repoEntry:(p,operation)=>{
      if(!targets?.inRepo(p))return null;
      if(strictRepoWrites&&!targets.paths(p,undefined,false).every(x=>repoEntryIgnored?.(x)===true))return {kind:"repo-entry",message:"Repo yazımı için onaylı repo düzenleme kapsamı gerekir: "+p};
      if(typeof repoEntryExists!=="function")return null;
      if(targets.protected(p)||targets.persistent(p))return {kind:"protected-repo-entry",message:"bu çağrı yapılmadı. Korunan veya kalıcı repo hedefi açık izin olmadan değiştirilemez: "+p};
      if(operation==="add"&&normalRepoAddition(p,targets))return null;
      const candidates=targets.paths(p,undefined,false);
      const changed=operation==="add"?candidates.every(p=>repoEntryExists(p)===false):candidates.some(p=>repoEntryExists(p)===true);
      return changed&&!candidates.every(p=>repoEntryIgnored?.(p)===true)
        ?{kind:"repo-entry",message:"Repo dosyası ekleme, silme veya taşıma: "+p}:null;
    },
    unresolved:p=>!!targets&&!targets.paths(p).length,
    protected:p=>targets?targets.protected(p):matchesProtected(pathParts(p),policy.protected),
    persistent:p=>!scopes.includes("memory")&&(targets?targets.persistent(p):isPersistentPath(p,policy)),
    legacy:part=>legacyShellViolation(part,scopes,policy,"PowerShell"),
    legacyBash:part=>legacyShellViolation(part,scopes,policy,shellName)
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
  const legacy=legacyShellViolation(command,scopes,policy,ps?"PowerShell":shellName);
  if(legacy)return legacy;
  // Opaque scripts/compound shell syntax in a protected directory may have
  // implicit relative effects. Recover by moving the launch, not by asking
  // the user to grant blanket access to that directory.
  if(cwd&&(checks.protected(cwd)||checks.persistent(cwd)||checks.unresolved(cwd)))return workspaceRetry(cwd);
  return null;
}

module.exports = { isLiteralReadCommand, explicitShellViolation, patchPaths, writePaths, pathParts, matchesProtected, isPersistentPath };
