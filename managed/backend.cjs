"use strict";
// Host-only adapter to the existing Python production system. The model
// never sees or invokes the executable/arguments, session store or secrets.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const production=require("../control/production-task.cjs");
const intent=require("../control/creative-intent.cjs");
const ROOT=path.resolve(__dirname,"..");
const TOOL=path.join(ROOT,"tools","production_run.py");
const sha=file=>crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const check=(v,m)=>{if(!v)throw Error(m)};
const RESEARCH=path.join(__dirname,"research.py");
const readJson=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const writeJson=(p,v)=>{const t=p+"."+crypto.randomUUID()+".tmp";try{fs.writeFileSync(t,JSON.stringify(v,null,2)+"\n",{flag:"wx",mode:0o600});fs.renameSync(t,p)}finally{fs.rmSync(t,{force:true})}};
function invokePython(args,{input,timeout=1800000,script=TOOL,workspace}={}){
 for(const bin of process.platform==="win32"?["python","py"]:["python3","python"]){
  const res=spawnSync(bin,[script,...args],{cwd:ROOT,env:{...process.env,...(workspace?{GENSTUDIO_MANAGED_WORKSPACE:workspace}:{})},input:input===undefined?undefined:JSON.stringify(input),encoding:"utf8",timeout,windowsHide:true,maxBuffer:16*1024*1024});
  if(res.error?.code==="ENOENT")continue;
  if(res.error)throw Error("Production runner unavailable: "+res.error.code);
  let result;try{result=JSON.parse(res.stdout)}catch{throw Error("Production runner returned no valid result")}
  if(res.status!==0&&!(res.status===3&&result.pending))throw Error(String(result.error??"Production runner failed").slice(0,600));
  return result;
 }
 throw Error("Python unavailable");
}
function inside(workspace,rel,existing=true){
 check(typeof rel==="string"&&rel.length>0&&!path.isAbsolute(rel)&&!rel.includes("\\")&&!rel.split("/").some(p=>!p||p==="."||p===".."||p.startsWith(".")),"Invalid project-relative path");
 const file=path.resolve(workspace,rel);
 const base=fs.realpathSync(workspace);
 // Every existing ancestor is checked, including symlinks. New directories
 // are allowed only beneath the host's actual workspace.
 let parent=file;
 while(!fs.existsSync(parent)){const next=path.dirname(parent);check(next!==parent,"Invalid target");parent=next}
 const resolved=fs.realpathSync(parent);
 check(resolved===base||resolved.startsWith(base+path.sep),"Path outside authorized workspace");
 if(existing)check(fs.statSync(file).isFile(),"Expected existing file");
 return file;
}
function safeArtifact(workspace,artifact,phase,job){
 check(artifact&&typeof artifact==="object","Actual output required");
 if(artifact.format==="story"){
  check(phase==="script"&&artifact.path==="01_story_radio.json","Invalid script output");return;
 }
 check(job.kind==="video"&&artifact.format==="text","Unsupported creative artifact");
 const rel=artifact.path;
 check(typeof rel==="string"&&(/^(scenes|build)\/[a-zA-Z0-9_/-]+\.html$/.test(rel)||/^scenes\/[a-zA-Z0-9_/-]+\.json$/.test(rel)),"Only scoped scene files or scene manifest may be authored");
 inside(workspace,rel,false);
}
function createBackend(){
 let active=null,project=null,sessionFile=null,requestedSource=null,jobRecord=null,closed=false,textOutput=null;
 const sources=new Map(),preparedParts=new Map();
 let materialReady=false;
 const invoke=(args,opts)=>invokePython(args,opts);
 const contextFor=phase=>{
  const item=active?.production?.phaseContexts?.[phase];
  check(item,"No context for this part");
  const file=inside(project,item.path);
  check(sha(file)===item.sha256,"Prepared specialist context changed");
  return {path:item.path,text:fs.readFileSync(file,"utf8"),sha256:item.sha256};
 };
 const persist=()=>writeJson(sessionFile,{state:{active}});
 function assertJob(){
  check(!closed&&active&&project,"No active managed task");
  const current=readJson(path.join(project,"job.json"));
  check(current.id===active.production.id&&current.workspace===project&&current.brief===active.request.text,"Prepared task changed");
  for(const key of ["phase_contexts","context_files","workflow","missing_context","managed_host","native_host","brain"])
   check(JSON.stringify(current[key])===JSON.stringify(jobRecord[key]),"Production context changed: "+key);
  for(const key of ["kind","brand","channel","genre","aspect","durationSeconds","news","voice","clone","gemini","creative_protocol"])check(current[key]===jobRecord[key],"Task scope changed: "+key);
 }
 function callPart(command,request){
  assertJob();
  // No provider-supplied filename or command. The host owns the transient
  // JSON file; using the existing CLI preserves all production checks.
  const folder=inside(project,"parts/managed-requests",false);fs.mkdirSync(folder,{recursive:true});
  const rel="parts/managed-requests/"+crypto.randomUUID()+".json";
  const f=inside(project,rel,false);
  try{writeJson(f,request);return invoke([command,"--project",project,"--request",rel],{workspace:project});}
  finally{fs.rmSync(f,{force:true})}
 }
 function validateOperation(r,existing){
  check(r&&typeof r==="object"&&typeof r.id==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(r.id),"Invalid work unit identifier");
  const allowed=["media","render","subtitles","transcribe","cutout","depth","audio","voice","assemble","finish","timeline"];
  check(allowed.includes(r.operation),"Unknown production operation");
  check(jobRecord.kind==="video"||jobRecord.kind==="audio"&&r.operation==="voice","Operation outside task");
  if(jobRecord.kind==="audio")check(Object.keys(r).every(k=>["id","operation","source","style"].includes(k)),"Unsupported voice field");
  for(const k of ["source","audio","music","html","captions","sfx_plan"])if(r[k])inside(project,r[k],existing);
  if(r.output){
   check(/^(assets|scenes|audio|exports|build)\//.test(r.output)&&!/(?:^|\/)(?:job\.json|plan\.json|sources\.json|.*_context\.md|voice_delivery\.json|tts_cache\.json|voice_report\.json|bridge_tts_request\.json|bridge_tts_result\.json)$/.test(r.output),"Protected output");
   inside(project,r.output,false);
  }
  if(r.operation==="media")check(typeof r.output==="string"&&r.output.startsWith("assets/"),"Media belongs under project assets");
  if(r.operation==="render")check(typeof r.output==="string"&&r.output.startsWith("scenes/"),"Render belongs under project scenes");
  if(r.operation==="finish")check(!r.html,"Unsafe duplicate HTML validation unavailable");
  if(r.operation==="voice"&&jobRecord.kind==="video")check(!r.source,"Video uses the actual compiled story");
 }
 function syncArtifact(rel){
  if(!jobRecord.drive)return {driveVerified:false};
  return invokePython(["--project",project,"--file",rel],{script:path.join(ROOT,"tools","managed_storage.py"),workspace:project,timeout:660000});
 }
 function registerMedia(r){
  const dir=inside(project,r.output,false);
  const file=path.join(dir,r.feature==="image"?"manifest.json":"footage_manifest.json");
  check(fs.existsSync(file),"Actual source manifest not found");
  const data=readJson(file),items=Array.isArray(data)?data:(data.accepted??data.assets??[]);
  const recFile=path.join(project,"assets","sources.json");
  const prev=fs.existsSync(recFile)?readJson(recFile):[];const accepted=[];
  for(const item of items){
   const name=item.local_file??item.file??item.filename??item.path;
   const url=item.page_url??item.source_url??item.url??item.page;
   if(typeof name!=="string"||typeof url!=="string"||!/^https?:\/\//.test(url)||!item.license)continue;
   const asset=path.resolve(dir,path.basename(name));
   if(!fs.existsSync(asset)||!fs.statSync(asset).isFile())continue;
   const relative=path.relative(project,asset).split(path.sep).join("/");
   const rec={file:relative,url,license:item.license,kind:r.feature,sha256:sha(asset)};
   accepted.push(rec);if(!prev.some(x=>x.file===relative))prev.push(rec);
  }
  writeJson(recFile,prev);
  check(accepted.length>0,"No actual usable licensed media found");return accepted;
 }
 return {
  async research(args){
   check(active&&!closed&&active.production.kind!=="audio","No authorized research");
   check(args.operation==="read"||args.operation==="search","Invalid research operation");
   const result=invokePython([],{script:RESEARCH,input:args,timeout:120000});
   if(result.ok&&args.operation==="read")sources.set(result.url,result.text);
   return result;
  },
  async material({claims,material}){
   assertJob();check(["script","video"].includes(jobRecord.kind),"No factual composition in task");check(typeof material==="string"&&Array.isArray(claims)&&claims.length>0,"Actual factual material required");
   const verified=claims.map(c=>{
    check(typeof c.text==="string"&&c.text.trim()&&Array.isArray(c.sources)&&c.sources.length>=2,"Claims require real independent sources");
    const evidence=c.sources.map(s=>{
     check(typeof s.quote==="string"&&s.quote.trim().length>=12&&sources.get(s.url)?.includes(s.quote),"Claim quote was not observed in this task");
     return {url:s.url,quote:s.quote};
    });
    check(new Set(evidence.map(s=>new URL(s.url).hostname.replace(/^www\./,""))).size>=2,"Independent source hosts required");
    return {text:c.text,sources:evidence,status:"observed"};
   });
   writeJson(path.join(project,"claims.json"),verified);
   fs.writeFileSync(path.join(project,"script","material.md"),material+"\n\n## Gözlenen kaynak alıntıları\n"+verified.map(c=>c.text+"\n"+c.sources.map(s=>s.url+"\n"+s.quote).join("\n")).join("\n\n"),"utf8");
   materialReady=true;
   return {ok:true,claims:verified,source:"script/material.md",text:fs.readFileSync(path.join(project,"script","material.md"),"utf8")};
  },
  async researchResult({text,urls}){
   check(active?.production?.kind==="research"&&typeof text==="string"&&text.trim()&&Array.isArray(urls)&&urls.length>0&&urls.every(u=>sources.has(u)),"Actual sourced research is required");
   textOutput={ok:true,kind:"research",text,urls};return textOutput;
  },
  async reviewResult(text){
   check(active?.production?.kind==="review"&&!closed&&typeof text==="string"&&text.trim(),"No authorized critique");
   textOutput={ok:true,kind:"review",text};return textOutput;
  },
  async preparePart(request){assertJob();validateOperation(request,false);const r=callPart("part",request);if(r.ok)preparedParts.set(request.id,r);return r;},
  async begin(brief,proposal,scope,source){
   check(!active&&!closed,"Task already started");
   // Preserve exact host-side user scope. The model may propose editorial
   // parameters only; it never changes user permission or selects a secret.
   const explicit=production.describe(brief);
   if(explicit)check(explicit.kind===proposal.kind,"Explicit user deliverable changed");
   let clip=null;
   if(source?.clip){
    check(proposal.kind==="video","The selected clip is only available to a video task");
    check(path.isAbsolute(source.clip)&&fs.statSync(source.clip).isFile(),"Selected clip is not a local file");
    const extension=path.extname(source.clip).toLowerCase();
    check([".mp4",".mov",".mkv",".webm"].includes(extension),"Unsupported clip format");
    const r=spawnSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",source.clip],
     {encoding:"utf8",timeout:10000,windowsHide:true,maxBuffer:1024*1024});
    check(!r.error&&r.status===0,"The selected clip could not be read by FFprobe");
    const media=JSON.parse(r.stdout);
    const video=media.streams?.find(stream=>stream.codec_type==="video");
    check(video&&Number(media.format?.duration)>0,"Selected clip has no video stream");
    clip={path:"assets/user-input"+extension,width:video.width,height:video.height,duration:Number(media.format.duration)};
   }
   if(proposal.kind==="research"||proposal.kind==="review"){
    const review=proposal.kind==="review";
    active={request:{text:brief},turnMode:review?"review":"work",production:{kind:proposal.kind}};
    return {kind:proposal.kind,context:{director:{path:"RULES.md",text:fs.readFileSync(path.join(ROOT,"RULES.md"),"utf8")}},
     operations:[],research:!review,...(review?{reviewSource:source?.text??null}:{})};
   }
   const profile=intent.profile(brief);
   const approved=scope?.approvedForm, values=approved?.values;
   const spec={
    schema:1,id:crypto.randomUUID(),kind:proposal.kind,creative_protocol:proposal.kind!=="audio",managed_host:true,
    durationSeconds:explicit?.durationSeconds??scope?.durationSeconds??proposal.durationSeconds??null,
    aspect:explicit?.aspect??scope?.aspect??proposal.aspect??null,
    brand:profile.brand??scope?.brand??proposal.brand??null,
    channel:profile.channel??scope?.channel??proposal.channel??null,
    genre:explicit?.genre??scope?.genre??proposal.genre??"hybrid",
    news:proposal.kind!=="audio"&&(explicit?.news===true||proposal.news===true),
    voice:proposal.kind==="audio"||proposal.kind==="video"&&(explicit?.voice===true||proposal.voice===true||proposal.news===true||explicit?.news===true),
    clone:proposal.kind!=="script"&&(explicit?.clone===true||proposal.clone===true),
    gemini:proposal.kind==="audio"||proposal.kind==="video"&&(explicit?.gemini===true||proposal.provider==="gemini-api"||proposal.provider==="gemini"||proposal.clone===true),
    realMedia:explicit?.realMedia===true,requiresPhoto:explicit?.requiresPhoto===true,requiresFootage:explicit?.requiresFootage===true,
    drive:explicit?.drive===true||scope?.drive===true,noOtherProjects:true,
    brief,
    ...(approved?{projectForm:approved.formId,approvedForm:approved,budget:values.budget,paid:values.paid}:{}),
   };
   if(values){
    if(Object.hasOwn(values,"aspect"))spec.aspect=values.aspect==="auto"?proposal.aspect??null:values.aspect;
    if(Object.hasOwn(values,"duration"))spec.durationSeconds=values.duration??proposal.durationSeconds??null;
    if(values.brand&&values.brand!=="auto")spec.brand=scope.brand??null;
    if(values.channel)spec.channel=scope.channel??null;
    if(values.voice==="none"){spec.voice=false;spec.gemini=false;spec.clone=false;}
    if(values.voice==="gemini"){spec.voice=true;spec.gemini=true;}
    if(values.voice==="own"){spec.voice=true;spec.gemini=false;spec.clone=false;}
    if(values.voice==="clone"){spec.voice=true;spec.gemini=true;spec.clone=true;}
    if(Object.hasOwn(scope,"voiceName"))spec.voiceName=scope.voiceName;
    if(scope.voiceProfile)spec.voiceProfile=scope.voiceProfile;
    if(scope.requiresPhoto)spec.requiresPhoto=true;
    if(scope.requiresFootage)spec.requiresFootage=true;
    if(scope.realMedia)spec.realMedia=true;
   }
   check(proposal.kind!=="audio"||!proposal.provider||proposal.provider==="gemini-api"||proposal.provider==="gemini","Only the existing Gemini voice adapter is registered in this managed slice");
   if(spec.brand)check(/^[a-z0-9_-]+$/.test(spec.brand)&&fs.existsSync(path.join(ROOT,"brands",spec.brand,"BRAND.md")),"Unknown brand");
   if(proposal.kind==="audio"){
    check(source&&typeof source.text==="string"&&source.text.trim(),"Exact selected source required");
    requestedSource=source.text;
   }
   const prepared=invoke(["prepare"],{input:spec,timeout:30000});
   check(prepared.ok===true&&path.isAbsolute(prepared.workspace),"Preparation did not create a project");
   project=fs.realpathSync(prepared.workspace);
   check(!prepared.missingContext?.length,"Required approved repository context unavailable");
   jobRecord=readJson(path.join(project,"job.json"));
   check(jobRecord.id===spec.id&&jobRecord.workspace===project&&jobRecord.brief===brief,"Wrong prepared project");
   if(clip)fs.copyFileSync(source.clip,inside(project,clip.path,false),fs.constants.COPYFILE_EXCL);
   if(requestedSource!==null)fs.writeFileSync(inside(project,"script/narration.txt",false),requestedSource,{encoding:"utf8",flag:"wx",mode:0o600});
   active={request:{text:brief},goTurn:true,turnMode:"work",production:{...spec,...prepared}};
   const dir=path.join(os.homedir(),".genstudio","sessions");fs.mkdirSync(dir,{recursive:true,mode:0o700});
   sessionFile=path.join(dir,crypto.randomBytes(32).toString("hex")+".json");
   persist();
   const contexts={};
   for(const phase of Object.keys(active.production.phaseContexts??{}))contexts[phase]=contextFor(phase);
   const operations=invoke(["catalog"],{timeout:30000}).filter(o=>o.available&&(spec.kind==="video"||spec.kind==="audio"&&o.operation==="voice")).filter(o=>o.id!=="web-canvas");
   return {kind:spec.kind,context:contexts,operations,brain:prepared.brain,inputs:clip?[clip]:[],
    narration:requestedSource,
    research:spec.kind!=="audio",limits:{canvasFastEncoder:false,cloudBridgeNeedsExistingSDK:true}};
  },
  async lockPlan(plan){
   if(!project)return;
   assertJob();
   check(plan.approval.formId===jobRecord.projectForm,"Roadmap scope mismatch");
   writeJson(path.join(project,"roadmap.lock.json"),plan);
   // Documentary planning outputs are the actual accepted direction decisions.
   for(const step of plan.steps.filter(s=>s.operations.length===1&&s.operations[0]==="plan")){
    for(const rel of step.outputs){
     const file=inside(project,rel,false);
     check(!fs.existsSync(file)&&/\.(?:md|json|txt)$/.test(file),"Invalid direction output");
     fs.mkdirSync(path.dirname(file),{recursive:true});
     fs.writeFileSync(file,JSON.stringify({goal:step.goal,method:step.method,decisions:step.decisions,reason:step.reason},null,2),"utf8");
    }
   }
  },
  async context(phase){
   if(["research","review"].includes(active?.production?.kind)){
    check(phase==="director","No production context for a text-only review or research task");
    return {ok:true,phase,source:{text:fs.readFileSync(path.join(ROOT,"RULES.md"),"utf8")}};
   }
   assertJob();return {ok:true,phase,source:contextFor(phase)};
  },
  async compose(decision,fills){
   assertJob();check(["script","video"].includes(active.production.kind),"Task does not authorize composition");
   if(jobRecord.news&&decision.phase==="script")check(materialReady,"Read and bind actual news sources before composition");
   for(const candidate of decision.candidates??[]){
    if(candidate.artifact)safeArtifact(project,candidate.artifact,decision.phase,jobRecord);
    if(candidate.operator){
     check(jobRecord.kind==="video","Script-only task cannot operate a renderer");
     validateOperation(candidate.operator,false);
     check(candidate.operator.operation==="render","Compose executes only the registered renderer; other operations use gs_operate");
    }
   }
   const result=callPart("part",decision);check(result.ok===true,"Creative decision not prepared");
   // The actual selected recipe is the production input, not a receipt.
   const done=callPart("execute",{id:decision.id,operation:"creative",fills});
   if(jobRecord.workflow!==2&&done.ok&&done.output==="01_story_radio.json"&&jobRecord.news)invoke(["--final",project],{script:path.join(ROOT,"tools/script_check.py"),workspace:project,timeout:30000});
   return done;
  },
  async operate(request){
   assertJob();validateOperation(request,true);
   if(jobRecord.kind==="audio"){
    check(request.source==="script/narration.txt","Selected source cannot be replaced");
    check(requestedSource===fs.readFileSync(inside(project,request.source),"utf8"),"Selected narration source changed");
   }
   if(request.operation==="voice")check(jobRecord.gemini,"No authorized configured Gemini voice");
   if(request.operation==="finish")check(!request.html,"Final video validation uses the isolated renderer's actual artifact, not a second unisolated page load");
   // The existing bridge/voice pipeline preserves raw audio and avoids
   // repeat paid requests. A pending MCP-only bridge is NOT a completed job.
   const prepared=callPart("part",request);
   check(prepared.ok===true,"No compatible registered operation");
   const result=callPart("execute",request);
   if(result.ok&&!result.pending&&request.operation==="media")result.assets=registerMedia(request);
   return result;
  },
  async status(){
   if(active?.production?.kind==="research")return {ok:true,sources:sources.size};
   if(active?.production?.kind==="review")return {ok:true,completed:!!textOutput};
   assertJob();return invoke(["status","--project",project],{timeout:30000});
  },
  async delivery(kind){
   if(kind==="research"||kind==="review"){check(textOutput?.kind===kind,"No actual text result");return textOutput;}
   assertJob();
   const status=invoke(["status","--project",project],{timeout:30000});
   if(kind==="script"){
    check(status.storyCurrent===true,"Script was not compiled from the selected decision");
    const file=inside(project,"01_story_radio.json"),text=readJson(file).radio_cut_text;
    check(typeof text==="string"&&text.trim(),"No produced script");
    return {ok:true,kind,path:file,text,sha256:sha(file),...syncArtifact("01_story_radio.json")};
   }
   if(kind==="audio"){
    check(status.audioCurrent===true,"Actual audio not produced");
    const file=inside(project,"audio/master_48k.wav");
    const record=readJson(inside(project,"audio/word_integrity.json"));
    check(record.complete===true&&record.master_sha256===sha(file),"Actual spoken-word alignment missing");
    return {ok:true,kind,path:file,sha256:sha(file),...syncArtifact("audio/master_48k.wav"),spokenWordAlignment:true,unverified:["Natural delivery and every phoneme are not proven by automatic word recognition."]};
   }
   if(kind==="video"){
    const receipt=readJson(inside(project,"critic/job_delivery.json")),file=inside(project,receipt.video);
    check(receipt.id===jobRecord.id&&receipt.passed===true&&receipt.sha256===sha(file),"Actual video verification missing");
    const synced=jobRecord.drive&&!receipt.driveVerified?syncArtifact(receipt.video):{driveVerified:receipt.driveVerified};
    check(!jobRecord.drive||synced.driveVerified===true,"Drive read-back not verified");
    if(synced.driveVerified&&!receipt.driveVerified)writeJson(inside(project,"critic/job_delivery.json"),{...receipt,driveVerified:true});
    return {ok:true,kind,path:file,sha256:sha(file),...synced};
   }
   throw Error("Unsupported delivery");
  },
  close(){closed=true;if(sessionFile)fs.rmSync(sessionFile,{force:true});}
 };
}
module.exports={createBackend,inside};
