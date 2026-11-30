const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { evaluate } = require("./core.cjs");
const root = path.resolve(__dirname,"..");
const platform = process.argv[2];
let event={}, statePath;
const hash = s=>crypto.createHash("sha256").update(s).digest("hex");
const contextText = {
  locked:"GenStudio kilitli. Yalnızca konuş. İşlem önerini kullanıcıya kısa açıkla. İşlem üzerinde anlaşılırsa son satıra izin kapsamını yaz; GO bekle.",
  no_scope:"Geçerli işlem kapsamı bulunmadı. İşlem yapma. Önce kullanıcıyla kapsamı netleştir.",
  granted:"GenStudio: üzerinde anlaşılan işlem yetkilendirildi. Gerekli alt adımları tekrar izin istemeden yap; kapsamı aşma."
};
try {
  if(!["claude","codex"].includes(platform))throw Error("Platform doğrulanamadı");
  event=JSON.parse(fs.readFileSync(0,"utf8"));
  if(typeof event.session_id!=="string"||!event.session_id.trim())throw Error("Oturum kimliği eksik");
  const rules=fs.readFileSync(path.join(root,"RULES.md"),"utf8");
  // Generated Codex instructions must match the canonical rules before any grant.
  if(platform==="codex" && fs.readFileSync(path.join(root,"AGENTS.md"),"utf8")!=="# GenStudio\n\nOturum başında aşağıdaki ortak kurallar otomatik olarak geçerlidir. Başlatma izni verilmeden araştırma veya üretim işlemi yapma. Kuralları okumak izin değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.\n\nVideo projelerinde, kullanıcının belirttiği Google Drive proje klasörünü doğrudan çalışma dizini olarak kullan. İşe başlama yetkisi verildikten sonra projects/README.md talimatlarını ve varsa proje klasöründeki PROJECT.md dosyasını oku. İş tamamlanınca proje durumunu aynı klasörde kaydet; yeni işe başlama izni taşınmaz. Klasör erişilemiyorsa başka yerde yeni kopya açıp eşitlendiğini iddia etme.\n\n"+rules.trimEnd()+"\n")throw Error("AGENTS.md ortak kurallarla eşleşmiyor");
  const policyRaw=fs.readFileSync(path.join(__dirname,"policy.json"),"utf8");
  const policy=JSON.parse(policyRaw);
  const fingerprint=hash(rules+"\0"+policyRaw+"\0"+fs.readFileSync(path.join(__dirname,"core.cjs"),"utf8")+"\0"+fs.readFileSync(__filename,"utf8"));
  const dir=path.join(os.homedir(),".genstudio","sessions");
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  statePath=path.join(dir,hash(platform+"\0"+root+"\0"+event.session_id)+".json");
  let state=null;
  try {
    const stored=JSON.parse(fs.readFileSync(statePath,"utf8"));
    if(stored.fingerprint===fingerprint)state=stored.state;
  } catch(e) { if(e.code!=="ENOENT" && event.hook_event_name==="PreToolUse")throw e; }
  const verdict=evaluate(event,state,policy,platform);
  const type=event.hook_event_name;
  if(["SessionStart","UserPromptSubmit","Stop","Interrupt","StopFailure","SessionEnd"].includes(type)){
    if(!verdict.state.active&&!verdict.state.pending.length)fs.rmSync(statePath,{force:true});
    else {
      const temp=statePath+"."+process.pid+".tmp";
      fs.writeFileSync(temp,JSON.stringify({fingerprint,state:verdict.state}),{mode:0o600,flag:"wx"});
      fs.renameSync(temp,statePath);
    }
  }
  if(!verdict.allow){process.stderr.write("GenStudio: "+verdict.reason);process.exitCode=2;}
  else if(verdict.context==="rules"){
    const protocol="\n\n# Yetki akışı\nGenStudio başlangıç denetimi çalıştı. Ortak kurallar proje giriş dosyasından yüklenir; ayrı dosya okuma çağrısı gerekmez. İşlem önerisini kullanıcıyla netleştir. Üzerinde anlaşılmış işlemin kısa açıklamasından sonra, yalnız gereken yetkileri şu biçimde son satırda bildir: Yetki kapsamı: dosya okuma, web araştırması, yerel çalışma, alt ajan, iletişim, kalıcı kayıt. Örnek liste tüm yetkileri istemen gerektiği anlamına gelmez. Kullanıcı yalnız GO/BAŞLA yazınca o kapsam açılır. Yerel çalışma dosya okuma ve uygulama araçlarını kapsar; web ve kalıcı kayıt ayrı yetkilerdir. Tanımsız aracı, yetkiyi veya kapsamı başka yöntemle aşma. Gerekli yetenekler mevcut değilse işe başlamadan açıkla. İşlem sonunda varsa kalan sorunları kısa bildir. Kural ihlalini düzeltmek için yeni iş başlatma.";
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:(event.source==="compact"?rules:"GenStudio başlangıç denetimi çalıştı.")+protocol}}));
  } else if(verdict.context) {
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"UserPromptSubmit",additionalContext:contextText[verdict.context]}}));
  } else if(type==="Stop")console.log("{}");
} catch(e){
  if(statePath&&["UserPromptSubmit","Stop","Interrupt","StopFailure","SessionEnd"].includes(event.hook_event_name)){
    try{fs.rmSync(statePath,{force:true})}catch{}
  }
  process.stderr.write("GenStudio denetimi başarısız: "+e.message);
  // Stop exit 2 would restart generation. Do not start an expensive retry loop.
  if(event.hook_event_name==="Stop"){console.log("{}");process.exitCode=0;}
  else process.exitCode=2;
}
