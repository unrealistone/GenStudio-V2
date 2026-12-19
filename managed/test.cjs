"use strict";
const assert=require("node:assert/strict");
const {createTask}=require("./controller.cjs");
const {runCodex}=require("./codex.cjs");
function mockBackend(){
 let n=0,produced=false;
 return {count:()=>n,begin:async(brief,p)=>({kind:p.kind,context:{script:{text:"approved example"},audio:{text:"approved audio"}},operations:[{operation:"voice",available:true}]}),
 context:async()=>({ok:true}),compose:async()=>{n++;produced=true;return {ok:true,output:"01_story_radio.json"}},
 operate:async()=>{n++;return {ok:true,pending:"modal_tts"}},
 status:async()=>({ok:true}),delivery:async kind=>({ok:produced,kind,path:"actual-output"})};
}
const task=(backend,scope={kind:"script"},authorized=true)=>createTask({brief:"Metin yaz -go",authorized,scope,backend});
const decision={id:"story",operation:"creative",phase:"script",candidates:[{id:"a",artifact:{format:"story",path:"01_story_radio.json"}}],selected:"a"};
function fakeTransport({isolated=true,account="chatgpt",provider="openai",produce=true,native=false}={}){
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
   else if(!produce)push({method:"turn/completed",params:{threadId:"t",turn:{id:"u",status:"completed"}}});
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
 assert.equal(b.count(),1);
 await assert.rejects(t.dispatch("gs_compose",{decision,fills:{x:"changed"}},"2"));
 assert.equal((await t.delivery()).ok,true);
 await assert.rejects(task(mockBackend(),{kind:"script"},false).dispatch("gs_begin",{kind:"script"},"1"));
 const audio=createTask({brief:"Seslendir -go",authorized:true,scope:{kind:"audio"},source:{text:"Exact text"},backend:mockBackend()});
 await audio.dispatch("gs_begin",{kind:"audio"},"1");
 const pending=await audio.dispatch("gs_operate",{request:{id:"voice",operation:"voice"}},"2");
 assert(pending.pending);assert.equal((await audio.delivery()).ok,false);
 const run=opts=>runCodex({task:task(mockBackend()),prompt:"Metin yaz -go",instructions:"rules",cwd:"/tmp",timeoutMs:2000,transport:fakeTransport(opts)});
 assert.equal((await run({})).ok,true);
 await assert.rejects(run({isolated:false}),/did not confirm/);
 await assert.rejects(run({account:"apiKey"}),/subscription/);
 await assert.rejects(run({provider:"custom"}),/Unexpected inference provider/);
 await assert.rejects(run({native:true}),/Unexpected native tool/);
 assert.equal((await run({produce:false})).ok,false);
 console.log("PASS: real task scope, duplicate calls, no unauthorized effects, pending not delivered, isolated protocol and account checks");
})().catch(e=>{console.error(e);process.exitCode=1});
