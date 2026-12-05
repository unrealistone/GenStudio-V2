const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { evaluate, adaptAntigravityEvent, buildRuleReminder, approvalRoute } = require("./core.cjs");
const { requestLocalApproval } = require("./approval.cjs");
const root = path.resolve(__dirname,"..");
const platform = process.argv[2];
let rawEvent={}, event={}, statePath;
const hash = s=>crypto.createHash("sha256").update(s).digest("hex");
function buildContextText(policy) {
  const scopeLabels = Object.keys(policy.scopes).join(", ");
  const scopeInstruction = "Üzerinde anlaşılan işlemin kısa açıklamasından sonra son satıra tam olarak \"Yetki kapsamı: \" ön ekini ve yalnızca gereken geçerli etiketleri virgülle ayırarak, ek açıklama veya biçimlendirme olmadan yaz. Geçerli etiketler: " + scopeLabels + ". Örnek: Yetki kapsamı: dosya okuma. Ardından kullanıcıdan tek başına veya cümle içinde açık -go komutunu bekle.";
  return {
    locked:"GenStudio kilitli. Yalnızca konuş. İşlem önerini kullanıcıya kısa açıkla. " + scopeInstruction,
    no_scope:"Geçerli işlem kapsamı bulunmadı. İşlem yapma. Önce kullanıcıyla kapsamı netleştir. " + scopeInstruction,
    revoked:"GenStudio: yetki kullanıcı tarafından kapatıldı. İşlem yapma, yalnızca konuş. Yeni bir işlem için kapsamı netleştir. " + scopeInstruction,
    granted:"GenStudio: üzerinde anlaşılan işlem yetkilendirildi. Gerekli alt adımları tekrar izin istemeden yap; kapsamı aşma. Ara yanıtlarda mevcut kapsamı belirtirsen bilgi amaçlı 'Mevcut yetki kapsamı: ...' biçimini kullan. Görev tamamlandığında son satıra 'Görev durumu: tamamlandı' yaz; yeni görev veya ek yetki gerekiyorsa mevcut görevi kapatıp 'Yeni yetki kapsamı: ...' veya 'Yetki kapsamı: ...' ile yeni onay iste.",
    active:"GenStudio: mevcut görev yetkisi aktif. Kullanıcının mesajını onaylanan görev ve kapsam içinde yanıtlayıp çalışmaya devam et. Yetkiyi başka bir göreve taşıma; kapsam dışına çıkılacaksa veya yeni bir görev gerekiyorsa yeni yetki talebi sunup -go bekle. Görev tamamlandığında son satıra 'Görev durumu: tamamlandı' yaz."
  };
}
const protocol = "\n\n# Yetki akışı\nGenStudio başlangıç denetimi çalıştı. Ortak kurallar proje giriş dosyasından yüklenir; ayrı dosya okuma çağrısı gerekmez. İşlem önerisini kullanıcıyla netleştir. Üzerinde anlaşılmış işlemin kısa açıklamasından sonra, yalnız gereken yetkileri şu biçimde son satırda bildir: Yetki kapsamı: dosya okuma, web araştırması, yerel çalışma, alt ajan, iletişim, kalıcı kayıt. Örnek liste tüm yetkileri istemen gerektiği anlamına gelmez. Kullanıcı tek başına veya cümle içinde açık -go yazınca o kapsam, onaylanan görev boyunca açılır. Çalışma sırasında kullanıcının soru sorması, durum öğrenmesi veya kapsam içi geri bildirim vermesi yetkiyi sıfırlamaz; DUR/STOP/İPTAL/KİLİTLE veya 'yetkiyi geri çek' komutları yetkiyi anında kapatır. Görev tamamlandığında son satıra 'Görev durumu: tamamlandı' yaz; yetki başka göreve taşınmaz. Yeni görev veya ek yetki için yeni 'Yetki kapsamı: ...' (aynı kapsamlı yeni görevde 'Yeni yetki kapsamı: ...' veya önce 'Görev durumu: tamamlandı') sunup yeni -go bekle. Yerel çalışma dosya okuma ve uygulama araçlarını kapsar; web ve kalıcı kayıt ayrı yetkilerdir. Tanımsız aracı, yetkiyi veya kapsamı başka yöntemle aşma. Denetimin izin vermediği araç çağrıları kullanıcıya onay penceresi olarak iletilir; yalnız açık onaylanan çağrı ilerler, bu onay başka çağrıya veya genel kapsama aktarılmaz. Gerekli yetenekler mevcut değilse işe başlamadan açıkla. İşlem sonunda varsa kalan sorunları kısa bildir. Kural ihlalini düzeltmek için yeni iş başlatma.";

