"use strict";
// Shared local selector. Reads only; no model calls, persistent writes or auto-approval.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const ROOT=path.resolve(__dirname,".."),INDEX=".agents/skills/learning-index.json";
const STAGES=["research","writing","voice","visual-research","design","motion","edit","audio","subtitles","quality","3d","cad"];
const BASE=["brand","channel","genre","aspect","language"];
const OVERRIDES=["genre","language","domain","technique","tool","model","platform"];
const FIELDS=[...new Set([...BASE,...OVERRIDES])];
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const str=x=>typeof x==="string"&&x.trim().length>0;
const strings=x=>Array.isArray(x)&&x.length>0&&x.every(str);
const id=x=>typeof x==="string"&&/^[a-z0-9][a-z0-9._-]{0,95}$/.test(x);
const norm=x=>String(x).normalize("NFKC").trim().toLowerCase().replace(/\u0307/g,"");
const fail=x=>{throw Error("GenStudio learning: "+x)};
function cleanScope(s,context=false){
  if(!obj(s))fail("scope/context nesne olmalı");
  const result={};
  for(const k of Object.keys(s).sort()){
    if(!FIELDS.includes(k))fail("tanımsız kapsam: "+k);
    const v=context?[s[k]]:s[k];
    if(!strings(v)||v.some(x=>x.length>120||["*","any","unknown","?"].includes(norm(x))))fail("geçersiz kapsam: "+k);
    const n=[...new Set(v.map(norm))].sort();result[k]=context?n[0]:n;
  }return result;
}
function safePath(p,kind){
  if(!str(p)||/[\\:\x00-\x1f]/.test(p)||p.split("/").some(x=>!x||x==="."||x===".."))fail("geçersiz dosya yolu: "+p);
  if(kind==="knowledge"&&!/^wiki\/.+\.md$/i.test(p))fail("bilgi yolu wiki altında .md olmalı: "+p);
  if(kind==="method"&&(!/^(?:\.agents\/skills\/[^/]+\/|brands\/[^/]+\/|playbooks\/|tools\/|engine\/)/.test(p)||!/\.(?:md|py|cjs|mjs|js|json|ts|tsx|css|html|glsl|toml)$/i.test(p)||p===INDEX))fail("yöntem yolu mevcut üretim katmanında olmalı: "+p);
  return p;
}
function validateIndex(index){
  if(!obj(index)||index.schema!==1||!Array.isArray(index.records))fail("indeks şeması geçersiz");
  const map=new Map();
  for(const r of index.records){
    if(!obj(r)||!id(r.id)||map.has(r.id)||!Number.isSafeInteger(r.version)||r.version<1||!STAGES.includes(r.stage)||!id(r.slot)||!["active","retired"].includes(r.status)||!["method","knowledge"].includes(r.kind))fail("geçersiz/çift kayıt: "+r?.id);
    const scope=cleanScope(r.scope);safePath(r.path,r.kind);
    if(r.kind==="method"&&!/^[a-f0-9]{64}$/.test(r.sha256??""))fail(r.id+": yöntem SHA256 gerekli");
    if(!strings(r.evidence)||!strings(r.verification)||!str(r.approval))fail(r.id+": kaynak, doğrulama ve açık onay referansı gerekli");
    if(!Object.keys(scope).length&&new Set(r.verification).size<2)fail(r.id+": genel kapsam için iki farklı doğrulama vakası gerekli");
    if(r.replaces!==undefined&&(!Array.isArray(r.replaces)||r.replaces.some(x=>!id(x))||new Set(r.replaces).size!==r.replaces.length))fail(r.id+": geçersiz replaces");
    map.set(r.id,{...r,scope,replaces:r.replaces??[]});
  }
  for(const r of map.values())for(const old of r.replaces){const o=map.get(old);if(!o||o.id===r.id||o.stage!==r.stage||o.kind!==r.kind||o.slot!==r.slot)fail(r.id+": geçersiz yerine geçme ilişkisi "+old);}
  const done=new Set(),visiting=new Set();
  function visit(r){if(visiting.has(r.id))fail("döngüsel yerine geçme: "+r.id);if(done.has(r.id))return;visiting.add(r.id);for(const i of r.replaces)visit(map.get(i));visiting.delete(r.id);done.add(r.id);}
  for(const r of map.values())visit(r);
  return [...map.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
function resolve(index,stage,raw){
  if(!STAGES.includes(stage))fail("tanımsız aşama: "+stage);
  const context=cleanScope(raw,true),candidates=[],pending=[];
  for(const r of validateIndex(index)){
    if(r.status!=="active"||r.stage!==stage)continue;
    const fields=Object.entries(r.scope);
    if(fields.some(([k,v])=>Object.hasOwn(context,k)&&!v.includes(context[k])))continue;
    const missing=fields.filter(([k])=>!Object.hasOwn(context,k)).map(([k])=>k);
    if(missing.length)pending.push({id:r.id,missing});else candidates.push(r);
  }
  // Explicit replacements only when the replacement itself matches. No date-based priority.
  const replaced=new Set(candidates.flatMap(r=>r.replaces));
  const live=candidates.filter(r=>!replaced.has(r.id)),slots=new Map();
  for(const r of live)if(r.kind==="method"){if(!slots.has(r.slot))slots.set(r.slot,[]);slots.get(r.slot).push(r.id);}
  const conflicts=[...slots].filter(([,v])=>v.length>1).map(([slot,ids])=>({slot,ids}));
  const bad=new Set(conflicts.flatMap(x=>x.ids));
  return {stage,context,selected:live.filter(r=>!bad.has(r.id)),pending:pending.filter(r=>!replaced.has(r.id)),conflicts};
}
function readJson(file){return JSON.parse(fs.readFileSync(file,"utf8").replace(/^\uFEFF/,""));}
function readIndex(root=ROOT){return readJson(path.join(root,INDEX));}
function digest(s){return crypto.createHash("sha256").update(String(s).replace(/\r\n/g,"\n"),"utf8").digest("hex");}
function contained(root,relative){
  const base=fs.realpathSync(root),target=fs.realpathSync(path.join(base,relative)),rel=path.relative(base,target);
  if(!rel||rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel)||!fs.statSync(target).isFile())fail("kök dışında veya dosya değil: "+relative);
  return target;
}
function material(r,root=ROOT,brain=null,includeText=false){
  const base=r.kind==="knowledge"?brain:root;
  try{
    if(!base)fail("AI Brain erişimi yok; not üretim talimatı değildir");
    const file=contained(base,safePath(r.path,r.kind));safePath(path.relative(fs.realpathSync(base),file).split(path.sep).join("/"),r.kind);if(fs.statSync(file).size>1024*1024)fail("öğrenme parçası 1 MiB sınırını aşıyor");
    const body=fs.readFileSync(file,"utf8"),sha256=digest(body);
    if(r.kind==="method"&&sha256!==r.sha256)fail("onaylı yöntem içeriği değişmiş: "+r.id);
    return {id:r.id,kind:r.kind,path:r.path,version:r.version,sha256,available:true,...(includeText&&/\.md$/i.test(r.path)?body.length<=24000?{text:body}:{read_directly:true}:{})};
  }catch(e){return {id:r.id,kind:r.kind,path:r.path,available:false,reason:e.message};}
}
const brief=r=>({stage:r.stage,context:r.context,selected:r.selected.map(x=>({id:x.id,version:x.version,kind:x.kind,slot:x.slot,path:x.path,...(x.kind==="method"?{sha256:x.sha256}:{})})),pending:r.pending,conflicts:r.conflicts});
function planSelection(index,plan,verify=()=>null){
  if(!validateIndex(index).some(r=>r.status==="active"))return {schema:1,parts:[],problems:[]};
  if(!obj(plan))fail("plan.json gerekli");
  const common=cleanScope(plan.learning_context,true);
  for(const k of BASE)if(!Object.hasOwn(common,k))fail("plan.learning_context."+k+" gerekli");
  if(!Array.isArray(plan.tools)||!plan.tools.length)fail("plan.tools gerekli");
  const parts=[],problems=[];
  for(const [i,t] of plan.tools.entries()){
    if(!obj(t)||!str(t.part)||!str(t.tool)||!STAGES.includes(t.stage))fail("plan.tools["+i+"]: part/tool/stage gerekli");
    const extra=cleanScope(t.learning_context??{},true);
    for(const k of Object.keys(extra))if(!OVERRIDES.includes(k))fail("proje kapsamı parçada değiştirilemez: "+k);
    if(extra.genre&&extra.genre!==common.genre&&common.genre!=="hybrid")fail("sahne türü yalnız onaylı hybrid kapsamda değişebilir");
    const selection=resolve(index,t.stage,{...common,...extra,tool:extra.tool??norm(t.tool)});
    for(const x of selection.pending)problems.push("part "+i+" / "+x.id+": kapsamı netleştir: "+x.missing.join(", "));
    for(const x of selection.conflicts)problems.push("part "+i+" / "+x.slot+": çelişen onaylı yöntemler "+x.ids.join(", "));
    for(const r of selection.selected)if(r.kind==="method"){const error=verify(r);if(error)problems.push("part "+i+" / "+r.id+": "+error);}
    parts.push({index:i,part:t.part,...brief(selection)});
  }return {schema:1,parts,problems};
}
function stable(x){if(Array.isArray(x))return x.map(stable);if(obj(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]));return x;}
// A local load receipt proves the selected file was opened and its approved
// content hash matched. It is not proof of semantic understanding or quality.
// Receipt keys are part-specific, so unrelated index updates do not invalidate them.
function receiptBody(part){
  return {schema:1,part:part.index,stage:part.stage,context:part.context,methods:part.selected.filter(x=>x.kind==="method").map(x=>({id:x.id,version:x.version,path:x.path,sha256:x.sha256})),knowledge:part.selected.filter(x=>x.kind==="knowledge").map(x=>({id:x.id,version:x.version,path:x.path}))};
}
function receiptName(part){return String(part.index)+"-"+digest(JSON.stringify(stable(receiptBody(part))))+".json";}
function projectRoot(project){
  const root=fs.realpathSync(project);
  contained(root,"PROJECT.md");
  return root;
}
function receiptDir(project,create=false){
  const root=projectRoot(project),dir=path.join(root,"learning-loads");
  if(create)fs.mkdirSync(dir,{recursive:true});
  if(!fs.existsSync(dir))return dir;
  const rel=path.relative(root,fs.realpathSync(dir));
  if(rel!=="learning-loads"||!fs.statSync(dir).isDirectory())fail("geçersiz öğrenme kayıt dizini");
  return dir;
}
function recordLoad(project,part,materials){
  const body=receiptBody(part);
  if(!body.methods.length&&!body.knowledge.length)return null;
  if(part.pending.length||part.conflicts.length)fail("kapsam/çelişki çözülmeden yükleme kaydı oluşturulamaz");
  for(const m of body.methods)if(!materials.some(x=>x.kind==="method"&&x.id===m.id&&x.available&&x.sha256===m.sha256))fail("yöntem gerçekten okunmadı: "+m.id);
  const knowledge=body.knowledge.map(k=>{
    const x=materials.find(a=>a.kind==="knowledge"&&a.id===k.id&&a.path===k.path);
    if(!x||typeof x.available!=="boolean"||(x.available&&!/^[a-f0-9]{64}$/.test(x.sha256??""))||(!x.available&&!str(x.reason)))fail("bilgi notunun erişimi değerlendirilmedi: "+k.id);
    return {id:k.id,available:x.available,...(x.available?{sha256:x.sha256}:{reason:x.reason})};
  });
  const dest=path.join(receiptDir(project,true),receiptName(part));
  try{fs.writeFileSync(dest,JSON.stringify({selection:body,knowledge},null,2)+"\n",{flag:"wx"});}
  catch(e){if(e.code!=="EEXIST"||!hasLoad(project,part))throw e;}
  return "learning-loads/"+receiptName(part);
}
function hasLoad(project,part){
  if(!part.selected.length)return true;
  try{
    const dir=receiptDir(project),file=contained(dir,receiptName(part)),r=readJson(file),body=receiptBody(part);
    return JSON.stringify(stable(r.selection))===JSON.stringify(stable(body))&&Array.isArray(r.knowledge)&&r.knowledge.length===body.knowledge.length&&body.knowledge.every(k=>r.knowledge.some(x=>x.id===k.id&&typeof x.available==="boolean"&&(x.available?/^[a-f0-9]{64}$/.test(x.sha256??""):str(x.reason))));
  }catch{return false;}
}
function planProblems(plan,root=ROOT,options={}){
  try{
    const index=readIndex(root);
    if(!validateIndex(index).some(r=>r.status==="active"))return plan?.learning_selection?.parts?.some?.(p=>p.selected?.length)?["Aktif öğrenme kaydı kalmadı; eski learning_selection seçimini temizle."]:[];
    const expected=planSelection(index,plan);
    const relevant=expected.parts.filter(p=>!Array.isArray(options.stages)||options.stages.includes(p.stage));
    const problems=[];
    for(const part of relevant){
      const previous=plan.learning_selection?.parts?.find?.(p=>p.index===part.index);
      if(!part.selected.length&&!part.pending.length&&!part.conflicts.length&&!previous?.selected?.length)continue;
      for(const issue of expected.problems)if(issue.startsWith("part "+part.index+" / "))problems.push(issue);
      if(JSON.stringify(stable(previous))!==JSON.stringify(stable(part)))problems.push("part "+part.index+": Öğrenme seçimi eksik/eski. tools/learning.cjs plan --file <plan.json> çıktısını plan.learning_selection alanına kaydet.");
      for(const r of part.selected)if(r.kind==="method"){const a=material(r,root);if(!a.available)problems.push("part "+part.index+" / "+r.id+": "+a.reason);}
      if(options.requireLoad&&part.selected.length&&!hasLoad(options.project,part))problems.push("part "+part.index+": seçilen yöntem/bilgi dosyalarını tools/learning.cjs resolve --file <plan.json> --part "+part.index+" ile yükle.");
    }
    return problems;
  }catch(e){return [e.message];}
}
// One compact, project-local history of meaningful experiments. No copying
// of source media or the conversation; no shared memory is written here.
const HISTORY="learning-history.jsonl";
function readHistory(project){
  const root=projectRoot(project),file=path.join(root,HISTORY);
  if(!fs.existsSync(file))return [];
  if(path.relative(root,contained(root,HISTORY))!==HISTORY)fail("öğrenme geçmişi dosya yolu geçersiz");
  return fs.readFileSync(file,"utf8").split(/\r?\n/).filter(x=>x.trim()).map((line,i)=>{try{const item=JSON.parse(line);if(attemptProblems(item).length)fail("geçersiz deneme");return item;}catch{fail("öğrenme geçmişi satır "+(i+1)+" okunamadı");}});
}
function attemptProblems(x){
  if(!obj(x)||Object.keys(x).some(k=>!["id","stage","change","method","result","evidence","inputs","outputs","feedback"].includes(k))||JSON.stringify(x).length>16000||!id(x.id)||!STAGES.includes(x.stage)||!str(x.change)||!str(x.method)||!["success","failure","unknown"].includes(x.result)||!strings(x.evidence)||!Array.isArray(x.inputs)||!Array.isArray(x.outputs)||!x.inputs.every(str)||!x.outputs.every(str)||!str(x.feedback))return ["Deneme: id, stage, change, method, result(success/failure/unknown), evidence[], inputs[], outputs[], feedback (bilinmiyorsa açıkça yaz)"];
  return [];
}
function recordAttempt(project,attempt){
  const problems=attemptProblems(attempt);if(problems.length)fail(problems.join("; "));
  const root=projectRoot(project),file=path.join(root,HISTORY),lock=path.join(root,HISTORY+".lock");
  let fd;
  try{fd=fs.openSync(lock,"wx");}catch(e){fail("Proje geçmişi başka işlem tarafından yazılıyor veya kilit kalmış: "+e.message);}
  try{
    const previous=readHistory(root).find(x=>x.id===attempt.id);
    if(previous){if(JSON.stringify(stable(previous))===JSON.stringify(stable(attempt)))return {recorded:false,id:attempt.id,reason:"aynı kayıt zaten var"};fail("aynı id farklı kayıt: "+attempt.id);}
    // Read history above rejects aliases; new file is exclusively created.
    if(fs.existsSync(file))fs.appendFileSync(file,JSON.stringify(attempt)+"\n","utf8");
    else fs.writeFileSync(file,JSON.stringify(attempt)+"\n",{flag:"wx"});
    return {recorded:true,id:attempt.id,path:HISTORY};
  }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
function reviewProblems(draft){
  if(!obj(draft)||draft.schema!==1||draft.status!=="draft"||!str(draft.project)||!str(draft.result)||!strings(draft.evidence)||!Array.isArray(draft.changes)||!Array.isArray(draft.unknowns)||!draft.unknowns.every(str))return ["Taslak: schema:1, status:draft, project, result, evidence[], changes[], unknowns[]"];
  const seen=new Set(),problems=[];
  for(const [i,c] of draft.changes.entries())try{
    if(!obj(c)||!id(c.id)||seen.has(c.id)||!["knowledge","method","project"].includes(c.kind)||!STAGES.includes(c.stage)||!str(c.observation)||!str(c.proposed)||!strings(c.evidence)||!str(c.verification)||!str(c.rollback)||!str(c.cost))fail("id/kind/stage/observation/proposed/evidence/verification/rollback/cost eksik");
    seen.add(c.id);cleanScope(c.scope);safePath(c.path,c.kind);
  }catch(e){problems.push("changes["+i+"]: "+e.message);}
  return problems;
}
function main(args){
  const cmd=args[0],opts={};
  for(let i=1;i<args.length;i+=2){const k=args[i];if(!["--file","--context-json","--stage","--part","--brain-root","--project"].includes(k)||args[i+1]===undefined||Object.hasOwn(opts,k))fail("geçersiz seçenek "+k);opts[k]=args[i+1];}
  const input=()=>{if(!opts["--file"])fail("--file gerekli");return readJson(opts["--file"]);};
  let out;
  if(cmd==="history"){if(!opts["--project"])fail("--project gerekli");out={records:readHistory(opts["--project"])};}
  else if(cmd==="record"){if(!opts["--project"])fail("--project gerekli");out=recordAttempt(opts["--project"],input());}
  else if(cmd==="check-review"){const problems=reviewProblems(input());out={valid:!problems.length,problems};}
  else if(cmd==="digest"){if(!opts["--file"])fail("--file gerekli");out={sha256:digest(fs.readFileSync(opts["--file"],"utf8"))};}
  else{
    const index=readIndex();
    if(cmd==="check-index"){const records=validateIndex(index);const problems=records.filter(r=>r.status==="active"&&r.kind==="method").map(r=>material(r)).filter(r=>!r.available);out={valid:!problems.length,count:records.length,problems};}
    else if(cmd==="plan")out=planSelection(index,input(),r=>{const a=material(r);return a.available?null:a.reason;});
    else if(cmd==="route"){const context=cleanScope(JSON.parse(opts["--context-json"]??"{}"),true);out={stages:STAGES.map(s=>brief(resolve(index,s,context))).filter(r=>r.selected.length||r.pending.length||r.conflicts.length)};}
    else if(cmd==="resolve"){
      let stage=opts["--stage"],context=JSON.parse(opts["--context-json"]??"{}"),selectedPart=null;
      if(opts["--file"]){const i=Number(opts["--part"]);if(opts["--part"]===undefined||!Number.isSafeInteger(i)||i<0)fail("--part tools[] indeksi olmalı");const plan=planSelection(index,input());const part=plan.parts[i];if(!part){if(!validateIndex(index).some(r=>r.status==="active")){console.log(JSON.stringify({selected:[],materials:[],pending:[],conflicts:[]}));return 0;}fail("aşama bulunamadı");}stage=part.stage;context=part.context;selectedPart=part;}
      const r=resolve(index,stage,context);let brain=opts["--brain-root"]??process.env.GENSTUDIO_BRAIN_PATH,brainError;
      if(brain)try{if(!path.isAbsolute(brain))fail("AI Brain mutlak mevcut yol olmalı");for(const f of ["AGENTS.md","wiki/Dizin.md","tools/wiki.py"])contained(brain,f);}catch(e){brainError=e.message;brain=null;}
      out={...brief(r),materials:r.selected.map(x=>material(x,ROOT,brain,true)),...(brainError?{brain_error:brainError}:{})};
      // Only a project plan resolution records a project-local load. Direct
      // scope queries are read-only; absent/conflicting material never gets a receipt.
      if(selectedPart&&selectedPart.selected.length&&!r.pending.length&&!r.conflicts.length&&!out.materials.some(x=>x.kind==="method"&&!x.available)){
        const planFile=fs.realpathSync(opts["--file"]);
        if(path.basename(planFile)!=="plan.json")fail("yükleme kaydı mevcut proje plan.json dosyasına bağlı olmalı");
        out.load_receipt=recordLoad(path.dirname(planFile),selectedPart,out.materials);
      }
    }else fail("komut: route | resolve | plan | check-index | check-review | digest | history | record");
  }
  console.log(JSON.stringify(out,null,2));return out.valid===false||out.problems?.length||out.conflicts?.length||out.pending?.length||out.materials?.some(x=>x.kind==="method"&&!x.available)?2:0;
}
if(require.main===module)try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=2;}
module.exports={STAGES,FIELDS,validateIndex,resolve,planSelection,planProblems,reviewProblems,material,digest,readIndex,recordLoad,hasLoad,recordAttempt,readHistory,main};
