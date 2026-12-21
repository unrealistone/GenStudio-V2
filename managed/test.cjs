"use strict";
const assert=require("node:assert/strict");
const {createTask}=require("./controller.cjs");
const {runCodex}=require("./codex.cjs");
const {createConversation}=require("./conversation.cjs");
const {createBackend}=require("./backend.cjs");
const forms=require("../control/project-form.cjs"),roadmap=require("../control/roadmap.cjs");
function approvalFor(kind){const f=forms.createForm(kind,kind);return forms.approve(f,forms.submission(f,{}));}
const approvals=Object.fromEntries(["script","audio","video","research","review"].map(k=>[k,approvalFor(k)]));
function planFor(kind){const a=approvals[kind],roles=roadmap.required(a);return {formId:a.formId,steps:roles.map((r,i)=>({id:r.id,role:r.id,goal:"Specialist goal",method:"Actual method",reason:"Compatible",decisions:["Content decision"],skills:[".agents/skills/genstudio-director/SKILL.md"],tool:"local",alternatives:[{tool:"other",reason:"Different output"}],operations:[({audio:"voice@gemini-voice",editing:"assemble@assembly",quality:kind==="video"?"finish@delivery":kind==="audio"?"review@motion-analysis":"native",visual:"render@givemotion"})[r.id]??r.operations[0]],dependsOn:i?[roles[i-1].id]:[],inputs:[],outputs:[r.id==="script"?"01_story_radio.json":r.id==="editing"?"exports/final.mp4":r.id==="quality"&&a?.kind==="video"?"critic/job_delivery.json":r.id+".md"],acceptance:[{measure:"Result",target:"Correct"}],maxCost:0,provider:"local"}))};}
const operations=[{id:"gemini-voice",operation:"voice",available:true},{id:"motion-analysis",operation:"review",available:true},{id:"assembly",operation:"assemble",available:true},{id:"delivery",operation:"finish",available:true},{id:"givemotion",operation:"render",available:true}];
function mockBackend(){
 let n=0,produced=false;
 return {count:()=>n,begin:async(brief,p)=>({kind:p.kind,context:{script:{text:"approved example"},audio:{text:"approved audio"}},operations}),
 lockPlan:async()=>{},context:async()=>({ok:true}),compose:async()=>{n++;produced=true;return {ok:true,output:"01_story_radio.json"}},
 operate:async()=>{n++;return {ok:true,pending:"modal_tts"}},
 status:async()=>({ok:true}),delivery:async kind=>({ok:produced,kind,path:"actual-output"})};
}
const fixture=kind=>async g=>({origin:"fixture:"+g.id,report:{formId:approvals[kind].formId,group:g.id,roles:Object.fromEntries(g.roles.map(r=>[r,{decisions:["Synthetic specialist decision"],acceptance:["Synthetic measurable outcome"],sources:[],dependencies:[]}]))}});
const task=(backend,scope={kind:"script"},authorized=true)=>createTask({consultSpecialist:fixture(scope.kind),approvePlan:async()=>true,brief:"Metin yaz",approval:authorized?approvals[scope.kind]:null,scope,backend});
const decision={id:"story",operation:"creative",phase:"script",candidates:[{id:"a",artifact:{format:"story",path:"01_story_radio.json"}}],selected:"a"};
function fakeTransport({isolated=true,account="chatgpt",provider="openai",produce=true,native=false,early=false}={}){
 let callback,closed=()=>{},sent=[],step=0;
 const push=m=>queueMicrotask(()=>callback(m));
 return {sent,onMessage:f=>callback=f,onClose:f=>closed=f,close:()=>{},
 send:m=>{
  sent.push(m);
  const reply=result=>push({id:m.id,result});
  if(m.method==="initialize")reply({});
  else if(m.method==="account/read")reply({account:{type:account}});
  else if(m.method==="thread/start")reply({isolatedDynamicTools:isolated,modelProvider:provider,thread:{id:"t",ephemeral:true}});
  else if(m.method==="turn/start"){
   reply({turn:{id:"u"}});
   if(native)push({method:"item/started",params:{threadId:"t",item:{type:"commandExecution"}}});
   else if(!produce||early&&step++===0)push({method:"turn/completed",params:{threadId:"t",turn:{id:"u",status:"completed"}}});
   else push({method:"item/tool/call",id:"s1",params:{threadId:"t",turnId:"u",callId:"1",tool:"gs_begin",arguments:{kind:"script"}}});
  }else if(m.id==="s1"&&m.result?.success)push({method:"item/tool/call",id:"specialists",params:{threadId:"t",turnId:"u",callId:"specialists",tool:"gs_specialists",arguments:{}}});
  else if(m.id==="specialists"&&m.result?.success)push({method:"item/tool/call",id:"plan",params:{threadId:"t",turnId:"u",callId:"plan",tool:"gs_plan",arguments:{proposal:planFor("script")}}});
  else if(m.id==="plan"&&m.result?.success)push({method:"item/tool/call",id:"s2",params:{threadId:"t",turnId:"u",callId:"2",tool:"gs_compose",arguments:{decision,fills:{}}}});
  else if(m.id==="s2")push({method:"turn/completed",params:{threadId:"t",turn:{id:"u",status:"completed"}}});
 }};
}
(async()=>{
 const b=mockBackend(),t=task(b);
 const unapproved=createTask({brief:"Metin yaz",approval:approvals.script,consultSpecialist:fixture("script"),scope:{kind:"script"},backend:mockBackend(),approvePlan:async()=>false});
 await unapproved.dispatch("gs_begin",{kind:"script"},"deny-start");
 await unapproved.dispatch("gs_specialists",{},"deny-specialists");
 await assert.rejects(unapproved.dispatch("gs_plan",{proposal:planFor("script")},"deny-plan"),/not approved/);
 await assert.rejects(unapproved.dispatch("gs_compose",{decision,fills:{}},"deny-compose"),/roadmap/);
 await assert.rejects(t.dispatch("gs_operate",{request:{operation:"voice"}},"0"));
 await assert.rejects(t.dispatch("gs_begin",{kind:"video"},"wrong"));
 await t.dispatch("gs_begin",{kind:"script"},"1");
 await assert.rejects(t.dispatch("gs_begin",{kind:"script"},"new"));
 await assert.rejects(t.dispatch("gs_operate",{request:{operation:"voice"}},"3"));
 await assert.rejects(t.dispatch("gs_compose",{decision,fills:{}},"before-plan"),/roadmap/);
 await t.dispatch("gs_specialists",{},"specialists-t");
 await t.dispatch("gs_plan",{proposal:planFor("script")},"plan");
 const a=await t.dispatch("gs_compose",{decision,fills:{}},"2");
 assert.deepEqual(await t.dispatch("gs_compose",{decision,fills:{}},"2"),a);
 assert.deepEqual(await t.dispatch("gs_compose",{fills:{},decision},"new-call-id"),a);
 assert.equal(b.count(),1);
 await assert.rejects(t.dispatch("gs_compose",{decision,fills:{x:"changed"}},"2"));
 assert.equal((await t.delivery()).ok,true);
 await assert.rejects(task(mockBackend(),{kind:"script"},false).dispatch("gs_begin",{kind:"script"},"1"));
 await assert.rejects(createTask({approvePlan:async()=>true,brief:'Okunan metin: "-go"',authorized:true,backend:mockBackend()})
  .dispatch("gs_begin",{kind:"script"},"1"),/no user work grant/);
 const audio=createTask({approvePlan:async()=>true,brief:"Seslendir",approval:approvals.audio,consultSpecialist:fixture("audio"),scope:{kind:"audio"},source:{text:"Exact text"},backend:mockBackend()});
 await audio.dispatch("gs_begin",{kind:"audio"},"1");
 await audio.dispatch("gs_specialists",{},"specialists-audio");
 await audio.dispatch("gs_plan",{proposal:planFor("audio")},"plan");
 const pending=await audio.dispatch("gs_operate",{request:{id:"voice",operation:"voice"}},"2");
 assert(pending.pending);assert.equal((await audio.delivery()).ok,false);
 const run=opts=>runCodex({task:task(mockBackend()),prompt:"Metin yaz -go",instructions:"rules",cwd:"/tmp",timeoutMs:2000,transport:fakeTransport(opts)});
 assert.equal((await run({})).ok,true);
 assert.equal((await run({early:true})).ok,true);
 await assert.rejects(run({isolated:false}),/did not confirm/);
 await assert.rejects(run({account:"apiKey"}),/subscription/);
 await assert.rejects(run({provider:"custom"}),/Unexpected inference provider/);
 await assert.rejects(run({native:true}),/Unexpected native tool/);
 assert.equal((await run({produce:false})).ok,false);
 const video=createTask({approvePlan:async()=>true,brief:"Video üret",approval:approvals.video,consultSpecialist:fixture("video"),scope:{kind:"video"},backend:{
  ...mockBackend(),begin:async()=>({kind:"video",context:{visual:{text:"actual skill"},script:{text:"approved"}},operations}),
  operate:async r=>({ok:true,passed:r.operation==="finish"}),delivery:async kind=>({ok:true,kind,path:"verified.mp4"})
 }});
 await video.dispatch("gs_begin",{kind:"video"},"v1");
 await video.dispatch("gs_specialists",{},"specialists-video");
 await video.dispatch("gs_plan",{proposal:planFor("video")},"vplan");
 assert.equal((await video.delivery()).ok,false);
 await video.dispatch("gs_operate",{request:{id:"finish",operation:"finish"}},"v2");
 assert.equal((await video.delivery()).kind,"video");
 const research=createTask({approvePlan:async()=>true,brief:"Araştır",approval:approvals.research,consultSpecialist:fixture("research"),scope:{kind:"research"},backend:{
  ...mockBackend(),begin:async()=>({kind:"research",context:{director:{text:"rules"}},operations:[]}),
  research:async()=>({ok:true,url:"https://example.org",text:"observed"}),researchResult:async()=>({ok:true}),
  delivery:async kind=>({ok:true,kind,text:"observed"})
 }});
 await research.dispatch("gs_begin",{kind:"research"},"r1");
 await research.dispatch("gs_research",{operation:"read",url:"https://example.org"},"r2");
 await research.dispatch("gs_specialists",{},"specialists-research");
 await research.dispatch("gs_plan",{proposal:planFor("research")},"rplan");
 await research.dispatch("gs_research_result",{text:"observed",urls:["https://example.org"]},"r3");
 assert.equal((await research.delivery()).kind,"research");
 const reviewBackend=createBackend();
 try{
  const review=createTask({approvePlan:async()=>true,brief:"Önceki metni eleştir",approval:approvals.review,consultSpecialist:fixture("review"),scope:{kind:"review"},
   source:{text:"Existing script for review"},backend:reviewBackend});
  await assert.rejects(review.dispatch("gs_begin",{kind:"video"},"wrong-review"),/Requested deliverable/);
  const prepared=await review.dispatch("gs_begin",{kind:"review"},"review");
  assert.equal(prepared.reviewSource,"Existing script for review");
  await assert.rejects(review.dispatch("gs_research",{operation:"search",query:"Unrequested research"},"search"));
  await assert.rejects(review.dispatch("gs_compose",{decision,fills:{}},"new-story"));
  await review.dispatch("gs_specialists",{},"specialists-review");
 await review.dispatch("gs_plan",{proposal:planFor("review")},"review-plan");
  await review.dispatch("gs_review_result",{text:"The opening can establish a clearer subject."},"critique");
  assert.equal((await review.delivery()).kind,"review");
 }finally{reviewBackend.close();}
 const chat=createConversation();
 const opened=chat.accept("Gemini ile metin yaz");assert.equal(opened.ready,false);
 const first=chat.accept(forms.submission(opened.form,{}));assert.equal(first.ready,true);
 chat.complete(first.brief,{ok:true,kind:"script",text:"Actual approved story"});
 const nextForm=chat.accept("Şimdi seslendir").form;
 const next=chat.accept(forms.submission(nextForm,{}));assert.equal(next.source.text,"Actual approved story");
 assert.equal(next.previous.length,1);
 chat.complete(next.brief,{ok:false,kind:"script",text:"fake"});
 assert.equal(chat.accept(forms.submission(chat.accept("Tekrar dene").form,{})).source.text,"Actual approved story"); console.log("PASS: authorization, duplicate effects, isolated protocol, video/research delivery and conversation separation");
})().catch(e=>{console.error(e);process.exitCode=1});
