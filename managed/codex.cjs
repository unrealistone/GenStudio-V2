"use strict";
// Use the official Codex App Server transport; no key extraction or new API.
const {spawn}=require("node:child_process");
const readline=require("node:readline");
const {tools}=require("./controller.cjs");
const err=m=>new Error(m);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const asText=v=>({type:"inputText",text:JSON.stringify(v)});
async function runCodex({task,prompt,instructions,cwd,transport,model,timeoutMs=1800000}){
 let serial=0,thread=null,turn=null,completed=false,closed=false;
 let resolveDone,rejectDone;
 const done=new Promise((r,j)=>{resolveDone=r;rejectDone=j});done.catch(()=>{});
 const pending=new Map();
 const client=transport??spawnTransport(cwd);
 const send=m=>client.send(m);
 function abort(message){
  if(closed)return;
  closed=true;
  const e=err(message);
  for(const p of pending.values())p.reject(e);
  pending.clear();rejectDone(e);
  client.close();
 }
 function request(method,params){
  if(closed)return Promise.reject(err("Codex connection closed"));
  const id=++serial;
  return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});send({id,method,params});});
 }
 const timer=setTimeout(()=>abort("Codex turn timed out; no automatic paid retry"),timeoutMs);
 client.onClose(()=>abort("Codex app-server stopped before delivery"));
 client.onMessage(async m=>{
  if(closed)return;
  if(own(m,"id")&&m.method){
   if(m.method!=="item/tool/call"){
    // Do not silently approve shell escalation, arbitrary MCP, credit
    // purchases, account changes, or other host permissions.
    send({id:m.id,error:{code:-32601,message:"Not available in managed GenStudio"}});
    abort("Unexpected provider request in isolated mode: "+m.method);return;
   }
   const p=m.params??{};
   if(!thread||p.threadId!==thread||(turn&&p.turnId!==turn)){
    send({id:m.id,error:{code:-32602,message:"Wrong task or turn"}});abort("Unexpected task identity");return;
   }
   try{
    const result=await task.dispatch(p.tool,p.arguments,p.callId);
    if(!closed)send({id:m.id,result:{success:result?.ok!==false,contentItems:[asText(result)]}});
   }catch(e){
    if(!closed)send({id:m.id,result:{success:false,contentItems:[asText({ok:false,error:String(e.message).slice(0,600)})]}});
   }
   return;
  }
  if(own(m,"id")){
   const p=pending.get(m.id);if(!p)return;
   pending.delete(m.id);if(m.error)p.reject(err("App-server rejected request: "+String(m.error.message).slice(0,400)));else p.resolve(m.result);
   return;
  }
  const p=m.params??{};
  if(p.threadId&&thread&&p.threadId!==thread)return;
  if(m.method==="account/updated"&&p.authMode&&p.authMode!=="chatgpt")abort("Subscription login changed; no paid API fallback");
  if(m.method==="item/started"&&["commandExecution","fileChange","mcpToolCall","webSearch","collabAgentToolCall"].includes(p.item?.type))abort("Unexpected native tool in isolated mode");
  if(m.method==="turn/completed"&&thread&&p.threadId===thread&&(!turn||p.turn?.id===turn)){
   if(p.turn?.status!=="completed")abort("Codex turn did not complete");
   else {completed=true;resolveDone();}
  }
 });
 try{
  await request("initialize",{clientInfo:{name:"genstudio_managed",title:"GenStudio",version:"0.1.0"},capabilities:{experimentalApi:true}});
  send({method:"initialized",params:{}});
  const account=await request("account/read",{refreshToken:false});
  if(account?.account?.type!=="chatgpt")throw err("Existing ChatGPT subscription login required; no API-key fallback");
  const start=await request("thread/start",{
   ...(model?{model}:{}),modelProvider:"openai",cwd,approvalPolicy:"never",sandbox:"read-only",
   isolatedDynamicTools:true,ephemeral:true,environments:[],
   baseInstructions:"You are a creative specialist in GenStudio. Work only through the host's supplied tools.",
   developerInstructions:instructions,dynamicTools:tools
  });
  // Older versions may ignore experimental fields. Never pass private
  // evidence or start work unless the server actually confirms isolation.
  if(start?.isolatedDynamicTools!==true||start?.thread?.ephemeral!==true||!start.thread.id)throw err("Installed Codex did not confirm isolated dynamic tools");
  if(start.modelProvider!=="openai")throw err("Unexpected inference provider; no paid API fallback");
  thread=start.thread.id;
  const started=await request("turn/start",{threadId:thread,input:[{type:"text",text:prompt}]});
  turn=started?.turn?.id;
  if(!turn)throw err("Missing provider turn identity");
  await done;
  if(!completed)throw err("Provider did not complete");
  return await task.delivery();
 }finally{
  clearTimeout(timer);closed=true;client.close();
 }
}
function spawnTransport(cwd){
 const proc=spawn("codex",["app-server","--listen","stdio://"],{cwd,stdio:["pipe","pipe","pipe"],windowsHide:true});
 const lines=readline.createInterface({input:proc.stdout,crlfDelay:Infinity});
 let onMessage=()=>{},onClose=()=>{};
 lines.on("line",line=>{try{onMessage(JSON.parse(line));}catch{onClose();}});
 proc.stderr.resume();proc.on("error",()=>onClose());proc.on("exit",()=>onClose());proc.stdin.on("error",()=>onClose());
 return {send:m=>proc.stdin.write(JSON.stringify(m)+"\n"),onMessage:f=>{onMessage=f},onClose:f=>{onClose=f},close:()=>{lines.close();proc.stdin.end();proc.kill()}};
}
module.exports={runCodex};
