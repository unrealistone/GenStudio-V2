"use strict";
// This gate runs only before effects. It does not score completed work or
// create approval/inspection reports. Existing production tools own results.
const fs=require("node:fs"),path=require("node:path");
const {toolCategory}=require("./tool-policy.cjs");
const {isLiteralReadCommand}=require("./shell-policy.cjs");
const production=require("./production-task.cjs");
const stage=require("./stage-gate.cjs");
const phases=require("./phase-contract.cjs");
const shells=new Set(["Bash","PowerShell","exec_command","shell_command","run_command","Shell"]);
function tokens(command){
  // Literal executable invocation only; shell expansion and chaining cannot
  // identify the producer or its inputs reliably.
  if(typeof command!=="string"||/[;&|<>`$\r\n()]/.test(command))return null;
  const out=[];let end=0;
  for(const m of command.matchAll(/"([^"]*)"|'([^']*)'|([^\s"']+)/g)){
    if(command.slice(end,m.index).trim()||end===m.index&&end!==0)return null;
    out.push(m[1]??m[2]??m[3]);end=m.index+m[0].length;
  }
  return command.slice(end).trim()?null:out;
}
function real(p){try{return fs.realpathSync(p)}catch{return path.resolve(p)}}
function same(a,b){return typeof a==="string"&&typeof b==="string"&&(process.platform==="win32"?real(a).toLowerCase()===real(b).toLowerCase():real(a)===real(b))}
function runner(command,cwd,root){
  const a=tokens(command);
  if(!a||a.length<3||!root||!cwd)return null;
  if(a[0].includes("/")||a[0].includes("\\")){
    const venv=path.join(root,".venv",process.platform==="win32"?"Scripts":"bin");
    if(!same(path.dirname(path.resolve(cwd,a[0])),venv))return null;
  }
  if(!/^(?:python(?:3(?:\.\d+)?)?|py)(?:\.exe)?$/i.test(path.basename(a[0].replace(/\\/g,"/"))))return null;
  if(!same(path.resolve(cwd,a[1]),path.join(root,"tools","production_run.py")))return null;
  return {operation:a[2],args:a.slice(3)};
}
function option(args,key){
  const found=[];
  for(let i=0;i<args.length;i++){
    if(args[i]===key)found.push(args[i+1]);
    else if(args[i].startsWith(key+"="))found.push(args[i].slice(key.length+1));
  }
  return found.length===1&&typeof found[0]==="string"&&found[0]&&!found[0].startsWith("--")?found[0]:null;
}
function inside(root,rel){
  if(typeof rel!=="string"||!rel||path.isAbsolute(rel)||rel.split(/[\\/]/).some(x=>!x||x==="."||x===".."))return null;
  try{const file=fs.realpathSync(path.resolve(root,rel));const prefix=fs.realpathSync(root)+path.sep;return file.startsWith(prefix)?file:null}catch{return null}
}
// production_run.py itself tells the agent to run these modal_bridge steps (guide, snippet, send, fetch,
// put, confirm) when the Gemini clone voice must go through the Modal bridge. They are part of the
// managed path, not a bypass: any file they touch must stay inside the task's own workspace.
function bridgeStep(words,cwd,root,workspace){
  if(!words||words.length<3||!root||!cwd||!workspace)return false;
  if(!/^(?:python(?:3(?:\.\d+)?)?|py)(?:\.exe)?$/i.test(path.basename(words[0].replace(/\\/g,"/"))))return false;
  if(!same(path.resolve(cwd,words[1]),path.join(root,"tools","modal_bridge.py")))return false;
  const sub=words[2],args=words.slice(3);
  if(!["guide","snippet","send","fetch","put","confirm"].includes(sub))return false;
  const ws=path.resolve(workspace)+path.sep,within=v=>typeof v==="string"&&(path.resolve(cwd,v)+path.sep).startsWith(ws);
  for(const key of ["--project","--dest","--src","--manifest","--result"]){
    const v=option(args,key);
    if(args.some(a=>a===key||a.startsWith(key+"="))&&!within(v))return false;
  }
  return true;
}
function check(active,event,policy,platform,options={}){
  if(!active)return null; // the shared GO gate owns this decision
  const n=event.hook_event_name==="PreSkillShellCommand"?(event.tool_name==="PowerShell"?"PowerShell":"Bash"):event.tool_name;
  const i=event.tool_input??{},cmd=String(i.command??i.CommandLine??"");
  const cwd=i.cwd??i.workdir??i.WorkingDirectory??event.cwd??options.repoRoot;
  const category=toolCategory(n,policy);
  const review=active.turnMode==="review"||production.reviewOnly(active.request?.text);
  if(review){
    if(category==="read"||category==="web"||shells.has(n)&&isLiteralReadCommand(cmd))return null;
    return "Madde 3: yalnız inceleme yetkisi var; üretim, düzenleme ve harcama kapalı.";
  }
  const p=active.production;
  if(!p?.native_host)return null;
  if(!category && !shells.has(n))return "Madde 10: tanımsız üretim aracı.";
  if(!shells.has(n))return null;
  if(isLiteralReadCommand(cmd))return null;
  const run=runner(cmd,cwd,options.repoRoot);
  if(!run){
    const words=tokens(cmd);
    const helper=words?.[0]==="node" && ["tools/capabilities.cjs","tools/scope.cjs","tools/learning.cjs"].includes(words[1]) &&
      same(cwd,options.repoRoot) && (words[1]!=="tools/learning.cjs"||words[2]==="resolve");
    // Shell commands other than production_run.py are no longer blocked in a managed job: ffmpeg, installed
    // tools, git, curl, mkdir ... are the work itself. Protected job records stay protected by the effect
    // checks (tool-policy / phase-contract); voice/assemble/finish still go through production_run.py.
    void helper;
    return null;
  }
  if(["catalog","doctor"].includes(run.operation))return null;
  if(run.operation==="prepare")return "Madde 3: görev hazırlığını ana hook gerçek kullanıcı isteğinden oluşturur; ajan yeni görev kaydı oluşturamaz.";
  if(!["part","execute","status","voice","assemble","finish"].includes(run.operation))return "Tanımlı üretim işlemi değil.";
  const project=option(run.args,"--project");
  if(!p.workspace||!project||!same(path.resolve(cwd,project),p.workspace))return "Madde 3: işlem bu görevin gerçek çalışma klasörüne ait değil.";
  const invalid=phases.invariant(active);
  if(invalid)return invalid;
  if(run.operation==="status")return null;
  let op=run.operation,request=null;
  if(["part","execute"].includes(op)){
    const file=inside(p.workspace,option(run.args,"--request"));
    if(!file)return "Madde 3: üretim girdisi görev klasörü içinde bulunamadı.";
    try{request=JSON.parse(fs.readFileSync(file,"utf8"));op=request.operation}catch{return "Madde 3: üretim girdisi okunamadı."}
    if(typeof op!=="string")return "Madde 4: kayıtlı işlem türü gerekli.";
  }
  if(p.news && op==="creative" && request?.phase==="script" && !request?.context_only){
    const issues=stage.claimsProblems(p.workspace,{needs_claims:true},{...active.ledger,sourceScopeVersion:1,scopeSource:"user"});
    if(issues.length)return "Madde 6: "+issues.join(", ");
  }
  if(p.kind==="script"&&op!=="creative")return "Madde 3: yalnız metin görevi; medya ve video işlemleri kapalı.";
  if(p.kind==="script"&&op==="creative"&&request?.phase!==undefined&&request.phase!=="script")return "Madde 3: yalnız metin iş parçası yetkili.";
  if(p.kind==="audio"&&op!=="voice")return "Madde 3: yalnız seçilmiş metnin seslendirilmesi yetkili.";
  if(p.kind==="audio"&&op==="voice"){
    const source=request?request.source:option(run.args,"--source");
    if(source!=="script/narration.txt")return "Madde 3: seçilmiş mevcut metin dışında ses üretme.";
    if(request?.music||option(run.args,"--music"))return "Madde 3: yalnız seslendirme; ek müzik yetkisi yok.";
  }
  if(p.news&&(op==="voice"||op==="finish"||op==="creative"&&run.operation==="part"&&request?.phase==="script"&&!request?.context_only)){
    const issues=stage.claimsProblems(p.workspace,{needs_claims:true},active.ledger);
    if(issues.length)return "Madde 6: "+issues.join(" | ");
  }
  return null;
}
module.exports={check,tokens,runner};
