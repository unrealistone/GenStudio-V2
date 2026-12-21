"use strict";
// Provider-neutral host. Models propose decisions; the host owns the user
// grant, task record, actual tools, source bytes and delivery.
const roadmap=require("../control/roadmap.cjs");
const team=require("../control/team.cjs");
const recovery=require("../control/recovery.cjs");
const clone=x=>JSON.parse(JSON.stringify(x));
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const assert=(x,m)=>{if(!x)throw Error(m)};
const str=x=>typeof x==="string"&&x.trim().length>0;
const exact=(x,keys)=>object(x)&&Object.keys(x).every(k=>keys.includes(k));
const KINDS=["script","audio","video","research","review"];
const READS=new Set(["gs_context","gs_status","gs_prepare_part"]);
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(object(value))return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
const jsonObject={type:"object"};
const fn=(name,description,properties,required)=>({type:"function",name,description,inputSchema:{type:"object",properties,required,additionalProperties:false}});
const tools=[
 fn("gs_begin","Choose the requested deliverable, not a larger one. Returns actual task-specific approved examples, skill, brand, Brain material and available operations. This does not grant payment permission.",{kind:{type:"string",enum:KINDS},brand:{type:"string"},channel:{type:"string"},genre:{type:"string"},aspect:{type:"string"},durationSeconds:{type:"number"},news:{type:"boolean"},voice:{type:"boolean"},clone:{type:"boolean"},provider:{type:"string"}},["kind"]),
 fn("gs_context","Read the actual current specialist context for a work part before making its decision.",{phase:{type:"string",enum:["script","audio","visual","director","subtitles","quality"]}},["phase"]),
 fn("gs_compose","Execute an actual creative decision in one call: candidates with source anchors, selected recipe, and content for its variable segments. Existing creative_work.py compiles the selected recipe, not an unrelated draft. Use only the actual context/source bytes returned by GenStudio. Put the actual interpreted value in each relevant basis entry; bind real literal segments or supported operator parameters with from_basis indices as specified in control/CREATIVE-WORK.md.",{decision:jsonObject,fills:jsonObject},["decision","fills"]),
 fn("gs_operate","Use an available registered production operation on the current job. Source and output paths are project-relative. No arbitrary shell, provider key or new paid service.",{request:jsonObject},["request"]),
 fn("gs_research","Discover public news or read an exact public HTTPS source. Discovery results are not proof; read the primary and independent sources before use.",{operation:{type:"string",enum:["search","read"]},query:{type:"string"},days:{type:"integer"},url:{type:"string"}},["operation"]),
 fn("gs_material","Bind factual claims to exact quotes from sources actually read by the host. The host builds the material/claims files; no fabricated source URLs or pass records.",{claims:{type:"array",items:jsonObject},material:{type:"string"}},["claims","material"]),
 fn("gs_prepare_part","Get the actual selected compatible tool and its task-specific expertise before the creative or technical decision.",{request:jsonObject},["request"]),
 fn("gs_research_result","Return the requested research result with citations to sources actually read.",{text:{type:"string"},urls:{type:"array",items:{type:"string"}}},["text","urls"]),
 fn("gs_review_result","Return a critique of the text supplied in the user request or the previous verified script. Available only for review tasks.",{text:{type:"string"}},["text"]),
 fn("gs_specialists","Run actual independent specialist groups on the approved brief and available context.",{},[]),
 fn("gs_plan","Submit the specialist roadmap for explicit human approval before producing any artifact.",{proposal:jsonObject},["proposal"]),
 fn("gs_status","Read the actual current production status.",{},[])
];
function createTask({brief,approval,scope,source,backend,approvePlan,consultSpecialist}){
 assert(str(brief),"Real user request required");
 const original=String(brief);
 const authorizedRequest=!!(approval?.formId&&approval?.values);
 let job=null,finished=null,busy=false,beginAttempted=false;
 let plan=null;
 const specialistReports=[];
 let revision=0,lastProblem=null;
 const seen=new Map();
 const effects=new Map();
 const contextPhases=new Set();
 const permitted=()=>assert(authorizedRequest,"This turn has no user work grant.");
 function checkProposal(p){
  assert(exact(p,["kind","brand","channel","genre","aspect","durationSeconds","news","voice","clone","provider"])&&KINDS.includes(p.kind),"Unsupported deliverable");
  if(scope?.kind)assert(scope.kind===p.kind,"Requested deliverable is "+scope.kind);
  for(const key of ["brand","channel","genre","aspect","durationSeconds"])if(scope?.[key]!=null&&p[key]!=null)assert(scope[key]===p[key],"User constraint changed: "+key);
  for(const key of ["news","voice","clone"])if(scope?.[key]===true)assert(p[key]!==false,"User constraint changed: "+key);
  if(scope?.gemini===true&&p.provider!==undefined)assert(["gemini","gemini-api"].includes(p.provider),"User voice provider changed");
  if(p.durationSeconds!==undefined)assert(Number.isFinite(p.durationSeconds)&&p.durationSeconds>0&&p.durationSeconds<=14400,"Invalid duration");
  for(const k of ["news","voice","clone"])if(p[k]!==undefined)assert(typeof p[k]==="boolean","Invalid "+k);
  for(const k of ["brand","channel","genre","provider"])if(p[k]!==undefined)assert(typeof p[k]==="string"&&/^[a-z0-9_-]{1,80}$/.test(p[k]),"Invalid "+k);
  if(p.aspect!==undefined)assert(["9:16","16:9","1:1","4:5"].includes(p.aspect),"Invalid aspect");
 }
 async function invoke(name,args){
  permitted();
  assert(object(args),"Invalid tool arguments");
  if(name==="gs_begin"){
   assert(!beginAttempted,"A task cannot be silently replaced");
   checkProposal(args);
   if(args.kind==="audio")assert(source,"The exact existing narration source must be selected by the host, not invented by the model");
   beginAttempted=true;
   job=await backend.begin(original,clone(args),{...scope,approvedForm:approval},source);
   assert(job?.kind===args.kind,"Invalid prepared task");
   for(const phase of Object.keys(job.context??{}))contextPhases.add(phase);
   return clone(job);
  }
  assert(job,"Begin the requested work first");
  assert(finished?.kind!==job.kind||READS.has(name),"The requested deliverable has already been produced");
  if(name==="gs_context"){
   assert(exact(args,["phase"])&&str(args.phase),"Invalid phase");
   const result=await backend.context(args.phase);
   if(result?.ok)contextPhases.add(args.phase);
   return result;
  }
  if(name==="gs_status"){assert(exact(args,[]),"Invalid status request");return backend.status();}
  if(name==="gs_specialists"){
   assert(!plan&&exact(args,[]),"Specialists run during pre-production.");
   assert(typeof consultSpecialist==="function","Actual specialist provider is not available.");
   const {missing}=team.choose(approval,roadmap.required(approval),specialistReports);
   const failures=[];
   for(let i=0;i<missing.length;i+=2)await Promise.all(missing.slice(i,i+2).map(async group=>{
    try{
     const observed=await consultSpecialist(group,clone(job));
     const reports=team.observe(approval,roadmap.required(approval),observed.report,observed.origin).filter(r=>r.group===group.id);
     assert(reports.length===1,"Specialist returned no valid role result: "+group.id);
     specialistReports.push(reports[0]);
    }catch(e){failures.push({group:group.id,error:String(e.message).slice(0,300)});}
   }));
   return {ok:failures.length===0,reports:clone(specialistReports),failures};
  }
  if(name==="gs_plan"){
   assert(!plan,"Roadmap already locked");
   const locked=roadmap.lock(approval,args.proposal,job.operations,specialistReports);
   assert(typeof approvePlan==="function","A human plan approval handler is required.");
   assert(await approvePlan(clone(locked))===true,"The user has not approved this plan.");
   await backend.lockPlan(locked);
   plan=locked;
   return {ok:true,plan};
  }
  if(name==="gs_research"){
   assert(["script","video","research"].includes(job.kind),"Research is outside this task");
   const valid=args.operation==="read"?exact(args,["operation","url"])&&str(args.url):
    args.operation==="search"&&exact(args,["operation","query","days"])&&str(args.query);
   assert(valid,"Invalid research operation");
   return backend.research(clone(args));
  }
  if(name==="gs_material"){
   assert(plan,"Lock the specialist roadmap before producing material.");
   assert(job.kind==="script"||job.kind==="video","No factual composition in this task");
   assert(exact(args,["claims","material"])&&Array.isArray(args.claims)&&str(args.material),"Invalid factual material");
   return backend.material(clone(args));
  }
  if(name==="gs_prepare_part"){
   assert(job.kind==="video"||job.kind==="audio","No production operation is authorized for this task");
   assert(exact(args,["request"])&&object(args.request),"Invalid part request");
   return backend.preparePart(clone(args.request));
  }
  if(name==="gs_research_result"){
   assert(plan,"Lock the specialist roadmap before delivery.");
   assert(job.kind==="research","Only a research task returns research as its product");
   assert(exact(args,["text","urls"])&&str(args.text)&&Array.isArray(args.urls),"Invalid research result");
   const result=await backend.researchResult(clone(args));if(result.ok)finished={kind:"research"};return result;
  }
  if(name==="gs_review_result"){
   assert(plan,"Lock the specialist roadmap before delivery.");
   assert(job.kind==="review"&&exact(args,["text"])&&str(args.text),"Only a review task returns a critique");
   const result=await backend.reviewResult(args.text);
   if(result.ok)finished={kind:"review"};
   return result;
  }
  if(name==="gs_compose"){
   assert(plan,"Lock the specialist roadmap before production.");
   assert(exact(args,["decision","fills"])&&object(args.decision)&&object(args.fills),"Invalid decision");
   const d=clone(args.decision);
   assert(d.operation==="creative"&&str(d.id)&&contextPhases.has(d.phase),"Use actual specialist context first");
   assert(job.kind==="script"||job.kind==="video","This task does not authorize creative file composition");
   assert(job.kind!=="script"||d.phase==="script","Only script work is authorized");
   assert(Array.isArray(d.candidates)&&d.candidates.length>0,"Real creative candidates required");
   if(job.kind==="script")for(const c of d.candidates){
    assert(c?.artifact?.format==="story"&&c.artifact.path==="01_story_radio.json"&&!c.operator,"Only the requested script is authorized");
   }
   // No agent-authored plan files, replacement of chosen output, or separate
   // critique. The same host call prepares and executes the selected recipe.
   const result=await backend.compose(d,clone(args.fills));
   if(result?.ok===true&&!result.pending&&result.output==="01_story_radio.json")finished={kind:"script"};
   return result;
  }
  if(name==="gs_operate"){
   assert(plan,"Lock the specialist roadmap before production.");
   assert(exact(args,["request"])&&object(args.request),"Invalid operation");
   const r=clone(args.request);
   assert(r.operation!=="creative","Use the creative decision tool");
   assert(job.operations.some(o=>o.operation===r.operation&&o.available===true),"No registered compatible operation");
   assert(job.kind==="audio"||job.kind==="video","No media operation is authorized for this task");
   if(job.kind==="audio")assert(r.operation==="voice","Only narration is authorized");
   if(r.operation==="voice"){
    assert(contextPhases.has("audio"),"Audio context required");
    if(job.kind==="audio"){assert(!r.music,"No extra music is authorized");r.source="script/narration.txt";}
   }
   const result=await backend.operate(r);
   if(result?.ok===true&&!result.pending&&r.operation==="voice")finished={kind:"audio"};
   if(result?.ok===true&&!result.pending&&r.operation==="finish"&&result.passed===true)finished={kind:"video"};
   return result;
  }
  throw Error("Unknown tool");
 }
 async function dispatch(name,args,callId){
  assert(str(callId),"Provider call identifier missing");
  permitted();
  assert(tools.some(tool=>tool.name===name),"Unknown tool");
  const fingerprint=JSON.stringify([name,canonical(args)]);
  if(seen.has(callId)){
   const old=seen.get(callId);
   assert(old.fingerprint===fingerprint,"Call identifier reused with different arguments");
   return clone(await old.promise);
  }
  // A duplicated call can reuse its result; different calls cannot overlap
  // or spend against a half-written decision record.
  assert(!busy,"A production operation is already running");
  const reusable=name!=="gs_begin"&&name!=="gs_specialists"&&!READS.has(name);
  const previous=reusable?effects.get(fingerprint):null;
  if(previous?.revision===revision){
   seen.set(callId,{fingerprint,promise:previous.promise});
   return clone(await previous.promise);
  }
  busy=true;
  const promise=Promise.resolve().then(()=>invoke(name,args)).then(result=>{
   if(result?.pending||result?.ok===false){
    lastProblem=String(result.error??result.pending??"İşlem tamamlanmadı").slice(0,600);
   }else if(!READS.has(name)){revision++;lastProblem=null;}
   if(reusable&&!result?.pending)effects.set(fingerprint,{revision,promise});
   return result;
  },error=>{
   lastProblem=String(error.message).slice(0,600);
   if(reusable)effects.set(fingerprint,{revision,promise});
   throw error;
  }).finally(()=>{busy=false});
  seen.set(callId,{fingerprint,promise});
  return clone(await promise);
 }
 async function delivery(){
  if(!job||!finished||finished.kind!==job.kind)return {ok:false,reason:lastProblem??"İstenen çıktı henüz üretilmedi."};
  const result=await backend.delivery(job.kind);
  assert(result?.ok===true&&result.kind===job.kind,"Actual output not verified");
  return result;
 }
 async function recoveryState(){
  let progress=null;
  if(plan&&typeof backend.roadmapStatus==="function")try{progress=await backend.roadmapStatus()}catch{}
  const missing=job&&!plan?team.choose(approval,roadmap.required(approval),specialistReports).missing.map(g=>g.id):[];
  return {progress,missing,plan:plan?.sha256??null,revision,lastProblem};
 }
 return {dispatch,delivery,progress:()=>revision,recoveryState};
}

function createCompletion(task){
 let previous;
 return async ()=>{
  let result;
  try{result=await task.delivery();}
  catch(error){result={ok:false,reason:String(error.message).slice(0,600)};}
  if(result.ok)return {result};
  const state=typeof task.recoveryState==="function"?await task.recoveryState():{revision:task.progress?.()??0};
  const decision=recovery.next(previous,state,(result.reason??"")+" "+(state.progress?recovery.describe(state.progress):state.missing?.length?"Uzmanlar: "+state.missing.join(", "):""));
  previous=decision.state;
  if(!decision.resume)return {result:{...result,reason:decision.reason,incomplete:true}};
  return {resume:JSON.stringify({type:"host_delivery_pending",reason:decision.reason})};
 };
}
module.exports={createTask,createCompletion,tools};
