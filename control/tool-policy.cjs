"use strict";
// Evaluate visible effects only after the task gate accepts the event.
const { nativeRegistered, explicitEffect } = require("./native-effects.cjs");
const { noteAttempt } = require("./native-evidence.cjs");
const { makeTargets, normalRepoAddition } = require("./targets.cjs");
const { explicitShellViolation, patchPaths, writePaths, pathParts, matchesProtected, isPersistentPath } = require("./shell-policy.cjs");

// Browser wrappers are not permissions in their own right. Classify the
// actual operation, using exact server names and inspecting every batch item.
function browserTool(name, policy) {
  if(typeof name!=="string"||!policy.browserTools)return null;
  const prefix=policy.browserTools.serverPrefixes.find(p=>name.startsWith(p));
  return prefix?name.slice(prefix.length):null;
}
function browserViolation(action,input,policy,inBatch=false,checks) {
  const config=policy.browserTools;
  const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  if(!object(input))return "Tarayıcı girdisi doğrulanamadı.";
  if(action===config.batch){
    if(inBatch)return "İç içe tarayıcı paketi doğrulanamadı.";
    const actions=input.actions;
    if(!Array.isArray(actions)||!actions.length)
      return "Tarayıcı paketi doğrulanamadı.";
    for(let i=0;i<actions.length;i++){
      const item=actions[i];
      if(!object(item)||typeof item.name!=="string"||
         (Object.hasOwn(item,"input")===Object.hasOwn(item,"params")))
        return "Tarayıcı paketi "+(i+1)+". adım doğrulanamadı.";
      const problem=browserViolation(item.name,item.input??item.params,policy,true,checks);
      if(problem)return "Tarayıcı paketi "+(i+1)+". adım ("+item.name+"): "+problem;
    }
    return null;
  }
  if(/^(?:javascript_tool|shortcuts_execute|file_upload|upload_image|upload)$/.test(action))return "Dışa dosya aktarımı veya dolaylı kod çalıştırma için özel onay gerekli.";
  if(action===config.computer&&typeof input.action!=="string")return "Tarayıcı işlemi doğrulanamadı.";
  if(config.navigation.includes(action)&&typeof input.url==="string"&&/^javascript:/i.test(input.url))return "Tarayıcı kod çalıştırması için özel onay gerekli.";
  if(checks){
    const problem=explicitEffect(action,input,checks,"web");
    if(problem)return problem;
  }
  return null;
}

// One approval for the whole task, in plain words (RULES.md madde 1: onay yalnız özel işlemde, gerekçesiyle).
const GRANT_REASON="Repo yazımı, commit ve yetkili push için gerçek kullanıcının oturumluk -repo yetkisi gerekir. Görev kapsamındaki diğer işlemler mevcut -go ile yürütülür; ayrı görev onayı istenmez. Platform güvenlik sınırları korunur.";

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

// Kuralları, denetimi ve maliyet kilidini taşıyan dosyalar (repo içi serbestliğin istisnası).
function controlSensitive(p,targets){
  return targets.paths(p).some(v=>/(?:^|\/)(?:rules|claude|agents)\.md$/.test(v)||/(?:^|\/)\.claude\/settings(?:\.local)?\.json$/.test(v)||/(?:^|\/)tools\/cost_guard\.py$/.test(v))||targets.inControl(p);
}

