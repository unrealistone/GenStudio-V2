"use strict";
// A provider may participate without a dynamic-tool API: it returns typed
// decisions, never runs a tool itself. Each native session retains its own
// context; the same host dispatcher is the only production authority.
const {createCompletion,tools}=require("./controller.cjs");
const {randomUUID}=require("node:crypto");
function parseDecision(text){
 const s=String(text??"").trim().replace(/^•\s*/u,"").replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"");
 let d;try{d=JSON.parse(s)}catch{throw Error("Provider did not return a structured decision")}
 if(!d||typeof d!=="object"||Array.isArray(d))throw Error("Invalid provider decision");
 if(d.done===true&&Object.keys(d).every(k=>["done","message"].includes(k)))return d;
 if(typeof d.tool!=="string"||!tools.some(t=>t.name===d.tool)||!d.args||typeof d.args!=="object"||Array.isArray(d.args)||Object.keys(d).some(k=>!["tool","args"].includes(k)))throw Error("Unknown or invalid provider operation");
 return d;
}
async function runDecisionSession({task,prompt,instructions,session,maxTurns=120}){
 const protocol=instructions+"\nThe host alone executes tools. Return EXACTLY one JSON object: {\"tool\":\"gs_begin\",\"args\":{...}} or another declared operation; when the requested product is actually ready, {\"done\":true}. Never invent a host result. Do not emit shell commands or use a native tool. Tool schemas: "+JSON.stringify(tools);
 const complete=createCompletion(task);
 let next=JSON.stringify({type:"user_request",text:prompt});
 try{
  for(let n=0;n<maxTurns;n++){
   const result=await session.turn(next,n===0?protocol:undefined);
   const d=parseDecision(result);
   if(d.done){
    const completion=await complete();
    if(completion.result)return completion.result;
    next=completion.resume;
    continue;
   }
   let observed;
   try{observed=await task.dispatch(d.tool,d.args,randomUUID())}
   catch(e){observed={ok:false,error:String(e.message).slice(0,600)}}
   // A pending expensive operation is never automatically replayed as
   // another request. The host returns its actual pending state to the model.
   next=JSON.stringify({type:"host_tool_result",tool:d.tool,result:observed});
  }
  return {ok:false,reason:"Managed turn limit reached; no automatic retry"};
 }finally{await session.close?.()}
}
module.exports={parseDecision,runDecisionSession};
