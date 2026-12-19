"use strict";
// Use the provider's published CLI and the user's ordinary native login.
// No OAuth token extraction, custom inference gateway, new API key, or
// modifications to global account configuration.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {spawn,spawnSync}=require("node:child_process");
const readline=require("node:readline");
const assert=(x,m)=>{if(!x)throw Error(m)};
const json=p=>JSON.parse(fs.readFileSync(p,"utf8"));
function processResult(bin,args,cwd,env,timeout=15000){
 const r=spawnSync(bin,args,{cwd,env,encoding:"utf8",timeout,windowsHide:true,maxBuffer:4*1024*1024});
 assert(!r.error&&r.status===0,bin+" native readiness check failed");
 return r.stdout;
}
function stream(bin,args,{cwd,env,stdin,onLine,timeout=1800000}){
 return new Promise((resolve,reject)=>{
  const proc=spawn(bin,args,{cwd,env,stdio:["pipe","pipe","pipe"],windowsHide:true});
  let failure=null,output="",closed=false;
  const abort=e=>{if(!failure)failure=e instanceof Error?e:Error(String(e));proc.kill()};
  const timer=setTimeout(()=>abort(Error(bin+" timed out; no automatic fallback")),timeout);
  proc.stderr.resume();
  proc.on("error",abort);
  const lines=readline.createInterface({input:proc.stdout,crlfDelay:Infinity});
  lines.on("line",line=>{
   if(output.length+line.length>4*1024*1024){abort("Provider output exceeds bound");return}
   output+=line+"\n";
   if(onLine)try{onLine(JSON.parse(line))}catch(e){abort(e)}
  });
  proc.stdin.on("error",abort);
  proc.on("close",code=>{if(closed)return;closed=true;clearTimeout(timer);lines.close();failure?reject(failure):code!==0?reject(Error(bin+" exited with status "+code)):resolve(output)});
  proc.stdin.end(stdin??"");
 });
}
function noTools(list,harmless=[]){
 assert(Array.isArray(list)&&list.every(x=>typeof x==="string"&&harmless.includes(x)),"Native provider did not confirm a tool-free session");
}
function nativeEnv(agent){
 const e={...process.env};
 // Keep native login in the official client. Do not let inherited alternate
 // API endpoints or key-based billing silently replace the subscription.
 for(const k of Object.keys(e))if(/^(?:ANTHROPIC_(?:API_KEY|AUTH_TOKEN|BASE_URL)|CLAUDE_CODE_USE_.*|CLAUDE_CODE_OAUTH_TOKEN|KIMI_MODEL_.*|KIMI_API_KEY|KIMI_BASE_URL|KIMI_CODE_(?:BASE_URL|OAUTH_HOST)|GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_GENAI_USE_VERTEXAI|GOOGLE_APPLICATION_CREDENTIALS)$/.test(k))delete e[k];
 return e;
}
function buildClaude(cwd,env){
 const account=JSON.parse(processResult("claude",["auth","status","--json"],cwd,env));
 assert(account.loggedIn===true&&account.authMethod==="claude.ai"&&account.apiProvider==="firstParty","Claude native subscription login is not confirmed");
 const id=crypto.randomUUID(),promptFile=path.join(cwd,"system.txt"),config=path.join(cwd,"empty-mcp.json");
 fs.writeFileSync(config,JSON.stringify({mcpServers:{}}));let started=false;
 return {async turn(prompt,instructions){
  if(!started)fs.writeFileSync(promptFile,instructions,"utf8");
  const args=["-p","--restricted","--tools","","--disallowedTools","mcp__*","--strict-mcp-config","--mcp-config",config,"--setting-sources","","--permission-mode","dontAsk","--output-format","stream-json","--verbose","--system-prompt-file",promptFile,...(started?["--resume",id]:["--session-id",id])];
  let init=false,result=null;
  await stream("claude",args,{cwd,env,stdin:prompt,onLine:m=>{
   if(m.type==="system"&&m.subtype==="init"){noTools(m.tools,["EndConversation"]);assert(!m.mcp_servers?.length,"Unexpected MCP server");init=true;}
   if(m.type==="assistant"&&m.message?.content?.some(c=>c.type==="tool_use"))throw Error("Unexpected native Claude tool call");
   if(m.type==="result"){assert(!m.is_error&&typeof m.result==="string","Claude result failed");result=m.result}
  }});
  assert(init&&typeof result==="string","Claude isolation/result not confirmed");
  started=true;return result;
 }};
}
function buildKimi(cwd,env){
 // Official managed model alias; the provider registry excludes native
 // OAuth accounts. A custom alias with the same name must not override it.
 const config=JSON.parse(processResult("kimi",["provider","list","--json"],cwd,env));
 assert(config.providers&&config.models&&!Object.hasOwn(config.providers,"kimi-code")&&!Object.hasOwn(config.models,"kimi-code/kimi-for-coding"),"Kimi managed model alias cannot be verified");
 const agent=path.join(cwd,"managed-agent.md");let started=false;
 return {async turn(prompt,instructions){
  if(!started)fs.writeFileSync(agent,"---\nname: genstudio-managed\ndescription: Host controlled creative specialist\ntools: []\nsubagents: []\n---\n"+instructions,"utf8");
  const args=["-m","kimi-code/kimi-for-coding",...(started?["--continue"]:["--agent-file",agent]),"-p",prompt,"--output-format","text"];
  const output=await stream("kimi",args,{cwd,env});
  started=true;return output.trim().split("\n").map(l=>l.replace(/^•\s*/u,"")).join("\n");
 }};
}
function buildAntigravity(cwd,env){
 // Use the native CLI, not the API-key-based SDK. Refuse a configured
 // credits/alternate provider route instead of changing user's settings.
 for(const file of [path.join(os.homedir(),".gemini","antigravity-cli","settings.json"),path.join(os.homedir(),".gemini","config","settings.json")]){
  if(!fs.existsSync(file))continue;
  const s=json(file);
  assert(!s.modelProvider&&!(s.useG1Credits===true||s.useG1Credits==="on"),"Antigravity native subscription-only mode is not confirmed");
 }
 processResult("agy",["login","--status"],cwd,env);
 const agentName="genstudio-"+crypto.randomBytes(6).toString("hex");
 const dir=path.join(cwd,".agents","agents");fs.mkdirSync(dir,{recursive:true});
 let conversation=null;
 return {async turn(prompt,instructions){
  if(!conversation)fs.writeFileSync(path.join(dir,agentName+".md"),"---\nname: "+agentName+"\ndescription: Host controlled creative specialist\ntools: []\nexcludeDefaultComponents: true\ncommandExecutionPolicy: off\nmainAgent: true\nsubagent: false\n---\n"+instructions,"utf8");
  const args=[...(conversation?["--conversation",conversation]:["--agent",agentName]),"--output-format","stream-json","--disable-slash-commands","-p",prompt];
  let init=false,result=null;
  await stream("agy",args,{cwd,env,onLine:m=>{
   if(m.event==="init"){noTools(m.init?.tools);conversation=m.conversation_id??conversation;init=true}
   if(m.event==="step_update"&&/tool_call|function_call/i.test(m.step_update?.step_type??""))throw Error("Unexpected native Antigravity tool call");
   if(m.event==="result"){const r=m.result??m;assert(r.status==="SUCCESS"&&typeof r.response==="string","Antigravity result failed");result=r.response;conversation=r.conversation_id??conversation}
  }});
  assert(init&&conversation&&typeof result==="string","Antigravity isolation/result not confirmed");
  return result;
 }};
}
function createNativeSession(agent,cwd){
 const env=nativeEnv(agent);
 if(agent==="claude")return buildClaude(cwd,env);
 if(agent==="kimi")return buildKimi(cwd,env);
 if(agent==="antigravity")return buildAntigravity(cwd,env);
 throw Error("Unknown native model adapter");
}
module.exports={createNativeSession,noTools,nativeEnv};
