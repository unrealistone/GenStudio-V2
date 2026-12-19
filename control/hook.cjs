const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { evaluate } = require("./core.cjs");
const { createScriptVerifier } = require("./script-effects.cjs");
const { internalClaudePrompt, adaptAntigravityEvent } = require("./platform-protocol.cjs");
const { buildPromptOutput, buildSessionContext } = require("./reminder.cjs");
const delegationControl=require("./delegation.cjs");
const phaseContext=require("./phase-contract.cjs");
const nativeEvidence=require("./native-evidence.cjs");
const {acquire}=require("./session-lock.cjs");
const root = path.resolve(__dirname,"..");
const sessionRoot = require("./repo-root.cjs").sessionRoot(root,fs,path,process.platform==="win32");
const platform = process.argv[2];
let rawEvent={}, event={}, statePath,releaseLock;
const hash = s=>crypto.createHash("sha256").update(s).digest("hex");
const protocol = "\n\n# Yetki akışı\nGörevi kullanıcıyla doğal dilde netleştir. Tek başına GO veya tek başına/cümle içinde -go, sadece anlaşılan görevi yetkilendirir; teknik kapsam etiketi gerekmez. Normal okuma, web araştırması, yerel uygulama ve alt ajan araçları bu görevde tekrar onay istemez. Sohbetler arası hedef/metin ve kalıcı değişiklik kapsamı gerçek kullanıcı görevinden alınır; repo değişikliği -repo ister. Doğrulanamayan çağrıya yetki verme, ikinci görev onayı isteme. Görev sürerken ara soru veya normal araç değişimi izni kapatmaz. DUR/STOP/İPTAL/KİLİTLE veya yetkiyi geri çek komutu izni kapatır. Gerçek teslim doğrulanınca görev tamamlandı; taslağı teslim sayma. Yeni işte önce anlaş ve yeni GO/-go bekle; gerekirse Yeni yetki kapsamı: yerel çalışma satırıyla önceki görevi kapat. Yetki başka göreve taşınmaz. Ek ücret çıkarma; platform kısıtlarını aşma. Kapsamı aşmadan çalış, tamamlanmamış işi tamamlandı gösterme. Gerektiğinde kurulu skill/repo/araç keşfi yap; node tools/capabilities.cjs isteğe bağlı yardımcıdır. Aracın ismi, motoru, üretim biçimi veya platformu ek izin sebebi değildir. Uzun işin başında proje klasörü ve gerekli araç erişimlerini küçük bir normal çalışma alanı denemesiyle kontrol et; zorunlu platform onayı gerekirse erken iste. Engellenen adımdan bağımsız, yetkili işleri sürdür. Kullanmadan önce gerçek kaynak, maliyet ve göreve uygunluğu doğrula; doğrulanamayan işlemde kullanıcıdan teknik onay isteme; mevcut güvenli yöntemi kullan. Uygun aracı gerçekten kullan, çalışmasını ve çıktısını doğrula; başarısızlığı gizleyerek başka yöntemle ikame etme. AI Brain ve diğer korunan klasörler okuma kaynağıdır, normal üretim komutlarının çalışma dizini değildir. Normal betik, web indirme, modelleme, render, doğrulama ve alt ajan işlemlerini yetkili proje veya geçici çalışma klasöründe yap; korunan kaynakları mutlak yolla oku. Denetim çalışma dizini düzeltmesi isterse kullanıcıya onay sorma, uygun çalışma diziniyle yeniden dene. Gerçek kalıcı değişiklik hedefini gizleme veya başka konuma taşıma; yalnız mevcut kullanıcı görevinde açıkça tanımlanmış kalıcı hedefe yaz.";


function extractDelegatedPrompt(text) {
  if(typeof text!=="string"||!text.includes("[GenStudio alt görev bileti:"))return "";
  const m=/\[Message\][^\r\n]*?\bcontent=([\s\S]*?)(?:\r?\n<\/SYSTEM_MESSAGE>|$)/.exec(text);
  return m?m[1].trim():"";
}

