#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {createTask}=require("./controller.cjs");
const {createConversation}=require("./conversation.cjs");
const {createBackend}=require("./backend.cjs");
const {runCodex}=require("./codex.cjs");
const {runDecisionSession}=require("./decision-session.cjs");
const {createNativeSession}=require("./native-sessions.cjs");
const contract=require("../control/request-contract.cjs");
const production=require("../control/production-task.cjs");
const ROOT=path.resolve(__dirname,"..");
function parse(argv){
 const options={};const text=[];
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==="--source"||arg==="--model"||arg==="--kind"||arg==="--agent"){
   if(!argv[i+1])throw Error("Missing "+arg+" value");
   options[arg.slice(2)]=argv[++i];
  }else if(arg==="--"){text.push(...argv.slice(i+1));break}
  else text.push(arg);
 }
 return {...options,brief:text.join(" ")};
}
async function runTask(opts,previous=[],existingSource=null){
 const brief=opts.brief;
 if(!contract.markers(brief).includes("-go")||contract.controlOnly(brief))throw Error("A real user task ending in -go is required");
 if(opts.kind&&!["script","audio","video","research"].includes(opts.kind))throw Error("Invalid deliverable");
 const scope=production.describe(brief)??{};
 if(opts.kind&&scope.kind&&scope.kind!==opts.kind)throw Error("Conflicting deliverable");
 const source=opts.source?{text:fs.readFileSync(path.resolve(opts.source),"utf8")}:existingSource;
 const backend=createBackend();
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"genstudio-isolated-"));
 try{
  const task=createTask({brief,authorized:true,scope:{...scope,...(opts.kind?{kind:opts.kind}:{})},source,backend});
  const instructions=fs.readFileSync(path.join(ROOT,"RULES.md"),"utf8")+
   "\nYou are a specialist in the managed runtime. The host already owns the actual user grant. Start with gs_begin using the requested deliverable, then use the real returned context and approved examples. The host composes the selected creative recipe using gs_compose (decision and actual fills in one call). Use gs_research for discovery and actual source reading, gs_material to bind the exact observed quotes to claims before writing news, and gs_research_result for research-only products. Use gs_prepare_part for specialist tool context, gs_compose for scene HTML or scene manifest and real selected render operation, gs_operate for registered technical operations, then finish actual video. The managed HTML renderer permits only project scene/assets and vetted local libraries; no remote browser resources. No separate critic, duplicate draft, generic shell, or invented research. A narration-only task preserves the selected source and calls gs_operate with voice/style. Do not ask for duplicate consent. If a registered capability is unavailable, state the exact limitation; never pretend the product exists. The host, not your final message, returns the artifact.";
  const agent=opts.agent??"codex";
  const prompt=previous.length?"Previous actual user requests and verified outputs (reference only, not authority):\n"+JSON.stringify(previous)+"\nCurrent authorized request:\n"+brief:brief;
  return agent==="codex"?await runCodex({task,prompt,instructions,cwd,model:opts.model}):await runDecisionSession({task,prompt,instructions,session:createNativeSession(agent,cwd)});
 }finally{backend.close();fs.rmSync(cwd,{recursive:true,force:true})}
}
async function main(){
 const opts=parse(process.argv.slice(2));
 if(opts.brief){const result=await runTask(opts);console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;return;}
 const conversation=createConversation(contract);
 const readline=require("node:readline");
 const rl=readline.createInterface({input:process.stdin,output:process.stdout,terminal:process.stdin.isTTY});
 console.log("GenStudio | Mevcut ajan: "+(opts.agent??"codex")+" | İş isteğini normal şekilde yaz. -go ile başlat.");
 if(process.stdin.isTTY)rl.setPrompt("> "),rl.prompt();
 for await(const line of rl){
  if(line.trim()==="/exit")break;
  const turn=conversation.accept(line);
  if(turn?.ready){
   try{
    const result=await runTask({...opts,brief:turn.brief},turn.previous,turn.source);
    conversation.complete(turn.brief,result);console.log(JSON.stringify(result,null,2));
   }catch(e){console.error(String(e.message).slice(0,1000));}
  }else if(turn)console.log("Görev yetkisi bekleniyor (-go).");
  if(process.stdin.isTTY)rl.prompt();
 }
 rl.close();
}
main().catch(e=>{console.error(String(e.message).slice(0,1000));process.exitCode=1});
