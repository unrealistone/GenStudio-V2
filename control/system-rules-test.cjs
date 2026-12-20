process.env.GENSTUDIO_NO_PLAN_GATE="1"; // tests exercise other gates; the plan gate has its own test
"use strict";
const assert=require("node:assert/strict");
const approval=require("./approval.cjs");
const contract=require("./request-contract.cjs");
const taskState=require("./task-state.cjs");
const {createTask}=require("../managed/controller.cjs");
async function main(){
  assert(contract.markers("işi yap -go").includes("-go"));
  assert(contract.markers("işi yap -repo").includes("-repo"));
  assert(!contract.markers("tamam -onay").includes("-onay"));
  assert(!contract.markers('"-go"').includes("-go"));
  const state={pending:[],active:{request:{text:'abc sohbetine "Merhaba" mesajını gönder -go'},scopes:["read","web","work","delegate"]}};
  const event={tool_name:"SendMessage",tool_input:{recipient:"abc",content:"Merhaba"}};
  const ask={allow:false,ask:true,approvalKind:"special",reason:"special",state};
  const granted=approval.decide(event,ask);
  assert(granted.allow);
  assert(!approval.decide(event,{...ask,state:granted.state}).allow);
  assert(!approval.decide({...event,tool_input:{recipient:"abc",content:"different"}},ask).allow);
  assert(!approval.decide({tool_name:"Write",tool_input:{file_path:"/tmp/other",content:"x"}},ask).allow);
  assert(taskState.authorizeEvent({session_id:"T",hook_event_name:"StopFailure"},state,{},"claude").state.active);
  for(const args of [{kind:"script"},{kind:"video",voice:false},{kind:"video",clone:false},{kind:"video",provider:"other"}]){
    let called=0;
    const task=createTask({brief:"Video üret -go",authorized:true,scope:{kind:"video",voice:true,clone:true,gemini:true},backend:{begin:async()=>{called++;return {kind:"video"}}}});
    await assert.rejects(task.dispatch("gs_begin",args,"test"));
    assert.equal(called,0);
  }
  const pre=require("./pre-operation.cjs");
  const phase=require("./phase-contract.cjs");
  const path=require("node:path");
  const root=path.resolve(__dirname,"..");
  const job={native_host:true,workspace:path.resolve(root,"../fixture-job"),kind:"audio",workflow:2,gemini:true,voiceApprovalIssued:true};
  const options={repoRoot:root};
  const policy=require("./policy.json");
  const audio={request:{text:"Seslendir"},turnMode:"work",production:job};
  const call=(command,active=audio)=>pre.check(active,{hook_event_name:"PreToolUse",tool_name:"Bash",tool_input:{command},cwd:root},policy,"codex",options);
  const command='python tools/production_run.py voice --project "'+job.workspace+'" --source script/narration.txt';
  // This fixture has no phaseContexts: the runner's real production job
  // checks are covered by production-run tests; here only preconditions.
  assert.equal(call(command),null);
  assert.match(call(command.replace("script/narration.txt","script/other.txt")),/Madde 3/);
  assert.match(call(command.replace("voice --project","assemble --project")),/Madde 3/);
  assert.match(call(command,{...audio,turnMode:"review"}),/Madde 3/);
  assert.equal(call("cat README.md",{...audio,turnMode:"review"}),null);
  // The Modal bridge steps production_run.py tells the agent to run must pass; anything outside the workspace must not.
  const vid={...audio,production:{...job,kind:"video",workflow:2}};
  const bridge=a=>"python tools/modal_bridge.py "+a;
  assert.equal(call(bridge("guide"),vid),null);
  assert.equal(call(bridge('snippet tts --project "'+job.workspace+'"'),vid),null);
  assert.equal(call(bridge('fetch --url https://x.example/a.wav --dest "'+job.workspace+'/audio/bridge_download" --manifest "'+job.workspace+'/audio/m.json"'),vid),null);
  // Other shell commands are free in a managed job (the executor still owns voice/assemble/finish).
  for(const c of ["ffmpeg -i in.mp4 out.mp4","mkdir -p scenes","python tools/audio_master.py a.wav","git status"])assert.equal(call(c,vid),null,c);
  // Modal MCP tools carry the bridge snippets; they must be known tools, not "tanımsız üretim aracı".
  const mcp=(tool_name,tool_input)=>pre.check(vid,{hook_event_name:"PreToolUse",tool_name,tool_input,cwd:root},policy,"claude",options);
  for(const t of ["mcp__Modal__modal_exec_python","mcp__Modal__modal_exec_bash","mcp__Modal__modal_environment_info"])assert.equal(mcp(t,{}),null,t);
  assert.match(mcp("mcp__Unknown__do_it",{})||"",/Madde 10/);
  assert(phase.protectedRelative(job,"job.json"));
  assert(phase.protectedRelative(job,"plan.json"));
  assert(phase.protectedRelative(job,"cost_ledger.jsonl"));
  assert(phase.protectedRelative(job,"parts/.receipts/test.json"));
  assert(!phase.protectedRelative(job,"script/narration.txt"));
  assert(!phase.protectedRelative(job,"claims.json"));
  const audit=require("./audit.cjs");
  const search=audit.update({sourceScopeVersion:1},{tool_name:"WebSearch",tool_response:{text:"https://example.org/report"}},"PostToolUse");
  assert.deepEqual(search.readSources,{});
  const observed=audit.update(search,{tool_name:"WebFetch",tool_input:{url:"https://example.org/report"},tool_response:{text:"A genuine retrieved passage, with   spaces."}},"PostToolUse");
  assert.equal(observed.readSources["https://example.org/report"],"A genuine retrieved passage, with spaces.");
  const failed=audit.update(observed,{tool_name:"WebFetch",tool_input:{url:"https://example.com/report"},tool_response:{text:"Failed source"}},"PostToolUseFailure");
  assert(!Object.hasOwn(failed.readSources,"https://example.com/report"));
  const brain=require("./brain-authority.cjs");
  const {makeTargets}=require("./targets.cjs");
  assert(brain.intent("Bu bilgiyi AI Brain'e kaydet -go"));
  assert(!brain.intent("AI Brain'i sadece oku -go"));
  assert(!brain.intent("AI Brain'e kaydetme -go"));
  const vault=path.resolve(root,"../AI Brain");
  const target=makeTargets({root,cwd:root,brain:vault});
  const task={request:{text:"Bu bilgiyi AI Brain'e kaydet -go"},brainRoot:vault};
  assert(brain.allows(task,{},target,path.join(vault,"wiki","Video","note.md")));
  assert(!brain.allows(task,{},target,path.join(vault,"wiki","Dizin.md")));
  assert(!brain.allows(task,{},target,path.join(vault,"tools","wiki.py")));
  assert(!brain.allows(task,{delegated:true},target,path.join(vault,"wiki","Video","note.md")));
  console.log("system rule regression checks passed");
}
main().catch(e=>{console.error(e);process.exitCode=1});