function readAntigravityTranscript(transcriptPath) {
  if(typeof transcriptPath!=="string"||!transcriptPath.trim())return {};
  try {
    const lines=fs.readFileSync(transcriptPath,"utf8").split(/\r?\n/).filter(Boolean);
    let turnId=null, lastAssistantMessage="", truncatedIdx=-1;
    for(let i=0;i<lines.length;i++){
      let row;
      try{row=JSON.parse(lines[i]);}catch{continue;}
      if(row.type==="USER_INPUT"){
        turnId=String(row.step_index??i);
        lastAssistantMessage="";
        truncatedIdx=-1;
      } else if(row.type==="PLANNER_RESPONSE"&&typeof row.content==="string"&&row.content.trim()){
        lastAssistantMessage=row.content;
        truncatedIdx=Array.isArray(row.truncated_fields)&&row.truncated_fields.includes("content")?i:-1;
      }
    }
    if(truncatedIdx>=0){
      const fullPath=path.join(path.dirname(transcriptPath),"transcript_full.jsonl");
      try {
        const fullLines=fs.readFileSync(fullPath,"utf8").split(/\r?\n/).filter(Boolean);
        if(fullLines[truncatedIdx]){
          const fullRow=JSON.parse(fullLines[truncatedIdx]);
          if(typeof fullRow.content==="string")lastAssistantMessage=fullRow.content;
        }
      } catch {}
    }
    return {turnId,lastAssistantMessage};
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
  if(["codex","antigravity","kimi"].includes(platform) && norm(fs.readFileSync(path.join(root,"AGENTS.md"),"utf8"))!=="# GenStudio\n\nOturum başında aşağıdaki ortak kurallar otomatik olarak geçerlidir. Başlatma izni verilmeden araştırma veya üretim işlemi yapma. Kuralları okumak izin değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.\n\nVideo projelerinde, kullanıcının belirttiği Google Drive proje klasörünü doğrudan çalışma dizini olarak kullan. İşe başlama yetkisi verildikten sonra projects/README.md talimatlarını ve varsa proje klasöründeki PROJECT.md dosyasını oku. İş tamamlanınca proje durumunu aynı klasörde kaydet; yeni işe başlama izni taşınmaz. Klasör erişilemiyorsa başka yerde yeni kopya açıp eşitlendiğini iddia etme.\n\n"+rules.trimEnd()+"\n")throw Error("AGENTS.md ortak kurallarla eşleşmiyor");
  const policyRaw=fs.readFileSync(path.join(__dirname,"policy.json"),"utf8");
  const policy=JSON.parse(policyRaw);
  const contextText=buildContextText(policy);
  const fingerprint=hash(rules+"\0"+policyRaw+"\0"+fs.readFileSync(path.join(__dirname,"core.cjs"),"utf8")+"\0"+fs.readFileSync(__filename,"utf8")+"\0"+fs.readFileSync(path.join(__dirname,"approval.cjs"),"utf8"));
  const sessionId=platform==="antigravity"?rawEvent.conversationId:rawEvent.session_id;
  if(typeof sessionId!=="string"||!sessionId.trim())throw Error("Oturum kimliği eksik");
  const dir=path.join(os.homedir(),".genstudio","sessions");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  statePath=path.join(dir,hash(platform+"\0"+root+"\0"+sessionId)+".json");
  let state=null;
  const rawType=platform==="antigravity"?rawEvent.hookEventName:rawEvent.hook_event_name;
  try {
    const stored=JSON.parse(fs.readFileSync(statePath,"utf8"));
    if(stored.fingerprint===fingerprint)state=stored.state;
  } catch(e) { if(e.code!=="ENOENT" && rawType==="PreToolUse")throw e; }
  if(platform==="antigravity"){
    const tInfo=readAntigravityTranscript(rawEvent.transcriptPath);
    const adapted=adaptAntigravityEvent(rawEvent,state,tInfo);
    if(adapted.skip){console.log("{}");return;}
    event=adapted.event;
  } else {
    event=rawEvent;
  }
  const verdict=evaluate(event,state,policy,platform);
  const type=event.hook_event_name;
  const route=approvalRoute(event,verdict,platform);
  if(route==="claude"){
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"ask",permissionDecisionReason:"GenStudio: "+verdict.reason}}));
    return;
  }
  if(route==="antigravity"){
    console.log(JSON.stringify({decision:"force_ask",reason:"GenStudio: "+verdict.reason}));
    return;
  }
  if(route==="local"){
    if(requestLocalApproval(event,verdict.reason,platform)){
      // Approval applies to this invocation only; never broaden or persist scope.
      if(type==="ConfigChange")fs.rmSync(statePath,{force:true});
      console.log("{}");
      return;
    }
    process.stderr.write("GenStudio: kullanıcı onayı alınmadı. "+verdict.reason);
    process.exitCode=2;
    return;
  }
  if(["SessionStart","UserPromptSubmit","Stop","Interrupt","StopFailure","SessionEnd"].includes(type)){
    if(!verdict.state.active&&!verdict.state.pending.length)fs.rmSync(statePath,{force:true});
    else {
      const temp=statePath+"."+process.pid+".tmp";
      fs.writeFileSync(temp,JSON.stringify({fingerprint,state:verdict.state}),{mode:0o600,flag:"wx"});
      fs.renameSync(temp,statePath);
    }
  }
  const ruleReminder=buildRuleReminder(rules);
  if(platform==="antigravity"){
    if(rawType==="PreToolUse"){
      console.log(JSON.stringify(verdict.allow?{decision:"allow"}:{decision:"deny",reason:"GenStudio: "+verdict.reason}));
    } else if(rawType==="SessionStart"){
      console.log(JSON.stringify({injectSteps:[{systemMessage:{systemMessage:"GenStudio başlangıç denetimi çalıştı."+protocol}}]}));
    } else if(rawType==="PreInvocation"){
      if(!verdict.allow)console.log(JSON.stringify({injectSteps:[{errorMessage:{userMessage:"GenStudio: "+verdict.reason}}],terminationBehavior:"terminate"}));
      else if(verdict.context)console.log(JSON.stringify({injectSteps:[{systemMessage:{systemMessage:contextText[verdict.context]+"\n\n"+ruleReminder}}]}));
      else console.log("{}");
    } else {
      console.log("{}");
    }
    return;
  }
  if(!verdict.allow){process.stderr.write("GenStudio: "+verdict.reason);process.exitCode=2;}
  else if(verdict.context==="rules"){
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:(event.source==="compact"?rules:"GenStudio başlangıç denetimi çalıştı.")+protocol}}));
  } else if(verdict.context) {
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"UserPromptSubmit",additionalContext:contextText[verdict.context]+"\n\n"+ruleReminder}}));
  } else if(type==="Stop")console.log("{}");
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
