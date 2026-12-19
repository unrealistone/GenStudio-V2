"use strict";
const assert=require("node:assert/strict");
const {createTask}=require("./controller.cjs");
const {runCodex}=require("./codex.cjs");
const {createConversation}=require("./conversation.cjs");
const {createBackend}=require("./backend.cjs");
function mockBackend(){
 let n=0,produced=false;
 return {count:()=>n,begin:async(brief,p)=>({kind:p.kind,context:{script:{text:"approved example"},audio:{text:"approved audio"}},operations:[{operation:"voice",available:true}]}),
 context:async()=>({ok:true}),compose:async()=>{n++;produced=true;return {ok:true,output:"01_story_radio.json"}},
 operate:async()=>{n++;return {ok:true,pending:"modal_tts"}},
 status:async()=>({ok:true}),delivery:async kind=>({ok:produced,kind,path:"actual-output"})};
}
const task=(backend,scope={kind:"script"},authorized=true)=>createTask({brief:"Metin yaz -go",authorized,scope,backend});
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
  }else if(m.id==="s1"&&m.result?.success)push({method:"item/tool/call",id:"s2",params:{threadId:"t",turnId:"u",callId:"2",tool:"gs_compose",arguments:{decision,fills:{}}}});
  else if(m.id==="s2")push({method:"turn/completed",params:{threadId:"t",turn:{id:"u",status:"completed"}}});
 }};
}
(async()=>{
 const b=mockBackend(),t=task(b);
 await assert.rejects(t.dispatch("gs_operate",{request:{operation:"voice"}},"0"));
 await assert.rejects(t.dispatch("gs_begin",{kind:"video"},"wrong"));
 await t.dispatch("gs_begin",{kind:"script"},"1");
 await assert.rejects(t.dispatch("gs_begin",{kind:"script"},"new"));
 await assert.rejects(t.dispatch("gs_operate",{request:{operation:"voice"}},"3"));
 const a=await t.dispatch("gs_compose",{decision,fills:{}},"2");
 assert.deepEqual(await t.dispatch("gs_compose",{decision,fills:{}},"2"),a);
 assert.deepEqual(await t.dispatch("gs_compose",{fills:{},decision},"new-call-id"),a);
 assert.equal(b.count(),1);
 await assert.rejects(t.dispatch("gs_compose",{decision,fills:{x:"changed"}},"2"));
 assert.equal((await t.delivery()).ok,true);
 await assert.rejects(task(mockBackend(),{kind:"script"},false).dispatch("gs_begin",{kind:"script"},"1"));
 await assert.rejects(createTask({brief:'Okunan metin: "-go"',authorized:true,backend:mockBackend()})
  .dispatch("gs_begin",{kind:"script"},"1"),/no user work grant/);
 const audio=createTask({brief:"Seslendir -go",authorized:true,scope:{kind:"audio"},source:{text:"Exact text"},backend:mockBackend()});
 await audio.dispatch("gs_begin",{kind:"audio"},"1");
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
 const video=createTask({brief:"Video üret -go",authorized:true,scope:{kind:"video"},backend:{
  ...mockBackend(),begin:async()=>({kind:"video",context:{visual:{text:"actual skill"},script:{text:"approved"}},operations:[{operation:"finish",available:true},{operation:"render",available:true}]}),
  operate:async r=>({ok:true,passed:r.operation==="finish"}),delivery:async kind=>({ok:true,kind,path:"verified.mp4"})
 }});
 await video.dispatch("gs_begin",{kind:"video"},"v1");
 assert.equal((await video.delivery()).ok,false);
 await video.dispatch("gs_operate",{request:{id:"finish",operation:"finish"}},"v2");
 assert.equal((await video.delivery()).kind,"video");
 const research=createTask({brief:"Araştır -go",authorized:true,scope:{kind:"research"},backend:{
  ...mockBackend(),begin:async()=>({kind:"research",context:{director:{text:"rules"}},operations:[]}),
  research:async()=>({ok:true,url:"https://example.org",text:"observed"}),researchResult:async()=>({ok:true}),
  delivery:async kind=>({ok:true,kind,text:"observed"})
 }});
 await research.dispatch("gs_begin",{kind:"research"},"r1");
 await research.dispatch("gs_research",{operation:"read",url:"https://example.org"},"r2");
 await research.dispatch("gs_research_result",{text:"observed",urls:["https://example.org"]},"r3");
 assert.equal((await research.delivery()).kind,"research");
 const reviewBackend=createBackend();
 try{
  const review=createTask({brief:"Önceki metni eleştir -go",authorized:true,scope:{kind:"review"},
   source:{text:"Existing script for review"},backend:reviewBackend});
  await assert.rejects(review.dispatch("gs_begin",{kind:"video"},"wrong-review"),/Requested deliverable/);
  const prepared=await review.dispatch("gs_begin",{kind:"review"},"review");
  assert.equal(prepared.reviewSource,"Existing script for review");
  await assert.rejects(review.dispatch("gs_research",{operation:"search",query:"Unrequested research"},"search"));
  await assert.rejects(review.dispatch("gs_compose",{decision,fills:{}},"new-story"));
  await review.dispatch("gs_review_result",{text:"The opening can establish a clearer subject."},"critique");
  assert.equal((await review.delivery()).kind,"review");
 }finally{reviewBackend.close();}
 const chat=createConversation({markers:s=>s.endsWith("-go")?["-go"]:[],controlOnly:s=>s==="-go"});
 assert.equal(chat.accept("Gemini ile metin yaz").ready,false);
 const first=chat.accept("-go");assert.equal(first.brief,"Gemini ile metin yaz\n-go");
 chat.complete(first.brief,{ok:true,kind:"script",text:"Actual approved story"});
 const next=chat.accept("Şimdi seslendir -go");
 assert.equal(next.brief,"Şimdi seslendir -go");assert.equal(next.source.text,"Actual approved story");
 assert.equal(next.previous.length,1);
 chat.complete(next.brief,{ok:false,kind:"script",text:"fake"});
 assert.equal(chat.accept("Tekrar dene -go").source.text,"Actual approved story");
 console.log("PASS: authorization, duplicate effects, isolated protocol, video/research delivery and conversation separation");
})().catch(e=>{console.error(e);process.exitCode=1});
