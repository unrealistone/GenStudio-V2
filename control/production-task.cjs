"use strict";
// The controller owns the requested output. A script, render attempt or model
// status string cannot substitute for the requested finished video.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const evidence=require("./native-evidence.cjs");
const tr=s=>String(s??"").toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFKD").replace(/\p{M}/gu,"");
const isVideoRequest=text=>{
  const s=tr(text);
  if(/\b(?:nasil|mumkun mu|yapabilir misin|yapabilir miyim|ne demek|nasil yapilir)\b/.test(s)&&!/(?:\b(?:yapacagiz|uretecegiz|hazirlayacagiz|olusturacagiz)\b)/.test(s))return false;
  return /\b(?:video(?:yu|su|sunu|nun|muz)?|reels|shorts)\b[^.!?\n]{0,90}\b(?:yap(?:acagiz|alim|acaksin|ilacak)?|uret\w*|hazirla\w*|olustur\w*|cikar\w*|olacak)\b/.test(s)||/\b(?:yap|uret|hazirla|olustur)\s+(?:bir\s+)?(?:video|shorts|reels)\b/.test(s);
};
function reviewOnly(text){
  const s=tr(text);
  return !isVideoRequest(text)&&/\b(?:kritik|elestir\w*|degerlendir\w*|oku\w*|incele\w*)\b/.test(s)&&!/(?:\b(?:yeniden yaz|metni yaz|metni duzelt|duzeltip|yeniden yap|uret|olustur|degistir)\b)/.test(s)&&/\b(?:metn\w*|yazdig\w*|verdigin|kendine|taslag\w*|senaryo\w*)\b/.test(s);
}
function refinement(text){
  const s=tr(text);
  if(isVideoRequest(text)||/\b(?:yeni gorev|baska gorev|baska konu|baska video)\b/.test(s))return false;
  return voiceApproval(text)||reviewOnly(text)||/\b(?:metn\w*|seslendirme\w*|ses maliyeti|gorsel\w*|goruntu\w*|klip\w*|anlatim\w*|taslag\w*|senaryo\w*|kurgu\w*|sahne\w*|onceki|devam|bu video|bu is|repoda|ai brain)\b/.test(s);
}
function describe(text){
  if(!isVideoRequest(text)||reviewOnly(text))return null;
  const s=tr(text);
  const m=/(\d+(?:[.,]\d+)?)\s*(saniye|sn\b|dakika|dk\b)/.exec(s);
  const duration=m?Number(m[1].replace(",","."))*(/^(?:dakika|dk)/.test(m[2])?60:1):null;
  const aspect=/\b(?:dikey|9\s*:\s*16)\b/.test(s)?"9:16":/\b(?:yatay|16\s*:\s*9)\b/.test(s)?"16:9":/\b1\s*:\s*1\b/.test(s)?"1:1":/\b4\s*:\s*5\b/.test(s)?"4:5":null;
  const brand=/\bsahi\b/.test(s)?"sahi":/\bunrealistone\b/.test(s)?"unrealistone":null;
  const channel=/\bsahi\s+futbol\b/.test(s)?"futbol":/\bsahi\s+(?:teknoloji|tech)\b/.test(s)?"teknoloji":/\bsahi\s+belgesel\b/.test(s)?"belgesel":null;
  const genre=/\b(?:tutorial|ekran kaydi|egitim videosu)\b/.test(s)?"tutorial-screen":/\bbelgesel\b/.test(s)?"documentary-history":/\b(?:roportaj|talking head)\b/.test(s)?"talking-head-broll":/\bshowreel\b/.test(s)?"motion-showreel":aspect==="9:16"?"shorts-kinetic":"hybrid";
  const voice=/\b(?:seslendirme|ses klon\w*|tts)\b/.test(s),clone=/\b(?:ses klon\w*|kendi sesim\w*)\b/.test(s),gemini=/\bgemini\b/.test(s);
  return {schema:1,id:crypto.randomUUID(),kind:"video",durationSeconds:duration,aspect,brand,channel,genre,voice,clone,gemini,
    requiresPhoto:/\bgercek\s+(?:gorsel\w*|fotograf\w*)/.test(s),requiresFootage:/\bgercek\s+(?:video\w*|klip\w*|gorsel\w*\s+ve\s+video\w*)/.test(s),
    news:/\b(?:gundem|haber)\b/.test(s),realMedia:/\bgercek\s+(?:gorsel\w*|goruntu\w*|video\w*|klip\w*)/.test(s),
    freshProject:/\b(?:yeni klasor|yeni proje|sifirdan)\b/.test(s),drive:/\bdrive\b|\bdrivede\b|\bdrive[’']?da\b/.test(s),
    noOtherProjects:/\b(?:diger|baska|eski)\s+proje\w*[^.!?\n]{0,45}\b(?:bakma|inceleme|okuma)\b/.test(s)};
}
function prepare(active,root,home=os.homedir()){
  const p=active?.production;if(!p||p.workspace||p.prepareAttempted)return active;
  const spec={...p,brief:active.request.text};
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
  return /^(?:evet[, ]+)?(?:onayliyorum|onay veriyorum|izin veriyorum)(?:[.! ]*|[ ]+-go[.! ]*)$/.test(tr(text).trim());
}
function voiceApprovalReply(active,text){
  return !!active?.production?.pendingVoiceApproval&&!active.production.voiceApprovalIssued&&affirmativeReply(text);
}
function recordVoiceQuestion(active,message){
  const p=active?.production;if(!p||!p.gemini||!p.voice||p.voiceApprovalIssued||active.turnMode!=="work")return active;
  const s=tr(message).replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g," ");
  // A request is only pending when the actual assistant output asks about
  // the specific Gemini speech cost. No new authority until the user answers.
  const asked=/gemini[^?\n]{0,45}\b(?:ses(?:lendirme)?\s+)?(?:maliyeti(?:ni)?|ucreti(?:ni)?)[^?\n]{0,60}\b(?:onayliyor musun|onayliyor musunuz|onay veriyor musun|onay veriyor musunuz)\b[^?\n]{0,80}\?/.test(s);
  return asked?{...active,production:{...p,pendingVoiceApproval:true}}:active;
}
function issueVoiceApproval(active,event,home=os.homedir(),sessionFile){
  const p=active?.production;if(!sessionFile||!p?.workspace||!p.gemini||!p.voice||active.turnMode!=="work"||p.voiceApprovalIssued||event.delegated||event.agent_id||!(voiceApproval(event.prompt)||voiceApprovalReply(active,event.prompt)))return active;
  // Pricing reviewed 2026-12-18, using the announced higher 2027 standard
  // rates for the conservative estimate. Scope: one request, never auto-repeat.
  const limit=Math.min(4096,Math.max(256,Math.ceil((p.durationSeconds||30)*50)));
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
  if(!p.workspace)return "Hedef bitmiş video; metin teslimi değildir. Hazırlık çalışmadıysa tools/production_run.py ve gerçek ortam erişimini kontrol et; görevi metne indirgeme.";
  const approval=p.voiceApprovalIssued?" Bu işin tek ses çağrısı için kullanıcı onayı kaydedildi; yeni onay isteme.":"";
  const constraints=[p.aspect,p.durationSeconds?`${p.durationSeconds} sn`:null,p.clone?"kullanıcının ses klonu":null,p.realMedia?"gerçek medya":null].filter(Boolean).join(", ");
  return `Bitmiş video görevi (${constraints||"brief"}). Çalışma: ${p.workspace}. Önce job.json ve script/style_context.md dosyalarını oku; uzak erişim gerekiyorsa aynı işte production_run.py status çalıştır. Metin alt aşamadır, kullanıcıya taslak veya medya seçimi sorma. Araştırma+medya, metin ve sahneler ses erişiminden bağımsız ilerler; ses anahtarı yoksa bunları durdurma. Gemini için production_run.py voice kullan; status içindeki görev onayını esas al, aynı onayı tekrar sorma. Son komut: python tools/production_run.py finish --project "${p.workspace}" --video exports/final.mp4. Yalnız doğrulanmış bitmiş videoyu teslim et.${approval}`;
}
// Read receipts describe observed text, not the requested offset or tool name.
// This handles complete reads, paged reads and native line-numbered results.
// Ranges from different versions of the context must never be combined.
function styleReadReceipt(file,event,previous){
  try{
    const norm=s=>String(s).replace(/\r\n?/g,"\n");
    const split=s=>{const a=norm(s).split("\n");if(a.at(-1)==="")a.pop();return a;};
    const content=norm(fs.readFileSync(file,"utf8")),all=split(content);
    const digest=crypto.createHash("sha256").update(content).digest("hex");
    const r=event.tool_response??event.tool_output;
    const body=r?.file??r;
    const text=typeof body==="string"?body:typeof body?.content==="string"?body.content:typeof body?.text==="string"?body.text:null;
    if(text===null)return previous;
    const got=split(text),input=event.tool_input??{};
    let from=Number(body?.startLine??input.offset??input.StartLine??1)-1;
    let seen=got;
    const numbered=got.map(x=>/^\s*(\d+)\t(.*)$/.exec(x));
    if(numbered.length&&numbered.every(Boolean)){
      from=Number(numbered[0][1])-1;
      if(numbered.some((m,i)=>Number(m[1])!==from+i+1))return previous;
      seen=numbered.map(m=>m[2]);
    }
    if(!Number.isInteger(from)||from<0||!seen.length||from+seen.length>all.length||seen.some((v,i)=>v!==all[from+i]))return previous;
    const ranges=[...(previous?.digest===digest?previous.ranges:[]),[from,from+seen.length]].sort((a,b)=>a[0]-b[0]);
    const merged=[];for(const range of ranges){const last=merged.at(-1);if(last&&last[1]>=range[0])last[1]=Math.max(last[1],range[1]);else merged.push([...range]);}
    return {digest,ranges:merged,complete:merged.length===1&&merged[0][0]===0&&merged[0][1]===all.length};
  }catch{return previous;}
}
function observe(active,event,success){
  if(!active?.production||!success)return active;
  const p=active.production;
  const names=["Read","ReadFile","read_file","view_file"];
  const input=event.tool_input??{};
  const f=input.file_path??input.path??input.Path??input.AbsolutePath;
  const cmd=String(input.command??input.CommandLine??"");
  if(/^(?:python(?:3)?|py)\s+(?:["'])?[^\r\n;|&]*production_run\.py["']?\s+finish\s+/.test(cmd)&&!/[;|&`\r\n]/.test(cmd)&&p.workspace){
    const body=event.tool_response??event.tool_output;
    const output=typeof body==="string"?body:typeof body?.stdout==="string"?body.stdout:"";
    const lines=output.split(/\r?\n/).filter(x=>x.trim().startsWith("{"));
    try{const rec=JSON.parse(lines.at(-1));if(rec.ok===true&&rec.passed===true&&rec.id===p.id&&rec.workspace===p.workspace&&/^[a-f0-9]{64}$/.test(rec.sha256))return {...active,evidence:{...(active.evidence??{}),videoProduced:true,videoVerified:true},production:{...p,finishedSha:rec.sha256,finishObserved:true}};}catch{}
  }
  if(names.includes(event.tool_name)&&typeof f==="string"&&p.workspace&&path.resolve(event.cwd??".",f)===path.join(p.workspace,"script","style_context.md")){
    const receipt=styleReadReceipt(path.resolve(event.cwd??".",f),event,p.styleReadReceipt);
    if(receipt)return {...active,production:{...p,styleRead:receipt.complete,styleReadReceipt:receipt}};
  }
  return active;
}
function preTool(active,event,policy){
  if(!active?.production)return null;
  const p=active.production,n=event.tool_name,input=event.tool_input??{};
  if(active.turnMode!=="work")return "Bu tur yalnız kullanıcının yeni mesajını yanıtlamak için. Yeni üretim, araştırma veya dosya değişikliği yapma; önceki video görevi korunuyor.";
  // Read context BEFORE the first authored script, not a retrospective tick.
  if(p.workspace&&!p.styleRead&&(p.voice||p.news)){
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
  if(!p.workspace)return ["Bitmiş video için gerçek çalışma klasörü ve çıktı yok."];
  if(!p.finishObserved)return ["Gerçek bitmiş video üretim/teslim komutu başarıyla tamamlanmadı."];
  try{
    const receipt=JSON.parse(fs.readFileSync(path.join(p.workspace,"critic","job_delivery.json"),"utf8"));
    if(receipt.id!==p.id||receipt.passed!==true||!receipt.video||typeof receipt.video!=="string")return ["Teslim kaydı bu görev için geçerli değil."];
    const file=fs.realpathSync(path.resolve(p.workspace,receipt.video));
    const exports=fs.realpathSync(path.join(p.workspace,"exports"));
    if(!file.startsWith(exports+path.sep))return ["Nihai video bu görevin exports klasöründe değil."];
    const h=crypto.createHash("sha256"),fd=fs.openSync(file,"r"),buf=Buffer.allocUnsafe(1024*1024);try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n));}finally{fs.closeSync(fd);}
    if(receipt.sha256!==p.finishedSha||receipt.sha256!==h.digest("hex"))return ["Teslim edilen video değişmiş; gerçek çıktıyı yeniden doğrula."];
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
    if((p.voice||p.news)&&!p.styleRead)issues.push("Metin hazırlanırken kanal/anlatım bağlamının okunduğu kayıtlı değil.");
    return issues;
  }catch{return ["Video teslim edilmedi. Metin/plan değil, gerçek video ve production_run.py finish çıktısı gerekli."];}
}
module.exports={describe,isVideoRequest,reviewOnly,refinement,prepare,prompt,observe,preTool,finishIssues,voiceApproval,affirmativeReply,voiceApprovalReply,recordVoiceQuestion,issueVoiceApproval};
