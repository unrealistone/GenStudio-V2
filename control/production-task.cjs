"use strict";
// The controller owns the requested output. A script, render attempt or model
// status string cannot substitute for the requested finished video.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const evidence=require("./native-evidence.cjs");
const phaseContract=require("./phase-contract.cjs");
const intent=require("./creative-intent.cjs");
const tr=s=>String(s??"").toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFKD").replace(/\p{M}/gu,"");
const isVideoRequest=text=>{
  if(intent.scriptOnly(text)||intent.topicsOnly(text)||intent.voiceOnly(text))return false;
  const s=tr(text);
  if(/\b(?:nasil|mumkun mu|yapabilir misin|yapabilir miyim|ne demek|nasil yapilir)\b/.test(s)&&!/(?:\b(?:yapacagiz|uretecegiz|hazirlayacagiz|olusturacagiz)\b)/.test(s))return false;
  return /\b(?:video(?:yu|su|sunu|nun|muz)?|reels|shorts)\b[^.!?\n]{0,90}\b(?:yap(?:acagiz|alim|acaksin|ilacak)?|uret\w*|hazirla\w*|olustur\w*|cikar\w*|olacak)\b/.test(s)||/\b(?:yap|uret|hazirla|olustur)\s+(?:bir\s+)?(?:video|shorts|reels)\b/.test(s);
};
function reviewOnly(text){
  if(intent.scriptOnly(text)||intent.voiceOnly(text))return false;
  const s=tr(text);
  return !isVideoRequest(text)&&/\b(?:kritik|elestir\w*|degerlendir\w*|oku\w*|incele\w*)\b/.test(s)&&!/(?:\b(?:yeniden yaz|metni yaz|metni duzelt|duzeltip|yeniden yap|uret|olustur|degistir)\b)/.test(s)&&/\b(?:metn\w*|yazdig\w*|verdigin|kendine|taslag\w*|senaryo\w*)\b/.test(s);
}
function refinement(text){
  const s=tr(text);
  if(isVideoRequest(text)||/\b(?:yeni gorev|baska gorev|baska konu|baska video)\b/.test(s))return false;
  return voiceApproval(text)||reviewOnly(text)||/\b(?:metn\w*|seslendirme\w*|ses maliyeti|gorsel\w*|goruntu\w*|klip\w*|anlatim\w*|taslag\w*|senaryo\w*|kurgu\w*|sahne\w*|onceki|devam|bu video|bu is|repoda|ai brain)\b/.test(s);
}
function describe(text,profile=intent.profile(text)){
  const audio=intent.voiceOnly(text),script=intent.scriptOnly(text);
  if((!audio&&!script&&!isVideoRequest(text))||reviewOnly(text))return null;
  const s=tr(text);
  const m=/(\d+(?:[.,]\d+)?)\s*(saniye|sn\b|dakika|dk\b)/.exec(s);
  const duration=m?Number(m[1].replace(",","."))*(/^(?:dakika|dk)/.test(m[2])?60:1):null;
  const aspect=/\b(?:dikey|9\s*:\s*16)\b/.test(s)?"9:16":/\b(?:yatay|16\s*:\s*9)\b/.test(s)?"16:9":/\b1\s*:\s*1\b/.test(s)?"1:1":/\b4\s*:\s*5\b/.test(s)?"4:5":null;
  const brand=profile.brand??null;
  const channel=profile.channel??null;
  const genre=/\b(?:tutorial|ekran kaydi|egitim videosu)\b/.test(s)?"tutorial-screen":/\bbelgesel\b/.test(s)?"documentary-history":/\b(?:roportaj|talking head)\b/.test(s)?"talking-head-broll":/\bshowreel\b/.test(s)?"motion-showreel":aspect==="9:16"?"shorts-kinetic":"hybrid";
  const voice=/\b(?:seslendirme|ses klon\w*|tts)\b/.test(s),clone=/\b(?:ses klon\w*|kendi sesim\w*)\b/.test(s),gemini=/\bgemini\b/.test(s)||(audio&&profile.voiceProvider==="gemini")||(audio&&profile.brand==="sahi"&&!/\belevenlabs\b/.test(s));
  return {schema:1,id:crypto.randomUUID(),kind:audio?"audio":script?"script":"video",creative_protocol:!audio,managed_host:true,native_host:true,durationSeconds:duration,aspect,brand,channel,genre,voice:audio||(!script&&voice),clone:!script&&(clone||(audio&&profile.clone===true)),gemini:!script&&gemini,
    requiresPhoto:/\bgercek\s+(?:gorsel\w*|fotograf\w*)/.test(s),requiresFootage:/\bgercek\s+(?:video\w*|klip\w*|gorsel\w*\s+ve\s+video\w*)/.test(s),
    news:!audio&&(profile.news===true||/\b(?:gundem|haber)\b/.test(s)),realMedia:/\bgercek\s+(?:gorsel\w*|goruntu\w*|video\w*|klip\w*)/.test(s),
    freshProject:/\b(?:yeni klasor|yeni proje|sifirdan)\b/.test(s),drive:/\bdrive\b|\bdrivede\b|\bdrive[’']?da\b/.test(s),
    noOtherProjects:/\b(?:diger|baska|eski)\s+proje\w*[^.!?\n]{0,45}\b(?:bakma|inceleme|okuma)\b/.test(s)};
}
function prepare(active,root,home=os.homedir()){
  const p=active?.production;if(!p||p.workspace||p.prepareAttempted)return active;
  const spec={...p,brief:active.request.text,...(p.kind==="audio"&&active.sourceScript?{source_script:active.sourceScript}:{})};
  const tool=path.join(root,"tools","production_run.py");
  let failure="Üretim hazırlığı çalışmadı.";
  for(const python of process.platform==="win32"?["python","py"]:["python3","python"]){
    const r=spawnSync(python,[tool,"prepare"],{input:JSON.stringify(spec),cwd:root,encoding:"utf8",timeout:5000,maxBuffer:512*1024,windowsHide:true,env:{...process.env,GENSTUDIO_PREFLIGHT_LOCAL_ONLY:"1",GENSTUDIO_JOB_HOME:process.env.GENSTUDIO_JOB_HOME||path.join(os.tmpdir(),"GenStudioWork")}});
    if(r.error?.code==="ENOENT")continue;
    if(r.status===0){try{const result=JSON.parse(r.stdout);if(result.ok&&path.isAbsolute(result.workspace))return {...active,production:{...p,prepareAttempted:true,...result}};}catch{}}
    break;
  }
  return {...active,production:{...p,prepareAttempted:true,prepareError:failure}};
}
// A direct user's affirmative, operation-specific statement can authorize one
// priced speech request. Quoted text and negation cannot create that grant.
function voiceApproval(text){
  const s=tr(String(text??"").replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|"[^"\n]*"|“[^”\n]*”/gu," ").replace(/^\s*>[^\n]*/gm," "));
  if(/\b(?:onaylamiyorum|onaylamadim|onayim yok|onay verme|izin vermiyorum|ucret cikarma|para harcama)\b/.test(s))return false;
  return /\b(?:ses(?:lendirme)? maliyeti(?:ni)?|ses(?:lendirme)? ucreti(?:ni)?|gemini (?:tts )?(?:maliyeti(?:ni)?|ucreti(?:ni)?))\s+(?:icin\s+)?(?:onayim var|onay veriyorum|onayliyorum|izin veriyorum)\b/.test(s);
}
// Accept an explicit affirmative answer to a recorded, operation-specific
// question from the same session/job. Generic acknowledgements grant nothing.
function affirmativeReply(text){
  return /^(?:evet[, ]+)?(?:onayliyorum|onay veriyorum|izin veriyorum|veriyorum)(?:[.! ]*|[ ]+-go[.! ]*)$/.test(tr(text).trim());
}
function voiceApprovalReply(active,text){
  return !!active?.production?.pendingVoiceApproval&&!active.production.voiceApprovalIssued&&affirmativeReply(text);
}
function recordVoiceQuestion(active,message){
  const p=active?.production;if(!p||!p.gemini||!p.voice||p.voiceApprovalIssued||active.turnMode!=="work")return active;
  const s=tr(message).replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g," ");
  // A request is only pending when the actual assistant output asks about
  // the specific Gemini speech cost. No new authority until the user answers.
  const asked=s.split(/(?<=\?)|\n/).some(q=>q.includes("?")&&/\bgemini\b/.test(q)&&/\b(?:tts|ses|seslendirm\w*)\b/.test(q)&&/\b(?:maliyet\w*|ucret\w*|harcama\w*)\b/.test(q)&&/\b(?:onayliyor musun|onayliyor musunuz|onay veriyor musun|onay veriyor musunuz)\b/.test(q));
  return asked?{...active,production:{...p,pendingVoiceApproval:true}}:active;
}
function explicitGeminiUse(text){
  const s=tr(String(text??"").replace(/```[\s\S]*?(?:```|$)|"[^"\n]*"|“[^”\n]*”/gu," ").replace(/^\s*>[^\n]*/gm," "));
  if(/\b(?:kullanma|kullanilmasin|ucret cikarma|para harcama|onaylamiyorum|istemiyorum|sadece ucretsiz)\b/.test(s))return false;
  return s.split(/[.!?\n]+/).some(line=>/\bgemini\b/.test(line)&&/\b(?:tts|seslendirme|ses klon\w*)\b/.test(line)&&/\b(?:kullan|kullanin|kullanacagiz|kullanilacak|yapilacak|yapacaksin|yapacagiz|yap)\b/.test(line));
}
function issueVoiceApproval(active,event,home=os.homedir(),sessionFile){
  const p=active?.production;if(!sessionFile||!p?.workspace||!p.gemini||!p.voice||active.turnMode!=="work"||p.voiceApprovalIssued||event.delegated||event.agent_id||!(voiceApproval(event.prompt)||voiceApprovalReply(active,event.prompt)||(active.goTurn&&(explicitGeminiUse(active.request?.text)||require("./paid-intent.cjs").permitsPaid(active,"gemini-api")))))return active;
  // Pricing reviewed 2026-12-18, using the announced higher 2027 standard
  // rates for the conservative estimate. Scope: one request, never auto-repeat.
  const limit=p.kind==="audio"&&!p.durationSeconds?4096:Math.min(4096,Math.max(256,Math.ceil((p.durationSeconds||30)*50)));
  const dir=path.join(home,".genstudio","voice-grants");fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const record={schema:1,id:p.id,workspace:p.workspace,sessionFile:path.basename(sessionFile),model:"gemini-3.8-flash-tts",maxOutputTokens:limit,maxInputBytes:8192,estimatedMaxUsd:Math.round((8192+limit*18)/1000000*1e6)/1e6,pricingSource:"https://ai.google.dev/gemini-api/docs/pricing#gemini-3.8-flash-tts",createdAt:Date.now(),expiresAt:Date.now()+86400000};
  try{fs.writeFileSync(path.join(dir,p.id+".json"),JSON.stringify(record),{mode:0o600,flag:"wx"});}catch(e){if(e.code!=="EEXIST")throw e;}
  // Keep the initial preparation snapshot visibly distinct from live status;
  // persist the recorded grant alongside it so the agent cannot mistake the
  // pre-approval snapshot for a missing approval on this user turn.
  const jobPath=path.join(p.workspace,"job.json");
  try{
    const job=JSON.parse(fs.readFileSync(jobPath,"utf8"));
    if(job.id===p.id&&job.workspace===p.workspace){
      job.preflight={...job.preflight,gemini_task_cost_approved:true,gemini_cost_approved:true};
      const tmp=jobPath+"."+crypto.randomUUID()+".tmp";
      try{fs.writeFileSync(tmp,JSON.stringify(job,null,2)+"\n",{mode:0o600,flag:"wx"});fs.renameSync(tmp,jobPath);}finally{fs.rmSync(tmp,{force:true});}
    }
  }catch{} // The live grant is authoritative, never a project-authored snapshot.
  return {...active,production:{...p,pendingVoiceApproval:false,voiceApprovalIssued:true}};
}
function prompt(active){
  const p=active?.production;if(!p)return "";
  if(active.turnMode!=="work")return "Mevcut video görevi beklemede. Kullanıcının yalnız istediği incelemeyi/eleştiriyi ver; yeni metin, yeni dosya, araştırma veya üretim başlatma.";
  if(p.kind==="audio"&&!p.gemini)return "Yalnız seslendirme görevi. Kullanıcının mevcut seçilmiş ses aracını kullan; başka sağlayıcıya geçme veya yeni ücret onayı uydurma. Gemini seçilmemişse ilgili mevcut araç yolunu değerlendir."; 
  if(p.kind==="audio")return p.workspace?`Yalnız seslendirme görevi. Çalışma: ${p.workspace}. ${p.voiceApprovalIssued?"Bu görevin tek ücretli Gemini çağrısı önceden onaylandı; yeniden onay veya ücretsiz kullanım kanıtı isteme.":""} Kullanıcının seçtiği son metni aynen mevcut Drive/yerel kaynaktan al ve bu göreve script/narration.txt olarak koy; yeni metin, haber araştırması, video veya denetmen üretme. python tools/production_run.py voice --project "${p.workspace}" --source script/narration.txt mevcut Gemini klonu ve Modal köprüsünü kullanır. Kelime sınırları ve işlenmiş ses kontrolü aynı yürütücüde otomatik çalışır; ham kaydı veya ses seviyesine göre kesilmiş başka çıktıyı teslim etme. Gerçek ses dosyasını teslim et. Modal SDK yoksa komutun mevcut köprü adımlarını uygula; yeni API anahtarı/izin istemeden mevcut Modal erişimini dene.`:"Yalnız seslendirme görevi; mevcut hazırlığı kullan, video başlatma.";
  if(p.kind==="script")return p.workspace?`Yalnız metin/senaryo teslimi; ses, görsel veya video üretme. Çalışma: ${p.workspace}. Mevcut örnek ve uzmanlık bağlamı otomatik yüklendi. Gerçek malzeme ve onaylı örnekleri karşılaştır, seçilen giriş/akışı doğrudan creative part/execute ile 01_story_radio.json olarak oluştur. Araştırılmış malzemeyi yeniden üretme. Yalnız istenen metni teslim et. Ayrı üslup denetmeni yok.`:"Yalnız metin görevi; hazırlık erişimini düzelt, video başlatma.";
  if(!p.workspace)return "Hedef bitmiş video; metin teslimi değildir. Hazırlık çalışmadıysa tools/production_run.py ve gerçek ortam erişimini kontrol et; görevi metne indirgeme.";
  const approval=p.voiceApprovalIssued?" Bu işin tek ses çağrısı için kullanıcı onayı kaydedildi; yeni onay isteme.":"";
  const constraints=[p.aspect,p.durationSeconds?`${p.durationSeconds} sn`:null,p.clone?"kullanıcının ses klonu":null,p.realMedia?"gerçek medya":null].filter(Boolean).join(", ");
  return `Bitmiş video görevi (${constraints||"brief"}). Çalışma: ${p.workspace}. ${p.workflow===2?"Mevcut uzmanlık bağlamı sistem tarafından yüklenir. Her yaratıcı iş parçasının hedefini, girdi/çıktısını ve gerekiyorsa özelliklerini belirle; araç seçimi ve yürütme için production_run.py part/execute kullan. catalog gerçek kayıtlı işlem türlerini verir. Yaratıcı karar gereken parçayı creative part/execute ile oluştur: seçilen somut akış ve araç doğrudan yürütme girdisidir. Hazır işlevi yeniden yazma. ":"İlgili aşama bağlamını işlemden önce oku. "}Metin alt aşamadır. Araştırma, medya ve sahneler ses erişiminden bağımsız ilerler. Gemini için production_run.py voice, sahneler için assemble, teslim için finish --project "${p.workspace}" --video exports/final.mp4. Aynı yetkiyi kullan; teknik kontrol için kullanıcıdan izin isteme.${approval}`;
}
function observe(active,event,success){
  if(!active?.production||!success)return active;
  // A new verified output opens a new recovery step. Repeated status
  // messages and duplicate cached output never replenish the retry budget.
  const produced=event.tool_response??event.tool_output;
  const command=String(event.tool_input?.command??event.tool_input?.CommandLine??"");
  if(active.production.workflow===2 && /production_run\.py["']?\s+(execute|assemble|voice)\s/.test(command)){
    try{
      const rec=JSON.parse(typeof produced==="string"?produced:produced?.stdout);
      const file=path.resolve(active.production.workspace,rec.output??rec.video??rec.audio);
      const rel=path.relative(active.production.workspace,fs.realpathSync(file));
      if(rec.ok && !rec.cached && !rel.startsWith("..") && !path.isAbsolute(rel) &&
         !(active.progressDigests??[]).includes(rec.sha256) &&
         crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")===rec.sha256)
        active={...active,progressDigests:[...(active.progressDigests??[]),rec.sha256],stopAttempts:0,lastStopIssues:null,completionRejected:false};
    }catch{} // Unverified results do not count as progress.
  }
  const observed=active.production.workflow===2?active.production:phaseContract.observe(active.production,event);
  if(observed!==active.production)active={...active,production:observed};
  const p=active.production;
  const names=["Read","ReadFile","read_file","view_file"];
  const input=event.tool_input??{};
  const f=input.file_path??input.path??input.Path??input.AbsolutePath;
  const cmd=String(input.command??input.CommandLine??"");
  if(/^(?:python(?:3)?|py)\s+(?:["'])?[^\r\n;|&]*production_run\.py["']?\s+(?:finish|execute)\s+/.test(cmd)&&!/[;|&`\r\n]/.test(cmd)&&p.workspace){
    const body=event.tool_response??event.tool_output;
    const output=typeof body==="string"?body:typeof body?.stdout==="string"?body.stdout:"";
    const lines=output.split(/\r?\n/).filter(x=>x.trim().startsWith("{"));
    try{const rec=JSON.parse(lines.at(-1));if(rec.ok===true&&rec.passed===true&&rec.id===p.id&&rec.workspace===p.workspace&&/^[a-f0-9]{64}$/.test(rec.sha256))return {...active,evidence:{...(active.evidence??{}),videoProduced:true,videoVerified:true},production:{...p,finishedSha:rec.sha256,finishObserved:true}};}catch{}
  }
  if(!p.phaseContexts&&names.includes(event.tool_name)&&typeof f==="string"&&p.workspace&&path.resolve(event.cwd??".",f)===path.join(p.workspace,"script","style_context.md")){
    const receipt=phaseContract.readReceipt(path.resolve(event.cwd??".",f),event,p.styleReadReceipt);
    if(receipt)return {...active,production:{...p,styleRead:receipt.complete,styleReadReceipt:receipt}};
  }
  if(p.phaseContexts&&phaseContract.phasesFor(active,event,require("./policy.json")).phases.includes("subtitles"))return {...active,production:{...p,usedSubtitles:true}};
  return active;
}
function preTool(active,event,policy){
  if(!active?.production)return null;
  const p=active.production,n=event.tool_name,input=event.tool_input??{};
  if(active.turnMode!=="work")return "Bu tur yalnız kullanıcının yeni mesajını yanıtlamak için. Yeni üretim, araştırma veya dosya değişikliği yapma; önceki video görevi korunuyor.";
  const stageProblem=phaseContract.gate(active,event,policy);if(stageProblem)return stageProblem;
  if(p.native_host&&p.gemini&&(p.kind==="audio"||p.voice)){
    const cmd=String(input.command??input.CommandLine??"");
    // Known direct speech helpers are subprocesses of the common runner,
    // not alternative entrypoints for the native conversational agent.
    if(/\b(?:tts_natural|voice_pipeline|voice_integrity)\.py\b/i.test(cmd)&&!/\b(?:production_run\.py|test\.py)\b/.test(cmd))return "Mevcut ücret ve kelime bütünlüğü denetimini koruyan production_run.py voice yolunu kullan. Yeni onay gerekmez.";
  }
  // Read context BEFORE the first authored script, not a retrospective tick.
  if(!p.phaseContexts&&p.workspace&&!p.styleRead&&(p.voice||p.news)){
    const target=input.file_path??input.path??input.Path??input.AbsolutePath;
    const name=typeof target==="string"?path.basename(target):"";
    const cmd=String(input.command??input.CommandLine??"");
    if((policy.directWrites??[]).includes(n)&&/^(?:01_story_radio\.json|script(?:_draft|_v\d+)?\.(?:md|txt)|narration\.(?:md|txt))$/i.test(name)||/\b(?:tts_natural|production_run\.py\s+voice)\b/.test(cmd))return "İlk metin/ses üretiminden önce bu görev için hazırlanan script/style_context.md dosyasını tam oku. Sonradan düzeltme yerine baştan uygula.";
  }
  if(p.noOtherProjects){
    const target=input.file_path??input.path??input.Path??input.AbsolutePath;
    if(typeof target==="string"&&p.workspace){
      const actual=path.resolve(event.cwd??".",target),project=evidence.projectRoot(actual),mine=evidence.projectRoot(p.workspace);
      if(project&&mine&&project!==mine)return "Kullanıcı diğer proje dosyalarına bakılmamasını istedi. Yalnız bu işin çalışma klasörünü kullan.";
    }
  }
  return null;
}
function finishIssues(active){
  const p=active?.production;if(!p)return [];
  if(!p.workspace)return [p.kind==="script"?"Metin görevinin çalışma klasörü yok.":"Bitmiş video için gerçek çalışma klasörü ve çıktı yok."];
  const phaseIssues=phaseContract.finishIssues(active);if(phaseIssues.length)return phaseIssues;
  if(p.kind==="script"||p.kind==="audio"){
    for(const python of process.platform==="win32"?["python","py"]:["python3","python"]){
      const r=spawnSync(python,[path.join(__dirname,"../tools/production_run.py"),"status","--project",p.workspace],{encoding:"utf8",timeout:10000,maxBuffer:512*1024,windowsHide:true,env:{...process.env,GENSTUDIO_PREFLIGHT_LOCAL_ONLY:"1"}});
      if(r.error?.code==="ENOENT")continue;
      try{const result=JSON.parse(r.stdout);if(p.kind==="audio")return r.status===0&&result.audioCurrent===true?[]:["Seçilen metnin gerçek ses dosyası henüz doğrulanmadı."];if(r.status!==0||result.storyCurrent!==true)return ["Seçilen yaratıcı karardan üretilmiş güncel metin yok."];return p.news&&p.workflow!==2?[...require("./stage-gate.cjs").scriptProblems(p.workspace),...require("./stage-gate.cjs").claimsProblems(p.workspace,{needs_claims:true},active.ledger)]:[];}catch{return ["İstenen çıktı doğrulanamadı."];}
    }
    return ["Çıktı doğrulama aracı erişilemiyor."];
  }
  if(!p.finishObserved)return ["Gerçek bitmiş video üretim/teslim komutu başarıyla tamamlanmadı."];
  try{
    const receipt=JSON.parse(fs.readFileSync(path.join(p.workspace,"critic","job_delivery.json"),"utf8"));
    if(receipt.id!==p.id||receipt.passed!==true||!receipt.video||typeof receipt.video!=="string")return ["Teslim kaydı bu görev için geçerli değil."];
    const file=fs.realpathSync(path.resolve(p.workspace,receipt.video));
    const exports=fs.realpathSync(path.join(p.workspace,"exports"));
    if(!file.startsWith(exports+path.sep))return ["Nihai video bu görevin exports klasöründe değil."];
    const h=crypto.createHash("sha256"),fd=fs.openSync(file,"r"),buf=Buffer.allocUnsafe(1024*1024);try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}finally{fs.closeSync(fd);}
    if(receipt.sha256!==p.finishedSha||receipt.sha256!==h.digest("hex"))return ["Teslim edilen video değişmiş; gerçek çıktıyı yeniden doğrula."];
    // Current producer already performed its own technical measurements.
    // Only identity and delivery status belong to the conversation lifecycle.
    if(p.workflow===2)return p.drive&&receipt.driveVerified!==true?["Google Drive'a gerçek çıktı kaydı doğrulanmadı."]:[];
    const issues=evidence.auditFile(file);
    const r=spawnSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file],{encoding:"utf8",timeout:5000,maxBuffer:1024*1024,windowsHide:true});
    if(r.status!==0)return [...issues,"Nihai video okunamadı."];
    const meta=JSON.parse(r.stdout),v=meta.streams.find(x=>x.codec_type==="video");
    if(!v)return [...issues,"Görüntü akışı yok."];
    const dims={"9:16":[1080,1920],"16:9":[1920,1080],"1:1":[1080,1080],"4:5":[1080,1350]}[p.aspect];
    if(dims&&(v.width<dims[0]||v.height<dims[1]||Math.abs(v.width/v.height-dims[0]/dims[1])>0.01))issues.push("Nihai video istenen görüntü oranı/çözünürlüğünde değil.");
    if(p.durationSeconds&&Math.abs(Number(meta.format.duration)-p.durationSeconds)>0.5)issues.push("Nihai video istenen sürede değil.");
    if(p.voice&&!meta.streams.some(x=>x.codec_type==="audio"))issues.push("İstenen seslendirme yok.");
    if(p.drive&&receipt.driveVerified!==true)issues.push("Google Drive'a gerçek çıktı kaydı doğrulanmadı.");
    if(p.news){const plan=JSON.parse(fs.readFileSync(path.join(p.workspace,"plan.json"),"utf8"));issues.push(...require("./stage-gate.cjs").claimsProblems(p.workspace,{...plan,needs_claims:true},active.ledger));}
    if(p.workflow!==2&&(p.voice||p.news)&&!p.styleRead)issues.push("Metin hazırlanırken kanal/anlatım bağlamının okunduğu kayıtlı değil.");
    return issues;
  }catch{return ["Video teslim edilmedi. Metin/plan değil, gerçek video ve production_run.py finish çıktısı gerekli."];}
}
module.exports={explicitGeminiUse,isAudioRequest:intent.voiceOnly,describe,isVideoRequest,reviewOnly,refinement,prepare,prompt,observe,preTool,finishIssues,voiceApproval,affirmativeReply,voiceApprovalReply,recordVoiceQuestion,issueVoiceApproval};
