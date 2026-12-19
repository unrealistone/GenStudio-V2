"use strict";
const assert=require("node:assert/strict");
const {parseDecision,runDecisionSession}=require("./decision-session.cjs");
const {noTools,nativeEnv}=require("./native-sessions.cjs");
(async()=>{
 assert.deepEqual(parseDecision('{"tool":"gs_status","args":{}}'),{tool:"gs_status",args:{}});
 assert.throws(()=>parseDecision('{"tool":"shell","args":{"cmd":"echo a"}}'));
 assert.throws(()=>parseDecision('{"tool":"gs_status","args":{},"approved":true}'));
 assert.throws(()=>noTools(["Bash"]));noTools([]);
 const calls=[];let delivered=0,closed=0;
 const results=['{"tool":"gs_begin","args":{"kind":"script"}}','{"tool":"gs_status","args":{}}','{"done":true}'];
 const task={dispatch:async(name,args,id)=>{calls.push({name,args,id});return {ok:true,observed:name}},delivery:async()=>{delivered++;return {ok:true,kind:"script"}}};
 const inputs=[];
 const session={turn:async(p,i)=>{inputs.push({p,i});return results.shift()},close:async()=>{closed++}};
 const r=await runDecisionSession({task,prompt:"Metin yaz -go",instructions:"rules",session});
 assert.equal(r.ok,true);assert.equal(calls.length,2);assert.equal(delivered,1);assert.equal(closed,1);
 assert.equal(JSON.parse(inputs[0].p).type,"user_request");
 assert.equal(JSON.parse(inputs[1].p).type,"host_tool_result");
 assert.equal(inputs[1].i,undefined);
 let ready=false;
 const recovery=[
  '{"done":true}',
  '{"tool":"gs_compose","args":{"decision":{},"fills":{}}}',
  '{"done":true}'
 ];
 const result=await runDecisionSession({
  prompt:"Metin yaz -go",instructions:"rules",
  task:{
   delivery:async()=>ready?{ok:true,kind:"script"}:{ok:false,reason:"Missing script"},
   dispatch:async()=>{ready=true;return {ok:true};}
  },
  session:{turn:async(input)=>{
   if(recovery.length===2)assert.equal(JSON.parse(input).type,"host_delivery_pending");
   return recovery.shift();
  }}
 });
 assert.equal(result.ok,true);
 const bad={turn:async()=>'{"tool":"shell","args":{}}',close:async()=>{closed++}};
 await assert.rejects(runDecisionSession({task,prompt:"Metin yaz -go",instructions:"rules",session:bad}));
 assert.equal(calls.length,2);assert.equal(closed,2);
 console.log("PASS: shared provider decision protocol, no raw tools, actual host result continuation");
})().catch(e=>{console.error(e);process.exitCode=1});