function evaluateTool(event, state, policy, platform, options={}) {
  const type=event.hook_event_name;
  const deny=reason=>({allow:false,reason,state});
  const ask=(reason,approvalKind="unverified")=>({allow:false,ask:true,approvalKind,reason,state});
  const allow=()=>({allow:true,state,context:""});
  const name = type === "PreSkillShellCommand" ? (event.tool_name === "PowerShell" ? "PowerShell" : "Bash") : event.tool_name;
  let category = toolCategory(name, policy);
  if(typeof name!=="string"||!name.trim())return deny("Araç kimliği doğrulanamadı.");
  const scopes = state.active.scopes;
  const input = event.tool_input ?? {};
  const cwd=[input.cwd,input.workdir,input.WorkingDirectory,event.cwd,options.repoRoot].find(p=>typeof p==="string"&&p.trim());
  // Task-scoped repo grant: asked once (first grantable special call), then valid until the task ends.
  const repoGranted=(state.repoUnlocked===true||(!options.runtime&&state.active.repoGrant===true))&&state.active.learningMode!=="review"&&!event.delegated&&!(typeof event.agent_id==="string"&&Object.hasOwn(state.active.children??{},event.agent_id));
  // Implicit permission for ordinary repo topology/push is not permission
  // to edit rules, shared learning, or the enforcement mechanisms.
  const sensitiveRepoGranted=state.repoUnlocked===true&&state.active.learningMode!=="review"&&!event.delegated&&!(typeof event.agent_id==="string"&&Object.hasOwn(state.active.children??{},event.agent_id));
  const targetOptions={root:options.repoRoot,cwd,home:options.home,brain:options.brain,canonical:options.canonical,learningReview:state.active.learningMode==="review"};
  const targets=options.repoRoot?makeTargets({...targetOptions,repoGrant:sensitiveRepoGranted}):null;
  if(options.runtime&&targets&&state.active.production?.native_host){
    const baseProtected=targets.protected;
    const productionProtected=require("./phase-contract.cjs").protectedTarget;
    targets.protected=(p,at)=>baseProtected(p,at)||productionProtected(state.active.production,targets,p,at);
  }
  // A protected/persistent path is grantable when it lies inside the repo (outside it, the grant does not apply).
  const grantable=p=>!!targets&&!repoGranted&&state.active.learningMode!=="review"&&targets.inRepo(p)&&!targets.isRoot(p)&&!targets.protected(p)&&!targets.persistent(p);
  const protectedTarget=p=>targets?targets.protected(p):matchesProtected(pathParts(p),policy.protected);
  const persistentTarget=p=>targets?targets.persistent(p):isPersistentPath(p,policy);
  // Only a provider-recorded child of this active task can receive
  // internal task messages. External targets still require user approval.
  if(category==="message"){
    const to=input.to??input.recipient??input.Recipient??input.agent_id??input.id??input.target;
    if(typeof to==="string"&&(Object.hasOwn(state.active.children??{},to)||options.internalRecipient===to))category="delegate";
  }
  // Scope/discovery must be evaluated before ANY special approval route can return.
  const discoveryDeny=options.discoveryGate===true?require("./audit.cjs").gate(name,category,input,state.active.ledger,policy.directWrites):null;
  if(discoveryDeny)return deny(discoveryDeny);
  const native=nativeRegistered(event,platform);
  if(category==="message"||category==="memory")return ask("Bu özel işlem için açık onay gerekiyor.","special");
  // Keep old category names only as compatibility metadata. Native
  // dispatch is independent of a GenStudio catalog.
  const source=event.mcp_server?.source;
  if(typeof source==="string"&&["unknown","untrusted","unverified"].includes(source.toLowerCase()))
    return ask("Platform aracı doğrulanmamış kaynak olarak bildirdi: "+name);
  if(!category&&!native)return ask("Araç çağrısının platform kimliği eksik: "+name);
  const shell=["Bash","PowerShell","exec_command","shell_command","run_command","Shell"].includes(name);
  const browser=browserTool(name,policy);
  const paid=require("./paid-intent.cjs");
  const provider=paid.nativePaidProvider(name,input,platform);
  const nativePaid=paid.paidFlag(input);
  // A named, user-requested paid operation needs no duplicate approval. This
  // is one native invocation per provider, not permission to buy credits.
  const paidAllowed=options.runtime===true&&nativePaid&&!!provider&&paid.permitsPaid(state.active,provider)&&!(state.active.paidNativeUsed??[]).includes(provider)&&!event.delegated;
  const effectChecks={protected:protectedTarget,persistent:p=>!scopes.includes("memory")&&persistentTarget(p),paidAllowed};
  if(browser!==null){
    const violation=browserViolation(browser,input,policy,false,effectChecks);
    if(violation)return ask(violation);
  }else if(!shell&&!policy.directWrites.includes(name)){
    const effect=explicitEffect(name,input,effectChecks,category,category==="delegate"&&policy.tools.message.includes(name));
    if(effect){
      if(targets&&/^Korunan veya kalıcı hedef.*?: /.test(effect)){const p=effect.slice(effect.indexOf(": ")+2);if(targets.inRepo(p)||targets.internal(p))return deny("Korunan hedef bu görev yetkisiyle değiştirilemez.");}
      return ask(effect,/^Korunan veya kalıcı hedef/.test(effect)||(options.runtime===true&&native&&nativePaid&&effect.startsWith("Ek ücret veya kredi isteği"))?"special":"unverified");
    }
  }
  if ((input.IsDaemon===true||input.detached===true||input.detach===true)&&category!=="delegate")return ask("Oturum dışına taşan arka plan işlemi için açık onay gerekli.");
  if (shell) {
    if (input.dangerouslyDisableSandbox === true || input.sandbox_permissions === "require_escalated") return ask("Sandbox dışı komut için açık onay gerekli; platform kısıtları geçerlidir.");
    const nativeSandbox = platform === "antigravity" && name === "run_command" && native && input.BypassSandbox === true;
    if (input.BypassSandbox === true && !nativeSandbox) return ask("Sandbox dışı erişim için platform onayı gerekli; web araştırması yetkisiyle ilgisi yok. Kullanıcıya belirtilen proje klasörü ve işlem için onay sun.");
    const command = input.command ?? input.CommandLine ?? event.command;
    // A user-approved repo maintenance grant covers non-forced publication
    // of the current branch and explicit publication to main, in this repo.
    // Other destinations, force, flags and chained commands remain exceptional.
    const pushForm=/^\s*git\s+push\s+(?:(?:-u|--set-upstream)\s+)?origin\s+([A-Za-z0-9._\/-]+|HEAD:main)\s*$/.exec(String(command??""));
    const pushOk=!!pushForm&&!!targets?.isRoot(cwd)&&typeof options.workBranch==="string"&&!!options.workBranch&&(pushForm[1]===options.workBranch||pushForm[1]==="main"||pushForm[1]==="HEAD:main");
    if(pushOk&&!repoGranted)return {...ask(GRANT_REASON+" Şu an: repo push ("+pushForm[1]+").","special"),grantable:true};
    const found = pushOk?null:explicitShellViolation(command, scopes, policy, name, cwd, options.environment,targets,options.verifyReadOnlyScript,options.repoEntryExists,options.repoEntryIgnored,options.runtime===true&&!repoGranted);
    const violation = found?.kind==="repo-entry"&&repoGranted?null:found; // repo add/delete/move is inside the task's repo grant
    if (violation?.kind === "protected-repo-entry") return deny(violation.message);
    if (violation?.kind === "repo-entry") return {...ask(GRANT_REASON+" Şu an: "+violation.message,"special"), repoEntryChange:true, grantable:true};
    if(violation?.kind==="retry-workdir"||violation?.kind==="retry-effect")return deny(violation.message);
    if (typeof violation==="string"&&targets&&/^Korunan veya kalıcı.*?: /i.test(violation)) {
      const p=violation.slice(violation.indexOf(": ")+2);
      if(targets.internal(p)||targets.inRepo(p)&&(targets.protected(p)||targets.persistent(p)))return deny("bu çağrı yapılmadı. Korunan repo hedefi için açık repo izni yok.");
    }
    if (violation) return violation === "Komut doğrulanamadı." ? deny(violation) : ask(violation,/^(?:Uzak depoya gönderim|Korunan veya kalıcı|Wiki indeksini|Skill çıktısının korunan)/.test(violation)?"special":"unverified");
  }
  if (policy.directWrites.includes(name)) {
    const paths = writePaths(name, input);
    if (!paths.length) return deny("Yazılacak dosya doğrulanamadı.");
    if (targets) {
      // Kural/denetim/maliyet kilidi: bu dosyalara yalnız kullanıcı bu görevde kendi komutuyla (-repo) kapıyı açtıysa dokunulur.
      // Hibe ya da yeni dosya ekleme yolundan ÖNCE denetlenir; hibe bu kilidi açmaz.
      if(paths.some(p=>targets.internal(p)))return deny("GenStudio ve Git iç durumuna doğrudan yazma yasak.");
      if(options.runtime===true&&!repoGranted&&paths.some(p=>targets.inRepo(p)&&!targets.paths(p,undefined,false).every(candidate=>options.repoEntryIgnored?.(candidate)===true)))return deny("bu çağrı yapılmadı. Repo yazımı için oturumda açık -repo yetkisi yok.");
      if (!sensitiveRepoGranted && paths.some(p => targets.inRepo(p)&&(controlSensitive(p,targets)||targets.protected(p)||targets.persistent(p))))
        return deny("bu çağrı yapılmadı. Kural, denetim, maliyet veya kalıcı bilgi dosyası: bu oturumda açık repo izni yok.");
      const entries = name === "apply_patch" ? patchPaths(input) : [];
      const changes = entries.flatMap((entry, index) => {
        if (entry.operation === "Move to") return [
          {path:entries[index - 1]?.path,operation:"move"},
          {path:entry.path,operation:"move"}
        ];
        if (entry.operation === "Update File") return [];
        return [{path:entry.path,operation:entry.operation === "Add File" ? "add" : "remove"}];
      });
      if (name !== "apply_patch" && typeof options.repoEntryExists === "function") {
        for (const p of paths) {
          if (targets.inRepo(p) && targets.paths(p,undefined,false).every(candidate => options.repoEntryExists(candidate) === false)) changes.push({path:p,operation:"add"});
        }
      }
      const repoChanges = [...new Set(changes.filter(({path:p,operation}) => targets.inRepo(p) &&
        !(operation==="add" && normalRepoAddition(p,targets)) &&
        !targets.paths(p,undefined,false).every(candidate => options.repoEntryIgnored?.(candidate) === true)).map(change=>change.path))];
      if (repoChanges.length&&!repoGranted) return {
        ...ask(GRANT_REASON+" Şu an: repo dosyası ekleme, silme veya taşıma: " + repoChanges.join(", "),"special"),
        repoEntryChange: true,
        grantable: true
      };
    }
    for (const p of paths) {
      if(targets){
        if(!targets.paths(p).length)return ask("Yazma hedefi doğrulanamadı.");
        if(protectedTarget(p)||targets.isRoot(p)){
          const g=grantable(p)&&!targets.isRoot(p);
          return {...ask(g?GRANT_REASON+" Şu an: kural/denetim dosyası değişikliği.":"Kural ve denetim dosyası değişikliği için açık onay gerekli.","special"),grantable:g};
        }
        const noteWrite=options.runtime===true&&require("./brain-authority.cjs").allows(state.active,event,targets,p)&&
          (name!=="apply_patch"||patchPaths(input).every(e=>["Add File","Update File"].includes(e.operation)));
        if(persistentTarget(p)&&!scopes.includes("memory")&&!noteWrite){
          const g=grantable(p);
          return {...ask(g?GRANT_REASON+" Şu an: kalıcı bilgi veya yetenek değişikliği.":"Kalıcı bilgi veya yetenek değişikliği için açık onay gerekli.","special"),grantable:g};
        }
      }else{
        const parts=pathParts(p);
        const relative=!/^(?:[a-z]:[\\/]|[\\/])/i.test(p);
        const scopedPath=relative&&typeof cwd==="string"?cwd+"/"+p:p;
        if(parts.includes("..")||matchesProtected(pathParts(scopedPath),policy.protected)||matchesProtected(parts,policy.protected))return ask("Kural ve denetim dosyası değişikliği için açık onay gerekli.","special");
        if(isPersistentPath(scopedPath,policy)&&!scopes.includes("memory"))return ask("Kalıcı bilgi veya yetenek değişikliği için açık onay gerekli.","special");
      }
    }
  }
  // Stage-entry gate (rules 3-7): deny BEFORE paid calls, renders and delivery
  // when the project's plan/claims/gate records are missing. Never asks the user.
  // Madde 4: no research or delegation before installed skills/tools were actually looked at (control/audit.cjs).
  // Runtime hook turns it on (options.discoveryGate); the permission fixtures call evaluate() without it.
  // It also requires the recorded task scope before anything that acts (madde 3 ve 6).

  const stageDeny = require("./stage-gate.cjs").check({ name, input, cwd, ledger:state.active.ledger, active:options.runtime?state.active:undefined });
  if (stageDeny) return deny(stageDeny);
  const nextActive = noteAttempt(paidAllowed?{...state.active,paidNativeUsed:[...(state.active.paidNativeUsed??[]),provider]}:state.active, {...event,tool_name:name,tool_input:input,cwd});
  return nextActive === state.active ? allow() : { ...allow(), state: { ...state, active: nextActive } };
}

module.exports = { evaluateTool, toolCategory };
