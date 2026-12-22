"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {spawn}=require("node:child_process");
const ui=require("./contract.cjs");
const {compile}=require("./plan.cjs");
const ROOT=path.resolve(__dirname,"..");
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function save(file,data){
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 const tmp=file+"."+crypto.randomUUID()+".tmp";
 fs.writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(tmp,file);
}
function read(file){return JSON.parse(fs.readFileSync(file,"utf8"));}
function within(root,target){const r=path.relative(root,target);return r!==""&&!r.startsWith(".."+path.sep)&&r!==".."&&!path.isAbsolute(r);}
function execute(program,args,{input="",cwd=ROOT,env=process.env,timeout=600000}={}){
 return new Promise((resolve,reject)=>{
  const child=spawn(program,args,{cwd,env,windowsHide:true,stdio:["pipe","pipe","pipe"]});
  let out="",size=0,done=false;
  const end=(err,value)=>{if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve(value);};
  const timer=setTimeout(()=>{child.kill();end(Error("Yerel araç zaman aşımına uğradı."));},timeout);
  child.stdout.setEncoding("utf8");child.stderr.resume();
  child.stdout.on("data",s=>{size+=Buffer.byteLength(s);if(size>4*1024*1024){child.kill();end(Error("Araç çıktısı çok büyük."));}else out+=s;});
  child.on("error",err=>end(err));
  child.stdin.on("error",()=>{});
  child.on("close",code=>{try{
   const result=JSON.parse(out.trim());
   if(code!==0||result?.ok===false)throw Error(result?.error??result?.problems?.join("; ")??"Yerel araç başarısız.");
   end(null,result);
  }catch(err){end(err);}});
  child.stdin.end(input);
 });
}
function localEnv(home){
 // Only explicit local resources. Cloud is not an implicit recovery path.
 return {...process.env,GENSTUDIO_PREFLIGHT_LOCAL_ONLY:"1",GENSTUDIO_MODAL_BRIDGE:"0",
 GENSTUDIO_PROJECTS_REMOTE:"",GENSTUDIO_ENV_REMOTE:"",GENSTUDIO_BRAIN_REMOTE:"",
 GENSTUDIO_JOB_HOME:home,PYTHONUTF8:"1",PYTHONIOENCODING:"utf-8"};
}
function realRunner(root=ROOT){
 const candidates=process.env.GENSTUDIO_PYTHON?[process.env.GENSTUDIO_PYTHON]:process.platform==="win32"?["python","py"]:["python3","python"];
 let selected;
 async function python(args,opts){
  if(selected)return execute(selected,args,opts);
  for(const p of candidates)try{const result=await execute(p,args,opts);selected=p;return result;}catch(e){if(e.code!=="ENOENT")throw e;}
  throw Error("Python erişilemiyor.");
 }
 return {
  async setup(approval,home){
   return python([path.join(root,"studio","setup.py"),"--json"],{input:JSON.stringify({kind:approval.kind,values:approval.values}),env:localEnv(home),timeout:1800000});
  },
  async prepare(spec,home){
   return python([path.join(root,"tools","production_run.py"),"prepare"],{input:JSON.stringify(spec),env:localEnv(home),timeout:300000});
  },
  async catalog(home){return python([path.join(root,"tools","production_run.py"),"catalog"],{env:localEnv(home),timeout:60000});},
  async artifact(workspace,request,home){return python([path.join(root,"studio","artifacts.py")],{input:JSON.stringify({project:workspace,...request}),env:localEnv(home),timeout:180000});},
  async part(workspace,request,home){
   const f=path.join(workspace,"parts","requests",crypto.randomUUID()+".json");save(f,request);
   return python([path.join(root,"tools","production_run.py"),"part","--project",workspace,"--request",f],{env:localEnv(home),timeout:180000});
  },
  async status(workspace,home){return python([path.join(root,"tools","production_run.py"),"roadmap-status","--project",workspace],{env:localEnv(home),timeout:60000});},
  async run(workspace,request,home){
   const file=path.join(workspace,"parts","requests",crypto.randomUUID()+".json");
   save(file,request);
   return python([path.join(root,"tools","production_run.py"),"execute","--project",workspace,"--request",file],{env:localEnv(home),timeout:1800000});
  }
 };
}
function workshop({root=ROOT,home=process.env.GENSTUDIO_WORKSHOP_HOME||path.join(root,".genstudio","workshop"),forms,roadmap,runner}={}){
 home=path.resolve(home);forms??=require("../control/project-form.cjs");roadmap??=require("../control/roadmap.cjs");runner??=realRunner(root);
 function dir(id){if(typeof id!=="string"||!UUID.test(id))throw Error("Geçersiz proje kimliği.");return path.join(home,"jobs",id);}
 const file=id=>path.join(dir(id),"workshop.json");
 function get(id){const record=read(file(id));if(record.approval.formId!==id)throw Error("Görev kaydı uyuşmuyor.");return record;}
 function current(record){
  if(!record.workspace)throw Error("Önce yerel hazırlığı tamamla.");
  const w=fs.realpathSync(record.workspace),base=fs.realpathSync(dir(record.approval.formId));
  if(!within(base,w))throw Error("Proje yerel çalışma alanından çıkıyor.");
  const jobFile=path.join(w,"job.json"),j=read(jobFile);
  if(record.jobHash&&crypto.createHash("sha256").update(fs.readFileSync(jobFile)).digest("hex")!==record.jobHash)throw Error("Onaylı iş kaydı değişti.");
  if(j.id!==record.approval.formId||j.projectForm!==record.approval.formId||JSON.stringify(j.approvedForm)!==JSON.stringify(record.approval))throw Error("İş kaydı onaylı projeyle eşleşmiyor.");
  return w;
 }
 return {
  async open({request,proposal},ask){
   if(typeof request!=="string"||!request.trim()||request.length>20000)throw Error("Gerçek kullanıcı isteği gerekli.");
   const form=forms.createForm(request,undefined,proposal??null);
   const response=await ask("GenStudio proje tercihleri\n"+form.title+"\nBu onay yalnız hazırlık ve planlama içindir.",ui.formSchema(form));
   const values=ui.responseValues(form,response);
   if(values===null)return {approved:false};
   const approval=forms.approve(form,JSON.stringify({projectForm:form.id,values}));
   if(!approval)throw Error("Form doğrulanmadı.");
   const spec=forms.productionSpec(approval);
   // No request can silently grant permission to edit the repository or
   // invoke a new paid provider through this video pilot.
   if(!spec||!["video","audio","script"].includes(approval.kind))throw Error("Bu atölye adayı yalnız video, ses ve metin işlerini destekliyor.");
   if(approval.values.budget!==0)throw Error("Aday sürüm yalnız 0 ek maliyetle çalışır; ücretli iş başlatılmadı.");
   const id=approval.formId;
   const job={...spec,id,brief:forms.brief(approval),managed_host:true,native_host:true,native_workshop:true,drive:false};
   const record={approval,job,requestedDrive:Boolean(spec.drive),workspace:null,planHash:null,jobHash:null};
   save(file(id),record);
   return {approved:true,id,approval};
  },
  async prepare({id}){
   const record=get(id),base=dir(id);
   if(record.workspace)return {ok:true,id,workspace:current(record),catalog:await runner.catalog(base),setup:record.setup??{},requestedDrive:record.requestedDrive,cached:true};
   const setup=await runner.setup(record.approval,base);
   if(setup.ok!==true)throw Error("Yerel kurulum doğrulanmadı.");
   // Preserve a failed preparation, but do not let a half-created job
   // poison the next attempt. Only this ID's private Projects directory.
   const projects=path.join(base,"Projects");
   if(fs.existsSync(projects))for(const ent of fs.readdirSync(projects,{withFileTypes:true})){
    if(ent.isDirectory()&&ent.name.endsWith("_"+id.slice(0,12))&&!fs.existsSync(path.join(projects,ent.name,"job.json")))
     fs.renameSync(path.join(projects,ent.name),path.join(base,"incomplete-"+crypto.randomUUID()));
   }
   const result=await runner.prepare(record.job,base);
   if(!result?.ok||typeof result.workspace!=="string")throw Error("Hazırlık gerçek iş kaydı oluşturmadı.");
   record.workspace=result.workspace;record.setup=setup;current(record);record.jobHash=crypto.createHash("sha256").update(fs.readFileSync(path.join(record.workspace,"job.json"))).digest("hex");save(file(id),record);
   return {ok:true,id,workspace:record.workspace,setup,catalog:await runner.catalog(base),missingContext:result.missingContext??[],brain:result.brain??null,requestedDrive:record.requestedDrive};
  },
  async plan({id,proposal},ask){
   const record=get(id),w=current(record);
   const available=await runner.catalog(dir(id));
   // Reuse the production engine's checked contract. There is no second
   // team-report protocol: native agents deliver actual working files.
   const plan=roadmap.lock(record.approval,compile(record.approval,proposal,available),available,undefined,{nativeWorkshop:true,referencesDirectory:record.setup?.brandAssets?.references});
   if(record.approval.kind==="video"&&record.approval.values.brand==="sahi"&&!plan.brandReferences?.images?.length)throw Error("SAHİ gerçek referans görselleri bulunamadı. Mevcut marka klasörünü kullan; referans uydurma.");
   if(plan.plannedCost!==0)throw Error("Aday sürüm ek ücretli planı yürütmez.");
   if(!ui.accepted(await ask(ui.planText(record.approval,plan),ui.confirmSchema)))return {approved:false,id};
   roadmap.publish(w,plan);
   record.planHash=plan.sha256;save(file(id),record);
   return {approved:true,id,workspace:w,planHash:plan.sha256};
  },
  async source({id,url}){const r=get(id),w=current(r);return runner.artifact(w,{operation:"source",url},dir(id));},
  async context({id,phase}){
   const r=get(id),w=current(r),j=read(path.join(w,"job.json")),entry=j.phase_contexts?.[phase];
   if(!entry)throw Error("Bu uzmanlık bu görevde yok.");
   const target=fs.realpathSync(path.resolve(w,entry.path));
   if(!within(w,target))throw Error("Geçersiz bağlam yolu.");
   const body=fs.readFileSync(target);
   if(crypto.createHash("sha256").update(body).digest("hex")!==entry.sha256)throw Error("Bağlam değişti.");
   return {path:target,text:body.toString("utf8")};
  },
  async part({id,request}){
   const r=get(id),w=current(r);
   if(!r.planHash)throw Error("Üretim planı onaylanmadı.");
   const lock=read(path.join(w,"roadmap.lock.json"));
   const {sha256,...body}=lock;
   if(sha256!==r.planHash||crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex")!==sha256)throw Error("Onaylı plan değişti.");
   const result=await runner.part(w,request,dir(id));
   if(result?.context?.text){const {text,...rest}=result.context;return {...result,context:rest};}
   return result;
  },
  async write({id,relative,content}){
   const r=get(id),w=current(r);
   if(typeof relative!=="string"||path.isAbsolute(relative)||/[\\:*?<>|]/.test(relative)||relative.split("/").some(x=>!x||x==="."||x===".."||x.startsWith(".")||/[. ]$/.test(x)||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(x)))throw Error("Geçersiz proje yolu.");
   const research=["claims.json","script/material.md"].includes(relative);
   if(!research&&!/^(?:script|scenes|build|assets|audio|parts)\//.test(relative))throw Error("Sistem kaydı veya kapsam dışı dosya.");
   if(/^(?:script\/sources\/|script\/(?:style|[a-z]+)_context\.md$|parts\/(?:requests|\.receipts|\.decisions)\/)/i.test(relative))throw Error("Sistem kaydı yazılamaz.");
   if(!research&&!r.planHash)throw Error("Önce plan onayı gerekli.");
   if(r.planHash){
    const lock=read(path.join(w,"roadmap.lock.json"));const {sha256,...body}=lock;
    if(sha256!==r.planHash||crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex")!==sha256)throw Error("Onaylı plan değişti.");
    if(!research&&!lock.steps.some(s=>s.inputs.includes(relative)||s.outputs.includes(relative)||s.outputs.some(o=>o.endsWith("/")&&relative.startsWith(o))))throw Error("Dosya plan kapsamı dışında.");
   }
   const target=path.resolve(w,relative);if(!within(w,target))throw Error("Proje dışı dosya.");
   for(let d=target;d!==w;d=path.dirname(d))if(fs.existsSync(d)&&fs.lstatSync(d).isSymbolicLink())throw Error("Sembolik bağlantı hedefi.");
   const data=typeof content==="string"?content:JSON.stringify(content,null,2);
   if(typeof data!=="string"||Buffer.byteLength(data)>2*1024*1024)throw Error("Dosya içeriği geçersiz.");
   fs.mkdirSync(path.dirname(target),{recursive:true});
   const tmp=target+"."+crypto.randomUUID()+".tmp";fs.writeFileSync(tmp,data,"utf8");fs.renameSync(tmp,target);
   return {ok:true,path:target};
  },
  async run({id,request}){
   const record=get(id),w=current(record);
   if(!record.planHash)throw Error("Üretim planı kullanıcı tarafından onaylanmadı.");
   const lock=read(path.join(w,"roadmap.lock.json"));
   const {sha256,...body}=lock;
   if(sha256!==record.planHash||crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex")!==sha256)throw Error("Onaylı plan değişti.");
   if(!request||typeof request!=="object"||Array.isArray(request))throw Error("Kayıtlı üretim isteği gerekli.");
   if(request.retake)throw Error("Aday sürüm yeni ses çağrısı için otomatik tekrar yapmaz.");
   // Existing runner checks exact typed operator, outputs, dependencies,
   // skills, real media and budget. Never accept arbitrary shell commands.
   if(request.operation==="story")return runner.artifact(w,{operation:"story",draft:request.source},dir(id));
   const result=await runner.run(w,request,dir(id));
   return result;
  },
  async status({id}){
   const record=get(id);
   return {id,approval:record.approval,workspace:record.workspace,planApproved:Boolean(record.planHash),
     progress:record.planHash?await runner.status(current(record),dir(id)):null};
  }
 };
}
module.exports={workshop,realRunner,localEnv};
