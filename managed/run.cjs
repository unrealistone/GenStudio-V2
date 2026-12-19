#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {createTask}=require("./controller.cjs");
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
async function main(){
 const opts=parse(process.argv.slice(2));
 const brief=opts.brief;
 if(!contract.markers(brief).includes("-go")||contract.controlOnly(brief))throw Error("A real user task ending in -go is required");
 if(opts.kind&&!["script","audio","video","research"].includes(opts.kind))throw Error("Invalid deliverable");
 const scope=production.describe(brief)??{};
 if(opts.kind&&scope.kind&&scope.kind!==opts.kind)throw Error("Conflicting deliverable");
 const source=opts.source?{text:fs.readFileSync(path.resolve(opts.source),"utf8")}:null;
 const backend=createBackend();
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"genstudio-isolated-"));
 try{
  const task=createTask({brief,authorized:true,scope:{...scope,...(opts.kind?{kind:opts.kind}:{})},source,backend});
  const instructions=fs.readFileSync(path.join(ROOT,"RULES.md"),"utf8")+
   "\nYou are a specialist in the managed runtime. The host already owns the actual user grant. Start with gs_begin using the requested deliverable, then use the real returned context and approved examples. The host composes the selected creative recipe using gs_compose (decision and actual fills in one call). Use gs_research for discovery and actual source reading, gs_material to bind the exact observed quotes to claims before writing news, and gs_research_result for research-only products. Use gs_prepare_part for specialist tool context, gs_compose for scene HTML or scene manifest and real selected render operation, gs_operate for registered technical operations, then finish actual video. The managed HTML renderer permits only project scene/assets and vetted local libraries; no remote browser resources. No separate critic, duplicate draft, generic shell, or invented research. A narration-only task preserves the selected source and calls gs_operate with voice/style. Do not ask for duplicate consent. If a registered capability is unavailable, state the exact limitation; never pretend the product exists. The host, not your final message, returns the artifact.";
  const agent=opts.agent??"codex";
  const result=agent==="codex"?await runCodex({task,prompt:brief,instructions,cwd,model:opts.model}):await runDecisionSession({task,prompt:brief,instructions,session:createNativeSession(agent,cwd)});
  console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
 }finally{backend.close();fs.rmSync(cwd,{recursive:true,force:true})}
}
main().catch(e=>{console.error(String(e.message).slice(0,1000));process.exitCode=1});