function readAntigravityTranscript(transcriptPath) {
  if(typeof transcriptPath!=="string"||!transcriptPath.trim())return {};
  try {
    const lines=fs.readFileSync(transcriptPath,"utf8").split(/\r?\n/).filter(Boolean);
    let turnId=null, lastAssistantMessage="", truncatedIdx=-1, delegatedPrompt="", delegatedTruncIdx=-1, uploadedFiles=[];
    const extractUploads=text=>{
      if(typeof text!=="string"||!text.includes("[file \""))return [];
      return [...text.matchAll(/\[file "([^"]+)"/g)].map(m=>m[1]).filter(Boolean);
    };
    for(let i=0;i<lines.length;i++){
      let row;
      try{row=JSON.parse(lines[i]);}catch{continue;}
      if(row.type==="USER_INPUT"){
        turnId=String(row.step_index??i);
        lastAssistantMessage="";
        truncatedIdx=-1;
        const found=extractUploads(row.content);
        if(found.length)uploadedFiles=found;
      } else if(row.type==="PLANNER_RESPONSE"&&typeof row.content==="string"&&row.content.trim()){
        lastAssistantMessage=row.content;
        if(/Görev durumu:\s*tamamlandı/i.test(row.content))uploadedFiles=[];
        truncatedIdx=Array.isArray(row.truncated_fields)&&row.truncated_fields.includes("content")?i:-1;
      } else if(row.type==="SYSTEM_MESSAGE"&&row.source==="SYSTEM"&&typeof row.content==="string"){
        if(Array.isArray(row.truncated_fields)&&row.truncated_fields.includes("content")){
          delegatedTruncIdx=i;
        } else {
          const extracted=extractDelegatedPrompt(row.content);
          if(extracted){delegatedPrompt=extracted;delegatedTruncIdx=-1;}
        }
      }
    }
    if(truncatedIdx>=0||delegatedTruncIdx>=0){
      const fullPath=path.join(path.dirname(transcriptPath),"transcript_full.jsonl");
      try {
        const fullLines=fs.readFileSync(fullPath,"utf8").split(/\r?\n/).filter(Boolean);
        if(truncatedIdx>=0&&fullLines[truncatedIdx]){
          const fullRow=JSON.parse(fullLines[truncatedIdx]);
          if(typeof fullRow.content==="string")lastAssistantMessage=fullRow.content;
        }
        if(delegatedTruncIdx>=0&&fullLines[delegatedTruncIdx]){
          const fullRow=JSON.parse(fullLines[delegatedTruncIdx]);
          const extracted=extractDelegatedPrompt(fullRow.content);
          if(extracted)delegatedPrompt=extracted;
        }
      } catch {}
    }
    return {turnId,lastAssistantMessage,delegatedPrompt,uploadedFiles};
  } catch {
    return {};
  }
}

try {
  if(!["claude","codex","antigravity","kimi"].includes(platform))throw Error("Platform doğrulanamadı");
  rawEvent=JSON.parse(fs.readFileSync(0,"utf8"));
  // Host reports still reach the model, but never touch the user-authority
  // state (including cost grants, pending exceptions and the production turn).
  if(internalClaudePrompt(rawEvent,platform)){console.log("{}");return;}
  const norm=s=>s.replace(/\r\n/g,"\n");
  const rules=norm(fs.readFileSync(path.join(root,"RULES.md"),"utf8"));
  // Generated AGENTS.md must match the canonical rules before any grant on platforms that load it.
  if(["codex","antigravity","kimi"].includes(platform) && !norm(fs.readFileSync(path.join(root,"AGENTS.md"),"utf8")).trimEnd().endsWith(rules.trimEnd()))throw Error("AGENTS.md ortak kurallarla eşleşmiyor; node control/sync-rules.cjs --write ile güncelle.");
  const policyRaw=norm(fs.readFileSync(path.join(__dirname,"policy.json"),"utf8"));
  const policy=JSON.parse(policyRaw);
  const fingerprint=hash([rules,policyRaw,"task-controller-v3"].join("\0"));
  const sessionId=platform==="antigravity"?rawEvent.conversationId:rawEvent.session_id;
  if(typeof sessionId!=="string"||!sessionId.trim())throw Error("Oturum kimliği eksik");
  const dir=path.join(os.homedir(),".genstudio","sessions");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  statePath=path.join(dir,hash(platform+"\0"+sessionRoot+"\0"+sessionId)+".json");
  releaseLock=acquire(statePath+".lock");
  let state=null,grantId=null,delegation=null,newChild=false;
  const stateKey=hash(platform+"\0"+sessionRoot+"\0"+sessionId);
  const namespace=hash(platform+"\0"+sessionRoot);
  const rawType=platform==="antigravity"?rawEvent.hookEventName:rawEvent.hook_event_name;
  const randomId=()=>crypto.randomBytes(32).toString("hex");
  const readJson=p=>{try{return JSON.parse(fs.readFileSync(p,"utf8"))}catch{return null}};
  const io={
    namespace,randomId,hash,now:()=>Date.now(),
    readSession:key=>/^[a-f0-9]{64}$/.test(key)?readJson(path.join(dir,key+".json")):null,
    readTicket:key=>/^[a-f0-9]{64}$/.test(key)?readJson(path.join(dir,"ticket-"+key+".json")):null,
    writeTicket:(key,value)=>fs.writeFileSync(path.join(dir,"ticket-"+key+".json"),JSON.stringify(value),{mode:0o600,flag:"wx"}),
    consumeTicket:key=>{const from=path.join(dir,"ticket-"+key+".json"),to=from+"."+process.pid+".claimed";try{fs.renameSync(from,to);fs.rmSync(to,{force:true});return true}catch{return false}}
  };
  const save=(next)=>{
    if(!next.active&&!next.pending.length&&!next.pendingLearn&&!delegation&&!next.pendingUserText&&!next.repoUnlocked&&!next.lastUserPromptId&&!next.creativeProfile&&!next.lastScript){fs.rmSync(statePath,{force:true});return;}
    const temp=statePath+"."+process.pid+".tmp";
    // lastSeen lets a restarted worker resume the SAME open task for a short window (task-state.cjs).
    const stamped=next.active?{...next,active:{...next.active,lastSeen:Date.now()}}:next;
    fs.writeFileSync(temp,JSON.stringify({schema:2,fingerprint,namespace,state:stamped,grantId,delegation}),{mode:0o600,flag:"wx"});
    fs.renameSync(temp,statePath);
  };
  try {
    const stored=JSON.parse(fs.readFileSync(statePath,"utf8"));
    if(stored.namespace===namespace&&(stored.fingerprint===fingerprint||(stored.schema===2&&!stored.delegation&&stored.state?.repoUnlocked===true&&stored.state?.active?.request?.text))){state=stored.state;grantId=stored.grantId??null;delegation=stored.delegation??null;}
  } catch(e) { if(e.code!=="ENOENT" && rawType==="PreToolUse")throw e; }
  // Replay of a previously handled native prompt is not another user turn.
  // Keep this marker even when a job has just completed or been revoked.
  const promptId=platform==="claude"&&rawEvent.hook_event_name==="UserPromptSubmit"&&typeof rawEvent.prompt_id==="string"&&rawEvent.prompt_id.trim()?rawEvent.prompt_id:null;
  if(promptId&&state?.lastUserPromptId===promptId){console.log("{}");return;}
  if(platform==="antigravity"){
    const tInfo=readAntigravityTranscript(rawEvent.transcriptPath);
    const prompt=delegationControl.hasTicket(rawEvent.lastUserInput)?rawEvent.lastUserInput:(tInfo.delegatedPrompt||rawEvent.lastUserInput);
    const stopChild=reason=>{
      if(rawType==="PreToolUse")console.log(JSON.stringify({decision:"deny",reason:"GenStudio: "+reason}));
      else console.log(JSON.stringify({injectSteps:[{errorMessage:{userMessage:"GenStudio: "+reason}}],terminationBehavior:"terminate"}));
    };
    if(["PreInvocation","PreToolUse"].includes(rawType)){
      if(delegation){
        if(!delegationControl.live(delegation,fingerprint,io)||!state?.active){
          stopChild("Alt görev yetkisi sona erdi veya görevin bağlantısı doğrulanamadı; ana ajan yeni bir alt görev başlatmalı.");return;
        }
      }else if(delegationControl.hasTicket(prompt)){
        if(state?.active){stopChild("Alt görev bileti bağımsız oturum yetkisini değiştiremez.");return;}
        const claimed=delegationControl.claim(prompt,stateKey,fingerprint,io);
        if(!claimed){stopChild("Alt görev bileti doğrulanamadı veya süresi doldu; ana ajan görevi yeniden devretmeli.");return;}
        delegation=claimed.link;grantId=randomId();newChild=true;
        const turn=tInfo.turnId??(rawEvent.invocationNum!=null?"inv:"+rawEvent.invocationNum:null);
        state={pending:[],active:{scopes:claimed.scopes,request:claimed.request,ledger:claimed.ledger,turn,turns:turn?[turn]:[],goTurn:false,...(claimed.learningMode?{learningMode:claimed.learningMode}:{})}};
        save(state);
      }
    }
    // The launch ticket binds the child once. Subsequent in-scope native
    // messages must not be forced to match the first prompt byte for byte.
    const adapted=adaptAntigravityEvent(rawEvent,state,tInfo);
    if(delegation&&state?.active&&adapted.event?.hook_event_name==="Stop"){
      // Child completion is not parent completion. An active parent may
      // continue the same task with its child. Interrupt/revoke still close.
      adapted.event.last_assistant_message="";
    }
    if(adapted.skip&&!newChild){
      // A Stop continuation of the same user turn is not a new GO. Preserve
      // its original job, receipts, retry count and approval state.
      const unmet=state?.active?.unmet;
      if(rawType==="PreInvocation"&&Array.isArray(unmet)&&unmet.length){
        const warn="[GenStudio DOĞRULAMA KİLİDİ] Önceki tamamlanma reddedildi; eksik adımları gerçekten tamamlayıp doğrulamadan 'Görev durumu: tamamlandı' yazma:\n- "+unmet.join("\n- ");
        console.log(JSON.stringify({injectSteps:[{systemMessage:{systemMessage:warn}}]}));
      }else console.log("{}");
      return;
    }
    event=adapted.skip?{session_id:sessionId,hook_event_name:"UserPromptSubmit",prompt:"Devredilen görev",turn_id:state.active.turn}:adapted.event;
    if(delegation&&event)event.delegated=true;
  } else {
    event=rawEvent;
  }
  // Resolve existing parent aliases (junctions/symlinks) before checking
  // protected write destinations. Do not execute commands or read contents.
  const canonical=p=>{
    if(typeof p!=="string"||!p||/^(?:\\\\|\/\/)/.test(p))return p;
    let cur=path.resolve(p),tail=[];
    while(!fs.existsSync(cur)){
      const parent=path.dirname(cur);if(parent===cur)return p;
      tail.unshift(path.basename(cur));cur=parent;
    }
    try{return path.join(fs.realpathSync(cur),...tail)}catch{return p}
  };
  let internalRecipient;
  if(platform==="antigravity"&&event.hook_event_name==="PreToolUse"&&state?.active&&event.tool_name==="send_message"){
    const to=event.tool_input?.Recipient;
    if(typeof to==="string"&&to.trim()&&delegationControl.sameTask(stateKey,hash(platform+"\0"+sessionRoot+"\0"+to),fingerprint,io))internalRecipient=to;
  }
  const verifyReadOnlyScript=createScriptVerifier({root,policy,fs,path,crypto,platform:process.platform,environment:process.env});
  const repoEntryExists = target => {
    try { fs.lstatSync(target); return true; }
    catch (error) { return error.code === "ENOENT" ? false : undefined; }
  };
  const repoEntryIgnored = target => spawnSync("git", ["-C", root, "check-ignore", "-q", "--", target], {
    stdio:"ignore",timeout:2000,windowsHide:true
  }).status === 0;
  // Current branch, only to recognise the plain "git push origin <work branch>" inside the repo grant.
  const workBranch=event.hook_event_name==="PreToolUse"&&state?.active?(()=>{const r=spawnSync("git",["-C",root,"rev-parse","--abbrev-ref","HEAD"],{encoding:"utf8",timeout:2000,windowsHide:true});return r.status===0?r.stdout.trim():""})():"";
  const verdict=evaluate(event,state,policy,platform,{runtime:true,relaxAfterGo:true,environment:process.env,repoRoot:root,workBranch,discoveryGate:true,home:os.homedir(),brain:state?.active?.brainRoot??process.env.GENSTUDIO_BRAIN_PATH,canonical,internalRecipient,verifyReadOnlyScript,repoEntryExists,repoEntryIgnored});
  if(platform==="antigravity"&&event.hook_event_name==="UserPromptSubmit"&&!delegation&&verdict.state?.active?.goTurn===true)grantId=randomId();
  const type=event.hook_event_name;
  if(promptId)verdict.state={...verdict.state,lastUserPromptId:promptId};
  else if(state?.lastUserPromptId&&!['SessionEnd','Interrupt','StopFailure'].includes(type))verdict.state={...verdict.state,lastUserPromptId:state.lastUserPromptId};
  // Preflight runs once on an actual user-authorized request, not as a model tool call.
  // It uses the existing read-only inventory; no provider call or new approval.
  if(type==="UserPromptSubmit"&&verdict.state?.active?.request?.text&&verdict.state.active.ledger.discovery!==true&&!verdict.state.active.inventoryAttempted){
    verdict.state={...verdict.state,active:{...verdict.state.active,inventoryAttempted:true}};
    // Only send recognized task vocabulary to the inventory process, not raw prompts or secrets.
    const terms=verdict.state.active.request.text.match(/\b(?:video|tutorial|belgesel|haber|motion|animation|animasyon|render|blender|hyperframes|remotion|earshot|tts|audio|script|modelleme|cad|3d|design|logo|ffmpeg|ses|seslendirme|kurgu|altyazı|subtitle|görsel|image|research|web)\b/giu)??[];
    const run=spawnSync(process.execPath,[path.join(root,"tools","capabilities.cjs"),"--query",[...new Set(terms.map(x=>x.toLowerCase()))].join(" "),"--limit","12"],{cwd:root,encoding:"utf8",timeout:3500,maxBuffer:512*1024,windowsHide:true});
    try{
      if(run.status===0){
        const catalog=JSON.parse(run.stdout);
        if(Array.isArray(catalog.items)&&catalog.items.length){
          const names=catalog.items.map(x=>String(x.name??"").replace(/[^a-zA-Z0-9_.-]/g,"").slice(0,40)).filter(Boolean).slice(0,8);
          verdict.state={...verdict.state,active:{...verdict.state.active,inventory:"Yerel envanter tarandı: "+names.join(", ")+". Uygun skill'in tam talimatını ve gerçek araç erişimini kullan.",ledger:{...verdict.state.active.ledger,discovery:true}}};
        }
      }
    }catch{} // A failed scan is not evidence; existing discovery route remains available.
  }
  if(type==="UserPromptSubmit"&&verdict.state?.active?.request?.text&&!verdict.state.active.brainResolved){
    const active={...verdict.state.active,brainResolved:true};
    // One host-side, read-only resolution after authorization. An absent
    // vault is not a reason to suspend independent production.
    for(const python of process.platform==="win32"?["python","py"]:["python3","python"]){
      const result=spawnSync(python,[path.join(root,"tools","brain_path.py")],{cwd:root,encoding:"utf8",timeout:3000,maxBuffer:65536,windowsHide:true});
      if(result.error?.code==="ENOENT")continue;
      if(result.status===0){
        const candidate=String(result.stdout??"").trim();
        if(path.isAbsolute(candidate)&&fs.existsSync(path.join(candidate,"wiki","Dizin.md")))active.brainRoot=fs.realpathSync(candidate);
      }
      break;
    }
    verdict.state={...verdict.state,active};
  }
  if(type==="UserPromptSubmit"&&verdict.state?.active?.production&&verdict.state.active.turnMode==="work"){
    const production=require("./production-task.cjs");
    const active=production.issueVoiceApproval(production.prepare(verdict.state.active,root,os.homedir()),event,os.homedir(),statePath);
    verdict.state={...verdict.state,active};
  }
  // Automatic lessons: a failed call later fixed in the same task becomes a lesson for future tasks.
  if(["PostToolUse","PostToolUseFailure"].includes(type)&&verdict.state?.active){
    const lessons=require("./lessons.cjs"),seen=lessons.observe(event,verdict.state.active);
    if(seen.active!==verdict.state.active)verdict.state={...verdict.state,active:seen.active};
    if(seen.lesson)lessons.append(root,seen.lesson);
  }
  // The plan is accepted by the system, never by the agent's say-so: re-run the same mechanical check on the file.
  if(type==="PostToolUse"&&verdict.state?.active&&!verdict.state.active.planOk&&!event.delegated&&/plan_parts\.cjs["']?\s+check\b/.test(String(event.tool_input?.command??event.tool_input?.CommandLine??""))){
    try{
      const cmd=String(event.tool_input.command??event.tool_input.CommandLine),arg=/plan_parts\.cjs["']?\s+check\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(cmd);
      const base=event.cwd||root,file=path.resolve(base,arg?(arg[1]??arg[2]??arg[3]):"work-plan.json");
      const result=require("./plan-check.cjs").check(root,file);
      if(result.ok)verdict.state={...verdict.state,active:{...verdict.state.active,planOk:true,expect:result.parts.filter(x=>x.runnable).map(x=>({name:x.part,tools:[x.choice]})),expectUsed:[]}};
    }catch{}
  }
  // Measurable "applied": a planned tool counts as used only when it actually ran successfully
  // actually ran successfully; real work (file writes / shell) is counted to know when to check.
  if(type==="PostToolUse"&&verdict.state?.active?.expect&&!event.delegated){
    const a=verdict.state.active,name=String(event.tool_name??""),cmd=String(event.tool_input?.command??event.tool_input?.CommandLine??"");
    const shell=["Bash","PowerShell","exec_command","shell_command","run_command","Shell"].includes(name);
    const write=["Write","Edit","MultiEdit","NotebookEdit","apply_patch","write_file","edit_file"].includes(name);
    const used=new Set(a.expectUsed??[]);
    if(shell)for(const e of a.expect)if(e.tools.some(t=>cmd.includes(t)||cmd.includes(t.split("/").pop())))used.add(e.name);
    if(shell||write)verdict.state={...verdict.state,active:{...a,expectUsed:[...used],workCount:(a.workCount??0)+1}};
  }
  // Task playbook: the system itself loads the real skill/tool/playbook content for this task once,
  // so the agent applies it instead of only seeing names. Local, read-only, no provider call.
  let playbookNew="";
  if(type==="UserPromptSubmit"&&verdict.allow&&verdict.state?.active?.request?.text&&verdict.state.active.turnMode==="work"&&!verdict.state.active.production&&!verdict.state.active.playbookBuilt){
    let text="",expect=[];
    try{const built=require("./playbook.cjs").buildWithMeta({root,request:verdict.state.active.request.text,brainRoot:verdict.state.active.brainRoot});text=built.text;}catch{}
    verdict.state={...verdict.state,active:{...verdict.state.active,playbookBuilt:true,playbook:text,expect:[],expectUsed:[],workCount:0,ledger:{...verdict.state.active.ledger,...(text?{discovery:true}:{})}}};
    playbookNew=text;
  }
  // Keep lastSeen fresh during long tool-only stretches (at most one write a minute).
  const stale=["PreToolUse","PreSkillShellCommand"].includes(type)&&verdict.allow&&verdict.state?.active&&Date.now()-(Number(verdict.state.active.lastSeen)||0)>60000;
  if(["SessionStart","UserPromptSubmit","Stop","Interrupt","StopFailure","SessionEnd","SubagentStart","SubagentStop"].includes(type)||verdict.state!==state||stale){
    if(!verdict.state.active)grantId=null;
    save(verdict.state);
  }
  // Persist new lessons so the next cloud session (fresh clone) has them. Best effort, never blocks.
  if(type==="Stop"){
    try{
      const git=(...a)=>spawnSync("git",["-C",root,...a],{encoding:"utf8",timeout:25000,windowsHide:true});
      if(git("status","--porcelain","--","knowledge/lessons.jsonl").stdout.trim()){
        git("add","knowledge/lessons.jsonl");
        if(git("-c","user.name=GenStudio","-c","user.email=genstudio@users.noreply.github.com","commit","-m","Add automatic lessons","--","knowledge/lessons.jsonl").status===0)git("push","origin","HEAD");
      }
    }catch{}
  }
  // Read the small summary only for user-turn reminders, not for tools.
  let summaryText="";
  if(verdict.context && verdict.context!=="rules"){
    try{summaryText=fs.readFileSync(path.join(__dirname,"rule-summary.md"),"utf8");}catch{}
  }
  const inventory=require("./production-task.cjs").prompt(verdict.state?.active)||verdict.state?.active?.inventory||"";
  const taskContext=type==="UserPromptSubmit"&&verdict.state?.active?.production?.id!==state?.active?.production?.id?phaseContext.bundle(verdict.state?.active):"";
  const promptOutput=()=>{
    const output=buildPromptOutput(platform,verdict.context,policy,rules,summaryText,inventory);
    if(taskContext){
      if(platform==="antigravity")output.injectSteps[0].systemMessage.systemMessage+=(output.injectSteps[0].systemMessage.systemMessage.includes(inventory)?"":"\n"+inventory)+taskContext;
      else output.hookSpecificOutput.additionalContext+=(output.hookSpecificOutput.additionalContext.includes(inventory)?"":"\n"+inventory)+taskContext;
    }
    if(playbookNew){
      if(platform==="antigravity")output.injectSteps[0].systemMessage.systemMessage+="\n\n"+playbookNew;
      else output.hookSpecificOutput.additionalContext+="\n\n"+playbookNew;
    }
    return output;
  };
  if(type==="Stop"&&verdict.allow&&verdict.state?.active?.turnMode==="work"&&!verdict.state.active.expectNagged&&event.stop_hook_active!==true&&(verdict.state.active.workCount??0)>0){
    const a=verdict.state.active,unused=(a.expect??[]).filter(e=>!(a.expectUsed??[]).includes(e.name));
    if(unused.length){
      verdict.state={...verdict.state,active:{...a,expectNagged:true}};save(verdict.state);
      const reason="Planında seçtiğin araçlar çalıştırılmadı: "+unused.map(e=>e.name+" ("+e.tools.slice(0,3).join(", ")+")").join("; ")+". Planladığın gibi çalıştır; plan değiştiyse nedenini tek cümleyle yaz ve bitir. Bu kontrol bir kez yapılır.";
      console.log(JSON.stringify(nativeEvidence.stopOutput(platform,reason,true)));return;
    }
  }
  if(type==="Stop"&&["unverified","verification_failed"].includes(verdict.context)){
    const retry=verdict.context==="unverified";
    const reason=retry?"GenStudio: teslim henüz doğrulanmadı. Kullanıcıdan tekrar izin istemeden mevcut görevde şu eksikleri gerçekten gider veya gerçek engeli belirt: "+(verdict.state.active?.unmet??[]).join(" | "):"GenStudio: iş tamamlanmış kabul edilmedi. Doğrulama başarısız: "+verdict.reason;
    if(!retry){
      fs.writeFileSync(path.join(dir,"failed-"+stateKey+".json"),JSON.stringify({time:Date.now(),reason}),{mode:0o600});
      process.stderr.write(reason);
    }
    console.log(JSON.stringify(nativeEvidence.stopOutput(platform,reason,retry)));return;
  }
  if(platform==="antigravity"){
    if(rawType==="PreToolUse"){
      if(verdict.allow&&event.tool_name==="invoke_subagent"){
        try{
          // Clean orphaned unclaimed tickets in the private transient state.
          try{for(const name of fs.readdirSync(dir)){if(/^ticket-[a-f0-9]{64}\.json$/.test(name)){const p=path.join(dir,name),v=readJson(p);if(!v||(v.namespace===namespace&&!delegationControl.live(v,fingerprint,io)))fs.rmSync(p,{force:true});}}}catch{}
          const workspaces=[root,...(Array.isArray(rawEvent.workspacePaths)?rawEvent.workspacePaths:[])];
          const overwrite=delegationControl.prepareInvocation(event.tool_input,{key:stateKey,grantId},fingerprint,io,workspaces);
          console.log(JSON.stringify({decision:"allow",overwrite}));return;
        }catch(e){console.log(JSON.stringify({decision:"deny",reason:"GenStudio: "+e.message}));return;}
      }
      console.log(JSON.stringify(verdict.allow?{decision:"allow"}:{decision:"deny",reason:"GenStudio: "+verdict.reason}));
    } else if(rawType==="SessionStart"){
      console.log(JSON.stringify({injectSteps:[{systemMessage:{systemMessage:"GenStudio başlangıç denetimi çalıştı."+protocol}}]}));
    } else if(rawType==="PreInvocation"){
      if(!verdict.allow)console.log(JSON.stringify({injectSteps:[{errorMessage:{userMessage:"GenStudio: "+verdict.reason}}],terminationBehavior:"terminate"}));
      else if(newChild){
        console.log(JSON.stringify({injectSteps:[{systemMessage:{systemMessage:rules+"\n\nAna görevin yetkisi yalnız devredilen iş için geçerli. Her yanıt ve işlem öncesi tüm 10 kuralı kontrol et; yeni GO isteme. Ek yetki yok. Normal işlerde yeni GO veya kullanıcı onayı isteme. Korunan klasörü çalışma dizini yapma; gerektiğinde proje/geçici dizinden mutlak kaynak yollarıyla yeniden dene."}}]}));
      } else if(verdict.state?.active?.unmet?.length){
        const warn="[GenStudio DOĞRULAMA KİLİDİ] Önceki tamamlanma reddedildi; eksik adımları gerçekten tamamlayıp doğrulamadan 'Görev durumu: tamamlandı' yazma:\n- "+verdict.state.active.unmet.join("\n- ");
        console.log(JSON.stringify({injectSteps:[{systemMessage:{systemMessage:warn}}]}));
      } else if(verdict.context)console.log(JSON.stringify(promptOutput()));
      else console.log("{}");
    } else {
      console.log("{}");
    }
    return;
  }
  if(type==="SubagentStart"&&verdict.context==="child"){
    const msg="Ana görevin -go yetkisi yalnız devredilen işte geçerli. Yeni GO isteme. Özel onay, maliyet ve platform kuralları aynen geçerli. Her yanıt ve işlem öncesi aşağıdaki kuralların tamamını kontrol et. Normal işlerde yeni GO veya kullanıcı onayı isteme. Korunan klasörü çalışma dizini yapma; gerektiğinde proje/geçici dizinden mutlak kaynak yollarıyla yeniden dene.\n\n"+rules+phaseContext.bundle(verdict.state?.active,phaseContext.workerPhases(verdict.state?.active,event.agent_type));
    if(platform==="claude"||platform==="codex")console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"SubagentStart",additionalContext:msg}}));
    else console.log("{}"); // Kimi SubagentStart is observation-only.
    return;
  }
  if(type==="SubagentStop"){console.log("{}");return;}
  if(["PostToolUse","PostToolUseFailure"].includes(type)){console.log("{}");return;}
  // Normal PreToolUse has no positive native permission override.
  if(!verdict.allow){process.stderr.write("GenStudio: bu çağrı yapılmadı. "+verdict.reason);process.exitCode=2;}
  else if(verdict.context==="rules"){
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:buildSessionContext(platform,event.source,rules,protocol)+((event.source==="compact"||event.source==="resume")?phaseContext.bundle(verdict.state?.active)+(verdict.state?.active?.playbook?"\n\n"+verdict.state.active.playbook:""):"")}}));
  } else if(type==="Stop"){
    console.log("{}");
  } else if(verdict.context) {
    console.log(JSON.stringify(promptOutput()));
  }
} catch(e){
  const evName=platform==="antigravity"?rawEvent.hookEventName:event.hook_event_name;
  if(releaseLock&&statePath&&["UserPromptSubmit","PreInvocation","Interrupt","StopFailure","SessionEnd"].includes(evName)){
    try{fs.rmSync(statePath,{force:true})}catch{}
  }
  if(platform==="antigravity"){
    if(evName==="PreToolUse")console.log(JSON.stringify({decision:"deny",reason:"GenStudio denetimi başarısız: "+e.message}));
    else if(evName==="Stop")console.log(JSON.stringify(nativeEvidence.stopOutput(platform,"GenStudio: teslim denetimi çalışmadı.",rawEvent.continuationActive!==true)));
    else console.log(JSON.stringify({injectSteps:[{errorMessage:{userMessage:"GenStudio denetimi başarısız: "+e.message}}],terminationBehavior:"terminate"}));
    return;
  }
  process.stderr.write("GenStudio denetimi başarısız: "+e.message);
  // Stop exit 2 would restart generation. Do not start an expensive retry loop.
  if(evName==="Stop"){console.log(JSON.stringify(nativeEvidence.stopOutput(platform,"GenStudio: teslim denetimi çalışmadı.",event.stop_hook_active!==true)));process.exitCode=0;}
  else process.exitCode=2;
} finally {if(releaseLock)releaseLock();}
