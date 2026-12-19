"use strict";
// Host-only adapter to the existing Python production system. The model
// never sees or invokes the executable/arguments, session store or secrets.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const production=require("../control/production-task.cjs");
const intent=require("../control/creative-intent.cjs");
const paid=require("../control/paid-intent.cjs");
const ROOT=path.resolve(__dirname,"..");
const TOOL=path.join(ROOT,"tools","production_run.py");
const sha=file=>crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const check=(v,m)=>{if(!v)throw Error(m)};
const readJson=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const writeJson=(p,v)=>{const t=p+"."+crypto.randomUUID()+".tmp";try{fs.writeFileSync(t,JSON.stringify(v,null,2)+"\n",{flag:"wx",mode:0o600});fs.renameSync(t,p)}finally{fs.rmSync(t,{force:true})}};
function invokePython(args,{input,timeout=1800000}={}){
 for(const bin of process.platform==="win32"?["python","py"]:["python3","python"]){
  const res=spawnSync(bin,[TOOL,...args],{cwd:ROOT,input:input===undefined?undefined:JSON.stringify(input),encoding:"utf8",timeout,windowsHide:true,maxBuffer:16*1024*1024});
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
 // Executable scene authoring is deliberately not routed through an
 // unsandboxed renderer. It will need its own registered execution adapter.
 throw Error("This managed adapter has not verified a sandbox for generated scene code");
}
function createBackend(){
 let active=null,project=null,sessionFile=null,requestedSource=null,jobRecord=null,closed=false;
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
  for(const key of ["kind","brand","channel","genre","aspect","durationSeconds","news","voice","clone","gemini","creative_protocol"])check(current[key]===jobRecord[key],"Task scope changed: "+key);
 }
 function callPart(command,request){
  assertJob();
  // No provider-supplied filename or command. The host owns the transient
  // JSON file; using the existing CLI preserves all production checks.
  const folder=inside(project,"parts/managed-requests",false);fs.mkdirSync(folder,{recursive:true});
  const rel="parts/managed-requests/"+crypto.randomUUID()+".json";
  const f=inside(project,rel,false);
  try{writeJson(f,request);return invoke([command,"--project",project,"--request",rel]);}
  finally{fs.rmSync(f,{force:true})}
 }
 return {
  async begin(brief,proposal,scope,source){
   check(!active&&!closed,"Task already started");
   // Preserve exact host-side user scope. The model may propose editorial
   // parameters only; it never changes user permission or selects a secret.
   const explicit=production.describe(brief);
   if(explicit)check(explicit.kind===proposal.kind,"Explicit user deliverable changed");
   check(!proposal.news&&!explicit?.news,"Live factual research connector not yet verified in this isolated adapter");
   check(proposal.kind!=="video","Managed video adapter requires verified research, renderer isolation and delivery integration");
   check(!explicit?.drive&&!scope?.drive&&!/\bdrive\b|\bdrive[’']?da\b/iu.test(brief),"Managed Drive delivery is not yet verified; do not substitute a local delivery");
   const profile=intent.profile(brief);
   const spec={
    schema:1,id:crypto.randomUUID(),kind:proposal.kind,creative_protocol:proposal.kind==="script",
    durationSeconds:explicit?.durationSeconds??scope?.durationSeconds??proposal.durationSeconds??null,
    aspect:explicit?.aspect??scope?.aspect??proposal.aspect??null,
    brand:profile.brand??scope?.brand??proposal.brand??null,
    channel:profile.channel??scope?.channel??proposal.channel??null,
    genre:explicit?.genre??scope?.genre??proposal.genre??"hybrid",
    news:false,voice:proposal.kind==="audio",
    clone:proposal.kind==="audio"&&(explicit?.clone===true||proposal.clone===true),
    gemini:proposal.kind==="audio",realMedia:false,requiresPhoto:false,requiresFootage:false,drive:false,noOtherProjects:true,
    brief
   };
   check(proposal.kind!=="audio"||!proposal.provider||proposal.provider==="gemini-api"||proposal.provider==="gemini","Only the existing Gemini voice adapter is registered in this managed slice");
   if(spec.brand)check(/^[a-z0-9_-]+$/.test(spec.brand)&&fs.existsSync(path.join(ROOT,"brands",spec.brand,"BRAND.md")),"Unknown brand");
   if(proposal.kind==="audio"){
    check(source&&typeof source.text==="string"&&source.text.trim(),"Exact selected source required");
    requestedSource=source.text;
   }
   const prepared=invoke(["prepare"],{input:spec,timeout:30000});
   check(prepared.ok===true&&path.isAbsolute(prepared.workspace),"Preparation did not create a project");
   project=fs.realpathSync(prepared.workspace);
   check(!prepared.missingContext?.length,"Required approved context unavailable");
   jobRecord=readJson(path.join(project,"job.json"));
   check(jobRecord.id===spec.id&&jobRecord.workspace===project&&jobRecord.brief===brief,"Wrong prepared project");
   if(requestedSource!==null)fs.writeFileSync(inside(project,"script/narration.txt",false),requestedSource,{encoding:"utf8",flag:"wx",mode:0o600});
   active={request:{text:brief},goTurn:true,turnMode:"work",paidProviders:paid.paidScope(brief),production:{...spec,...prepared}};
   const dir=path.join(os.homedir(),".genstudio","sessions");fs.mkdirSync(dir,{recursive:true,mode:0o700});
   sessionFile=path.join(dir,crypto.randomBytes(32).toString("hex")+".json");
   persist();
   // The original task-cost controller uses this same authoritative
   // local session and a one-use grant. No new API or payment path.
   active=production.issueVoiceApproval(active,{prompt:brief},os.homedir(),sessionFile);
   persist();
   const contexts={};
   for(const phase of Object.keys(active.production.phaseContexts??{}))contexts[phase]=contextFor(phase);
   const operations=invoke(["catalog"],{timeout:30000}).filter(o=>o.available&&spec.kind==="audio"&&o.operation==="voice");
   return {kind:spec.kind,context:contexts,operations,brain:prepared.brain,
    narration:requestedSource,voiceApproval:!!active.production.voiceApprovalIssued,
    limits:{video:false,liveResearch:false}};
  },
  async context(phase){assertJob();return {ok:true,phase,source:contextFor(phase)}},
  async compose(decision,fills){
   assertJob();check(active.production.kind==="script","Only script composition is registered");
   for(const candidate of decision.candidates??[]){check(!candidate.operator,"A script cannot run a different operation");safeArtifact(project,candidate.artifact,decision.phase,jobRecord)}
   const result=callPart("part",decision);check(result.ok===true,"Creative decision not prepared");
   // The actual selected recipe is the production input, not a receipt.
   return callPart("execute",{id:decision.id,operation:"creative",fills});
  },
  async operate(request){
   assertJob();check(active.production.kind==="audio"&&request.operation==="voice","Operation not registered in managed adapter");
   check(Object.keys(request).every(k=>["id","operation","source","style"].includes(k)),"Unsupported voice field");
   check(typeof request.id==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(request.id),"Invalid work unit identifier");
   check(request.source==="script/narration.txt","Selected source cannot be replaced");
   check(requestedSource===fs.readFileSync(inside(project,request.source),"utf8"),"Selected narration source changed");
   // The existing bridge/voice pipeline preserves raw audio and avoids
   // repeat paid requests. A pending MCP-only bridge is NOT a completed job.
   return callPart("execute",request);
  },
  async status(){assertJob();return invoke(["status","--project",project],{timeout:30000})},
  async delivery(kind){
   assertJob();
   const status=invoke(["status","--project",project],{timeout:30000});
   if(kind==="script"){
    check(status.storyCurrent===true,"Script was not compiled from the selected decision");
    const file=inside(project,"01_story_radio.json"),text=readJson(file).radio_cut_text;
    check(typeof text==="string"&&text.trim(),"No produced script");
    return {ok:true,kind,path:file,text,sha256:sha(file)};
   }
   if(kind==="audio"){
    check(status.audioCurrent===true,"Actual audio not produced");
    const file=inside(project,"audio/master_48k.wav");
    return {ok:true,kind,path:file,sha256:sha(file),unverified:["Spoken-word completeness and natural delivery have not yet been verified by this adapter."]};
   }
   throw Error("Unsupported delivery");
  },
  close(){closed=true;if(sessionFile)fs.rmSync(sessionFile,{force:true});}
 };
}
module.exports={createBackend,inside};
