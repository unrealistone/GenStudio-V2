process.env.GENSTUDIO_NO_PLAN_GATE="1"; // tests exercise other gates; the plan gate has its own test
"use strict";
// Real hook subprocesses, isolated HOME, no provider or network calls.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawn,spawnSync}=require("node:child_process");
const root=path.resolve(__dirname,".."),hook=path.join(__dirname,"hook.cjs");
let passed=0;
function fixture(platform){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-runtime-"));
  const env={...process.env,HOME:home,USERPROFILE:home};
  let turn=0;
  const raw=(type,extra={})=>platform==="antigravity"?{conversationId:"s",hookEventName:type,cwd:root,workspacePaths:[root],...extra}:{session_id:"s",hook_event_name:type,cwd:root,turn_id:"t"+turn,...extra};
  function result(status,stdout,stderr){
    const data=stdout.trim()?JSON.parse(stdout):{};
    assert(!/"(?:permissionDecision|decision)"\s*:\s*"(?:ask|force_ask)"/.test(stdout),"GenStudio approval widget requested");
    return {allow:platform==="antigravity"?data.decision==="allow":status===0,status,data,stderr};
  }
  function call(event){const r=spawnSync(process.execPath,[hook,platform],{input:JSON.stringify(event),env,encoding:"utf8",timeout:15000});if(r.error)throw r.error;return result(r.status,r.stdout,r.stderr);}
  function concurrent(event){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,[hook,platform],{env});let out="",err="";p.stdout.on("data",x=>out+=x);p.stderr.on("data",x=>err+=x);p.on("error",reject);p.on("close",code=>{try{resolve(result(code,out,err));}catch(e){reject(e);}});p.stdin.end(JSON.stringify(event));});}
  const prompt=text=>{turn++;return call(platform==="antigravity"?raw("PreInvocation",{lastUserInput:text,invocationNum:turn}):raw("UserPromptSubmit",{prompt:text}));};
  const read=()=>platform==="antigravity"?raw("PreToolUse",{toolCall:{id:"read",name:"read_file",args:{Path:path.join(root,"README.md")}}}):raw("PreToolUse",{tool_name:platform==="kimi"?"ReadFile":"Read",tool_input:{file_path:path.join(root,"README.md")}});
  const write=(p,content="x")=>platform==="antigravity"?raw("PreToolUse",{toolCall:{id:"write",name:"write_file",args:{Path:p,Content:content}}}):raw("PreToolUse",{tool_name:platform==="kimi"?"WriteFile":"Write",tool_input:{file_path:p,content}});
  const state=()=>{const dir=path.join(home,".genstudio","sessions");const files=fs.readdirSync(dir).filter(x=>/^[a-f0-9]{64}\.json$/.test(x));assert.equal(files.length,1);return JSON.parse(fs.readFileSync(path.join(dir,files[0]),"utf8")).state;};
  return {home,call,concurrent,prompt,read,write,state,close:()=>fs.rmSync(home,{recursive:true,force:true})};
}
async function main(){
  for(const platform of ["claude","codex","antigravity","kimi"]){
    const f=fixture(platform);
    try{
      f.prompt("-go");assert.equal(f.call(f.read()).allow,false,platform+": empty GO");
      f.prompt("Projeyi incele.");assert.equal(f.call(f.read()).allow,false);
      f.prompt("-go");assert.equal(f.call(f.read()).allow,true);
      assert.equal(f.state().active.request.text,"Projeyi incele.");
      f.prompt("devam");assert.equal(f.call(f.read()).allow,true);assert.equal(f.state().active.request.text,"Projeyi incele.");
      const protectedPath=path.join(root,"RULES.md");
      assert.equal(f.call(f.write(protectedPath)).allow,false);
      f.prompt("-repo");assert.equal(f.call(f.write(protectedPath)).allow,true);
      f.prompt("Başka dosyaları incele -go");assert.equal(f.call(f.write(protectedPath)).allow,true);
      const external=path.join(f.home,".claude","settings.json"),other=path.join(f.home,".claude","other.json");
      assert.equal(f.call(f.write(external)).allow,false);
      f.prompt("-onay");assert.equal(f.call(f.write(other)).allow,false,"approval cannot change target");
      const results=await Promise.all([f.concurrent(f.write(external)),f.concurrent(f.write(external))]);
      assert.equal(results.filter(x=>x.allow).length,0,platform+": retired approval must never grant an effect");
      assert.equal(f.call(f.write(external)).allow,false);
      f.prompt("DUR");assert.equal(f.call(f.read()).allow,false);
      console.log("PASS "+platform+": user request, task lifecycle, repo authority, no retired approval, no GenStudio widget");passed++;
    }finally{f.close();}
  }
  console.log(passed+" runtime adapter tests passed");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
