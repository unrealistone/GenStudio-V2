"use strict";
// Shared pre-production contract. The host locks the approved form and specialist
// proposal together; it does not infer a creative decision from a role name.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {scan,candidates}=require("./candidates.cjs");
const team=require("./team.cjs");
const {select}=require("../tools/capabilities.cjs");
const root=path.resolve(__dirname,"..");
const role=(id,label,need,operations)=>({id,label,need,operations});
const roles={
 video:[
  role("direction","Yönetmen / sanat yönetmeni","video direction storyboard visual narrative brand typography color",["plan"]),
  role("research","Araştırmacı","research source fact verification footage references",["research"]),
  role("script","Senarist","narrative script writing story polish",["creative:script"]),
  role("visual","Görsel tasarım ve sahne sorumlusu","motion graphics render compositing footage source 3D design",["plan","creative:visual","media","render","cutout","depth","palette","typography","native"]),
  role("audio","Ses tasarımcısı / miks mühendisi","voice sound design audio analysis music effects mixing mastering",["plan","creative:audio","voice","audio","score","transcribe","native"]),
  role("editing","Kurgucu","editing timeline pacing subtitles assembly",["subtitles","timeline","assemble"]),
  role("quality","Kalite kontrol ve teslim","critic video technical review quality delivery",["review","finish"])
 ],
 script:[role("research","Araştırmacı","research source fact verification",["research"]),role("script","Senarist / editör","narrative script writing story",["creative:script"])],
 audio:[role("audio","Ses tasarımcısı / miks mühendisi","audio voice analysis mastering effect",["voice","audio","transcribe","native"]),role("quality","Ses kalite kontrolü","audio quality analysis",["review","native"])],
 "3d":[role("direction","Teknik yönetmen","3d cad dimensions use",["plan"]),role("model","3D modelleme uzmanı","3d cad modeling blender",["native"]),role("quality","Teknik doğrulama","3d cad verify render preview",["native"])],
 design:[role("direction","Sanat yönetmeni","visual design color typography composition",["plan"]),role("design","Görsel tasarımcı","visual design image layout",["native"]),role("quality","Tasarım kalite kontrolü","visual design typography check",["native"])],
 maintenance:[role("architecture","Yazılım mimarı","architecture repository code reuse",["native"]),role("implementation","Yazılım geliştirici","implementation code integration",["native"]),role("quality","Test uzmanı","tests verification",["native"])],
 research:[role("research","Araştırmacı","research sources",["research"]),role("quality","Editör / doğrulama uzmanı","source verification",["native"])],
 review:[role("review","Alan uzmanı","quality critique evaluation",["native"])],
 other:[role("specialist","İşin alan uzmanı","specialist",["native"]),role("quality","Kalite kontrolü","verification",["native"])]
};
const required=approval=>{
 let list=roles[approval.kind]??roles.other;
 const v=approval.values;
 if(approval.kind!=="video")return list;
 if(v.voice==="none"&&v.music==="no"&&v.sfx==="no")list=list.filter(r=>r.id!=="audio");
 const visuals=v.visuals??[], specialists=[];
 if(visuals.some(x=>["Gerçek fotoğraflar","Gerçek video görüntüleri","Ekran kayıtları"].includes(x)))specialists.push(role("footage","Arşiv ve gerçek görüntü kurgusu uzmanı","archive footage research authenticity clip license editing",["plan","research","media","render","transcribe","native"]));
 if(visuals.some(x=>["Motion design","Veri görselleştirme","Taktik animasyonları"].includes(x)))specialists.push(role("motion","Motion design ve animasyon uzmanı","motion graphics data charts typography animation givemotion",["plan","creative:visual","render","native"]));
 if(visuals.includes("3D animasyon"))specialists.push(role("animation3d","3D animasyon ve kamera uzmanı","3d animation blender geometry camera lighting render",["plan","creative:visual","render","native"]));
 if(visuals.some(x=>["AI görsel üretimi","AI video üretimi"].includes(x)))specialists.push(role("vfx","Görsel efekt ve üretken görsel uzmanı","image video generation visual effects compositing",["plan","media","cutout","depth","creative:visual","render","native"]));
 if(v.deliverables?.includes("Altyazı dosyası"))specialists.push(role("captions","Altyazı ve erişilebilirlik uzmanı","word alignment captions subtitle safe area",["plan","subtitles","native"]));
 return list.flatMap(r=>r.id==="visual"?[r,...specialists]:[r]);
};
const digest=value=>crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const STR=x=>typeof x==="string"&&x.trim().length>0;
function pass(condition,message){if(!condition)throw Error(message);}
function candidateList(approval){
 const inventory=scan({root,cwd:root});
 const external=inventory.items.filter(i=>["repo","binary","skill","package"].includes(i.kind)&&i.entry&&!i.entry.startsWith(root+path.sep));
 const guidance={
  direction:"İçeriğin tezini, izleyiciyle ilişkiyi, dramatik akışı, marka sistemini ve görüntülerin görevlerini belirle.",
  research:"Somut iddiaları, birincil kaynakları, bağımsız çapraz doğrulamayı ve gerçek görsel/işitsel arşivi seç.",
  script:"Açılış, olayın omurgası, anlatım dili, bilgi yoğunluğu, sürelere dağılım ve geçişlerin gerekçesini oluştur.",
  visual:"Her anlatı bölümüne görsel karşılık, kompozisyon, tipografi, renk, animasyon ritmi, gerçek görüntü ve VFX görevlerini bağla; motorları kıyasla.",
  footage:"Gerçek klip ve fotoğrafların kaynağını, tarihini, lisansta kullanılabilirliğini, anlatıdaki işlevini ve doğru kesim aralığını belirle.",
  motion:"Anlatının hangi kelime, ritim ve verilerinin hareketle eşleşeceğini; kompozisyon, tempo, easing, kamera ve motor uygunluğunu planla.",
  animation3d:"Kamera, geometri, malzeme, ışık, hareket, önizleme ve render sınırlarını sahneye göre belirle.",
  vfx:"Üretilecek her varlığın anlatı görevi, kompozit yöntemi, kaynak girdi, görsel tutarlılık ve maliyetini belirle.",
  captions:"Kelime zamanlama kaynağı, okunurluk, satır kırılımı, güvenli alan ve vurgu kurallarını belirle.",
  audio:"Seslendirme karakteri, vurgu ve duraklar, kelime zamanlaması, müzik duygusu, efektin görüntüyle ilişkisi, frekans ve dinamik çakışmalar, spektral analiz ve miks/master hedeflerini belirle.",
  editing:"Sahne sırası, kesim ritmi ve sesle senkron, gerçek görüntülerin anlatıya bağlanması, geçiş işlevi, altyazı okunurluğu ve teslim parametrelerini belirle.",
  quality:"Somut teslim kriterlerini, görüntü/ses analizlerini, yanlış bilgi, teknik artefakt ve format denetimini tanımla.",
  model:"Ölçeği, topolojiyi veya katı B-Rep gereksinimini, geometri doğrulamayı, malzemeleri, render ve kullanım/üretim toleransını belirle.",
  design:"Görsel hiyerarşi, ızgara, tipografi, renk kontrastı, kompozisyon ve kullanım formatını belirle.",
  architecture:"Giriş noktalarını, bağımlılıkları, korunacak davranışları, sadeleştirme ve geri alma sınırlarını belirle.",
  implementation:"Gerçek değişiklik ve entegrasyon sırasını, yeniden kullanım noktalarını ve hata senaryolarını belirle."
 };
 return required(approval).map(r=>{
  const query=r.need+" "+approval.values.topic;
  return {...r,guidance:guidance[r.id]??"İşin uzmanlık gereksinimlerini, gerçek yöntemi ve kabul şartlarını belirle.",
   candidates:candidates(root,query,8,inventory),
   external:select({...inventory,items:external},query,5).items.map(i=>({kind:i.kind,path:i.entry,availability:i.availability}))};
 });
}
function validate(approval,proposal,available,{nativeWorkshop=false}={}){
 pass(approval?.formId&&proposal?.formId===approval.formId,"Yol haritası onaylı form ile eşleşmeli.");
 pass(Array.isArray(proposal.steps)&&proposal.steps.length>0,"Yol haritasında uzman adımları gerekli.");
 const expected=required(approval),steps=proposal.steps,ids=new Set(),outputs=new Set();
 let budget=0;
 for(const s of steps){
  pass(s&&/^[a-z][a-z0-9-]{0,63}$/.test(s.id)&&!ids.has(s.id),"Adım kimliği geçersiz veya tekrarlı.");
  ids.add(s.id);
  const specialist=expected.find(r=>r.id===s.role);
  pass(specialist,"İşle ilgisiz uzmanlık: "+s.role);
  pass(STR(s.goal)&&STR(s.method)&&STR(s.reason)&&Array.isArray(s.decisions)&&s.decisions.length&&s.decisions.every(STR),"Somut uzmanlık kararları, yöntem ve gerekçe gerekli: "+s.id);
  pass(Array.isArray(s.skills)&&s.skills.every(x=>STR(x)&&((/^\.agents\/skills\/[a-zA-Z0-9_-]+\/SKILL\.md$/.test(x)&&fs.existsSync(path.join(root,x)))||(path.isAbsolute(x)&&path.basename(x)==="SKILL.md"&&fs.existsSync(x)))),"Gerçek skill yolları gerekli: "+s.id);
  if(["video","audio","script","design","3d"].includes(approval.kind))pass(s.skills.length>0,"İlgili uzmanlık skill'i seçilmeli: "+s.id);
  pass(Array.isArray(s.alternatives)&&s.alternatives.length&&s.alternatives.every(x=>STR(x.tool)&&STR(x.reason)),"Araç adayları ve değerlendirme gerekçesi gerekli: "+s.id);
  pass(Array.isArray(s.operations)&&s.operations.length===1&&s.operations.every(x=>typeof x==="string"&&specialist.operations.includes(x.split("@")[0])),"Uzmanlıkla uyuşmayan işlem: "+s.id);
  for(const op of s.operations)if(!/^(?:plan|native|research|creative:[a-z]+)$/.test(op))pass(op.includes("@"),"Kayıtlı operatörün tam kimliği gerekli: "+op);
  if (available) for(const op of s.operations.filter(o=>o.includes("@"))){const [operation,id]=op.split("@");const selected=available.find(c=>c.id===id&&c.operation===operation&&c.available===true);pass(selected,"Erişilebilir kayıtlı operatör gerekli: "+op);if(selected.skill)pass(s.skills.some(p=>path.basename(path.dirname(p))==="genstudio-"+selected.skill),"Seçilen operatörün gerçek skill’i gerekli: "+op);}
  if(s.fallbacks!==undefined){
   pass(Array.isArray(s.fallbacks),"Alternatif yürütücüler liste olmalı: "+s.id);
   const primary=s.operations[0],operation=primary.split("@")[0],alternates=new Set([primary]);
   for(const f of s.fallbacks){
    pass(s.maxCost===0&&s.provider==="local"&&primary.includes("@")&&STR(f.operation)&&f.operation.startsWith(operation+"@")&&!alternates.has(f.operation)&&STR(f.reason),"Alternatif aynı işleme ait ek ücret gerektirmeyen yerel operatör olmalı: "+s.id);
    alternates.add(f.operation);
    if(available){
     const op=available.find(c=>c.available===true&&c.operation===operation&&f.operation===operation+"@"+c.id);
     pass(op&&(!op.skill||s.skills.some(p=>path.basename(path.dirname(p))==="genstudio-"+op.skill)),"Alternatifin erişilebilirliği ve skill'i gerekli: "+f.operation);
    }
   }
  }
  pass(STR(s.tool)&&Array.isArray(s.dependsOn)&&s.dependsOn.every(x=>typeof x==="string"),"Araç ve bağımlılıklar gerekli: "+s.id);
  pass(Array.isArray(s.inputs)&&s.inputs.every(STR),"İhtiyaç duyulan girdiler gerekli: "+s.id);
  pass(Array.isArray(s.outputs)&&s.outputs.length&&s.outputs.every(x=>STR(x)&&!path.isAbsolute(x)&&!x.split(/[\\/]/).includes("..")&&!/[\\:*?<>|]/.test(x)),"Proje içi çıktı yolları gerekli: "+s.id);
  if(nativeWorkshop)pass(s.outputs.every(o=>!/(?:^|\/)(?:\.git|\.genstudio|\.receipts|\.decisions)(?:\/|$)|^(?:job\.json|plan\.json|BRIEF\.md|PROJECT\.md|roadmap\.lock\.json|script\/sources\/|script\/(?:style|[a-z]+)_context\.md)/i.test(o)),"Korunan çıktı yolu.");
  if(s.operations[0]==="plan")pass(s.outputs.every(o=>/\.(?:md|json|txt)$/i.test(o)),"Planlama çıktısı belge olmalı: "+s.id);
  if(s.operations[0].includes("@")||s.operations[0].startsWith("creative:"))pass(s.outputs.length===1,"Kayıtlı işlem için tek doğrulanabilir ana çıktı gerekli; diğer işlemler ayrı adım olmalı: "+s.id);
  for(const output of s.outputs){pass(!outputs.has(output),"İki adım aynı çıktıya sahip: "+output);outputs.add(output);}
  pass(Array.isArray(s.acceptance)&&s.acceptance.length&&s.acceptance.every(x=>STR(x.measure)&&STR(x.target)),"Ölçüm ve kabul koşulu gerekli: "+s.id);
  pass(Number.isFinite(s.maxCost)&&s.maxCost>=0&&Math.abs(Math.round(s.maxCost*100)-s.maxCost*100)<1e-7,"Sent hassasiyetinde maliyet sınırı gerekli: "+s.id);
  if(s.maxCost>0)pass(approval.values.paid.includes(s.provider==="gemini"?"gemini":"other")&&STR(s.provider),"Formda izin verilmemiş ücretli araç: "+s.id);
  if(s.maxCost>0&&s.provider!=="gemini")pass(String(approval.values.paidProviders??approval.values.references??"").toLocaleLowerCase("tr").includes(s.provider.toLocaleLowerCase("tr")),"Diğer ücretli sağlayıcı formdaki açık izinle eşleşmeli: "+s.id);
  if(s.operations.includes("voice@gemini-voice")&&s.maxCost>0)pass(s.provider==="gemini","Gemini seslendirmesinde sağlayıcı eşleşmiyor.");
  budget+=s.maxCost;
 }
 pass(budget<=approval.values.budget+1e-8,"Plan formun bütçesini aşıyor.");
 const seen=new Set(),visiting=new Set();
 function visit(id){pass(ids.has(id),"Bilinmeyen bağımlılık: "+id);pass(!visiting.has(id),"Döngüsel bağımlılık: "+id);if(seen.has(id))return;visiting.add(id);steps.find(s=>s.id===id).dependsOn.forEach(visit);visiting.delete(id);seen.add(id);}
 for(const s of steps)visit(s.id);
 if(!nativeWorkshop)for(const r of expected)pass(steps.some(s=>s.role===r.id),"Uzmanlık planı eksik: "+r.label);
 const hasOperation=op=>steps.some(s=>s.operations.some(o=>o===op||o.startsWith(op+"@")));
 const outputFor=(op,output)=>steps.some(s=>s.operations.some(o=>o===op||o.startsWith(op+"@"))&&s.outputs.includes(output));
 if(["video","script"].includes(approval.kind))pass(outputFor("creative:script","01_story_radio.json"),"Senaryo çıktısı mevcut yaratıcı derleyiciyle uyumlu olmalı.");
 if(["video","audio"].includes(approval.kind)&&(["gemini","clone"].includes(approval.values.voice)||approval.values.voice==="auto"&&approval.values.brand==="sahi"))pass(outputFor("voice","audio/master_48k.wav"),"Seçilen Gemini seslendirmesi planın zorunlu çıktısıdır.");
 if(approval.kind==="video"){
  for(const op of ["creative:script","assemble","finish"])pass(hasOperation(op),"Zorunlu video işlemi eksik: "+op);
  pass(hasOperation("render")||steps.some(s=>["visual","motion","footage","animation3d","vfx"].includes(s.role)&&s.operations.includes("native")),"Gerçek görüntü üretim operatörü gerekli.");
  if(nativeWorkshop&&approval.values.brand==="sahi"){
   pass(outputFor("palette","color_script.json"),"SAHİ renk üreticisi gerekli.");
   pass(outputFor("typography","type_script.json"),"SAHİ gerçek font üreticisi gerekli.");
  }
  pass(outputFor("finish","critic/job_delivery.json"),"Mevcut teslim doğrulama kaydı zorunludur.");
  pass(steps.some(s=>s.operations.some(o=>o.startsWith("assemble@"))&&s.outputs.some(o=>/^exports\/[^/]+\.mp4$/.test(o))),"Kurgu gerçek MP4 teslim çıktısı üretmeli.");
  const end=steps.find(s=>s.operations.some(o=>o.split("@")[0]==="finish"));
  const predecessors=new Set();function predecessorsOf(id){for(const d of steps.find(s=>s.id===id).dependsOn)if(!predecessors.has(d)){predecessors.add(d);predecessorsOf(d);}}
  predecessorsOf(end.id);
  for(const s of steps)if(s.id!==end.id)pass(predecessors.has(s.id),"Teslimden önce tamamlanması gereken adım bağımsız bırakıldı: "+s.id);
 }
 return {version:1,approval,steps,plannedCost:Math.round(budget*100)/100};
}
function lock(approval,proposal,available,reports,options){
 const plan=validate(approval,proposal,available,options);
 if(reports!==undefined){
  const {chosen,missing}=team.choose(approval,required(approval),reports);
  pass(!missing.length,"Gerçek uzman çıktısı eksik: "+missing.map(g=>g.labels.join(" / ")).join("; "));
  plan.specialists=chosen;
 }
 if(approval.kind==="video"&&approval.values.brand==="sahi"){
  const directory=path.resolve(options?.referencesDirectory||process.env.GENSTUDIO_SAHI_REFERENCES_DIR||path.join(root,"brands","sahi","references"));
  let images=[];
  try{images=fs.readdirSync(directory,{withFileTypes:true}).filter(e=>e.isFile()&&/\.(png|jpe?g|webp|avif)$/i.test(e.name)).map(e=>path.join(directory,e.name)).sort();}catch{}
  plan.brandReferences={directory,images};
 }
 return {...plan,sha256:digest(plan)};
}
// Only a host with actual user confirmation may publish.
function publish(workspace,plan){
 const {sha256,...body}=plan;
 pass(digest(body)===sha256,"Onaylanan planın bütünlüğü değişti.");
 const rootDir=path.resolve(workspace),docs=[];
 const previousDocs=new Map();
 const oldLock=path.join(rootDir,"roadmap.lock.json");
 if(fs.existsSync(oldLock)){
  const old=JSON.parse(fs.readFileSync(oldLock,"utf8"));
  const {sha256:oldSha,...oldBody}=old;
  pass(digest(oldBody)===oldSha,"Önceki planın bütünlüğü bozulmuş.");
  for(const step of old.steps.filter(s=>s.operations.length===1&&s.operations[0]==="plan"))for(const rel of step.outputs)previousDocs.set(path.resolve(rootDir,rel),JSON.stringify({goal:step.goal,method:step.method,decisions:step.decisions,reason:step.reason},null,2));
 }
 for(const report of plan.specialists??[])for(const [role,advice] of Object.entries(report.roles)){
  const target=path.join(rootDir,"parts",".receipts","specialist-"+role+".json");
  docs.push({target,data:JSON.stringify({role,advice,formId:report.formId,origin:report.origin,digest:report.digest},null,2)});
 }
 for(const step of plan.steps.filter(s=>s.operations.length===1&&s.operations[0]==="plan")){
  for(const rel of step.outputs){
   const target=path.resolve(rootDir,rel);
   pass(target.startsWith(rootDir+path.sep)&&/\.(?:md|json|txt)$/i.test(target),"Plan belgesi proje içinde olmalı.");
   const data=JSON.stringify({goal:step.goal,method:step.method,decisions:step.decisions,reason:step.reason},null,2);
   const current=fs.existsSync(target)?fs.readFileSync(target,"utf8"):null;
   pass(current===null||current===data||current===previousDocs.get(target),"Onaylı plan belgesi başka bir dosyanın üzerine yazamaz: "+rel);
   docs.push({target,data});
  }
 }
 for(const {target,data} of docs){fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,data,"utf8");}
 const target=path.join(rootDir,"roadmap.lock.json"),tmp=target+"."+process.pid+".tmp";
 fs.writeFileSync(tmp,JSON.stringify(plan),"utf8");fs.renameSync(tmp,target);
}
function prompt(approval,workspace,transport="native"){
 return team.prompt(approval,required(approval),transport)+"\n## Profesyonel ön prodüksiyon\nForm onayı yalnız hazırlık ve planlamayı açtı. Üretim başlamadan önce ilgili mesleki bağlamı, gerçek aday araçları ve AI Brain'i incele. Her uzman rolü içeriğe özgü yaratıcı ve teknik kararları, diğer uzmanlarla bağlantısını, seçilen araçları, alternatiflerin neden elendiğini, gerçek girdi/çıktıyı ve ölçülebilir kabul şartlarını yaz. Aynı şablonu her işe kopyalama. Sahi video ise yerel brands/sahi/references klasöründeki (veya GENSTUDIO_SAHI_REFERENCES_DIR) görselleri görsel okuma aracıyla incele; yön kararlarını planına bağla.\n"+JSON.stringify(candidateList(approval).map(r=>({...r,candidates:r.candidates.slice(0,3).map(c=>c.path),external:r.external.slice(0,2).map(c=>c.path)})))+
 "\nYol haritası JSON alanları: {formId:"+JSON.stringify(approval.formId)+",steps:[{id,role,goal,method,reason,decisions:[...],skills:[gerçek SKILL.md yolları],tool,alternatives:[{tool,reason}],operations:[işlem veya işlem@operatorId],fallbacks:[{operation:\"aynı-işlem@uygun-yerel-operatör\",reason:\"neden ve gerekli girdi uyarlaması\"}],dependsOn:[adım kimlikleri],inputs:[kaynak veya girdi yolları],outputs:[proje içi yollar],acceptance:[{measure,target}],maxCost:0,provider:\"local\"}]}. Her adım tek bir işlem içersin. Kayıtlı işlem tek ana çıktı taşır; yardımcı dosyaları yürütücü oluşturur. Kayıtlı render/media/audio vb. için catalog'daki TAM operatör kimliğini operation@id biçiminde ve gerçek operatör skill yolunu yaz. Planı "+(workspace||"repo içindeki geçici çalışma klasörü")+" altında roadmap-proposal.json olarak yaz. "+(transport==="managed"?"gs_plan ile öneriyi ana yürütücüye gönder.":"Sonra tek başına `node tools/roadmap.cjs propose \"<roadmap-proposal.json yolu>\"` çalıştır.")+" Sistem planı kullanıcıya sunar; kullanıcı onaylamadan kilit veya üretim oluşmaz. Onay beklerken dur. Aynı işlem için gerçekten uygun, ek ücret gerektirmeyen kayıtlı alternatifleri fallbacks alanına önceden koy; ana araç başarısız veya erişilemez olduğunda onaylı alternatif yeniden kullanıcı onayı istemeden kullanılabilir. Uygun alternatif yoksa uydurma. Kapsam veya bütçe değişikliği yeni onay gerektirir.";
}
module.exports={required,candidateList,validate,lock,publish,prompt,digest};
