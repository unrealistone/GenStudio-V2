"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const e=require("./native-evidence.cjs");
const checks=[];function test(name,f){f();checks.push(name)}
const post=(response,tool="Bash",extra={})=>({hook_event_name:"PostToolUse",tool_name:tool,tool_response:response,...extra});
test("pre is not success",()=>assert.equal(e.outcomeSucceeded({...post({exit_code:0}),hook_event_name:"PreToolUse"},"codex"),false));
test("codex exit status",()=>{assert(e.outcomeSucceeded(post("Chunk ID: 123\nWall time: 0.1 seconds\nProcess exited with code 0\nOutput:\nok"),"codex"));assert(!e.outcomeSucceeded(post("Process exited with code 1\nProcess exited with code 0"),"codex"));assert(!e.outcomeSucceeded(post("Running command asynchronously"),"codex"))});
test("claude result",()=>{assert(e.outcomeSucceeded(post({stdout:"ok",stderr:"",interrupted:false}),"claude"));assert(!e.outcomeSucceeded(post({stdout:"",interrupted:true}),"claude"));assert(!e.outcomeSucceeded(post({backgroundTaskId:"bg",interrupted:false}),"claude"))});
test("antigravity result",()=>{assert(e.outcomeSucceeded(post("Command exited with code 0.\nCommand output: ok","run_command"),"antigravity"));assert(!e.outcomeSucceeded(post("Command exited with code 0.","run_command",{error:"failed"}),"antigravity"));assert(!e.outcomeSucceeded(post("Command running","run_command"),"antigravity"))});
test("kimi successful event only",()=>{assert(e.outcomeSucceeded(post("ok"),"kimi"));assert(!e.outcomeSucceeded({...post("ok"),hook_event_name:"PostToolUseFailure"},"kimi"));assert(!e.outcomeSucceeded(post(undefined),"kimi"))});
test("render attempts and paths",()=>{const a=e.noteAttempt({evidence:{read:["a"],videoVerified:true}},{tool_name:"Bash",tool_input:{command:'ffmpeg -i in.mp4 "a b.mp4"'},cwd:"/tmp"});assert(a.evidence.videoProduced);assert(!a.evidence.videoVerified);assert.deepEqual(a.evidence.candidates,[require("node:path").resolve("/tmp","a b.mp4")]);assert.deepEqual(a.evidence.read,["a"]);assert(!e.renderAttempt({tool_name:"Bash",tool_input:{command:"ffmpeg -i in.mp4 -frames:v 1 f.png"}}));});
test("platform stop decisions",()=>{assert.equal(e.stopOutput("claude","x",true).decision,"block");assert.equal(e.stopOutput("codex","x",true).decision,"block");assert.equal(e.stopOutput("antigravity","x",true).decision,"continue");assert.equal(e.stopOutput("kimi","x",true).hookSpecificOutput.permissionDecision,"deny");assert(!e.stopOutput("antigravity","x",false).decision)});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"gs-native-"));
try{
 const file=path.join(tmp,"valid.mp4"),bad=path.join(tmp,"fake.mp4");
 const ff=spawnSync("ffmpeg",["-loglevel","error","-f","lavfi","-i","color=c=black:s=320x240:d=1","-c:v","libx264","-pix_fmt","yuv420p",file],{encoding:"utf8"});assert.equal(ff.status,0,ff.stderr);fs.writeFileSync(bad,"fake");
 test("actual MP4 accepted, fake and missing rejected",()=>{assert.deepEqual(e.auditFile(file),[]);assert(e.auditFile(bad).length);assert(e.auditFile(path.join(tmp,"missing.mp4")).length)});
 const root=path.join(tmp,"GenStudio Projects","demo"),final=path.join(root,"final.mp4");fs.mkdirSync(path.join(root,"critic"),{recursive:true});fs.copyFileSync(file,final);
 test("project requires real delivery records",()=>assert(e.auditFile(final).length));
 const hash=crypto.createHash("sha256").update(fs.readFileSync(final)).digest("hex");const write=(p,v)=>fs.writeFileSync(path.join(root,p),JSON.stringify(v));write("critic/production_gate_pass.json",{passed:true,video_sha256:hash,video:final});write("04_independent_critic.json",{verdict:"PASS",author_agent:"a",reviewer_agent:"b",video_sha256:hash});write("delivery_report.json",{unverified:[]});fs.writeFileSync(path.join(root,"PROJECT.md"),"state");
 test("valid project receipt",()=>assert.deepEqual(e.auditFile(final),[]));
 test("unverified and self-review rejected",()=>{write("delivery_report.json",{unverified:["audio"]});assert(e.auditFile(final).some(x=>x.includes("doğrulanmamış")));write("delivery_report.json",{unverified:[]});write("04_independent_critic.json",{verdict:"PASS",author_agent:"a",reviewer_agent:"a",video_sha256:hash});assert(e.auditFile(final).some(x=>x.includes("Bağımsız")));write("04_independent_critic.json",{verdict:"PASS",author_agent:"a",reviewer_agent:"b",video_sha256:hash})});
 test("completion chooses tracked final",()=>assert.deepEqual(e.completionIssues({evidence:{videoProduced:true,candidates:[final]}},"Hazır",tmp),[]));
 test("changed output rejected",()=>{fs.appendFileSync(final,"changed");assert(e.auditFile(final).some(x=>x.includes("sürümüne")))});
 test("no final path no pass",()=>assert(e.completionIssues({evidence:{videoProduced:true}},"Bitti",tmp).length));
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log(`${checks.length} tests passed`,checks.join("; "));
