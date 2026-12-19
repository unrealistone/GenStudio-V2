"use strict";
const assert=require("node:assert/strict");
const approval=require("./approval.cjs");
const contract=require("./request-contract.cjs");
const taskState=require("./task-state.cjs");
const {createTask}=require("../managed/controller.cjs");
async function main(){
  assert(contract.markers("işi yap -go").includes("-go"));
  assert(contract.markers("işi yap -repo").includes("-repo"));
  assert(!contract.markers("tamam -onay").includes("-onay"));
  assert(!contract.markers('"-go"').includes("-go"));
  const state={pending:[],active:{request:{text:'abc sohbetine "Merhaba" mesajını gönder -go'},scopes:["read","web","work","delegate"]}};
  const event={tool_name:"SendMessage",tool_input:{recipient:"abc",content:"Merhaba"}};
  const ask={allow:false,ask:true,approvalKind:"special",reason:"special",state};
  const granted=approval.decide(event,ask);
  assert(granted.allow);
  assert(!approval.decide(event,{...ask,state:granted.state}).allow);
  assert(!approval.decide({...event,tool_input:{recipient:"abc",content:"different"}},ask).allow);
  assert(!approval.decide({tool_name:"Write",tool_input:{file_path:"/tmp/other",content:"x"}},ask).allow);
  assert(taskState.authorizeEvent({session_id:"T",hook_event_name:"StopFailure"},state,{},"claude").state.active);
  for(const args of [{kind:"script"},{kind:"video",voice:false},{kind:"video",clone:false},{kind:"video",provider:"other"}]){
    let called=0;
    const task=createTask({brief:"video",authorized:true,scope:{kind:"video",voice:true,clone:true,gemini:true},backend:{begin:async()=>{called++;return {kind:"video"}}}});
    await assert.rejects(task.dispatch("gs_begin",args,"test"));
    assert.equal(called,0);
  }
  console.log("system rule regression checks passed");
}
main().catch(e=>{console.error(e);process.exitCode=1});
