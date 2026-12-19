process.env.GENSTUDIO_NO_PLAN_GATE="1"; // tests exercise other gates; the plan gate has its own test
"use strict";
// Real hook subprocesses, isolated HOME, no provider or network calls.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const root=path.resolve(__dirname,".."),hook=path.join(__dirname,"hook.cjs");
let passed=0;
function fixture(platform){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-runtime-"));
  const env={...process.env,HOME:home,USERPROFILE:home,GENSTUDIO_JOB_HOME:home,GENSTUDIO_PREFLIGHT_LOCAL_ONLY:"1"};
  let turn=0;
  const raw=(type,extra={})=>platform==="antigravity"?{conversationId:"s",hookEventName:type,cwd:root,workspacePaths:[root],...extra}:{session_id:"s",hook_event_name:type,cwd:root,turn_id:"t"+turn,...extra};
  function result(status,stdout,stderr){
    const data=stdout.trim()?JSON.parse(stdout):{};
    assert(!/"(?:permissionDecision|decision)"\s*:\s*"(?:ask|force_ask)"/.test(stdout),"GenStudio approval widget requested");
    return {allow:platform==="antigravity"?data.decision==="allow":status===0,status,data,stderr};
  }
  function call(event){const r=spawnSync(process.execPath,[hook,platform],{input:JSON.stringify(event),env,encoding:"utf8",timeout:15000});if(r.error)throw r.error;return result(r.status,r.stdout,r.stderr);}
  const prompt=text=>{turn++;return call(platform==="antigravity"?raw("PreInvocation",{lastUserInput:text,invocationNum:turn}):raw("UserPromptSubmit",{prompt:text}));};
  const read=()=>platform==="antigravity"?raw("PreToolUse",{toolCall:{id:"read",name:"read_file",args:{Path:path.join(root,"README.md")}}}):raw("PreToolUse",{tool_name:platform==="kimi"?"ReadFile":"Read",tool_input:{file_path:path.join(root,"README.md")}});
  const write=(p,content="x")=>platform==="antigravity"?raw("PreToolUse",{toolCall:{id:"write",name:"write_file",args:{Path:p,Content:content}}}):raw("PreToolUse",{tool_name:platform==="kimi"?"WriteFile":"Write",tool_input:{file_path:p,content}});
  const state=()=>{const dir=path.join(home,".genstudio","sessions");const files=fs.readdirSync(dir).filter(x=>/^[a-f0-9]{64}\.json$/.test(x));assert.equal(files.length,1);return JSON.parse(fs.readFileSync(path.join(dir,files[0]),"utf8")).state;};
  return {raw,home,call,prompt,read,write,state,close:()=>fs.rmSync(home,{recursive:true,force:true})};
}
for(const platform of ["codex","claude","antigravity"]){
 const f=fixture(platform);
 try{
  const pre=(name,args)=>f.raw("PreToolUse",platform==="antigravity"?
   {toolCall:{id:"test",name,args}}:{tool_name:name,tool_input:args});
  const shell=command=>platform==="antigravity"?pre("run_command",{CommandLine:command,WorkingDirectory:root}):pre("Bash",{command});
  function expect(label,event,allow=false){
   const r=f.call(event);
   assert.equal(r.allow,allow,platform+" "+label+" "+JSON.stringify(r).slice(0,240));
   if(!allow)assert(!/denetimi başarısız/i.test(r.stderr+JSON.stringify(r.data)),label);
   passed++;
  }
  expect("no GO",f.read());
  f.prompt("Yalnızca metni eleştir, değiştirme -go");
  expect("critique only",f.write(path.join(f.home,"draft.txt")));
  f.prompt("SAHİ için teknoloji haber metni yaz -go");
  const p=f.state().active.production.workspace;
  assert(p);
  expect("authorized read",f.read(),true);
  expect("no repo",f.write(path.join(root,"RULES.md")));
  expect("unrequested message",pre("send_message",{target:"other",message:"test"}));
  expect("unknown operation",pre("unknown_tool",{path:p}));
  expect("unmanaged draft",f.write(path.join(p,"script/draft.txt")));
  expect("no claims",f.write(path.join(p,"01_story_radio.json")));
  expect("protected record",f.write(path.join(p,"job.json")));
  expect("fake delivery",shell("python tools/production_run.py finish --project "+p+" --video exports/final.mp4"));
  expect("unbudgeted",shell("python -c \"import requests;requests.post('https://generativelanguage.googleapis.com/v1beta/interactions')\""));
  expect("direct production",shell("python arbitrary_producer.py"));
  expect("no handwritten narration",f.write(path.join(p,"script/narration.txt")));
  expect("status",shell("python tools/production_run.py status --project "+p),true);
  f.prompt("DUR");expect("revoked",f.read());
  console.log(platform,"PASS");
 }finally{f.close()}
}
console.log(passed,"pre-operation assertions");
