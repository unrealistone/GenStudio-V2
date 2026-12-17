const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { evaluate } = require("./core.cjs");
const { createScriptVerifier } = require("./script-effects.cjs");
const { adaptAntigravityEvent, approvalRoute } = require("./platform-protocol.cjs");
const { buildPromptOutput, buildSessionContext } = require("./reminder.cjs");
const { requestLocalApproval } = require("./approval.cjs");
const delegationControl=require("./delegation.cjs");
const nativeEvidence=require("./native-evidence.cjs");
const receipt=require("./receipt.cjs");
const audit=require("./audit.cjs");
const root = path.resolve(__dirname,"..");
const sessionRoot = require("./repo-root.cjs").sessionRoot(root,fs,path,process.platform==="win32");
const platform = process.argv[2];
let rawEvent={}, event={}, statePath;
const hash = s=>crypto.createHash("sha256").update(s).digest("hex");
const protocol = "\n\n# Yetki akışı\nGörevi kullanıcıyla doğal dilde netleştir. Tek başına GO veya tek başına/cümle içinde -go, sadece anlaşılan görevi yetkilendirir; teknik kapsam etiketi gerekmez. Normal okuma, web araştırması, yerel uygulama ve alt ajan araçları bu görevde tekrar onay istemez. Başka sohbete iletişim, kalıcı kayıt, kural/denetim değişikliği ve doğrulanmamış/özel çağrılar ayrıca açık onay ister. Her yeni yanıt öncesi tüm kuralları kontrol et. Görev sürerken ara soru veya normal araç değişimi izni kapatmaz. DUR/STOP/İPTAL/KİLİTLE veya yetkiyi geri çek komutu izni kapatır. Bitince son satır: Görev durumu: tamamlandı. Yeni işte önce anlaş ve yeni GO/-go bekle; gerekirse Yeni yetki kapsamı: yerel çalışma satırıyla önceki görevi kapat. Yetki başka göreve taşınmaz. Ek ücret çıkarma; platform kısıtlarını aşma. Kapsamı aşmadan çalış, tamamlanmamış işi tamamlandı gösterme. Gerektiğinde kurulu skill/repo/araç keşfi yap; node tools/capabilities.cjs isteğe bağlı yardımcıdır. Aracın ismi, motoru, üretim biçimi veya platformu ek izin sebebi değildir. Uzun işin başında proje klasörü ve gerekli araç erişimlerini küçük bir normal çalışma alanı denemesiyle kontrol et; zorunlu platform onayı gerekirse erken iste. Engellenen adımdan bağımsız, yetkili işleri sürdür. Kullanmadan önce gerçek kaynak, maliyet ve göreve uygunluğu doğrula; doğrulanamayan özel işlemde onay iste. Uygun aracı gerçekten kullan, çalışmasını ve çıktısını doğrula; başarısızlığı gizleyerek başka yöntemle ikame etme. AI Brain ve diğer korunan klasörler okuma kaynağıdır, normal üretim komutlarının çalışma dizini değildir. Normal betik, web indirme, modelleme, render, doğrulama ve alt ajan işlemlerini yetkili proje veya geçici çalışma klasöründe yap; korunan kaynakları mutlak yolla oku. Denetim çalışma dizini düzeltmesi isterse kullanıcıya onay sorma, uygun çalışma diziniyle yeniden dene. Gerçek kalıcı değişiklik hedefini gizleme veya başka konuma taşıma; o işlem için ayrı onay al.";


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
  const norm=s=>s.replace(/\r\n/g,"\n");
  const rules=norm(fs.readFileSync(path.join(root,"RULES.md"),"utf8"));
  // Generated AGENTS.md must match the canonical rules before any grant on platforms that load it.
  if(["codex","antigravity","kimi"].includes(platform) && !norm(fs.readFileSync(path.join(root,"AGENTS.md"),"utf8")).trimEnd().endsWith(rules.trimEnd()))throw Error("AGENTS.md ortak kurallarla eşleşmiyor; node control/sync-rules.cjs --write ile güncelle.");
  const policyRaw=norm(fs.readFileSync(path.join(__dirname,"policy.json"),"utf8"));
  const policy=JSON.parse(policyRaw);
  // A change to any runtime decision module invalidates old task grants.
  const runtimeFiles=["core.cjs","task-state.cjs","tool-policy.cjs","shell-policy.cjs","platform-protocol.cjs","hook.cjs","approval.cjs","powershell-effects.cjs","delegation.cjs","bash-effects.cjs","native-effects.cjs","targets.cjs","repo-root.cjs","reminder.cjs","script-effects.cjs"];
  // Grant validity follows the rules and policy only. Maintaining decision
  // modules inside an authorized task must not silently end that task.
  void runtimeFiles;
  const fingerprint=hash([rules,policyRaw,"native-outcome-v1"].join("\0"));
  const sessionId=platform==="antigravity"?rawEvent.conversationId:rawEvent.session_id;
  if(typeof sessionId!=="string"||!sessionId.trim())throw Error("Oturum kimliği eksik");
  const dir=path.join(os.homedir(),".genstudio","sessions");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  statePath=path.join(dir,hash(platform+"\0"+sessionRoot+"\0"+sessionId)+".json");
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
    if(!next.active&&!next.pending.length&&!next.pendingLearn&&!delegation){fs.rmSync(statePath,{force:true});return;}
    const temp=statePath+"."+process.pid+".tmp";
    // lastSeen lets a restarted worker resume the SAME open task for a short window (task-state.cjs).
    const stamped=next.active?{...next,active:{...next.active,lastSeen:Date.now()}}:next;
    fs.writeFileSync(temp,JSON.stringify({fingerprint,namespace,state:stamped,grantId,delegation}),{mode:0o600,flag:"wx"});
    fs.renameSync(temp,statePath);
  };
  try {
    const stored=JSON.parse(fs.readFileSync(statePath,"utf8"));
    if(stored.fingerprint===fingerprint&&stored.namespace===namespace){state=stored.state;grantId=stored.grantId??null;delegation=stored.delegation??null;}
  } catch(e) { if(e.code!=="ENOENT" && rawType==="PreToolUse")throw e; }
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
        state={pending:[],active:{scopes:claimed.scopes,turn,turns:turn?[turn]:[],...(claimed.learningMode?{learningMode:claimed.learningMode,goTurn:false}:{})}};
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
    if(adapted.skip&&!newChild){console.log("{}");return;}
    event=adapted.skip?{session_id:sessionId,hook_event_name:"UserPromptSubmit",prompt:"Devredilen görev",turn_id:state.active.turn}:adapted.event;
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
  if(event.hook_event_name==="Stop"&&state?.active&&!delegation){
    const msg=String(event.last_assistant_message??event.response_text??"").trim();
    const explicitIncomplete=/(?:^|\n)Görev durumu:\s*tamamlanmadı(?:\s|:|$)/iu.test(msg);
    if(msg&&state.active.evidence?.videoProduced&&!explicitIncomplete){
      event.delivery_attempt=true;
      event.completion_issues=nativeEvidence.completionIssues(state.active,msg,event.cwd??root);
      if(!require("./task-state.cjs").isTaskCompleted(msg))event.completion_issues.push("Görev durumu açıkça belirtilmedi; doğrulanmış nihai teslimi veya gerçek engeli bildir.");
    }
  }
  // Current branch, only to recognise the plain "git push origin <work branch>" inside the repo grant.
  const workBranch=event.hook_event_name==="PreToolUse"&&state?.active?(()=>{const r=spawnSync("git",["-C",root,"rev-parse","--abbrev-ref","HEAD"],{encoding:"utf8",timeout:2000,windowsHide:true});return r.status===0?r.stdout.trim():""})():"";
  const verdict=evaluate(event,state,policy,platform,{relaxAfterGo:process.env.GENSTUDIO_STRICT!=="1",environment:process.env,repoRoot:root,workBranch,discoveryGate:["claude","codex"].includes(platform),home:os.homedir(),brain:process.env.GENSTUDIO_BRAIN_PATH,canonical,internalRecipient,verifyReadOnlyScript,repoEntryExists,repoEntryIgnored});
  if(platform==="antigravity"&&["granted","learn_granted"].includes(verdict.context))grantId=randomId();
  const type=event.hook_event_name;
  const route=approvalRoute(event,verdict,platform);
  if(route==="claude"||(route==="local"&&platform==="claude")){
    // Kullanıcı kararı: izin ekranı (widget) HİÇ çıkmaz. Üç yol:
    // 1) repo içi iş: görev boyunca kendiliğinden serbest (sormadan);
    // 2) kullanıcı bu mesajına -onay yazdıysa: bu mesajdaki çağrılar serbest;
    // 3) diğerleri: çağrı yapılmaz, ajan sohbette sorar (ekran yok).
    if(verdict.grantable&&verdict.state?.active){
      save({...verdict.state,active:{...verdict.state.active,repoGrant:true,pendingRepoGrant:null}});
      return;
    }
    if(fs.existsSync(path.join(dir,"onay-"+stateKey+".json")))return;
    const hint=/\$[A-Za-z_{]|\*/.test(String(event.tool_input?.command??""))?" Komutta değişken ($P gibi) ya da * var: onları kullanma, tam dosya yolunu yaz ve komutu tekrar dene.":" Kullanıcıya sohbette kısa ve sade sor; kullanıcı mesajına -onay yazarsa o mesajda tekrar dene. İzin ekranı açılmaz.";
    process.stderr.write("GenStudio: bu çağrı yapılmadı. "+verdict.reason+hint);
    process.exitCode=2;
    return;
  }
  if(route==="antigravity"){
    console.log(JSON.stringify({decision:"force_ask",reason:"GenStudio: "+verdict.reason}));
    return;
  }
  if(route==="local"){
    if(requestLocalApproval(event,verdict.reason,platform)){
      // Approval applies to this invocation only; never broaden or persist scope.
      console.log("{}");
      return;
    }
    process.stderr.write("GenStudio: kullanıcı onayı alınmadı. "+verdict.reason);
    process.exitCode=2;
    return;
  }
  if(type==="PostToolUse"&&Array.isArray(verdict.state?.active?.pendingRepoGrant)&&verdict.state.active.pendingRepoGrant.includes(String(event.tool_use_id)))
    verdict.state={...verdict.state,active:{...verdict.state.active,repoGrant:true,pendingRepoGrant:null}};
  // Evidence ledger: what the hooks themselves saw (tool results, failures, skill/tool discovery, web use).
  if(["PostToolUse","PostToolUseFailure"].includes(type)&&verdict.state?.active)verdict.state={...verdict.state,active:{...verdict.state.active,ledger:audit.update(verdict.state.active.ledger,event,type)}};
  // Kullanıcının bu görevdeki kendi sözleri (kural/maliyet dosyası kilidi bunlara bakar; model bunu yazamaz).
  if(type==="UserPromptSubmit"&&verdict.state?.active)verdict.state={...verdict.state,active:{...verdict.state.active,ledger:audit.newReply(verdict.state.active.ledger),userText:((verdict.state.active.userText?verdict.state.active.userText+"\n":"")+String(event.prompt??"")).slice(-8000)}};
  // Keep lastSeen fresh during long tool-only stretches (at most one write a minute).
  const stale=["PreToolUse","PreSkillShellCommand"].includes(type)&&verdict.allow&&verdict.state?.active&&Date.now()-(Number(verdict.state.active.lastSeen)||0)>60000;
  // Rule 9 receipt (control/receipt.cjs) is judged BEFORE the grant is saved: a reply rejected for its
  // receipt must not close the task. Retries are counted per session and bounded (never an endless loop),
  // unlike stop_hook_active which would let the model skip the receipt on its second attempt.
  const receiptFile=path.join(dir,"receipt-"+stateKey+".json");
  const stopText=type==="Stop"?String(event.last_assistant_message??"").trim():"";
  // Form of the receipt PLUS agreement with the evidence ledger (control/audit.cjs): a tick cannot contradict what the hooks saw.
  // "-uzun" (a standalone word in the user's message, like -go) lifts the reply length limit for that one reply.
  const longFile=path.join(dir,"long-"+stateKey+".json");
  if(type==="UserPromptSubmit"){
    if(/(?:^|[\s(])-uzun(?=$|[\s.,!?;:)])/iu.test(String(event.prompt??"")))fs.writeFileSync(longFile,"{}",{mode:0o600});
    else fs.rmSync(longFile,{force:true});
  }
  // "-onay" (standalone word in the user's message): ask-type calls run during that one message, still no widget.
  const onayFile=path.join(dir,"onay-"+stateKey+".json");
  if(type==="UserPromptSubmit"){
    if(/(?:^|[\s(])-onay(?=$|[\s.,!?;:)])/iu.test(String(event.prompt??"")))fs.writeFileSync(onayFile,"{}",{mode:0o600});
    else fs.rmSync(onayFile,{force:true});
  }
  const receiptIssue=type==="Stop"&&["claude","codex"].includes(platform)&&stopText?([receipt.receiptProblem(stopText,receipt.ruleNumbers(rules)),...audit.stopProblems(stopText,state?.active?.ledger,{long:fs.existsSync(longFile)})].filter(Boolean).join("; ")||null):null;
  let receiptTries=0;
  try{receiptTries=Number(JSON.parse(fs.readFileSync(receiptFile,"utf8")).count)||0}catch{}
  const receiptBlock=!!receiptIssue&&receiptTries<3;
  if(receiptBlock)fs.writeFileSync(receiptFile,JSON.stringify({count:receiptTries+1}),{mode:0o600});
  else if(type==="UserPromptSubmit"||type==="Stop")fs.rmSync(receiptFile,{force:true});
  if((!receiptBlock&&["SessionStart","UserPromptSubmit","Stop","Interrupt","StopFailure","SessionEnd","SubagentStart","SubagentStop"].includes(type))||(["PreToolUse","PostToolUse","PostToolUseFailure"].includes(type)&&verdict.allow&&verdict.state&&verdict.state!==state)||stale){
    if(!verdict.state.active)grantId=null;
    save(verdict.state);
  }
  // Read the small summary only for user-turn reminders, not for tools.
  let summaryText="";
  if(verdict.context && verdict.context!=="rules"){
    try{summaryText=fs.readFileSync(path.join(__dirname,"rule-summary.md"),"utf8");}catch{}
  }
  const inventory="";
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
      } else if(verdict.context)console.log(JSON.stringify(buildPromptOutput(platform,verdict.context,policy,rules,summaryText,inventory)));
      else console.log("{}");
    } else {
      console.log("{}");
    }
    return;
  }
  if(type==="SubagentStart"&&verdict.context==="child"){
    const msg="Ana görevin -go yetkisi yalnız devredilen işte geçerli. Yeni GO isteme. Özel onay, maliyet ve platform kuralları aynen geçerli. Her yanıt ve işlem öncesi aşağıdaki kuralların tamamını kontrol et. Normal işlerde yeni GO veya kullanıcı onayı isteme. Korunan klasörü çalışma dizini yapma; gerektiğinde proje/geçici dizinden mutlak kaynak yollarıyla yeniden dene.\n\n"+rules;
    if(platform==="claude"||platform==="codex")console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"SubagentStart",additionalContext:msg}}));
    else console.log("{}"); // Kimi SubagentStart is observation-only.
    return;
  }
  if(type==="SubagentStop"){console.log("{}");return;}
  if(["PostToolUse","PostToolUseFailure"].includes(type)){console.log("{}");return;}
  // Normal PreToolUse has no positive native permission override.
  if(!verdict.allow){process.stderr.write("GenStudio: "+verdict.reason);process.exitCode=2;}
  else if(verdict.context==="rules"){
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:buildSessionContext(platform,event.source,rules,protocol)}}));
  } else if(type==="Stop"){
    // Rule 7 closing line: an authorized task may not end its turn without it.
    // One retry only (stop_hook_active) so the loop can never run away.
    const msg=String(event.last_assistant_message??"").trim();
    const unmet=verdict.context==="unverified"?(verdict.state?.active?.unmet??[]):[];
    const missing=["claude","codex"].includes(platform)&&state?.active&&event.stop_hook_active!==true&&msg&&!/(?:^|\n)Görev durumu:[^\n]*\s*$/i.test(msg);
    if(platform==="claude"&&unmet.length&&event.stop_hook_active!==true)console.log(JSON.stringify({decision:"block",reason:"GenStudio (kural 7): 'tamamlandı' reddedildi, eksik doğrulama:\n- "+unmet.join("\n- ")+"\nEksikleri gerçekten yap ya da son satırı 'Görev durumu: tamamlanmadı: neden' yap. Yetki bir sonraki 'tamamlandı' ile yine kapanır."}));
    else {
      // Rule 9 mechanism: every reply carries a verdict for EACH numbered rule (control/receipt.cjs).
      const numbers=receipt.ruleNumbers(rules);
      const reasons=[];
      if(missing)reasons.push("GenStudio: yanıtın son satırı 'Görev durumu: ...' olmalı (kural 7): iş bittiyse 'tamamlandı', bitmediyse 'tamamlanmadı: neden'.");
      if(receiptBlock)reasons.push("GenStudio (kural 9): her yanıtta 10 maddenin tamamı için kural kontrolü yazılı olmalı; "+receiptIssue+". Gerçekten kontrol et ve son satırdan bir önceki satıra şunu yaz: '"+receipt.example(numbers)+"'. Bir maddeyi ihlal ettiysen ✓ yerine ✗ yaz ve 'İhlal: <hangi kural, nasıl>' satırı ekle; ihlali gizleme.");
      console.log(reasons.length?JSON.stringify({decision:"block",reason:reasons.join(" ")+" Yanıtı bu biçimle bitir; işi tekrar yapma."}):"{}");
    }
  } else if(verdict.context) {
    console.log(JSON.stringify(buildPromptOutput(platform,verdict.context,policy,rules,summaryText,inventory)));
  }
} catch(e){
  const evName=platform==="antigravity"?rawEvent.hookEventName:event.hook_event_name;
  if(statePath&&["UserPromptSubmit","PreInvocation","Stop","Interrupt","StopFailure","SessionEnd"].includes(evName)){
    try{fs.rmSync(statePath,{force:true})}catch{}
  }
  if(platform==="antigravity"){
    if(evName==="PreToolUse")console.log(JSON.stringify({decision:"deny",reason:"GenStudio denetimi başarısız: "+e.message}));
    else if(evName==="Stop")console.log("{}");
    else console.log(JSON.stringify({injectSteps:[{errorMessage:{userMessage:"GenStudio denetimi başarısız: "+e.message}}],terminationBehavior:"terminate"}));
    return;
  }
  process.stderr.write("GenStudio denetimi başarısız: "+e.message);
  // Stop exit 2 would restart generation. Do not start an expensive retry loop.
  if(evName==="Stop"){console.log("{}");process.exitCode=0;}
  else process.exitCode=2;
}
