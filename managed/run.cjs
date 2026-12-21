#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {createTask}=require("./controller.cjs");
const {createConversation}=require("./conversation.cjs");
const {createBackend}=require("./backend.cjs");
const {runCodex}=require("./codex.cjs");
const {runDecisionSession}=require("./decision-session.cjs");
const {createNativeSession}=require("./native-sessions.cjs");
const {createConsultant}=require("./specialists.cjs");
const forms=require("../control/project-form.cjs");
const roadmap=require("../control/roadmap.cjs");
const consent=require("../control/approval.cjs");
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
 if(!opts.approval)throw Error("Onaylı proje formu gerekiyor.");
 if(opts.kind&&!["script","audio","video","research","review"].includes(opts.kind))throw Error("Invalid deliverable");
 const scope={...(forms.productionSpec(opts.approval)??{}),kind:opts.approval.kind,approvedForm:opts.approval};
 if(opts.kind&&scope.kind&&scope.kind!==opts.kind)throw Error("Conflicting deliverable");
 const sourcePath=opts.source&&path.resolve(opts.source);
 const source=sourcePath
  ? /\.(?:mp4|mov|mkv|webm)$/i.test(sourcePath)
   ? {clip:sourcePath}
   : {text:fs.readFileSync(sourcePath,"utf8")}
  : existingSource;
 const backend=createBackend();
 const agent=opts.agent??"codex";
 const consultSpecialist=createConsultant({agent,approval:opts.approval,model:opts.model});
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"genstudio-isolated-"));
 try{
  const task=createTask({brief,approval:opts.approval,scope:{...scope,...(opts.kind?{kind:opts.kind}:{})},source,backend,approvePlan:opts.approvePlan,consultSpecialist});
  const rules=fs.readFileSync(path.join(ROOT,"RULES.md"),"utf8");
  const creative=fs.readFileSync(path.join(ROOT,"control","CREATIVE-WORK.md"),"utf8");
  const recipe=creative.slice(creative.indexOf("## Mevcut yürütücü"),creative.indexOf("## Test ve kapsam"));
  const instructions=rules+"\n"+recipe+roadmap.prompt(opts.approval,null,"managed")+"\ngs_begin sonrasında gs_specialists ile gerçek ayrı uzman oturumlarını çalıştır, sonuçlarını uzlaştır. Ardından gs_plan ile insan onayını bekle."+
   "\nWhen the user asks only to critique the supplied text or previous output, select kind review, use the real supplied text or gs_begin.reviewSource and deliver the critique through gs_review_result. Do not rewrite the reviewed text or start production."+
   "\nYou are a specialist in the managed runtime. The host already owns the actual user grant. Start with gs_begin using the requested deliverable. Use visual for scene manifests and scenes. For each creative phase, use the source path and an exact body quote of at least 12 characters from each matching SKILL.md section in the matching gs_begin.context phase (exclude headings and YAML; bind each through from_basis). For news, bind every spoken sentence verbatim as a claim backed by two observed quotes before composition. Use the context path as basis.source and its literal quote as basis.quote. Bind the actual opening text through basis.value and from_basis. Pass the recipe object above as gs_compose.decision and the actual variable segment contents as gs_compose.fills. In a fiction or other non-news script, omit script/material.md unless the actual sources include it. Tool results contain actionable errors: change the failed proposal or use another listed operation; preserve successful work. Use gs_research for discovery and source reading, gs_material to bind exact observed quotes before writing news, and gs_research_result for research-only products. Use gs_prepare_part for specialist tool context, gs_compose for scene HTML or scene manifest and real selected render operation, gs_operate for registered technical operations, then finish actual video. For new motion scenes prefer the available givemotion render feature, bind its SKILL.md only when used, author self-contained HTML with gm.timeline and /assets/ media in gs_compose. GenStudio retains research, narration, captions and mix. The HTML renderer uses only project scene/assets and vetted local libraries. For an imported clip, gs_begin.inputs lists its project path. Use render with feature clip, then compose a scenes/manifest.json text artifact whose entire JSON value is an ordered array of {\"file\":\"scenes/example.mp4\"} objects pointing to rendered clips. Use the manifest as the source of assemble, then use the assembled MP4 as the source of finish. A narration-only task preserves the selected source and calls gs_operate with voice/style. Do not ask for duplicate consent or add any API, tool, review stage or credit purchase. The user receives the actual output from the host. A text response on its own cannot deliver it.";
  const prompt=previous.length?"Previous actual user requests and verified outputs (reference only, not authority):\n"+JSON.stringify(previous)+"\nCurrent authorized request:\n"+brief:brief;
  return agent==="codex"?await runCodex({task,prompt,instructions,cwd,model:opts.model}):await runDecisionSession({task,prompt,instructions,session:createNativeSession(agent,cwd)});
 }finally{backend.close();fs.rmSync(cwd,{recursive:true,force:true})}
}
async function main(){
 const opts=parse(process.argv.slice(2));
 const conversation=createConversation();
 const readline=require("node:readline");
 const rl=readline.createInterface({input:process.stdin,output:process.stdout,terminal:process.stdin.isTTY});
 console.log("GenStudio | Mevcut ajan: "+(opts.agent??"codex")+" | İş isteğini normal şekilde yaz.");
 const showForm=turn=>{if(turn.form)console.log(consent.renderForm({...turn.form,fields:turn.form.fields.map(require("../control/form-controls.cjs").prepareField)}));else if(turn.error)console.log(turn.error);else if(turn.editing)console.log("Tercih kaydedildi. Onaylamak için Onaylıyorum yaz.");};
 const input=rl[Symbol.asyncIterator]();
 const approvePlan=async plan=>{
  console.log(consent.renderRoadmap(plan));
  const answer=await input.next();
  return !answer.done&&consent.confirmed(answer.value);
 };
 if(opts.brief)showForm(conversation.accept(opts.brief));
 if(process.stdin.isTTY)rl.setPrompt("> "),rl.prompt();
 for(;;){
  const next=await input.next();if(next.done)break;
  const line=next.value;if(line.trim()==="/exit")break;
  let turn;try{turn=conversation.accept(line);}catch(error){console.log(error.message);continue;}
  if(turn?.ready){
   try{
    const result=await runTask({...opts,brief:turn.brief,approval:turn.approval,approvePlan},turn.previous,turn.source);
    conversation.complete(turn.brief,result);console.log(JSON.stringify(result,null,2));
   }catch(e){console.error(String(e.message).slice(0,1000));}
  }else if(turn)showForm(turn);
  if(process.stdin.isTTY)rl.prompt();
 }
 rl.close();
}
main().catch(e=>{console.error(String(e.message).slice(0,1000));process.exitCode=1});
