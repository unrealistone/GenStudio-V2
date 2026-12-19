"use strict";
// Provider-neutral host. Models propose decisions; the host owns the user
// grant, task record, actual tools, source bytes and delivery.
const clone=x=>JSON.parse(JSON.stringify(x));
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const assert=(x,m)=>{if(!x)throw Error(m)};
const str=x=>typeof x==="string"&&x.trim().length>0;
const exact=(x,keys)=>object(x)&&Object.keys(x).every(k=>keys.includes(k));
const KINDS=["script","audio","video","research"];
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
 fn("gs_status","Read the actual current production status.",{},[])
];
function createTask({brief,authorized,scope,source,backend}){
 assert(str(brief)&&typeof authorized==="boolean","Real user request required");
 const original=String(brief);
 let job=null,finished=null,busy=false,beginAttempted=false;
 const seen=new Map();
 const contextPhases=new Set();
 const permitted=()=>assert(authorized,"This turn has no user work grant.");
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
   job=await backend.begin(original,clone(args),scope,source);
   assert(job?.kind===args.kind,"Invalid prepared task");
   for(const phase of Object.keys(job.context??{}))contextPhases.add(phase);
   return clone(job);
  }
  assert(job,"Begin the requested work first");
  if(name==="gs_context"){
   assert(exact(args,["phase"])&&str(args.phase),"Invalid phase");
   const result=await backend.context(args.phase);
   if(result?.ok)contextPhases.add(args.phase);
   return result;
  }
  if(name==="gs_status"){assert(exact(args,[]),"Invalid status request");return backend.status();}
  if(name==="gs_research"){assert(job.kind!=="audio","No research in narration-only task");return backend.research(clone(args));}
  if(name==="gs_material"){assert(job.kind!=="audio","No research in narration-only task");return backend.material(clone(args));}
  if(name==="gs_prepare_part"){assert(exact(args,["request"])&&object(args.request),"Invalid part request");return backend.preparePart(clone(args.request));}
  if(name==="gs_research_result"){
   assert(job.kind==="research","Only a research task returns research as its product");
   const result=await backend.researchResult(clone(args));if(result.ok)finished={kind:"research"};return result;
  }
  if(name==="gs_compose"){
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
  const fingerprint=JSON.stringify([name,args]);
  if(seen.has(callId)){
   const old=seen.get(callId);
   assert(old.fingerprint===fingerprint,"Call identifier reused with different arguments");
   return clone(await old.promise);
  }
  // A duplicated call can reuse its result; different calls cannot overlap
  // or spend against a half-written decision record.
  assert(!busy,"A production operation is already running");
  busy=true;
  const promise=Promise.resolve().then(()=>invoke(name,args)).finally(()=>{busy=false});
  seen.set(callId,{fingerprint,promise});
  return clone(await promise);
 }
 async function delivery(){
  if(!job||!finished||finished.kind!==job.kind)return {ok:false,reason:"Requested product was not produced"};
  const result=await backend.delivery(job.kind);
  assert(result?.ok===true&&result.kind===job.kind,"Actual output not verified");
  return result;
 }
 return {dispatch,delivery};
}
module.exports={createTask,tools};
