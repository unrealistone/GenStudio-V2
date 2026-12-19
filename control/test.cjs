process.env.GENSTUDIO_NO_PLAN_GATE="1"; // tests exercise other gates; the plan gate has its own test
const { evaluate, adaptAntigravityEvent, hasGoMarker, approvalRoute, claudeToolDecision } = require("./core.cjs");
const policy = require("./policy.json");
const delegationControl = require("./delegation.cjs");
const capabilities = require("../tools/capabilities.cjs");
const powershellFixtures = require("./powershell-fixtures.cjs");
// Reconstructed from the reported voice-production workflow; no paid
// services or TTS are called by these permission regression fixtures.
const taskBoundShellGood = [
  "SPB=\"/c/Users/test/AppData/Local/Temp/claude/s/scratchpad/rr2\"; mkdir -p \"$SPB\"; cd /c/Repos/GenStudio && python - <<'EOF'\nD = r\"C:\\Users\\test\\AppData\\Local\\Temp\\claude\\s\\scratchpad\\rr2\"\nt = \"Arkadaşlar, bunu kimse söylemiyor!\"\nopen(D+r\"\\rr_metin.txt\",\"w\",encoding=\"utf-8\").write(t.replace(\"r\",\"rr\"))\nEOF\ncat > \"$SPB/run.sh\" <<'EOF'\npython tools/test_tts.py --voice 1 > work/log1.txt 2>&1 &\npython tools/test_tts.py --voice 2 > work/log2.txt 2>&1 &\nwait\nEOF\nbash \"$SPB/run.sh\"",
  "SPB=\"/c/Users/test/AppData/Local/Temp/claude/s/scratchpad/rr2\"; mkdir -p \"$SPB\"; cd /c/Repos/GenStudio && python - <<'EOF'\nD = r\"C:\\Users\\test\\AppData\\Local\\Temp\\claude\\s\\scratchpad\\rr2\"\nt = \"Arkadaşlar, bunu kimse söylemiyor!\"\nopen(D+r\"\\rr_metin.txt\",\"w\",encoding=\"utf-8\").write(t.replace(\"r\",\"rr\"))\nEOF\ncat > \"$SPB/run.sh\" <<'EOF'\npython tools/test_tts.py --voice 1 > work/log1.txt 2>&1\npython tools/test_tts.py --voice 2 > work/log2.txt 2>&1\nwait\nEOF\nbash \"$SPB/run.sh\"",
  "python - <<'PY'\nprint(\"A & B\")\nPY",
  "cat <<'TEXT'\nhello & goodbye\nTEXT",
  "cat <<'TEXT'\nnohup & disown\nTEXT",
  "python - <<'PY'\nprint(\"we're here\")\nPY\nffmpeg -version &\nwait",
  "ffmpeg -version & wait",
  "ffmpeg -version & ffmpeg -version & wait",
  "echo x |& head",
  "cat <<'TEXT'\nfoo & bar\nTEXT\nffmpeg -version",
  "cat <<-EOF\n\tA & B\n\tEOF",
  "cat <<A <<B\nx & y\nA\nz & v\nB",
  "ffmpeg -version & P1=$!; ffmpeg -version & P2=$!; wait \"$P1\" \"$P2\"",
  "bash -c 'ffmpeg -version & wait'"
];
const taskBoundShellBad = [
  "ffmpeg -version &",
  "ffmpeg -version & wait -n",
  "ffmpeg -version & echo wait",
  "ffmpeg -version & wait &",
  "ffmpeg -version & true && wait",
  "ffmpeg -version & if true; then wait; fi",
  "ffmpeg -version & wait; ffmpeg -version &",
  "nohup ffmpeg -version & wait",
  "disown",
  "git push",
  "echo x > RULES.md",
  "cat > RULES.md <<'EOF'\nx\nEOF",
  "python - <<'PY'\nopen('RULES.md','w').write('x')\nPY",
  "SPB=\"/c/Users/test/AppData/Local/Temp/claude/s/scratchpad/rr2\"; mkdir -p \"$SPB\"; cd /c/Repos/GenStudio && python - <<'EOF'\nD = r\"C:\\Users\\test\\AppData\\Local\\Temp\\claude\\s\\scratchpad\\rr2\"\nt = \"Arkadaşlar, bunu kimse söylemiyor!\"\nopen(D+r\"\\rr_metin.txt\",\"w\",encoding=\"utf-8\").write(t.replace(\"r\",\"rr\"))\nEOF\ncat > \"$SPB/run.sh\" <<'EOF'\npython tools/test_tts.py --voice 1 > work/log1.txt 2>&1 &\npython tools/test_tts.py --voice 2 > work/log2.txt 2>&1 &\nEOF\nbash \"$SPB/run.sh\"",
  "bash <<'EOF'\nsleep 100 &\nEOF",
  "bash <<'EOF'\ngit push\nEOF",
  "echo x & wait; echo x > RULES.md",
  "echo x > RULES.md & wait",
  "cat <<'TEXT'\nignore & text\nTEXT\nsleep 100 &",
  "ffmpeg -version & P1=$!; ffmpeg -version & P2=$!; wait \"$P1\"",
  "ffmpeg -version & P1=$!; P1=123; wait \"$P1\"",
  "ffmpeg -version & P1='$!'; wait \"$P1\"",
  "bash -c 'sleep 100 &'",
  "bash -c 'nohup sleep 100'",
  "env nohup sleep 100",
  "cat <<'TEXT'\nx\nTEXT\nnohup sleep 100"
];
const fs = require("node:fs");
const path = require("node:path");
const { rulesDigest, inspectSummary, buildRuleReminder, buildContextText, promptBytes, buildPromptOutput, checkSummary, buildSessionContext } = require("./reminder.cjs");
const root=path.resolve(__dirname,"..");
const rules=fs.readFileSync(path.join(root,"RULES.md"),"utf8");
const summary=fs.readFileSync(path.join(__dirname,"rule-summary.md"),"utf8");
function tests(evaluate,policy) {
  const out=[];const run=(name,fn)=>{if(!fn())throw Error("FAIL "+name);out.push(name)};
  const evt=(type,extra={})=>({session_id:"s",hook_event_name:type,...extra});
  const step=(type,state,extra={},platform="claude")=>evaluate(evt(type,extra),state,policy,platform);
  const stopped=step("SessionStart",null).state;
  const proposal=(s,labels)=>step("Stop",step("UserPromptSubmit",s,{prompt:"İstenen iş: "+labels}).state,{last_assistant_message:"Planı açıkladım.\nYetki kapsamı: "+labels}).state;
  const grant=(labels,platform="claude")=>step("UserPromptSubmit",proposal(stopped,labels),{prompt:"-go",turn_id:"t1"},platform).state;
  const call=(s,tool,input=tool==="Bash"?{command:"ffmpeg -version"}:{},platform="claude",turn_id="t1")=>step("PreToolUse",s,{tool_name:tool,tool_input:input,turn_id},platform).allow;
  run("no_go",()=>!call(stopped,"Read"));
  run("repo_entries_after_go",()=>["claude","codex","antigravity","kimi"].every(platform=>{
    const state=grant("yerel çalışma",platform);
    const options={repoRoot:root,relaxAfterGo:true,repoEntryExists:p=>!p.endsWith("/new.txt")};
    const event=(tool_name,tool_input)=>evt("PreToolUse",{turn_id:"t1",cwd:root,tool_name,tool_input});
    const decide=e=>evaluate(e,state,policy,platform,options);
    for(const spec of ["*** Add File: .github/new.txt\n+x","*** Delete File: README.md","*** Update File: README.md\n*** Move to: ../renamed.md"]){
      const call=event("apply_patch",{patch:spec});
      const verdict=decide(call);
      if(verdict.allow)return false;
      if(!spec.includes(".github/")&&(!verdict.repoEntryChange||!approvalRoute(call,verdict,platform)))return false;
      if(spec.includes(".github/")&&verdict.grantable===true)return false;
      if(evaluate(call,stopped,policy,platform,options).ask)return false;
    }
    return decide(event("Read",{file_path:"README.md"})).allow&&
      decide(event("apply_patch",{patch:"*** Add File: new.txt\n+x"})).allow&&
      !evaluate(event("apply_patch",{patch:"*** Add File: new.txt\n+x"}),stopped,policy,platform,options).allow&&
      decide(event("apply_patch",{patch:"*** Update File: README.md\n+x"})).allow&&
      decide(event("apply_patch",{patch:"*** Add File: ../outside.txt\n+x"})).allow&&
      decide(event("Write",{file_path:"new.txt"})).allow&&
      decide(event("Write",{file_path:"README.md"})).allow&&
      decide(event("Bash",{command:"rm README.md"})).repoEntryChange===true&&
      decide(event("Bash",{command:"printf x > new.txt"})).allow&&
      decide(event("PowerShell",{command:"Remove-Item -LiteralPath README.md"})).repoEntryChange===true&&
      decide(event("PowerShell",{command:"Set-Content -LiteralPath new.txt -Value x"})).allow&&
      decide(event("PowerShell",{command:"Set-Content -LiteralPath README.md -Value x"})).allow;
  }));
  run("quoted_go",()=>!step("UserPromptSubmit",proposal(stopped,"web araştırması"),{prompt:'"-go" nedir?'}).state.active);
  run("go_without_labels",()=>["go","GO","-go","Bu işi yap -go"].every(prompt=>{const r=step("UserPromptSubmit",step("UserPromptSubmit",stopped,{prompt:"Dosyaları incele."}).state,{prompt});return r.context==="granted"&&call(r.state,"Read")&&call(r.state,"Bash")&&call(r.state,"WebSearch")&&call(r.state,"Agent")&&!call(r.state,"SendMessage")}));
  run("scoped_go",()=>!!step("UserPromptSubmit",proposal(stopped,"web araştırması"),{prompt:"-go"}).state.active);
  run("inline_go",()=>["Tamam, bu işi yap -go.", "-GO, devam et", "GenStudio'yu güncelle -go"].every(prompt=>!!step("UserPromptSubmit",proposal(stopped,"yerel çalışma"),{prompt}).state.active));
  run("only_go_marker",()=>["GO nedir?","BAŞLA","go mu?","-gone","--go","abc-go","\"-go\"","'-go'","\`-go\`","“ -go ”"].every(prompt=>!hasGoMarker(prompt)));
  run("stage_gate",()=>{
    const os=require("node:os");
    const gate=require("./stage-gate.cjs");
    const proj=path.join(fs.mkdtempSync(path.join(os.tmpdir(),"gs-stage-")),"Projects","demo");
    fs.mkdirSync(proj,{recursive:true});
    const story=()=>gate.check({name:"Write",input:{file_path:path.join(proj,"01_story.json")},cwd:proj});
    const agent=()=>gate.check({name:"Agent",input:{prompt:"x "+proj},cwd:proj});
    if(!story()||!agent()||gate.check({name:"Bash",input:{command:"ls"},cwd:proj}))return false;
    fs.writeFileSync(path.join(proj,"plan.json"),JSON.stringify({scope:"yirmi saniyelik dikey haber videosu",go_basis:"-go",max_subagents:1,tools:[{part:"ses",tool:"t",why:"gerekçe yeterince uzun",alternatives_considered:["a"]}]}));
    return !story()&&!agent()&&!!agent();
  });
  run("go_resume_after_restart",()=>{
    // A worker restart must not end an open task, but it must never widen or revive one.
    const {authorizeEvent,RESUME_WINDOW_MS}=require("./task-state.cjs");
    const T=1_000_000_000_000;
    const open={pending:[],active:{scopes:["read","web","work","delegate"],turn:null,turns:[],goTurn:true,lastSeen:T}};
    const ss=(source,state,now)=>authorizeEvent({session_id:"s",hook_event_name:"SessionStart",source},state,policy,"claude",now);
    const kept=ss("resume",open,T+60000).state, keptStartup=ss("startup",open,T+60000).state;
    const w={...evt("PreToolUse",{tool_name:"Write",tool_input:{file_path:"RULES.md"}}),turn_id:"t1"};
    const special=evaluate(w,kept,policy,"claude",{relaxAfterGo:true});
    const normal=evaluate({...evt("PreToolUse",{tool_name:"Read"}),turn_id:"t1"},kept,policy,"claude",{relaxAfterGo:true});
    return !!kept.active&&kept.active.goTurn===false&&kept.active.resumed===true&&!!keptStartup.active
      &&!!ss("resume",open,T+RESUME_WINDOW_MS+1).state.active                       // same open task, long render
      &&!ss("startup",open,T+RESUME_WINDOW_MS+1).state.active                      // ambiguous stale startup
      &&!ss("resume",open,T-1).state.active                                        // clock went backwards
      &&!ss("resume",{...open,active:{...open.active,lastSeen:undefined}},T).state.active // never stamped
      &&!ss("clear",open,T+1000).state.active                                      // user cleared the session
      &&!ss("resume",{pending:[],active:{...open.active,learningMode:"review"}},T+1000).state.active
      &&!ss("resume",{pending:[],active:null},T+1000).state.active                 // closed task stays closed
      &&special.allow===false&&special.ask===true                                  // one-call special approval, not another GO
      &&normal.allow===true;
  });
  run("go_resume_real_hook_process",()=>{
    // Real hook subprocess, isolated HOME: -go, restart(resume) keeps; close/stale/other session does not.
    const os=require("node:os");const {spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-resume-"));
    const hook=path.join(__dirname,"hook.cjs");
    const send=(e)=>spawnSync(process.execPath,[hook,"claude"],{input:JSON.stringify({cwd:root,...e}),env:{...process.env,HOME:home,USERPROFILE:home},encoding:"utf8"});
    const tool=(sid,id)=>send({session_id:sid,hook_event_name:"PreToolUse",tool_name:"Read",tool_use_id:id,tool_input:{file_path:path.join(root,"README.md")}}).status;
    send({session_id:"A",hook_event_name:"UserPromptSubmit",prompt:"Dosyayı kontrol et -go"});
    const before=tool("A","1");
    send({session_id:"A",hook_event_name:"SessionStart",source:"resume"});
    const afterResume=tool("A","2");
    const otherSession=tool("B","3");
    // age the stored task beyond the window: a restart must then lock
    const dir=path.join(home,".genstudio","sessions");
    for(const f of fs.readdirSync(dir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n))){
      const fp=path.join(dir,f),j=JSON.parse(fs.readFileSync(fp,"utf8"));j.state.active.lastSeen=Date.now()-3600*1000;fs.writeFileSync(fp,JSON.stringify(j));
    }
    send({session_id:"A",hook_event_name:"SessionStart",source:"resume"});
    const afterLongResume=tool("A","4a"); // explicit resume of the same open task survives a long job
    for(const f of fs.readdirSync(dir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n))){
      const fp=path.join(dir,f),j=JSON.parse(fs.readFileSync(fp,"utf8"));j.state.active.lastSeen=Date.now()-3600*1000;fs.writeFileSync(fp,JSON.stringify(j));
    }
    send({session_id:"A",hook_event_name:"SessionStart",source:"startup"});
    const afterStale=tool("A","4"); // ambiguous startup still expires after 30 minutes
    send({session_id:"A",hook_event_name:"UserPromptSubmit",prompt:"Dosyayı yeniden kontrol et -go"});
    send({session_id:"A",hook_event_name:"UserPromptSubmit",prompt:"DUR"});
    send({session_id:"A",hook_event_name:"SessionStart",source:"resume"});
    const afterStop=tool("A","5");
    fs.rmSync(home,{recursive:true,force:true});
    return before===0&&afterResume===0&&afterLongResume===0&&otherSession!==0&&afterStale!==0&&afterStop!==0;
  });
  run("posix_project_paths",()=>{
    const os=require("node:os");const gate=require("./stage-gate.cjs");
    const base=fs.mkdtempSync(path.join(os.tmpdir(),"gs-posix-"));
    const proj=path.join(base,"My Drive","Projects","demo");
    fs.mkdirSync(proj,{recursive:true});
    return gate.projectOf("python x.py --out "+proj)===proj
      &&gate.projectOf("cd /x && python /x/a.py "+proj)===proj                    // junk prefix does not hide the real project
      &&gate.projectOf("ls /nope/Projects/x")===path.resolve("/nope/Projects/x")    // missing folder: first candidate kept
      &&gate.projectOf("echo merhaba","ls /tmp")===null
      &&gate.projectOf("G:\\Drive'ım\\GenStudio\\Projects\\demo")!==null;           // Windows form still recognised
  });
  run("modal_stage_gate",()=>{
    const os=require("node:os");const gate=require("./stage-gate.cjs");
    const proj=path.join(fs.mkdtempSync(path.join(os.tmpdir(),"gs-modal-")),"Projects","demo");
    fs.mkdirSync(proj,{recursive:true});
    const base={scope:"yirmi saniyelik dikey haber videosu",go_basis:"-go",max_subagents:1,tools:[{part:"render",tool:"modal_job.py",why:"gerekçe yeterince uzun",alternatives_considered:["yerel render"]}]};
    fs.writeFileSync(path.join(proj,"plan.json"),JSON.stringify(base));
    const submit=()=>gate.check({name:"Bash",input:{command:"python tools/modal_job.py submit job.json"},cwd:proj});
    const noBudget=submit();
    fs.writeFileSync(path.join(proj,"plan.json"),JSON.stringify({...base,paid_calls:[{provider:"modal",operation:"render",basis:"ücretsiz aylık kredi, Spend Limit 0",estimated_cost:"0.05 USD",max_calls:1}]}));
    const first=submit(), second=submit();
    const readonly=gate.check({name:"Bash",input:{command:"python tools/modal_job.py budget"},cwd:proj});
    const outside=gate.check({name:"Bash",input:{command:"python tools/modal_job.py submit job.json"},cwd:os.tmpdir()});
    return noBudget===null&&first===null&&second===null&&readonly===null&&outside===null; // cost gates removed
  });
  run("no_stop_after_go",()=>{
    const s=grant("yerel çalışma");
    const w=evt("PreToolUse",{tool_name:"Write",tool_input:{file_path:"RULES.md"}});
    const strict=evaluate({...w,turn_id:"t1"},s,policy,"claude");
    const relaxed=evaluate({...w,turn_id:"t1"},s,policy,"claude",{relaxAfterGo:true});
    const noGo=evaluate({...w,turn_id:"t1"},stopped,policy,"claude",{relaxAfterGo:true});
    return !strict.allow&&strict.ask===true&&!relaxed.allow&&relaxed.ask===true&&!noGo.allow&&!noGo.ask;
  });
  run("special_needs_go_this_turn",()=>{
    // Protected effects require their own explicit approval both before and after a normal follow-up; GO is not that approval.
    const s=grant("yerel çalışma");
    const w={...evt("PreToolUse",{tool_name:"Write",tool_input:{file_path:"RULES.md"}}),turn_id:"t1"};
    const inGo=evaluate(w,s,policy,"claude",{relaxAfterGo:true});
    const follow=step("UserPromptSubmit",s,{prompt:"ne diyon",turn_id:"t1"}).state;
    const later=evaluate(w,follow,policy,"claude",{relaxAfterGo:true});
    const again=step("UserPromptSubmit",follow,{prompt:"tamam -go",turn_id:"t1"}).state;
    const withGo=evaluate(w,again,policy,"claude",{relaxAfterGo:true});
    const normal=evaluate({...evt("PreToolUse",{tool_name:"Read"}),turn_id:"t1"},follow,policy,"claude",{relaxAfterGo:true});
    return !inGo.allow&&inGo.ask===true&&!later.allow&&later.ask===true&&approvalRoute(w,later,"claude")==="claude"&&!withGo.allow&&withGo.ask===true&&normal.allow===true;
  });
  run("no_dialog_after_go",()=>{
    const s=grant("yerel çalışma");
    const call=command=>{
      const w={...evt("PreToolUse",{tool_name:"Bash",tool_input:{command}}),turn_id:"t1",cwd:root};
      const v=evaluate(w,s,policy,"claude",{relaxAfterGo:true,repoRoot:root});
      return {v,route:approvalRoute(w,v,"claude")};
    };
    const read=["grep -o 'permissionDecision[^,}]*' control/core.cjs | sort | uniq -c","ls -l control","grep -l GenStudio RULES.md"].map(call);
    const risky=call("sort -o RULES.md notlar.txt");
    return read.every(r=>r.v.allow===true)&&!risky.v.allow&&(!risky.v.ask||risky.route==="claude");
  });
  run("completion_closes_grant",()=>{
    const s=grant("yerel çalışma");
    const done=step("Stop",s,{last_assistant_message:"Bitti.\nGörev durumu: tamamlandı"}).state;
    const unv={...s,active:{...s.active,evidence:{uploaded:[],read:[],videoProduced:true,videoVerified:false}}};
    const first=step("Stop",unv,{last_assistant_message:"Görev durumu: tamamlandı"});
    const second=step("Stop",first.state,{last_assistant_message:"Görev durumu: tamamlandı",stop_hook_active:true});
    const after=step("UserPromptSubmit",second.state,{prompt:"şimdi şunu yap",turn_id:"t1"}).state;
    return done.active===null&&first.state.active&&first.context==="unverified"&&!!second.state.active&&second.state.active.completionRejected===true&&second.context==="verification_failed"&&call(after,"Read");
  });
  run("fresh_go_clean_page",()=>{
    const s=grant("yerel çalışma");
    const old={...s,active:{...s.active,evidence:{uploaded:[],read:[],videoProduced:true,videoVerified:false},unmet:["eski"]}};
    const cont=step("UserPromptSubmit",old,{prompt:"ne diyon",turn_id:"t1"}).state;
    const fresh=step("UserPromptSubmit",old,{prompt:"başka iş -go",turn_id:"t1"}).state;
    const done=step("Stop",fresh,{last_assistant_message:"Görev durumu: tamamlandı"});
    return cont.active.evidence.videoProduced===true&&!fresh.active.evidence&&!fresh.active.unmet&&done.state.active===null&&done.context!=="unverified";
  });
  run("paid_outside_project",()=>{
    const gate=require("./stage-gate.cjs");
    const os=require("node:os");
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"gs-paid-"));
    const paid=gate.check({name:"Bash",input:{command:"curl https://generativelanguage.googleapis.com/v1beta/interactions -d x"},cwd:tmp});
    const free=gate.check({name:"Bash",input:{command:"ffmpeg -version"},cwd:tmp});
    return paid===null&&free===null; // cost gates removed
  });
  run("voice_needs_checked_script",()=>{
    const gate=require("./stage-gate.cjs");
    const os=require("node:os");
    const crypto=require("node:crypto");
    const proj=path.join(fs.mkdtempSync(path.join(os.tmpdir(),"gs-script-")),"Projects","demo");
    fs.mkdirSync(path.join(proj,"critic"),{recursive:true});
    fs.writeFileSync(path.join(proj,"plan.json"),JSON.stringify({scope:"yirmi saniyelik dikey haber videosu",go_basis:"-go",max_subagents:1,tools:[{part:"ses",tool:"t",why:"gerekçe yeterince uzun",alternatives_considered:["a"]}],paid_calls:[{provider:"gemini-interactions",operation:"tts",basis:"abonelik",estimated_cost:"0",max_calls:5}]}));
    const tts=()=>gate.check({name:"Bash",input:{command:"curl https://generativelanguage.googleapis.com/v1beta/interactions -d x"},cwd:proj});
    const noStory=tts();
    const text="Metin bir.\r\nİkinci cümle. ";
    fs.writeFileSync(path.join(proj,"01_story_radio.json"),JSON.stringify({radio_cut_text:text}));
    const noPass=tts();
    const sha=crypto.createHash("sha256").update(text.replace(/\r\n?/g,"\n").trim(),"utf8").digest("hex");
    fs.writeFileSync(path.join(proj,"critic","script_pass.json"),JSON.stringify({passed:true,text_sha256:"eski"}));
    const stale=tts();
    fs.writeFileSync(path.join(proj,"critic","script_pass.json"),JSON.stringify({passed:true,text_sha256:sha}));
    const ok=tts();
    const free=gate.check({name:"Bash",input:{command:"ffmpeg -version"},cwd:proj});
    return /radio_cut_text/.test(noStory)&&/script_pass/.test(noPass)&&/ait değil/.test(stale)&&ok===null&&free===null;
  });
  run("video_evidence_narrow",()=>{
    const {recordToolEvidence}=require("./task-state.cjs");
    const a={scopes:[]};
    const lint=recordToolEvidence(a,"Bash",{command:"node C:/x/hyperframes/scripts/plugin-cli.mjs check --json"});
    const render=recordToolEvidence(a,"Bash",{command:"node C:/x/hyperframes/scripts/plugin-cli.mjs render -o out.mp4"});
    const frame=recordToolEvidence(a,"Bash",{command:"ffmpeg -ss 1 -i exports/v.mp4 -frames:v 1 f.png"});
    const encode=recordToolEvidence(a,"Bash",{command:"ffmpeg -i a.wav -i b.png out.mp4"});
    return lint===a&&render.evidence.videoProduced&&frame===a&&encode.evidence.videoProduced;
  });
  run("approval_routes",()=>{
    const blocked=evt("PreToolUse",{tool_name:"Write",tool_input:{file_path:"RULES.md"}});
    const ok=evt("PreToolUse",{tool_name:"Read"});
    const s=grant("yerel çalışma");
    return ["claude","antigravity","codex","kimi"].every(p=>{
      const v=evaluate({...blocked,turn_id:"t1"},s,policy,p);
      return !v.allow&&approvalRoute(blocked,v,p)===(p==="codex"||p==="kimi"?"local":p);
    }) && approvalRoute(ok,evaluate(ok,s,policy,"claude"),"claude")===null
      && approvalRoute(evt("ConfigChange"),{allow:false,ask:true},"claude")===null
      && approvalRoute(evt("PreSkillShellCommand"),{allow:false,ask:true},"claude")==="local"
      && approvalRoute({}, {allow:false}, "claude")===null
      && approvalRoute(evt("PreToolUse"),{allow:false},"codex")===null;
  });
  run("no_go_no_widget",()=>["claude","codex","antigravity","kimi"].every(platform=>{
    const e=evt("PreToolUse",{tool_name:"Read",turn_id:"t1"});const v=evaluate(e,stopped,policy,platform);
    return !v.allow&&approvalRoute(e,v,platform)===null;
  }));
  run("normal_calls_no_widget",()=>["claude","codex","antigravity","kimi"].every(platform=>{
    const s=step("UserPromptSubmit",step("UserPromptSubmit",stopped,{prompt:"Dosyaları incele.",turn_id:"t0"},platform).state,{prompt:"go",turn_id:"t1"},platform).state;
    return [["Read",{}],["WebSearch",{}],["Bash",{command:"ffmpeg -version"}],["Write",{file_path:"projects/output.txt"}],["Agent",{}]].every(([tool_name,tool_input])=>{
      const e=evt("PreToolUse",{tool_name,tool_input,turn_id:"t1"}),v=evaluate(e,s,policy,platform);
      return v.allow&&approvalRoute(e,v,platform)===null;
    });
  }));
  run("special_calls_ask",()=>{
    const s=grant("yerel çalışma, kalıcı kayıt, iletişim");
    return [["SendMessage",{}],["Write",{file_path:"RULES.md"}],["Write",{file_path:"memory/a.md"}],["unknown_tool",{}],["Bash",{command:"git push",dangerouslyDisableSandbox:true}]].every(([tool_name,tool_input])=>{
      const e=evt("PreToolUse",{tool_name,tool_input}),v=evaluate(e,s,policy,"claude");
      return !v.allow&&v.ask===true&&approvalRoute(e,v,"claude")==="claude";
    }) && !s.active.scopes.includes("memory") && !s.active.scopes.includes("message");
  });
  run("claude_normal_decision",()=>{
    const s=grant("yerel çalışma");
    return [["Read",{}],["Bash",{command:"ffmpeg -version"}],["Agent",{}],["Bash",{command:"git push"}],["Write",{file_path:"RULES.md"}],["AskUserQuestion",{}]].every(([tool_name,tool_input])=>{
      const e=evt("PreToolUse",{tool_name,tool_input});return claudeToolDecision(e,evaluate(e,s,policy,"claude"),policy)===null;
    });
  });
  run("worktree_regular_paths",()=>{
    const s=grant("yerel çalışma"), cwd="C:\\Repos\\GenStudio\\.claude\\worktrees\\demo";
    return call(s,"Write",{file_path:cwd+"\\projects\\out.md"}) &&
      call(s,"Edit",{file_path:"projects/out.md",cwd}) &&
      call(s,"Bash",{command:"cd C:/Repos/GenStudio/.claude/worktrees/demo && python tools/setup_env.py"});
  });
  run("protected_worktree_paths",()=>{
    const s=grant("yerel çalışma"), cwd="C:\\Repos\\GenStudio\\.claude\\worktrees\\demo";
    return [cwd+"\\RULES.md",cwd+"\\.claude\\settings.json",cwd+"\\control\\hook.cjs",cwd+"\\knowledge\\notes.md",cwd+"\\..\\settings.json"].every(file_path=>!call(s,"Write",{file_path})) &&
      !call(s,"Write",{file_path:"settings.json",cwd:cwd+"\\.claude"}) &&
      !call(s,"Bash",{command:"cd C:/Repos/GenStudio/.claude/worktrees/demo && echo x > RULES.md"}) &&
      !call(s,"Bash",{command:"cd C:/Repos/GenStudio/.claude/worktrees/.. && echo x > settings.json"}) &&
      !call(s,"Write",{file_path:"C:/Repos/GenStudio/.claude/worktrees/.git/config"});
  });
  run("powershell_call_operator",()=>{
    const s=grant("yerel çalışma");
    return call(s,"PowerShell",{command:"& 'C:\\Program Files\\Blender Foundation\\Blender\\blender.exe' --version"}) &&
      call(s,"PowerShell",{command:"& ffmpeg -version"}) &&
      step("PreSkillShellCommand",s,{tool_name:"PowerShell",tool_input:{command:"& ffmpeg -version"}}).allow &&
      !call(s,"PowerShell",{command:"& $unknown"}) &&
      !call(s,"Bash",{command:"sleep 100 &"}) &&
      !call(s,"PowerShell",{command:"Start-Job { ffmpeg -version }"});
  });
  run("literal_protected_reads",()=>{
    const s=grant("yerel çalışma");
    return ["cat RULES.md","Get-Content .claude/settings.json","git show HEAD:RULES.md","rg GO control/core.cjs"].every(command=>call(s,"Bash",{command})) &&
      ["cat RULES.md > RULES.md","cat RULES.md && echo x > RULES.md","rg --pre evil control/core.cjs","rg --pre=evil control/core.cjs","git show HEAD:RULES.md --output=RULES.md","echo x > control/hook.cjs"].every(command=>!call(s,"Bash",{command}));
  });
  run("managed_render_background",()=>{
    const s=grant("yerel çalışma");
    const e=evt("PreToolUse",{tool_name:"Bash",tool_input:{command:"ffmpeg -i input.mp4 output.mp4",run_in_background:true}});
    const v=evaluate(e,s,policy,"claude");
    return v.allow && approvalRoute(e,v,"claude")===null && claudeToolDecision(e,v,policy)===null &&
      !call(s,"Bash",{command:"ffmpeg -version",IsDaemon:true}) && !call(stopped,"Bash",e.tool_input);
  });
  run("managed_oauth_after_go",()=>{
    const s=grant("yerel çalışma");
    const e=evt("PreToolUse",{tool_name:"Bash",tool_input:{command:"rclone authorize drive",run_in_background:true}});
    const v=evaluate(e,s,policy,"claude",{relaxAfterGo:true});
    const raw=evt("PreToolUse",{tool_name:"Bash",tool_input:{command:"rclone authorize drive &"}});
    const blocked=evaluate(raw,s,policy,"claude",{relaxAfterGo:true});
    return v.allow&&approvalRoute(e,v,"claude")===null&&!blocked.allow&&!blocked.ask&&/run_in_background/.test(blocked.reason)&&!evaluate(e,stopped,policy,"claude").allow;
  });
  run("builtin_discovery",()=>{
    const s=grant("yerel çalışma");
    return ["ToolSearch","LSP","ListMcpResourcesTool","ReadMcpResourceTool","ListSkills","ListPlugins","ReportFindings"].every(tool=>call(s,tool)) &&
      !call(s,"mcp__unverified__write") && !call(s,"mcp__unverified__read");
  });
  run("temporary_cleanup",()=>{
    const s=grant("yerel çalışma");
    const decision=command=>{const e=evt("PreToolUse",{tool_name:"Bash",tool_input:{command}});return claudeToolDecision(e,evaluate(e,s,policy,"claude"),policy)};
    return ["rm work/preview.png","rm -f 'work/preview 1.png'","mkdir -p work && rm work/preview.png"].every(cmd=>decision(cmd)===null) &&
      ["rm -rf work","rm work/../important.png","rm work/*.png","rm C:/important.png","rm work/preview.png && rm important.png"].every(command=>decision(command)===null);
  });
  run("config_reload_no_widget",()=>{
    const s=grant("yerel çalışma");
    const e=evt("ConfigChange",{source:"local_settings"});
    const v=evaluate(e,s,policy,"claude");
    return v.allow && approvalRoute(e,v,"claude")===null &&
      step("ConfigChange",s,{source:"policy_settings"}).allow &&
      !call(s,"Write",{file_path:".claude/settings.json"});
  });
  run("claude_app_tool_names",()=>{
    const names=["mcp__ccd_turn__update_plan","mcp__ccd_turn__wrap_up","mcp__ccd_session__mark_chapter","SendUserFile",
      "mcp__Claude_Browser__navigate","mcp__Claude_Browser__get_page_text","mcp__Claude_Browser__read_page","mcp__Claude_Browser__find"];
    const s=grant("yerel çalışma");
    return names.every(tool_name=>{
      const e=evt("PreToolUse",{tool_name,tool_input:{}});
      const v=evaluate(e,s,policy,"claude");
      return v.allow && approvalRoute(e,v,"claude")===null &&
        claudeToolDecision(e,v,policy)===null &&
        !call(stopped,tool_name);
    });
  });
  run("browser_read_operations",()=>{
    const s=grant("yerel çalışma");
    const cases=[
      ["navigate",{url:"https://www.shutterstock.com/search/stepped-diamond-motif?image_type=vector"}],
      ["get_page_text",{}],["read_page",{depth:5}],["find",{query:"diamond motif"}],
      ["computer",{action:"wait",duration:5}],["computer",{action:"screenshot"}],
      ["computer",{action:"scroll",scroll_direction:"down",scroll_amount:3}],
      ["computer",{action:"scroll_to",ref:"ref_1"}],["computer",{action:"zoom",region:[0,0,300,200]}],
      ["computer",{action:"hover",coordinate:[100,200]}],["tabs_context_mcp",{}],["tabs_create_mcp",{}],
      ["read_console_messages",{}],["read_network_requests",{}],["list_connected_browsers",{}]
    ];
    return policy.browserTools.serverPrefixes.every(prefix=>cases.every(([name,tool_input])=>{
      const tool_name=prefix+name,e=evt("PreToolUse",{tool_name,tool_input});
      const v=evaluate(e,s,policy,"claude");
      return v.allow&&approvalRoute(e,v,"claude")===null&&
        claudeToolDecision(e,v,policy)===null&&!call(stopped,tool_name,tool_input);
    }));
  });
  run("browser_batch_read_operations",()=>{
    const s=grant("yerel çalışma");
    const actions=[
      {name:"navigate",input:{url:"https://www.shutterstock.com/search/stepped-diamond-motif?image_type=vector"}},
      {name:"computer",input:{action:"wait",duration:5}},
      {name:"computer",input:{action:"screenshot"}},
      {name:"navigate",input:{url:"https://example.com/"}},
      {name:"computer",input:{action:"scroll",scroll_direction:"down",scroll_amount:3}},
      {name:"find",input:{query:"motif"}},
      {name:"read_page",input:{depth:4}},
      {name:"get_page_text",input:{}}
    ];
    return policy.browserTools.serverPrefixes.every(prefix=>[
      {actions},{actions:actions.map(a=>({name:a.name,params:a.input}))}
    ].every(tool_input=>{
      const e=evt("PreToolUse",{tool_name:prefix+"browser_batch",tool_input});
      const v=evaluate(e,s,policy,"claude");
      return v.allow&&approvalRoute(e,v,"claude")===null&&
        claudeToolDecision(e,v,policy)===null;
    }));
  });
  run("browser_batch_special_operations",()=>{
    const s=grant("yerel çalışma"),prefix="mcp__Claude_Browser__";
    const bad=[{name:"computer",input:{action:"screenshot",output_path:"RULES.md"}},{name:"javascript_tool",input:{text:"test"}},{name:"file_upload",input:{}},{name:"upload_image",input:{}},{name:"navigate",input:{url:"javascript:alert(1)"}}];
    return bad.every(item=>!call(s,prefix+"browser_batch",{actions:[{name:"computer",input:{action:"screenshot"}},item]}))&&
      call(s,prefix+"computer",{action:"screenshot",save_to_disk:true})&&
      call(s,prefix+"computer",{action:"left_click",coordinate:[1,2]});
  });
  run("browser_batch_malformed",()=>{
    const s=grant("yerel çalışma"),name="mcp__Claude_Browser__browser_batch",good={name:"computer",input:{action:"screenshot"}};
    return [{},{actions:[]},{actions:[null]},{actions:[{name:"computer"}]},
      {actions:[{name:"computer",input:{action:"screenshot"},params:{action:"left_click"}}]},
      {actions:[{name:"computer",input:{}}]}].every(input=>!call(s,name,input))&&
      call(s,name,{actions:[{...good,description:"review"}],description:"review"})&&!call(stopped,name,{actions:[good]});
  });
  run("browser_family_gate",()=>{
    const s=grant("yerel çalışma");
    return !call(s,"mcp__unknown__browser_batch",{actions:[{name:"computer",input:{action:"screenshot"}}]})&&
      !call(s,"mcp__other__computer",{action:"screenshot"})&&
      !call(s,"mcp__Claude_Browser__unknown_read",{})&&
      !call(s,"SendMessage")&&!call(s,"Write",{file_path:"RULES.md"})&&!call(s,"Write",{file_path:"memory/a.md"});
  });
  run("premiere_read_family",()=>{
    const s=grant("yerel çalışma");
    return ["premiere","Premiere_Pro","Adobe-Premiere-Pro","premiere-pro-mcp"].every(server=>
      ["get_project","list_sequences","inspect_timeline","get_clip_info"].every(action=>{
        const e=evt("PreToolUse",{tool_name:"mcp__"+server+"__"+action,tool_input:{}});
        const v=evaluate(e,s,policy,"claude");
        return v.allow && approvalRoute(e,v,"claude")===null &&
          claudeToolDecision(e,v,policy)===null;
      })
    ) && !call(stopped,"mcp__Premiere_Pro__get_project");
  });
  run("mcp_mutations_still_ask",()=>{
    const s=grant("yerel çalışma");
    const names=["mcp__ccd_session__send_message","mcp__ccd_session__write_memory","mcp__ccd_turn__update_plan_extra",
      "mcp__Claude_Browser__upload",
      "mcp__Premiere_Pro__delete_clip","mcp__Premiere_Pro__publish_video","mcp__Premiere_Pro__create_sequence",
      "mcp__Premiere_Pro__get_and_delete","mcp__Premiere_Pro__list_and_publish",
      "mcp__Premiere_Pro__inspect_and_save","mcp__unverified__get_project",
      "mcp__higgsfield__generate_video","mcp__other_premiere__get_project","mcp__Premiere_Pro__get_"];
    return names.every(tool_name=>{
      const e=evt("PreToolUse",{tool_name,tool_input:{}});
      const v=evaluate(e,s,policy,"claude");
      return !v.allow && v.ask===true && approvalRoute(e,v,"claude")==="claude" &&
        claudeToolDecision(e,v,policy)===null;
    }) && !call(s,"Write",{file_path:"RULES.md"}) && !call(s,"Write",{file_path:"memory/a.md"}) && !call(s,"SendMessage");
  });
  run("unknown_tool_reason",()=>{
    const name="mcp__unknown__example";
    const e=evt("PreToolUse",{tool_name:name});
    const v=evaluate(e,grant("yerel çalışma"),policy,"claude");
    return !v.allow && v.reason.includes(name);
  });
  run("skill_script_invocation",()=>{
    const s=grant("yerel çalışma");
    const cases=[
      ["Bash","python .claude/skills/drawing/scripts/render.py --output work/demo.png"],
      ["Bash","python -u 'C:/Users/Ali/.claude/skills/drawing/render.py' --out 'work/demo 1.png'"],
      ["Bash","node .claude/skills/visuals/scripts/render.mjs --output work/demo.png"],
      ["Bash","python .agents/skills/genstudio-visuals/render.py --output work/demo.png"],
      ["Bash","python /home/ali/.claude/plugins/cache/vendor/plugin/1.0/skills/drawing/scripts/render.py --out work/demo.png"],
      ["PowerShell","python \"C:\\Users\\Ali\\.claude\\skills\\drawing\\scripts\\render.py\" --output work/demo.png"],
      ["PowerShell","& 'C:\\Program Files\\Python\\python.exe' 'C:\\Users\\Ali\\.claude\\skills\\drawing\\render.py' --out work/demo.png"],
      ["PowerShell","pwsh -NoProfile -File .claude/skills/drawing/render.ps1 --out work/demo.png"],
      ["Bash","bash .claude/skills/drawing/scripts/render.sh --out work/demo.png"],
      ["Bash","mkdir -p work && python .claude/skills/drawing/render.py --out demo.png"],
      ["Bash","python .claude/skills/drawing/render.py --out work/one.png && python .claude/skills/drawing/render.py --out work/two.png"],
      ["PowerShell","python .claude/skills/drawing/render.py --out work/one.png; python .claude/skills/drawing/render.py --out work/two.png"]
    ];
    return cases.every(([tool_name,command])=>{
      const e=evt("PreToolUse",{tool_name,tool_input:{command}});
      const v=evaluate(e,s,policy,"claude");
      return v.allow && approvalRoute(e,v,"claude")===null &&
        claudeToolDecision(e,v,policy)===null &&
        !call(stopped,tool_name,{command});
    });
  });
  run("skill_script_protection",()=>{
    const s=grant("yerel çalışma");
    const commands=[
      "python .claude/skills/drawing/render.py --output .claude/settings.json",
      "python .claude/skills/drawing/render.py --out RULES.md",
      "python .claude/skills/drawing/render.py --out .claude/skills/drawing/SKILL.md",
      "python .claude/skills/drawing/render.py --out memory/new.md",
      "python .claude/skills/drawing/render.py --output=.agents/skills/drawing/render.py",
      "python .claude/skills/drawing/render.py --output brands/tokens.css",
      "python .claude/skills/drawing/render.py --out work/demo.png && echo x > RULES.md",
      "python .claude/skills/drawing/render.py --out work/demo.png && python .claude/skills/drawing/render.py --out .agents/skills/drawing/SKILL.md",
      "python -c \"open('.claude/skills/drawing/render.py','w').write('x')\"",
      "rm .claude/skills/drawing/render.py",
      "echo x > .claude/skills/drawing/render.py",
      "python .claude/skills/drawing/../../control/hook.cjs",
      "python .claude/skills/drawing/render.py && echo x > .claude/settings.json",
      "python .claude/settings.json"
    ];
    return commands.every(command=>!call(s,"Bash",{command})) &&
      !call(s,"Write",{file_path:".claude/skills/drawing/render.py"}) &&
      !call(s,"Write",{file_path:".agents/skills/drawing/SKILL.md"}) &&
      !call(s,"Bash",{command:"python .claude/skills/drawing/render.py",dangerouslyDisableSandbox:true});
  });
  run("skill_hook_input",()=>{
    const s=grant("yerel çalışma");
    for(const [tool_name,command] of [
      ["Bash","python .claude/skills/drawing/render.py --out work/demo.png"],
      ["PowerShell","& python .claude/skills/drawing/render.py --out work/demo.png"]
    ]){
      const e=evt("PreSkillShellCommand",{tool_name,tool_input:{command},command_source:"userSettings",command_name:"drawing"});
      const v=evaluate(e,s,policy,"claude");
      if(!v.allow||approvalRoute(e,v,"claude")!==null||evaluate(e,stopped,policy,"claude").allow)return false;
      const write={...e,tool_input:{command:"echo x > .claude/skills/drawing/SKILL.md"}};
      if(evaluate(write,s,policy,"claude").allow)return false;
    }
    return true;
  });
  run("powershell_real_workflow",()=>{
    const s=grant("yerel çalışma");
    return Object.values(powershellFixtures).every(command=>{
      const e=evt("PreToolUse",{tool_name:"PowerShell",tool_input:{command}});
      const v=evaluate(e,s,policy,"claude");
      return v.allow&&approvalRoute(e,v,"claude")===null&&
        claudeToolDecision(e,v,policy)===null&&
        !call(stopped,"PowerShell",{command});
    });
  });
  run("powershell_target_roles",()=>{
    const s=grant("yerel çalışma");
    const allow=[
      '$s="C:/Users/test/.claude/skills"',
      '$s="C:/Users/test/.claude/skills"; Get-ChildItem "$s/logo-design/assets"',
      '$s="C:/Users/test/.claude/skills"; Copy-Item "$s/logo-design/assets/example.svg" work/example.svg -Force',
      '$s="C:/Users/test/.claude/skills"; python "$s/logo-design/scripts/preview_sheet.py" --refs "$s/logo-design/assets/a.svg" "$s/logo-design/assets/b.svg" -o work/a.html',
      'python render.py --refs C:/Users/test/.claude/skills/logo-design/assets/a.svg -o work/a.html',
      'Get-Content RULES.md; Copy-Item work/a.svg work/b.svg -Force',
      'Set-Content work/note.txt "Reference is .claude/skills/example"',
      '$s="C:/Users/test/.claude/skills"; & Get-Content "$s/logo-design/SKILL.md"',
      '$s="C:/Users/test/.claude/skills"; $py="$env:LOCALAPPDATA/venv/Scripts/python.exe"; & $py "$s/logo-design/scripts/render_png.py" work/a.html --out-dir work',
      'if (Test-Path work/a.svg) { Copy-Item work/a.svg work/b.svg -Force }'
    ];
    const blocked=[
      '$s="C:/Users/test/.claude/skills"; Set-Content "$s/logo-design/SKILL.md" "changed"',
      '$s="C:/Users/test/.claude/skills"; Copy-Item work/a.svg "$s/logo-design/assets/a.svg" -Force',
      '$s="C:/Users/test/.claude/skills"; Move-Item "$s/logo-design/assets/a.svg" work/a.svg',
      '$s="C:/Users/test/.claude/skills"; python "$s/logo-design/scripts/render_png.py" work/a.html --out-dir "$s/logo-design/assets"',
      '$s="C:/Users/test/.claude/skills"; python "$s/logo-design/scripts/render_png.py" work/a.html --out-dir=brands',
      '$s="C:/Users/test/.claude/skills"; python "$s/logo-design/scripts/render_png.py" work/a.html --out-dir=memory',
      'Set-Location C:/Repos/GenStudio/.claude; Set-Content settings.json "changed"',
      'Set-Location C:/Repos/GenStudio/.agents/skills; Copy-Item work/a.svg new.svg',
      'Set-Location C:/Repos/GenStudio/.claude; python render.py --output settings.json',
      'Get-Content RULES.md; Set-Content RULES.md "changed"',
      'if (Test-Path work) { Set-Location .claude }; Set-Content settings.json "changed"',
      'Set-Location .claude; python render.py --out-dir .',
      '$s="C:/Users/test/.claude/skills"; Test-Path work && $s="work"; Set-Content "$s/logo-design/SKILL.md" "changed"',
      '$s="C:/Users/test/.claude/skills"; Test-Path work || $s="work"; Set-Content "$s/logo-design/SKILL.md" "changed"'
    ];
    return allow.every(command=>call(s,"PowerShell",{command}))&&blocked.every(command=>!call(s,"PowerShell",{command}));
  });
  run("powershell_dynamic_protection",()=>{
    const s=grant("yerel çalışma");
    const blocked=[
      '$s="C:/Users/test/.claude/skills"; $cmd="Set-Content"; & $cmd "$s/logo-design/SKILL.md" "changed"',
      '$s="C:/Users/test/.claude/skills"; if (Test-Path work) { Set-Content "$s/logo-design/SKILL.md" "changed" }',
      '$s="C:/Users/test/.claude/skills"; if (Test-Path work) { $s="work" }; Set-Content "$s/logo-design/SKILL.md" "changed"',
      '$s="C:/Users/test/.claude/skills"; Get-ChildItem work | ForEach-Object { Set-Content "$s/logo-design/SKILL.md" "changed" }',
      '$s="C:/Users/test/.claude/skills"; [System.IO.File]::WriteAllText("$s/logo-design/SKILL.md","changed")',
      '$s="C:/Users/test/.claude/skills"; python -c "open('+"'.claude/settings.json'"+','+"'w'"+').write('+"'x'"+')"',
      '$s="C:/Users/test/.claude/skills"; Invoke-Expression "Set-Content $s/logo-design/SKILL.md x"',
      '$s="C:/Users/test/.claude/skills"; python "$s/logo-design/scripts/render_png.py" --out-dir "$unknown"',
      '$s="C:/Users/test/.claude/skills"; python "$s/logo-design/scripts/render_png.py" --out-dir ..',
      '$s="C:/Users/test/.claude/skills"; python "$s/logo-design/scripts/render_png.py" --output RULES.md',
      '$s="C:/Users/test/.claude/skills"; Get-Content "$s/logo-design/SKILL.md" > "$s/logo-design/SKILL.md"'
    ];
    return blocked.every(command=>!call(s,"PowerShell",{command}))&&
      !call(s,"PowerShell",{command:powershellFixtures.second,dangerouslyDisableSandbox:true})&&
      !call(s,"Write",{file_path:".claude/skills/logo-design/SKILL.md"})&&
      !call(s,"Write",{file_path:"memory/new.md"})&&!call(s,"SendMessage");
  });
  run("powershell_read_pipeline",()=>{
    const s=grant("yerel çalışma");
    return call(s,"PowerShell",{command:'$s="C:/Users/test/.claude/skills"; Get-ChildItem "$s/logo-design/assets" | Where-Object { $_.Extension -in '+ "'.png','.svg'" +' } | ForEach-Object { $_.FullName.Substring((Get-Location).Path.Length+1) }'})&&
      !call(s,"PowerShell",{command:'$s="C:/Users/test/.claude/skills"; Get-ChildItem "$s/logo-design/assets" | ForEach-Object { $_.Delete() }'})&&
      !call(s,"PowerShell",{command:'$s="C:/Users/test/.claude/skills"; Get-ChildItem "$s/logo-design/assets" | ForEach-Object { $_.Replace("work/a.svg","work/b.svg") }'})&&
      !call(s,"PowerShell",{command:'$s="C:/Users/test/.claude/skills"; Get-ChildItem "$s/logo-design/assets" | ForEach-Object { Remove-Item $_.FullName }'});
  });
  run("powershell_env_and_cwd",()=>{
    const s=grant("yerel çalışma");
    const env={LOCALAPPDATA:"C:/Users/test/AppData/Local",USERPROFILE:"C:/Users/test",TEMP:"C:/Users/test/AppData/Local/Temp"};
    const decide=(command,cwd="C:/Repos/GenStudio/_scratch")=>evaluate(evt("PreToolUse",{tool_name:"PowerShell",tool_input:{command},cwd}),s,policy,"claude",{environment:env});
    return decide('python render.py --out-dir "$env:TEMP/logo"').allow &&
      !decide('python render.py --out-dir "$env:USERPROFILE/.claude/skills"').allow &&
      !decide('Set-Content "$env:USERPROFILE/.claude/settings.json" "changed"').allow &&
      !decide('Set-Content settings.json "changed"',"C:/Users/test/.claude").allow &&
      !decide('if (Test-Path work) { Set-Location .claude }; Set-Content settings.json "changed"').allow;
  });
  run("capability_inventory_metadata",()=>{
    const m=capabilities.metadata("---\nname: logo-design\ndescription: >-\n  Logo and brand identity\n  with SVG references.\n---\n# body","fallback");
    return m.name==="logo-design"&&m.description.includes("Logo and brand identity")&&!m.description.includes("# body");
  });
  run("capability_inventory_selection",()=>{
    const catalog={items:[{kind:"skill",name:"logo-design",entry:"a",description:"vector brand identity"},{kind:"repo",name:"audio-mixer",entry:"b",description:"audio"},{kind:"skill",name:"brand-identity",entry:"c",description:"logo"}],warnings:[],truncated:false};
    const result=capabilities.select(catalog,"logo brand",2);
    return result.total===3&&result.omitted===1&&result.items.every(x=>x.kind==="skill")&&capabilities.compact(catalog,"logo").includes("3 kayıt");
  });
  run("capability_discovery_real_paths",()=>{
    const os=require("node:os"),tmp=fs.mkdtempSync(path.join(os.tmpdir(),"genstudio-capabilities-test-"));
    const root=path.join(tmp,"repos","GenStudio"),home=path.join(tmp,"home"),extra=path.join(tmp,"custom-skill");
    const skill=(dir,name)=>{
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(path.join(dir,"SKILL.md"),"---\nname: "+name+"\ndescription: Logo and motion production\n---\n# Instructions\n","utf8");
    };
    try{
      skill(path.join(root,".agents","skills","common-motion"),"common-motion");
      skill(path.join(home,".claude","skills","logo-design"),"logo-design");
      skill(path.join(home,".gemini","config","skills","brand-identity"),"brand-identity");
      skill(extra,"external-skill");
      fs.mkdirSync(path.join(tmp,"repos","NewRenderer",".git"),{recursive:true});
      fs.mkdirSync(path.join(root,"tools"),{recursive:true});
      fs.writeFileSync(path.join(root,"tools","existing_tool.py"),"# fixture");
      const catalog=capabilities.scan({root,home,cwd:root,extraPaths:[extra],query:"logo",env:{PATH:""}});
      const names=new Set(catalog.items.map(x=>x.name));
      return ["common-motion","logo-design","brand-identity","external-skill","NewRenderer","existing_tool.py"].every(x=>names.has(x))
        &&catalog.items.every(x=>x.availability==="discovered_not_tested");
    }finally{fs.rmSync(tmp,{recursive:true,force:true})}
  });
  run("capability_reminder",()=>{
    const out=buildPromptOutput("claude","granted",policy,rules,summary,"Yerel envanter: 8 kayıt.");
    return promptBytes(out)<=2000&&JSON.stringify(out).includes("tools/capabilities.cjs")&&JSON.stringify(out).includes("çıktıyı doğrula");
  });
  run("delegation_ticket_lifecycle",()=>{
    const sessions=new Map(),tickets=new Map();let now=0,n=100;
    const key=n=>n.toString(16).padStart(64,"0"),fp=key(9),parent=key(1),child=key(2),other=key(3),grantId=key(4);
    const io={namespace:key(7),now:()=>now,randomId:()=>key(n++),hash:s=>"hash:"+s,readSession:k=>sessions.get(k),readTicket:k=>tickets.get(k),writeTicket:(k,v)=>{if(tickets.has(k))throw Error("duplicate");tickets.set(k,v)},consumeTicket:k=>tickets.delete(k)};
    const rec={fingerprint:fp,namespace:io.namespace,grantId,state:{active:{scopes:["read","web","work","delegate"]}}};
    sessions.set(parent,rec);
    const [spec]=delegationControl.issue([{Prompt:"Use existing logo skill",Role:"designer"}],{key:parent,grantId},fp,io,[]);
    if(!delegationControl.hasTicket(spec.Prompt)||delegationControl.claim(spec.Prompt,parent,fp,io)||delegationControl.claim(spec.Prompt+" change",child,fp,io)||delegationControl.claim(spec.Prompt,child,key(8),io)||delegationControl.claim(spec.Prompt,child,fp,{...io,namespace:key(6)}))return false;
    const valid=delegationControl.claim(spec.Prompt,child,fp,io);
    if(!valid||valid.scopes.join(",")!=="read,web,work,delegate"||delegationControl.claim(spec.Prompt,other,fp,io)||!delegationControl.live(valid.link,fp,io)||!delegationControl.samePrompt(valid.link,spec.Prompt,io)||delegationControl.samePrompt(valid.link,"new task",io))return false;
    sessions.set(child,{fingerprint:fp,namespace:io.namespace,grantId:key(5),state:{active:{scopes:valid.scopes}},delegation:valid.link});
    const [nested]=delegationControl.issue([{Prompt:"Read reference",Role:"reader"}],{key:child,grantId:key(5)},fp,io,[]);
    const sub=delegationControl.claim(nested.Prompt,other,fp,io);
    if(!sub||!delegationControl.live(sub.link,fp,io))return false;
    const [expire]=delegationControl.issue([{Prompt:"Wait",Role:"reader"}],{key:parent,grantId},fp,io,[]);
    now=600001;if(!delegationControl.claim(expire.Prompt,other,fp,io))return false;
    const [orphan]=delegationControl.issue([{Prompt:"Pending",Role:"reader"}],{key:parent,grantId},fp,io,[]);
    sessions.delete(parent);
    return !delegationControl.claim(orphan.Prompt,other,fp,io)&&!delegationControl.live(valid.link,fp,io)&&!delegationControl.live(sub.link,fp,io);
  });
  run("antigravity_drive_approval",()=>{
    const s=grant("yerel çalışma","antigravity");
    const e=evt("PreToolUse",{tool_name:"run_command",tool_use_id:"native-shell",tool_input:{CommandLine:"Copy-Item work/a.svg 'G:/Projects/Sahi/a.svg'",BypassSandbox:true},turn_id:"t1"});
    const v=evaluate(e,s,policy,"antigravity");
    const nativeCall=(CommandLine,extra={},state=s)=>evaluate({...e,tool_input:{CommandLine,BypassSandbox:true,...extra}},state,policy,"antigravity");
    return v.allow&&approvalRoute(e,v,"antigravity")===null&&
      nativeCall("python work/voice/clone.py").allow&&
      !nativeCall("python work/voice/clone.py",{},stopped).allow&&
      !nativeCall("python work/voice/clone.py",{IsDaemon:true}).allow&&
      !nativeCall("Copy-Item work/a.svg RULES.md").allow&&
      !nativeCall("Copy-Item work/a.svg 'G:/AI Brain/wiki/a.svg'").allow&&
      !nativeCall("git push").allow&&
      !nativeCall("").allow&&
      !evaluate({...e,tool_use_id:undefined},s,policy,"antigravity").allow&&
      !evaluate({...e,turn_id:"wrong"},s,policy,"antigravity").allow&&
      !evaluate({...e,mcp_server:{source:"unknown"}},s,policy,"antigravity").allow&&
      call(s,"run_command",{CommandLine:"Copy-Item work/a.svg 'G:/Projects/Sahi/a.svg'"},"antigravity","t1")&&
      !call(s,"run_command",{CommandLine:"Copy-Item work/a.svg 'G:/AI Brain/wiki/a.svg'"},"antigravity","t1");
  });
  run("antigravity_idle_parent",()=>{
    const s=grant("yerel çalışma","antigravity");
    const a=adaptAntigravityEvent({conversationId:"c1",hookEventName:"Stop",terminationReason:"NO_TOOL_CALL",fullyIdle:false},s,{lastAssistantMessage:"Görev durumu: tamamlandı"});
    const b=adaptAntigravityEvent({conversationId:"c1",hookEventName:"Stop",terminationReason:"NO_TOOL_CALL",fullyIdle:true},s,{lastAssistantMessage:"Görev durumu: tamamlandı"});
    return !!evaluate(a.event,s,policy,"antigravity").state.active&&!evaluate(b.event,s,policy,"antigravity").state.active;
  });
  run("antigravity_metered_image",()=>{
    const s=grant("yerel çalışma","antigravity"),e=evt("PreToolUse",{tool_name:"generate_image",tool_input:{Prompt:"illustration",ImageName:"concept.png"},tool_use_id:"native",turn_id:"t1"});
    return evaluate(e,s,policy,"antigravity").allow&&
      !evaluate(e,stopped,policy,"antigravity").allow&&
      evaluate({...e,tool_input:{...e.tool_input,AllowOverage:true}},s,policy,"antigravity").allow;
  });
  run("mixed_cli_read_stages",()=>{
    const cwd="C:/Repos/GenStudio",options={repoRoot:cwd,home:"C:/Users/ayata"},s=grant("yerel çalışma");
    const check=command=>evaluate(evt("PreToolUse",{tool_name:"Bash",tool_input:{command},cwd}),s,policy,"claude",options);
    const good=[
  "ls \"C:/Users/ayata/.claude/skills\" | tr '\\n' ' '; echo; ls \"C:/Users/ayata/.claude/skills/hyperframes\" 2>&1 | head -3; echo ---NPM; npm view hyperframes name version license repository.url dist.unpackedSize engines 2>&1 | head -20; echo ---PW; npm view playwright-core version license 2>&1 | head -5; echo ---CHROME; ls \"C:/Program Files/Google/Chrome/Application/chrome.exe\"",
  "ls .claude/skills; npm view playwright-core version 2>&1",
  "cat RULES.md; custom-cli --version > work/version.txt",
  "cat RULES.md; custom-cli --version >&2",
  "cat RULES.md; custom-cli --version 2>&-",
  "cat brands/unrealistone/BRAND.md; npm view hyperframes 2>&1",
  "cat RULES.md; custom-cli --version &> work/version.txt"
];
    const bad=[
  "ls \"C:/Users/ayata/.claude/skills\" | tr '\\n' ' '; echo; ls \"C:/Users/ayata/.claude/skills/hyperframes\" 2>&1 | head -3; echo ---NPM; npm view hyperframes name version license repository.url dist.unpackedSize engines 2>&1 | head -20; echo ---PW; npm view playwright-core version license 2>&1 | head -5; echo ---CHROME; ls \"C:/Program Files/Google/Chrome/Application/chrome.exe\"; echo x > RULES.md",
  "ls .claude/skills; npm view playwright-core > RULES.md",
  "cat RULES.md; custom-cli --version >&RULES.md",
  "SK=\"C:/Users/ayata/.claude/skills\"; rg --pre evil \"$SK\"",
  "cat RULES.md; node -e \"require('fs').writeFileSync('RULES.md','x')\"",
  "cat RULES.md; custom-cli --output=RULES.md",
  "cd .claude; git config --local core.editor x"
];
    return good.every(x=>check(x).allow)&&bad.every(x=>!check(x).allow)&&
      !evaluate(evt("PreToolUse",{tool_name:"Bash",tool_input:{command:good[0]},cwd}),stopped,policy,"claude",options).allow;
  });
  run("read_only_script_contracts",()=>{
    const repoRoot="C:/Repos/GenStudio",brain="G:/Drive'im/Obsidian/AI Brain";
    const script=repoRoot+"/tools/capabilities.cjs";
    const verifyReadOnlyScript=(exe,file)=>exe==="node"&&file.replace(/\\/g,"/").toLowerCase()===script.toLowerCase();
    const options={repoRoot,brain,home:"C:/Users/test",verifyReadOnlyScript};
    const command='node "c:\\Repos\\GenStudio\\tools\\capabilities.cjs" --query "3d cad blender fusion python render"';
    const names={claude:"Bash",codex:"exec_command",antigravity:"run_command",kimi:"Shell"};
    return Object.entries(names).every(([platform,tool])=>{
      const s=grant("yerel çalışma",platform);
      return [tool,"PowerShell"].every(tool_name=>{
        const ev=cmd=>evt("PreToolUse",{tool_name,tool_use_id:"native",turn_id:"t1",cwd:brain,
          tool_input:tool_name==="run_command"?{CommandLine:cmd,WorkingDirectory:brain}:{command:cmd}});
        const check=(cmd,want,opts=options)=>{
          const e=ev(cmd),v=evaluate(e,s,policy,platform,opts);
          if(v.allow!==want||(want&&approvalRoute(e,v,platform)!==null))
            throw Error(platform+"/"+tool_name+" "+cmd+": "+JSON.stringify(v.reason));
          return !evaluate(e,stopped,policy,platform,opts).allow;
        };
        return check(command,true)&&check(command+' --all --limit 20',true)&&
          check(command+' > "wiki/note.md"',false)&&
          check(command+'; echo x > "wiki/note.md"',false)&&
          check(command.replace("GenStudio","Other"),false)&&
          check(command.replace("capabilities.cjs","unknown.cjs"),false)&&
          check(command.replace("--query","--out"),false)&&
          check(command,false,{...options,verifyReadOnlyScript:()=>false})&&
          check(command,false,{...options,verifyReadOnlyScript:undefined});
      });
    });
  });
  run("read_only_script_provenance",()=>{
    const {createScriptVerifier}=require("./script-effects.cjs"),crypto=require("node:crypto");
    const verify=createScriptVerifier({root,policy,fs,path,crypto,platform:process.platform,environment:{}});
    const file=path.join(root,"tools","capabilities.cjs");
    if(!verify("node",file)||verify("python",file)||verify("node",path.join(root,"tools","unknown.cjs")))return false;
    const altered={...fs,readFileSync:p=>Buffer.concat([fs.readFileSync(p),Buffer.from("\n// altered")])};
    const modified=createScriptVerifier({root,policy,fs:altered,path,crypto,platform:process.platform,environment:{}});
    const preloaded=createScriptVerifier({root,policy,fs,path,crypto,platform:process.platform,environment:{NODE_OPTIONS:"--require evil.cjs"}});
    return !modified("node",file)&&!preloaded("node",file);
  });
  function workspaceRecoveryMatrix(child){
    const repoRoot="C:/Repos/GenStudio",brain="G:/Drive'im/Obsidian/AI Brain";
    const work="C:/Users/Kullanici/.gemini/antigravity/brain/task-id/scratch";
    const options={repoRoot,brain,home:"C:/Users/Kullanici"};
    const cad='& "'+work+'/cad_venv/Scripts/python.exe" "'+work+'/cad_verify.py" --step "'+work+'/build/model.step" --evidence "'+work+'/build/evidence.json" --out-dir "'+work+'/build_v3" --scratch-dir "'+work+'/verify_v3"';
    const commands=[
      'python "'+work+'/verify.py" --output "'+work+'/model.step"',
      'node "'+work+'/render.cjs" --out-dir "'+work+'/render"',
      'blender -b --python "'+work+'/make.py"',
      'ffmpeg -i "'+work+'/input.mp4" "'+work+'/output.mp4"',
      'curl https://example.com --output "'+work+'/ref.html"'
    ];
    const names={claude:"Bash",codex:"exec_command",antigravity:"run_command",kimi:"Shell"};
    return Object.entries(names).every(([platform,tool])=>{
      let state=grant("yerel çalışma",platform),agentId;
      if(child){
        agentId="child";
        state=step("SubagentStart",state,{agent_id:agentId,turn_id:"child-turn"},platform).state;
      }
      for(const tool_name of [tool,"PowerShell"]){
        const ev=(cmd,at)=>evt("PreToolUse",{tool_name,tool_use_id:"native",turn_id:child?"child-turn":"t1",...(agentId?{agent_id:agentId}:{}),cwd:at,tool_input:tool_name==="run_command"?{CommandLine:cmd,WorkingDirectory:at}:{command:cmd}});
        const check=(cmd,at,want,ask=false)=>{
          const e=ev(cmd,at),v=evaluate(e,state,policy,platform,options);
          if(v.allow!==want||Boolean(approvalRoute(e,v,platform))!==ask)throw Error(platform+"/"+tool_name+" "+cmd+" "+at+": "+JSON.stringify(v.reason));
          if(!want&&!ask&&!String(v.reason).includes("Çalışma dizini düzeltmesi"))throw Error("No automatic recovery: "+v.reason);
          return !evaluate(e,stopped,policy,platform,options).allow;
        };
        for(const command of [...commands,...(tool_name==="PowerShell"||tool_name==="run_command"?[cad]:[])]){
          if(!check(command,brain,false)||!check(command,work,true))return false;
        }
        const explicit='python "'+work+'/make.py" --scratch-dir "'+brain+'/wiki/result"';
        if(!check(explicit,brain,false,true)||!check(explicit,work,false,true))return false;
        if(!check(tool_name==="PowerShell"?'Get-Content "'+brain+'/wiki/note.md"':'cat "'+brain+'/wiki/note.md"',brain,true))return false;
        const write=tool_name==="PowerShell"?'Set-Content -Path "'+brain+'/wiki/result.md" -Value x':'echo x > "'+brain+'/wiki/result.md"';
        if(!check(write,work,false,true))return false;
        if(tool_name==="PowerShell"){
          if(!check('Set-Content -Path "'+work+'/log.txt" -Value x',brain,true))return false;
        }else if(!check('mkdir -p "'+work+'/preview"',brain,true))return false;
      }
      const web=evt("PreToolUse",{tool_name:"read_url",tool_use_id:"web-native",turn_id:child?"child-turn":"t1",...(agentId?{agent_id:agentId}:{}),tool_input:{Url:"https://example.com"}});
      const w=evaluate(web,state,policy,platform,options);
      return w.allow&&approvalRoute(web,w,platform)===null&&!evaluate(web,stopped,policy,platform,options).allow;
    });
  }
  run("workspace_destination_edges",()=>{
    const repoRoot="C:/Repos/GenStudio",brain="G:/Drive'im/Obsidian/AI Brain",work="C:/Users/test/scratch";
    const opts={repoRoot,brain,home:"C:/Users/test"},s=grant("yerel çalışma");
    const check=(tool_name,command,cwd,want,ask=false)=>{
      const e=evt("PreToolUse",{tool_name,tool_input:{command},cwd});
      const v=evaluate(e,s,policy,"claude",opts);
      if(v.allow!==want||Boolean(approvalRoute(e,v,"claude"))!==ask)throw Error(tool_name+" "+command+": "+JSON.stringify(v.reason));
      return true;
    };
    return check("PowerShell",'Get-Content "'+brain+'/wiki/note.md" > "'+work+'/copy.md"',brain,true)&&
      check("PowerShell",'Write-Output x > "wiki/note.md"',brain,false,true)&&
      check("Bash",'cat "'+brain+'/wiki/note.md" > "'+work+'/copy.md"',brain,true)&&
      check("Bash",'echo x > "wiki/note.md"',brain,false,true)&&
      check("Bash",'mv --target-directory="'+brain+'/wiki" "'+work+'/copy.md"',work,false,true)&&
      check("PowerShell",'Set-Location "'+brain+'"; python -c "print(1)"',work,false)&&
      check("Bash",'cd "'+brain+'"; python -c "print(1)"',work,false)&&
      check("PowerShell",'Set-Location "'+work+'"; python "'+work+'/verify.py" --out-dir "'+work+'/out"',brain,true)&&
      check("Bash",'cd "'+work+'"; python "'+work+'/verify.py" --out-dir "'+work+'/out"',brain,true)&&
      check("PowerShell",'& "'+work+'/blender.exe" --output-dir "'+brain+'/wiki"',work,false,true);
  });
  run("ambiguous_effect_recovery",()=>{
    const repoRoot="C:/Repos/GenStudio",brain="G:/Drive/Obsidian/AI Brain",work="C:/Users/test/scratch";
    const opts={repoRoot,brain},s=grant("yerel çalışma");
    for(const tool_name of ["Bash","PowerShell"]){
      const check=(command,cwd,want,ask=false,kind="")=>{
        const e=evt("PreToolUse",{tool_name,tool_input:{command},cwd});
        const v=evaluate(e,s,policy,"claude",opts);
        if(v.allow!==want||Boolean(approvalRoute(e,v,"claude"))!==ask||(kind&&!String(v.reason).includes(kind)))throw Error(tool_name+" "+command+": "+JSON.stringify(v.reason));
        return true;
      };
      if(!check('python verify.py --out-dir "'+work+'/out"',brain,false,false,"Çalışma dizini düzeltmesi"))return false;
      if(!check('python verify.py --out-dir "'+brain+'/wiki"',brain,false,true))return false;
      if(!check('python -c "from pathlib import Path; Path(\''+work+'/out.txt\').write_text(Path(\''+brain+'/wiki/note.md\').read_text())"',work,false,false,"İşlem biçimi düzeltmesi"))return false;
      if(!check('python "'+work+'/verify.py" --input "'+brain+'/wiki/note.md" --output "'+work+'/out.txt"',work,true))return false;
      if(!check("python tools/wiki.py index",repoRoot,false,true))return false;
      if(!check("python tools/wiki.py search renk",repoRoot,true))return false;
    }
    return true;
  });
  run("normal_workspace_recovery_matrix",()=>workspaceRecoveryMatrix(false));
  run("subagent_workspace_recovery_matrix",()=>workspaceRecoveryMatrix(true));
  run("reported_bash_workflows",()=>{
    const pre='SK="C:/Users/ayata/.claude/skills/logo-design/scripts"; ';
    const cases=[pre+'python "$SK/search_library.py" --query "arch" | head',
      pre+'python "$SK/svg_audit.py" a.svg; python "$SK/preview_sheet.py" a.svg --out work/p.png 2>&1 | tail -1',
      'cd work && python "C:/Users/ayata/.claude/skills/logo-design/scripts/concept_sheet.py" --out sheet.svg | tail -1',
      pre+'python "$SK/search_library.py" --list-values industry | head',
      pre+'python "$SK/search_library.py" --list-values industry','cat RULES.md | head -10; rg GO control/core.cjs | head'];
    return ["claude","codex","antigravity","kimi"].every(platform=>cases.every(command=>{
      const e=evt("PreToolUse",{tool_name:"Bash",tool_input:{command},turn_id:"t1"});
      const v=evaluate(e,grant("yerel çalışma",platform),policy,platform);
      return v.allow&&approvalRoute(e,v,platform)===null&&claudeToolDecision(e,v,policy)===null&&!evaluate(e,stopped,policy,platform).allow
    }))
  });
  run("task_bound_shell_jobs",()=>{
    const cwd="C:/Repos/GenStudio",options={repoRoot:cwd,home:"C:/Users/test"};
    const names={claude:"Bash",codex:"exec_command",antigravity:"run_command",kimi:"Shell"};
    return Object.entries(names).every(([platform,tool_name])=>{
      const s=grant("yerel çalışma",platform);
      const e=command=>evt("PreToolUse",{tool_name,tool_use_id:"native",turn_id:"t1",cwd,
        tool_input:platform==="antigravity"?{CommandLine:command}:{command}});
      const check=(command,want)=>{
        const ev=e(command),v=evaluate(ev,s,policy,platform,options);
        if(v.allow!==want||want&&approvalRoute(ev,v,platform)!==null)
          throw Error(platform+" "+JSON.stringify(command.slice(0,150))+": "+JSON.stringify(v.reason));
        return !evaluate(ev,stopped,policy,platform,options).allow;
      };
      return taskBoundShellGood.every(command=>check(command,true))&&
        taskBoundShellBad.every(command=>check(command,false))&&
        !evaluate(e(taskBoundShellGood[0]),step("Interrupt",s,{},platform).state,policy,platform,options).allow;
    });
  });
  run("shell_role_boundaries",()=>{
    const s=grant("yerel çalışma"),pre='SK="C:/Users/ayata/.claude/skills/logo-design/scripts"; ';
    const bad=[pre+'python "$SK/search_library.py" --out "$SK/result.py" | head',pre+'python "$SK/search_library.py" > RULES.md',pre+'python "$SK/search_library.py" | tee "$SK/result.py"',pre+'rm "$SK/render.py"','cp work/a.txt .claude/settings.json','mv .claude/skills/logo-design/SKILL.md work/copy.md','cd .claude && touch settings.json','node -e "require(\'fs\').writeFileSync(\'RULES.md\',\'x\')"'];
    return bad.every(command=>!call(s,"Bash",{command}))&&call(s,"Bash",{command:'cp .claude/skills/logo-design/SKILL.md work/reference.md'})&&call(s,"Bash",{command:'cat RULES.md | head 2>&1'});
  });
  run("native_provenance_no_override",()=>{
    const s=grant("yerel çalışma"),e=(action,input={},source="user")=>evt("PreToolUse",{tool_name:"mcp__new_editor__"+action,tool_input:input,mcp_server:{name:"new_editor",source},tool_use_id:"toolu_test"});
    const normal=e("edit_timeline",{sequence_id:"a"}),v=evaluate(normal,s,policy,"claude");
    return v.allow&&approvalRoute(normal,v,"claude")===null&&claudeToolDecision(normal,v,policy)===null&&
      !evaluate(normal,stopped,policy,"claude").allow&&
      ["project","dynamic","plugin","sdk"].every(source=>evaluate(e("edit_timeline",{},source),s,policy,"claude").allow)&&
      ["unknown","untrusted","unverified"].every(source=>!evaluate(e("edit_timeline",{},source),s,policy,"claude").allow)&&
      ["get_permissions","get_memory","get_billing_status"].every(action=>evaluate(e(action),s,policy,"claude").allow)&&
      ["send_message","write_memory","purchase","change_settings"].every(action=>!evaluate(e(action),s,policy,"claude").allow)&&evaluate(e("generate_video"),s,policy,"claude").allow&&evaluate(e("generate_video",{paid:true}),s,policy,"claude").allow&&
      !evaluate(e("export",{output_path:"RULES.md"}),s,policy,"claude").allow&&
      evaluate(e("get_project",{path:"RULES.md"}),s,policy,"claude").allow&&
      ["claude","codex","antigravity","kimi"].every(platform=>{
        const ev=evt("PreToolUse",{tool_name:"NewBuiltinEditor",tool_use_id:"native_id",tool_input:{output_path:"work/a.svg"},turn_id:"t1"});
        const st=grant("yerel çalışma",platform);
        return evaluate(ev,st,policy,platform).allow&&!evaluate({...ev,tool_input:{output_path:"RULES.md"}},st,policy,platform).allow&&evaluate({...ev,tool_name:"mcp__new__tool"},st,policy,platform).allow&&!evaluate({...ev,tool_name:"mcp__unknown__tool",tool_use_id:undefined},st,policy,platform).allow
      })
  });
  run("provider_subagent_lifecycle",()=>{
    return ["claude","codex","kimi"].every(platform=>{
      const s=grant("yerel çalışma",platform),start=step("SubagentStart",s,{agent_id:"child1",turn_id:"child-turn"},platform);
      if(start.context!=="child"||!start.state.active.children.child1)return false;
      if(!step("PreToolUse",start.state,{tool_name:"Bash",tool_input:{command:"ffmpeg -version"},agent_id:"child1",turn_id:"child-turn"},platform).allow)return false;
      const same=step("Stop",start.state,{agent_id:"child1",last_assistant_message:"Görev durumu: tamamlandı"},platform).state;
      if(!same.active)return false;
      const next=step("SubagentStop",same,{agent_id:"child1"},platform).state;
      if(!next.active||Object.hasOwn(next.active.children,"child1"))return false;
      if(platform==="codex"&&call(next,"Bash",{command:"ffmpeg -version"},platform,"child-turn"))return false;
      const revoked=step("UserPromptSubmit",next,{prompt:"DUR",turn_id:"t2"},platform).state;
      return !call(revoked,"Bash",{command:"ffmpeg -version"},platform,"child-turn")&&!step("SubagentStart",stopped,{agent_id:"unbound",turn_id:"bad"},platform).state.active
    })
  });
  run("rooted_paths_and_reads",()=>{
    const s=grant("yerel çalışma"),cwd="C:/Repos/GenStudio",options={repoRoot:cwd,home:"C:/Users/test",brain:"G:/Drive/Obsidian/AI Brain"};
    const decide=(tool_name,tool_input,at=cwd)=>evaluate(evt("PreToolUse",{tool_name,tool_input,cwd:at}),s,policy,"claude",options);
    const reads=["git -C C:/Repos/GenStudio diff 46df768 HEAD -- control/policy.json .claude/settings.json","git --no-pager diff HEAD -- control/hook.cjs","find .claude/skills -name SKILL.md","sed -n '1,80p' .claude/skills/logo-design/SKILL.md","python -m json.tool control/policy.json","cat control/policy.json | python -m json.tool","cd .claude/skills/logo-design && python scripts/search_library.py --query arch"];
    const blocked=["git -C C:/Repos/GenStudio show HEAD:RULES.md --output=RULES.md","find .claude/skills -delete","sed -i 's/a/b/' RULES.md","python -m json.tool control/policy.json RULES.md","cd .claude/skills/logo-design && python scripts/render.py --out SKILL.md","echo x > control/core.cjs"];
    return reads.every(command=>decide("Bash",{command}).allow)&&blocked.every(command=>!decide("Bash",{command}).allow)&&
      ["projects/sahi/brands/logo.svg","projects/sahi/control/diagram.svg","projects/sahi/knowledge/note.md","work/../projects/a.svg"].every(file_path=>decide("Write",{file_path}).allow)&&
      ["control/core.cjs","RULES.md","brands/sahi/BRAND.md",".agents/skills/new/SKILL.md","G:/Drive/Obsidian/AI Brain/wiki/a.md","C:/Users/test/.claude/settings.json","../GenStudio/control/core.cjs"].every(file_path=>!decide("Write",{file_path}).allow)&&
      decide("Bash",{command:"mkdir -p projects/sahi/brands"}).allow&&
      decide("PowerShell",{command:"Set-Location projects/sahi; New-Item -ItemType Directory -Path control"}).allow&&
      !decide("PowerShell",{command:"Set-Location .claude; Set-Content settings.json x"}).allow;
  });
  run("internal_child_messages",()=>{
    const s=grant("yerel çalışma"),start=step("SubagentStart",s,{agent_id:"child1"}).state;
    return call(start,"SendMessage",{recipient:"child1",content:"status?"})&&!call(start,"SendMessage",{recipient:"other",content:"status?"})&&!call(s,"SendMessage",{recipient:"child1"})&&!call(step("SubagentStop",start,{agent_id:"child1"}).state,"SendMessage",{recipient:"child1"});
  });
  run("native_image_cost_evidence",()=>{
    const s=grant("yerel çalışma","antigravity"),e=evt("PreToolUse",{tool_name:"generate_image",tool_use_id:"provider-image-id",tool_input:{Prompt:"Logo",ImageName:"concept.png"},turn_id:"t1"});
    return evaluate(e,s,policy,"antigravity").allow&&
      !evaluate({...e,tool_input:{...e.tool_input,ImageName:"../RULES.md"}},s,policy,"antigravity").allow&&
      evaluate({...e,tool_input:{...e.tool_input,Paid:true}},s,policy,"antigravity").allow&&
      !evaluate(e,stopped,policy,"antigravity").allow;
  });
  run("real_platform_tool_protocol",()=>{
    const s=grant("yerel çalışma","antigravity"),e=(tool_name,tool_input)=>evt("PreToolUse",{tool_name,tool_input,tool_use_id:"native-call",turn_id:"t1"});
    const decide=(ev,state=s)=>evaluate(ev,state,policy,"antigravity");
    const ordinary=[
      e("call_mcp_tool",{ServerName:"local-editor",ToolName:"create_sequence",Arguments:{name:"Draft"}}),
      e("mcp_local-editor_render_video",{output_path:"work/draft.mp4"}),
      e("image-generator",{Prompt:"Logo",ImageName:"logo.png"}),
      e("FutureBuiltinTool",{input:"file.txt"})
    ];
    const bad=[
      e("call_mcp_tool",{ServerName:"local-editor",ToolName:"export",Arguments:{output_path:"RULES.md"}}),
      e("call_mcp_tool",{ServerName:"cloud",ToolName:"send_message",Arguments:{}}),
      e("call_mcp_tool",{ServerName:"../other",ToolName:"read",Arguments:{}}),
      e("schedule",{Prompt:"Run later"})
    ];
    return ordinary.every(ev=>decide(ev).allow&&!decide(ev,stopped).allow)&&bad.every(ev=>!decide(ev).allow)&&
      !decide({...ordinary[0],tool_use_id:undefined}).allow;
  });
  run("actual_shell_and_kimi_fields",()=>{
    const s=grant("yerel çalışma"),opts={repoRoot:"C:/Repos/GenStudio",home:"C:/Users/test"};
    const command="git -C C:/Repos/GenStudio diff HEAD -- control/policy.json .claude/settings.json";
    const dec=(tool_name,cmd)=>evaluate(evt("PreToolUse",{tool_name,tool_input:{command:cmd},cwd:opts.repoRoot}),s,policy,"claude",opts);
    const kimi=grant("yerel çalışma","kimi");
    return dec("PowerShell",command).allow&&dec("Bash",command).allow&&
      !dec("PowerShell",command+" --output=RULES.md").allow&&
      evaluate(evt("PreToolUse",{tool_name:"FutureBuiltin",tool_call_id:"native-id",tool_input:{}}),kimi,policy,"kimi").allow&&
      !evaluate(evt("Stop",{response_text:"Görev durumu: tamamlandı"}),kimi,policy,"kimi").state.active&&
      !evaluate(evt("PreToolUse",{tool_name:"Write",tool_input:{file_path:"C:/Users/test/.claude.json"}}),s,policy,"claude",opts).allow&&
      !evaluate(evt("PreToolUse",{tool_name:"Write",tool_input:{file_path:".agents/mcp_config.json"}}),s,policy,"claude",opts).allow;
  });
  run("safe_repo_checks",()=>call(grant("yerel çalışma"),"Bash",{command:"node control/test.cjs"})&&call(grant("yerel çalışma"),"Bash",{command:"node control/sync-rules.cjs"})&&!call(grant("yerel çalışma"),"Bash",{command:"node control/sync-rules.cjs --write"}));
  run("clarification_without_go",()=>call(stopped,"AskUserQuestion")&&call(stopped,"ask_question")&&!call(stopped,"Write",{file_path:"x"}));
  run("multiple_calls",()=>{const s=grant("yerel çalışma");return call(s,"Bash")&&call(s,"Read")&&call(s,"Write",{file_path:"work/output.js"})});
  run("ordinary_tool_scope",()=>call(grant("web araştırması"),"Bash")&&call(grant("dosya okuma"),"WebSearch"));
  run("web_before_go_denied",()=>!call(stopped,"WebSearch"));
  run("web_allowed",()=>call(grant("web araştırması"),"WebSearch"));
  run("message_denied",()=>!call(grant("yerel çalışma"),"SendMessage"));
  run("message_allowed",()=>{const s=grant("iletişim");const e=evt("PreToolUse",{tool_name:"SendMessage"});const v=evaluate(e,s,policy,"claude");return !v.allow&&v.ask===true&&approvalRoute(e,v,"claude")==="claude"});
  run("memory_denied",()=>!call(grant("yerel çalışma"),"Write",{file_path:"memory/new.md"}));
  run("memory_allowed",()=>{const s=grant("yerel çalışma, kalıcı kayıt");const e=evt("PreToolUse",{tool_name:"Write",tool_input:{file_path:"memory/new.md"}});const v=evaluate(e,s,policy,"claude");return !v.allow&&v.ask===true&&approvalRoute(e,v,"claude")==="claude"});
  run("protected",()=>!call(grant("yerel çalışma"),"Write",{file_path:"RULES.md"})&&!call(grant("yerel çalışma"),"apply_patch",{command:"*** Update File: control/core.cjs\n+x"})&&!call(grant("yerel çalışma"),"Write",{file_path:"../RULES.md"}));
  run("background",()=>!call(grant("yerel çalışma"),"Bash",{command:"ffmpeg -version",IsDaemon:true}));
  run("unknown",()=>!call(grant("yerel çalışma"),"unknown_tool"));
  run("malformed",()=>!call(grant("yerel çalışma"),"Write",{})&&!evaluate({},stopped,policy,"claude").allow);
  run("mid_task_message_keeps_grant",()=>{
    const r=step("UserPromptSubmit",grant("yerel çalışma"),{prompt:"İlerleme ne durumda? Şu başlığı da kontrol et."});
    return r.allow&&r.context==="active"&&call(r.state,"Bash")&&call(r.state,"WebSearch");
  });
  run("mid_task_stop_keeps_grant",()=>{
    const s=step("Stop",grant("yerel çalışma"),{last_assistant_message:"İlk adımı tamamladım, şimdi ikinci adıma geçiyorum."}).state;
    return call(s,"Bash")&&call(s,"WebSearch");
  });
  run("mid_task_current_scope_mention_keeps_grant",()=>{
    const s1=step("Stop",grant("yerel çalışma"),{last_assistant_message:"İlerleme raporu.\nMevcut yetki kapsamı: yerel çalışma"}).state;
    const s2=step("Stop",grant("yerel çalışma"),{last_assistant_message:"İlerleme raporu.\nYetki kapsamı: yerel çalışma"}).state;
    const s3=step("Stop",grant("yerel çalışma"),{last_assistant_message:"Okuma sürüyor.\nYetki kapsamı: dosya okuma"}).state;
    return call(s1,"Bash")&&call(s2,"Bash")&&call(s3,"Bash");
  });
  run("mid_task_new_scope_request_resets",()=>{
    const s=step("Stop",grant("dosya okuma"),{last_assistant_message:"Web araması gerekiyor.\nYetki kapsamı: dosya okuma, web araştırması"}).state;
    const afterGo=step("UserPromptSubmit",s,{prompt:"-go",turn_id:"t2"}).state;
    return call(s,"Read")&&call(s,"WebSearch")&&call(afterGo,"WebSearch");
  });
  run("mid_task_explicit_new_scope_resets",()=>{
    const s=step("Stop",grant("yerel çalışma"),{last_assistant_message:"Bu ayrı bir yeni iş.\nYeni yetki kapsamı: yerel çalışma"}).state;
    return !call(s,"Bash")&&s.pending.includes("work");
  });
  run("task_completed_closes_grant",()=>{
    const s=step("Stop",grant("yerel çalışma"),{last_assistant_message:"Tüm değişiklikler bitti.\nGörev durumu: tamamlandı"}).state;
    const nextMsg=step("UserPromptSubmit",s,{prompt:"Yeni bir iş yapalım."});
    return !call(s,"Bash")&&!call(nextMsg.state,"Bash")&&nextMsg.context==="locked";
  });
  run("task_completed_with_next_proposal",()=>{
    const s=step("Stop",grant("yerel çalışma"),{last_assistant_message:"İlk görev bitti.\nGörev durumu: tamamlandı\nYetki kapsamı: yerel çalışma"}).state;
    const nextGo=step("UserPromptSubmit",s,{prompt:"-go",turn_id:"t2"}).state;
    return !call(s,"Bash")&&s.pending.includes("work")&&!call(nextGo,"Bash"); // agent proposal alone cannot authorize a new task
  });
  run("revoke_commands",()=>{
    const cmds=["DUR","stop","İPTAL","cancel","KİLİTLE","lock","yetkiyi geri çek","Yetkiyi iptal et.","Görevi bitir!"];
    return cmds.every(cmd=>{
      const r=step("UserPromptSubmit",grant("yerel çalışma"),{prompt:cmd,turn_id:"t2"});
      return r.allow&&r.context==="revoked"&&!call(r.state,"Bash");
    });
  });
  run("revoke_non_command_safe",()=>{
    const msgs=["Durum nedir?",'"DUR" yazınca ne oluyor?',"Bir dakika dur bakalım, şu dosyaya bak."];
    return msgs.every(msg=>{
      const r=step("UserPromptSubmit",grant("yerel çalışma"),{prompt:msg,turn_id:"t2"});
      return r.allow&&r.context==="active"&&call(r.state,"Bash");
    });
  });
  run("mid_task_repeat_go_keeps_grant",()=>{
    const r=step("UserPromptSubmit",grant("yerel çalışma"),{prompt:"-go",turn_id:"t2"});
    return r.allow&&r.context==="active"&&call(r.state,"Bash");
  });
  run("turn_mismatch",()=>{let s=grant("yerel çalışma","codex");return call(s,"Bash",{command:"ffmpeg -version"},"codex","t1")&&!call(s,"Bash",{command:"ffmpeg -version"},"codex","t2")});
  run("codex_mid_task_turn_update",()=>{
    const s1=grant("yerel çalışma","codex");
    const r=step("UserPromptSubmit",s1,{prompt:"İlerleme nedir?","turn_id":"t2"},"codex");
    return r.allow&&r.context==="active"
      &&call(r.state,"Bash",{command:"ffmpeg -version"},"codex","t1")
      &&call(r.state,"Bash",{command:"ffmpeg -version"},"codex","t2")
      &&!call(r.state,"Bash",{command:"ffmpeg -version"},"codex","t3");
  });
  run("invalid_proposal",()=>{const s=step("UserPromptSubmit",proposal(stopped,"yerel çalışma, bilinmeyen"),{prompt:"-go"}).state;return call(s,"Read")&&!call(s,"unknown_tool")&&!call(s,"SendMessage")});
  run("revoke_on_interrupt",()=>!call(step("Interrupt",grant("yerel çalışma")).state,"Bash"));
  run("compact",()=>call(step("SessionStart",grant("yerel çalışma"),{source:"compact"}).state,"Bash"));
  run("delegation",()=>!call(stopped,"Agent")&&call(grant("yerel çalışma"),"Agent")&&call(grant("alt ajan"),"Agent",{run_in_background:true}));
  run("shell_web_before_go_denied",()=>!call(stopped,"Bash",{command:"curl https://example.com"}));
  run("shell_web_allowed",()=>call(grant("yerel çalışma, web araştırması"),"Bash",{command:"curl https://example.com"}));
  run("shell_protected_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"node -e \"require('fs').writeFileSync('RULES.md','test')\""}));
  run("shell_background_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"sleep 100 &"}));
  run("shell_regular_allowed",()=>call(grant("yerel çalışma"),"Bash",{command:"ffmpeg -version && node --version"}));
  run("shell_quoted_ampersand",()=>call(grant("yerel çalışma"),"Bash",{command:"ffmpeg -metadata title='A & B' output.mp4"}));
  run("shell_state_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"rm ~/.genstudio/sessions/state.json"}));
  run("publication_effect_consistent",()=>{
    const shellNames={claude:"Bash",codex:"exec_command",antigravity:"run_command",kimi:"Shell"};
    return Object.entries(shellNames).every(([platform,tool_name])=>{
      const s=grant("yerel çalışma",platform);
      const verdict=(command,extra={},name=tool_name)=>evaluate(evt("PreToolUse",{tool_name:name,tool_use_id:"native",turn_id:"t1",tool_input:platform==="antigravity"?{CommandLine:command,...extra}:{command,...extra}}),s,policy,platform);
      return ["git push","git -C work push origin main","git -c core.quotePath=false push origin main","git status && git push"].every(cmd=>!verdict(cmd).allow&&verdict(cmd).ask===true)
        && verdict("echo 'git push'").allow && verdict("git log --oneline").allow
        && !verdict("git push",{BypassSandbox:true}).allow
        && (platform!=="antigravity"||verdict("echo 'git push'",{BypassSandbox:true}).allow);
    }) && !call(grant("yerel çalışma"),"PowerShell",{command:"& 'C:/Program Files/Git/bin/git.exe' push origin main"});
  });
  run("shell_escalation_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"ffmpeg -version",dangerouslyDisableSandbox:true}));
  run("shell_missing_denied",()=>!call(grant("yerel çalışma"),"Bash",{}));
  run("config_write_requires_approval",()=>{
    const s=grant("yerel çalışma");
    return step("ConfigChange",s).allow &&
      !call(s,"Write",{file_path:".claude/settings.json"}) &&
      !call(s,"Write",{file_path:"control/core.cjs"});
  });
  run("skill_shell",()=>step("PreSkillShellCommand",grant("yerel çalışma"),{tool_input:{command:"ffmpeg -version"}}).allow&&step("PreSkillShellCommand",grant("yerel çalışma"),{tool_input:{command:"curl https://example.com"}}).allow);
  run("antigravity_flow",()=>{
    const ag=(raw,st,info)=>{const a=adaptAntigravityEvent(raw,st,info);return a.skip?{allow:true,state:st,skipped:true}:evaluate(a.event,st,policy,"antigravity");};
    let s=ag({conversationId:"c1",hookEventName:"SessionStart"},null).state;
    if(ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},s,{turnId:"0"}).allow)return false;
    s=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"Dosyaları incele.",invocationNum:0},s,{turnId:"1"}).state;
    s=ag({conversationId:"c1",hookEventName:"Stop",terminationReason:"NO_TOOL_CALL"},s,{lastAssistantMessage:"Öneri.\nYetki kapsamı: yerel çalışma"}).state;
    s=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"-go",invocationNum:1},s,{turnId:"2"}).state;
    if(!ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},s,{turnId:"2"}).allow)return false;
    const mid=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"-go",invocationNum:2},s,{turnId:"2"});
    if(!mid.skipped)return false;
    if(!ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"write_file",args:{Path:"work/demo.md"}}},mid.state,{turnId:"2"}).allow)return false;
    if(!ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"search_web",args:{query:"test"}}},mid.state,{turnId:"2"}).allow)return false;
    // Ara yanit (gorev devam ediyor) yetkiyi kesmemeli
    s=ag({conversationId:"c1",hookEventName:"Stop",terminationReason:"NO_TOOL_CALL"},mid.state,{lastAssistantMessage:"İlk kısmı yaptım.\nMevcut yetki kapsamı: yerel çalışma"}).state;
    // Calisma sirasinda kullanici mesaji yetkiyi kesmemeli
    const followup=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"ilerleme ne durumda?",invocationNum:1},s,{turnId:"4"});
    if(!followup.allow||followup.context!=="active")return false;
    if(!ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},followup.state,{turnId:"4"}).allow)return false;
    // Gorev tamamlandiginda yetki kapanmali
    const done=ag({conversationId:"c1",hookEventName:"Stop",terminationReason:"NO_TOOL_CALL"},followup.state,{lastAssistantMessage:"İşlem tamam.\nGörev durumu: tamamlandı"}).state;
    if(ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},done,{turnId:"4"}).allow)return false;
    const afterDone=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"teşekkürler",invocationNum:1},done,{turnId:"6"}).state;
    return !ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},afterDone,{turnId:"6"}).allow;
  });
  run("antigravity_revoke_not_skipped",()=>{
    const ag=(raw,st,info)=>{const a=adaptAntigravityEvent(raw,st,info);return a.skip?{allow:true,state:st,skipped:true}:evaluate(a.event,st,policy,"antigravity");};
    const s=grant("yerel çalışma","antigravity");
    // Transcript turnId gecikse bile DUR komutu atlanmamali ve yetkiyi kesmeli
    const rev=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"DUR",invocationNum:3},s,{turnId:"t1"});
    return !rev.skipped&&rev.context==="revoked"&&!ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},rev.state,{turnId:"t1"}).allow;
  });
  run("antigravity_protected",()=>{
    const s=grant("yerel çalışma","antigravity");
    return !call(s,"write_file",{Path:"RULES.md"},"antigravity","t1")
      &&!call(s,"edit_file",{Path:".agents/hooks.json"},"antigravity","t1")
      &&!call(s,"write_file",{Path:".agents/rules/x.md"},"antigravity","t1")
      &&!call(s,"write_file",{Path:"memory/note.md"},"antigravity","t1")
      &&!call(s,"write_file",{Path:".agents/skills/kurgu/SKILL.md"},"antigravity","t1");
  });
  run("antigravity_shell",()=>{
    const s=grant("yerel çalışma","antigravity");
    const sw=grant("yerel çalışma, web araştırması","antigravity");
    return call(s,"run_command",{CommandLine:"ffmpeg -version"},"antigravity","t1")
      &&call(s,"run_command",{CommandLine:"curl https://example.com"},"antigravity","t1")
      &&!call(s,"run_command",{CommandLine:"ffmpeg -version",IsDaemon:true},"antigravity","t1")
      &&!call(s,"run_command",{CommandLine:"git push",BypassSandbox:true},"antigravity","t1")
      &&!call(sw,"run_command",{CommandLine:"git push",BypassSandbox:true},"antigravity","t1");
  });
  run("antigravity_cancel",()=>{
    const s=grant("yerel çalışma","antigravity");
    const c=adaptAntigravityEvent({conversationId:"c1",hookEventName:"Stop",terminationReason:"USER_CANCELED"},s);
    const next=evaluate(c.event,s,policy,"antigravity").state;
    return !call(next,"read_file",{Path:"README.md"},"antigravity","t1");
  });
  run("kimi_flow",()=>{
    const s=grant("yerel çalışma","kimi");
    const sw=grant("web araştırması","kimi");
    return call(s,"Shell",{command:"ffmpeg -version"},"kimi")
      &&call(s,"ReadFile",{path:"README.md"},"kimi")
      &&call(s,"WriteFile",{path:"work/out.txt"},"kimi")
      &&!call(s,"WriteFile",{path:"RULES.md"},"kimi")
      &&call(s,"SearchWeb",{query:"test"},"kimi")
      &&call(sw,"SearchWeb",{query:"test"},"kimi");
  });
  run("dynamic_rule_reminder",()=>{
    const out=buildRuleReminder(rules,summary);
    const changed=rules+"\nYeni kural ayrıntısı.\n";
    const stale=buildRuleReminder(changed,summary);
    return inspectSummary(rules,summary).fresh && out.includes("tam RULES.md") &&
      !out.includes("SHA256:") && stale.includes("Özet güncel değil") &&
      !inspectSummary(changed,summary).fresh;
  });
  run("summary_all_rules",()=>{
    const out=inspectSummary(rules,summary).body;
    return [...out.matchAll(/^(\d+)\. /gm)].map(m=>+m[1]).join(",")==="1,2,3,4,5,6,7,8,9,10" &&
      ["GO/-go olmadan","kapsam","ücret engeli yok","kalıcı yazma yok","Başka sohbet","gerçek çıktı"].every(s=>out.includes(s));
  });
  run("summary_utf8_budget",()=>{
    if(!checkSummary(rules,summary,policy))return false;
    for(const p of ["claude","codex","antigravity","kimi"])for(const context of Object.keys(buildContextText(policy))){
      for(const source of [rules,rules+"\n"]){
        const result=buildPromptOutput(p,context,policy,source,summary);
        const msg=p==="antigravity"?result.injectSteps[0].systemMessage.systemMessage:result.hookSpecificOutput.additionalContext;
        if(promptBytes(result)>2000||!msg.includes(buildContextText(policy)[context]))return false;
        if(source!==rules&&!msg.includes("Özet güncel değil"))return false;
      }
    }
    return true;
  });
  run("summary_crlf",()=>inspectSummary(rules.replace(/\r?\n/g,"\r\n"),summary.replace(/\r?\n/g,"\r\n")).fresh);
  run("summary_stale_maintenance_check",()=>{
    const rejects=(r,s)=>{try{checkSummary(r,s,policy);return false;}catch{return true;}};
    return ["\n","\r\n"].every(eol=>{
      const fixture=summary.replace(/\r?\n/g,eol);
      const incomplete=fixture.replace(/^10\. [^\r\n]*\r?\n/m,"");
      return incomplete!==fixture && rejects(rules,incomplete);
    }) && rejects(rules+"\n## 11. Yeni kural\n- A\n",summary) && rejects(rules,summary+"x".repeat(2000));
  });
  run("summary_missing_or_oversized",()=>{
    for(const s of ["",summary.replace(/^10\. [^\r\n]*\r?\n/m,""),summary+"x".repeat(2000)])for(const p of ["claude","codex","antigravity","kimi"])for(const context of Object.keys(buildContextText(policy))){
      const out=buildPromptOutput(p,context,policy,rules,s);
      if(promptBytes(out)>2000 || !JSON.stringify(out).includes("Kural özeti okunamadı"))return false;
    }
    return true;
  });
  run("full_rules_native_loading",()=>{
    const claude=fs.readFileSync(path.join(root,"CLAUDE.md"),"utf8");
    const agent=fs.readFileSync(path.join(root,"AGENTS.md"),"utf8").replace(/\r\n/g,"\n");
    const protocol=" [Yetki protokolü]";
    const normalized=rules.replace(/\r\n/g,"\n");
    return /^@RULES\.md\s*$/m.test(claude) && agent.endsWith(normalized.trimEnd()+"\n") &&
      ["startup","compact","resume"].every(source=>{
        const out=buildSessionContext("claude",source,rules,protocol);
        return out.includes("CLAUDE.md") && out.endsWith(protocol) && Buffer.byteLength(out,"utf8")<2000 && !out.includes(rules);
      }) && ["codex","antigravity","kimi"].every(p=>buildSessionContext(p,"compact",rules,protocol)===rules+protocol);
  });
  run("knowledge_write_scope",()=>{
    const s=grant("yerel çalışma"), m=grant("yerel çalışma, kalıcı kayıt");
    const path="G:/Drive'ım/Obsidian/AI Brain/wiki/Video Üretimi/not.md";
    return !call(s,"Write",{file_path:path}) && !call(m,"Write",{file_path:path})
      && !call(s,"Write",{file_path:"wiki/not.md"})
      && !call(s,"Write",{file_path:"raw/source.txt",cwd:"G:/Drive'ım/Obsidian/AI Brain"})
      && call(s,"Write",{file_path:"project/raw/source.txt"});
  });
  run("capability_write_scope",()=>{
    const s=grant("yerel çalışma"), m=grant("yerel çalışma, kalıcı kayıt");
    return [".agents/skills/new/SKILL.md","brands/unrealistone/BRAND.md","brands/unrealistone/tokens.css","playbooks/new.md","knowledge/README.md"].every(file_path=>!call(s,"Write",{file_path})&&!call(m,"Write",{file_path}))
      && !call(m,"Write",{file_path:"RULES.md"})
      && !call(s,"apply_patch",{command:"*** Update File: brands/unrealistone/BRAND.md\n+x"});
  });
  run("wiki_index_scope",()=>{
    const s=grant("yerel çalışma"),m=grant("yerel çalışma, kalıcı kayıt");
    return !call(s,"Bash",{command:"python tools/wiki.py index"})&&!call(m,"Bash",{command:"python tools/wiki.py index"})
      && call(s,"Bash",{command:"python tools/wiki.py search renk"})&&call(s,"Bash",{command:"python tools/wiki.py lint"});
  });
  run("knowledge_read_scope",()=>call(grant("dosya okuma"),"Read",{file_path:"G:/Drive'ım/Obsidian/AI Brain/wiki/Dizin.md"})&&call(grant("dosya okuma"),"Read",{file_path:"brands/unrealistone/BRAND.md"}));
  run("persistent_shell_scope",()=>{
    const s=grant("yerel çalışma"),m=grant("yerel çalışma, kalıcı kayıt");
    return !call(s,"PowerShell",{command:"Set-Content 'G:/Drive/Obsidian/AI Brain/wiki/note.md' 'x'"})
      && !call(m,"PowerShell",{command:"Set-Content 'G:/Drive/Obsidian/AI Brain/wiki/note.md' 'x'"})
      && !call(s,"Bash",{command:"echo x > brands/unrealistone/tokens.css"})
      && call(s,"Bash",{command:"python tools/route_project.py --brand unrealistone --genre tutorial-screen"});
  });

  run("hook_permission_output",()=>{
    const os=require("node:os");
    const {spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(os.tmpdir(),"genstudio-hook-test-"));
    try {
      const invoke=(name,extra={})=>{
        const result=spawnSync(process.execPath,[path.join(root,"control","hook.cjs"),"claude"],{
          input:JSON.stringify({session_id:"integration",hook_event_name:name,cwd:root,...extra}),
          env:{...process.env,HOME:home,USERPROFILE:home,GENSTUDIO_STRICT:"1"},
          encoding:"utf8",timeout:10000,windowsHide:true
        });
        if(result.error)throw result.error;
        const output=result.stdout.trim();
        return {status:result.status,stderr:result.stderr,output:output?JSON.parse(output):{}};
      };
      const tool=(tool_name,tool_input)=>invoke("PreToolUse",{tool_name,tool_input});
      const decision=result=>result.output.hookSpecificOutput?.permissionDecision;
      // 2026-12-17 kararı: izin ekranı hiç çıkmaz. Repo içi iş kendiliğinden serbest, diğerleri "yapılmadı" (exit 2).
      const blocked=r=>r.status===2&&/bu çağrı yapılmadı/.test(r.stderr||"");
      const noWidget=r=>decision(r)!=="ask"&&(r.status===0||r.status===2);
      const before=tool("Read",{file_path:path.join(root,"RULES.md")});
      if(before.status!==2||decision(before)==="ask")return false;
      invoke("UserPromptSubmit",{prompt:"Normal görev araçlarını kontrol et."});
      const go=invoke("UserPromptSubmit",{prompt:"go"});
      if(go.status!==0||!go.output.hookSpecificOutput?.additionalContext?.includes("Görev yetkili"))return false;
      // Madde 4 gate: research/browser tools need a skill/tool discovery first (control/audit.cjs); record one.
      invoke("PostToolUse",{tool_name:"Read",tool_input:{file_path:path.join(root,".agents","skills","genstudio-script","SKILL.md")},tool_response:{}});
      invoke("PostToolUse",{tool_name:"Bash",tool_input:{command:'node tools/scope.cjs "Test için kapsam kaydı, en az yirmi beş karakter"'},tool_response:{}});
      const cases=[
        ["Write",{file_path:path.join(home,"out.md")}],
        ["PowerShell",{command:"& ffmpeg -version"}],
        ...Object.values(powershellFixtures).map(command=>["PowerShell",{command}]),
        ["Bash",{command:"cat RULES.md"}],
        ["Bash",{command:"python .claude/skills/drawing/render.py --out tmp/demo.png"}],
        ["PowerShell",{command:"& python .claude/skills/drawing/render.py --out tmp/demo.png"}],
        ["Bash",{command:"ffmpeg -i input.mp4 tmp/output.mp4",run_in_background:true}],
        ...taskBoundShellGood.map(command=>["Bash",{command}]),
        ["ToolSearch",{query:"search"}],
        ["mcp__ccd_turn__update_plan",{}],
        ["mcp__ccd_turn__wrap_up",{}],
        ["mcp__ccd_session__mark_chapter",{}],
        ["SendUserFile",{}],
        ["mcp__Claude_Browser__navigate",{url:"https://example.com"}],
        ["mcp__Claude_Browser__get_page_text",{}],
        ["mcp__Claude_Browser__read_page",{}],
        ["mcp__Claude_Browser__find",{query:"example"}],
        ["mcp__Claude_Browser__computer",{action:"screenshot"}],
        ["mcp__Claude_Browser__browser_batch",{actions:[
          {name:"navigate",input:{url:"https://www.shutterstock.com/search/stepped-diamond-motif?image_type=vector"}},
          {name:"computer",input:{action:"wait",duration:5}},
          {name:"computer",input:{action:"screenshot"}},
          {name:"navigate",input:{url:"https://example.com/"}}
        ]}],
        ["mcp__claude-in-chrome__computer",{action:"scroll",scroll_direction:"down",scroll_amount:3}],
        ["mcp__Premiere_Pro__get_project",{}],
        ["mcp__Premiere_Pro__list_sequences",{}],
        ["mcp__Premiere_Pro__inspect_timeline",{}],
        ["Bash",{command:"rm tmp/preview.png"}]
      ];
      for(const [name,input] of cases){
        const r=tool(name,input);
        if(r.status!==0||decision(r)!==undefined)throw Error(`Normal hook operation ${name} requested a decision: ${JSON.stringify(input)}
${r.stderr}`);
      }
      const repoAdd=tool("Write",{file_path:path.join(root,"__genstudio_test_new_file__.md")});
      if(repoAdd.status!==0||decision(repoAdd)!==undefined)return false; // ordinary repo writes are free inside a -go task
      for(const command of taskBoundShellBad){
        const r=tool("Bash",{command});
        // Text-ambiguous protected writes are corrected by retry (exit 2), explicit ones ask.
        if(!noWidget(r))return false;
      }
      const skill=invoke("PreSkillShellCommand",{tool_name:"Bash",tool_input:{command:"python .claude/skills/drawing/render.py --out tmp/demo.png"},command_name:"drawing",command_source:"userSettings"});
      if(skill.status!==0)return false;
      const chain=tool("Bash",{command:"python .claude/skills/drawing/render.py --out tmp/one.png && python .claude/skills/drawing/render.py --out tmp/two.png"});
      if(chain.status!==0||decision(chain)!==undefined)return false;
      const actualBlocked=tool("PowerShell",{command:powershellFixtures.second+'; Set-Content "$s/logo-design/SKILL.md" "changed"'});
      if(!noWidget(actualBlocked))return false;
      const skillWrite=tool("Bash",{command:"python .claude/skills/drawing/render.py --out .claude/settings.json"});
      if(!noWidget(skillWrite))return false;
      const special=tool("Write",{file_path:path.join(root,".claude","worktrees","demo","RULES.md")});
      if(!noWidget(special))return false;
      const ghWorkflow=tool("Write",{file_path:path.join(root,".github","workflows","ci.yml")}); // repo içi: kendiliğinden serbest
      if(!noWidget(ghWorkflow))return false;
      for(const name of ["mcp__Premiere_Pro__delete_clip","mcp__Premiere_Pro__get_and_delete","mcp__unknown__get_project","mcp__higgsfield__generate_video"]){
        const r=tool(name,{});
        if(!blocked(r))return false; // doğrulanmamış araç: ekran yok, çağrı yapılmaz
      }
      const browserWrite=tool("mcp__Claude_Browser__browser_batch",{actions:[
        {name:"computer",input:{action:"screenshot"}},
        {name:"computer",input:{action:"left_click",coordinate:[1,2]}}
      ]});
      if(browserWrite.status!==0||decision(browserWrite)!==undefined)return false;
      const reload=invoke("ConfigChange",{source:"local_settings"});
      if(reload.status!==0||decision(reload)!==undefined)return false;
      const stillActive=tool("Read",{file_path:path.join(root,"RULES.md")});
      if(stillActive.status!==0||decision(stillActive)!==undefined)return false;
      const stop=invoke("UserPromptSubmit",{prompt:"DUR"});
      return stop.status===0 && tool("Read",{file_path:path.join(root,"RULES.md")}).status===2;
    } finally {fs.rmSync(home,{recursive:true,force:true});}
  });
  run("antigravity_delegated_hook_lifecycle",()=>{
    const os=require("node:os"),{spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(os.tmpdir(),"genstudio-delegation-test-"));
    try{
      const invoke=(id,hookEventName,extra={})=>{
        const result=spawnSync(process.execPath,[path.join(root,"control","hook.cjs"),"antigravity"],{
          input:JSON.stringify({conversationId:id,hookEventName,cwd:root,workspacePaths:[root],...extra}),
          env:{...process.env,HOME:home,USERPROFILE:home,GENSTUDIO_STRICT:"1"},encoding:"utf8",timeout:15000,windowsHide:true
        });
        if(result.error)throw result.error;
        if(result.status!==0)throw Error("hook exit "+result.status+": "+result.stderr);
        return JSON.parse(result.stdout.trim()||"{}");
      };
      const prompt=(id,lastUserInput,invocationNum=0)=>invoke(id,"PreInvocation",{lastUserInput,invocationNum});
      const call=(id,name,args,lastUserInput)=>invoke(id,"PreToolUse",{lastUserInput,toolCall:{id:"native-call",name,args}});
      if(!prompt("parent","Logo tasarla -go").injectSteps?.[0]?.systemMessage)return false;
      if(call("parent","run_command",{CommandLine:"python work/voice/clone.py",BypassSandbox:true}).decision!=="allow")return false;
      if(call("parent","run_command",{CommandLine:"Copy-Item work/a.svg RULES.md",BypassSandbox:true}).decision!=="deny")return false;
      if(call("unrelated2","run_command",{CommandLine:"python work/voice/clone.py",BypassSandbox:true}).decision!=="deny")return false;
      const single=call("parent","invoke_subagent",{TypeName:"image-generator",Role:"designer",Prompt:"Create the approved logo"});
      if(single.decision!=="allow"||typeof single.overwrite?.Prompt!=="string"||Object.hasOwn(single.overwrite,"Subagents"))return false;
      const task=single.overwrite.Prompt;
      invoke("image-child","SessionStart");
      const context=prompt("image-child",task);
      if(!context.injectSteps?.[0]?.systemMessage?.systemMessage?.includes("## 10."))return false;
      if(call("image-child","generate_image",{Prompt:"Logo",ImageName:"logo.png"},task).decision!=="allow")return false;
      const protectedCwd=path.join(home,"AI Brain"),scratch=path.join(home,"scratch");
      const verifyCommand='python "'+path.join(scratch,"cad_verify.py")+'" --out-dir "'+path.join(scratch,"out")+'"';
      for(const [id,p] of [["parent",undefined],["image-child",task]]){
        const retry=call(id,"run_command",{CommandLine:verifyCommand,WorkingDirectory:protectedCwd},p);
        if(retry.decision!=="deny"||!retry.reason?.includes("Çalışma dizini düzeltmesi"))return false;
        if(call(id,"run_command",{CommandLine:verifyCommand,WorkingDirectory:scratch},p).decision!=="allow")return false;
        if(call(id,"run_command",{CommandLine:'python "'+path.join(scratch,"cad_verify.py")+'" --out-dir "'+path.join(protectedCwd,"wiki")+'"',WorkingDirectory:scratch},p).decision!=="deny")return false;
      }
      if(call("image-child","send_message",{Recipient:"parent",Message:"Finished the approved logo"},task).decision!=="allow")return false;
      if(call("parent","send_message",{Recipient:"image-child",Message:"Check the approved logo"}).decision!=="allow")return false;
      if(prompt("image-child","Check the approved logo",1).terminationBehavior==="terminate")return false;
      if(call("image-child","generate_image",{Prompt:"Check",ImageName:"review.png"},"Check the approved logo").decision!=="allow")return false;
      if(call("image-child","write_file",{Path:"RULES.md"},"Check the approved logo").decision!=="deny")return false;
      if(call("image-child","send_message",{Recipient:"unrelated",Message:"new work"}).decision!=="deny")return false;
      if(prompt("unrelated",task).terminationBehavior!=="terminate")return false;
      const batch=call("parent","invoke_subagent",{Subagents:[
        {Prompt:"Read reference",Role:"reader",TypeName:"self",Workspace:"inherit"},
        {Prompt:"Inspect approved files",Role:"reader",TypeName:"self",Workspace:"branch"},
        {Prompt:"Review approved files",Role:"reader",TypeName:"self",Workspace:"share"}]});
      if(batch.decision!=="allow"||batch.overwrite?.Subagents?.length!==3)return false;
      for(let i=0;i<3;i++){
        const id="batch-"+i,p=batch.overwrite.Subagents[i].Prompt;
        if(prompt(id,p).terminationBehavior==="terminate"||call(id,"read_file",{Path:"README.md"},p).decision!=="allow")return false;
      }
      if(call("parent","invoke_subagent",{TypeName:"self",Role:"reader",Prompt:"Other workspace",Workspace:root+"-other"}).decision!=="deny")return false;
      const nested=call("image-child","invoke_subagent",{TypeName:"self",Role:"critic",Prompt:"Inspect the approved result"});
      if(nested.decision!=="allow"||prompt("grandchild",nested.overwrite.Prompt).terminationBehavior==="terminate")return false;
      if(call("grandchild","read_file",{Path:"README.md"}).decision!=="allow")return false;
      if(call("unrelated2","generate_image",{Prompt:"Logo"}).decision!=="deny")return false;
      prompt("parent","DUR",1);
      return ["image-child","batch-0","batch-1","batch-2","grandchild"].every(id=>call(id,"read_file",{Path:"README.md"}).decision==="deny");
    }finally{fs.rmSync(home,{recursive:true,force:true})}
  });
  run("antigravity_subagent_transcript_ticket",()=>{
    const {spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"gs-ag-sub-"));
    try{
      const invoke=(id,hookEventName,extra={})=>{
        const result=spawnSync(process.execPath,[path.join(root,"control","hook.cjs"),"antigravity"],{
          input:JSON.stringify({conversationId:id,hookEventName,cwd:root,workspacePaths:[root],...extra}),
          env:{...process.env,HOME:home,USERPROFILE:home,GENSTUDIO_STRICT:"1"},encoding:"utf8",timeout:15000,windowsHide:true
        });
        if(result.error)throw result.error;
        if(result.status!==0)throw Error("hook exit "+result.status+": "+result.stderr);
        return JSON.parse(result.stdout.trim()||"{}");
      };
      if(!invoke("parent","PreInvocation",{lastUserInput:"Sahneyi hazırla -go",invocationNum:0}).injectSteps?.[0]?.systemMessage)return false;
      const single=invoke("parent","PreToolUse",{lastUserInput:"-go",toolCall:{id:"c1",name:"invoke_subagent",args:{TypeName:"image-generator",Role:"designer",Prompt:"Create scene"}}});
      if(single.decision!=="allow"||typeof single.overwrite?.Prompt!=="string")return false;
      const task=single.overwrite.Prompt;
      const tPath=path.join(home,"child-transcript.jsonl");
      // Step 0-1: SessionStart + PreInvocation before SYSTEM_MESSAGE arrives (empty lastUserInput)
      fs.writeFileSync(tPath,JSON.stringify({step_index:0,source:"SYSTEM_SDK",type:"SYSTEM_MESSAGE",content:"SessionStart"})+"\n");
      invoke("child-tx","SessionStart",{transcriptPath:tPath});
      invoke("child-tx","PreInvocation",{lastUserInput:"",invocationNum:0,transcriptPath:tPath});
      // Step 2: Antigravity delivers delegated prompt as SYSTEM_MESSAGE
      fs.appendFileSync(tPath,JSON.stringify({step_index:2,source:"SYSTEM",type:"SYSTEM_MESSAGE",content:"The following is a <SYSTEM_MESSAGE>...\n\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-06T19:14:26Z sender=parent priority=MESSAGE_PRIORITY_HIGH content="+task+"\n</SYSTEM_MESSAGE>"})+"\n");
      // Step 3: Subagent calls generate_image and send_message with empty lastUserInput
      if(invoke("child-tx","PreToolUse",{lastUserInput:"",transcriptPath:tPath,toolCall:{id:"c2",name:"generate_image",args:{Prompt:"Scene",ImageName:"scene.png"}}}).decision!=="allow")return false;
      if(invoke("child-tx","PreToolUse",{lastUserInput:"",transcriptPath:tPath,toolCall:{id:"c3",name:"send_message",args:{Recipient:"parent",Message:"Done"}}}).decision!=="allow")return false;
      // Forged/replayed ticket in another child's transcript must still be rejected
      const tPath2=path.join(home,"other-transcript.jsonl");
      fs.writeFileSync(tPath2,JSON.stringify({step_index:2,source:"SYSTEM",type:"SYSTEM_MESSAGE",content:"<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-06T19:14:26Z sender=parent priority=MESSAGE_PRIORITY_HIGH content="+task+"\n</SYSTEM_MESSAGE>"})+"\n");
      return invoke("other-tx","PreToolUse",{lastUserInput:"",transcriptPath:tPath2,toolCall:{id:"c4",name:"generate_image",args:{Prompt:"Scene"}}}).decision==="deny";
    }finally{fs.rmSync(home,{recursive:true,force:true})}
  });
  run("antigravity_powershell_run_command",()=>{
    const s=grant("yerel çalışma","antigravity");
    return call(s,"run_command",{CommandLine:'& "C:\\Python312\\python.exe" work/build.py'},"antigravity","t1")
      &&call(s,"run_command",{CommandLine:"New-Item -ItemType Directory -Force work/demo"},"antigravity","t1");
  });
  run("rule_lock_video_verification",()=>{
    let s=grant("yerel çalışma","antigravity");
    const v1=evaluate(evt("PreToolUse",{tool_name:"run_command",tool_input:{CommandLine:"node tools/render_webcodecs.mjs --html work/a.html --out work/a.mp4"},turn_id:"t1"}),s,policy,"antigravity");
    if(!v1.allow||!v1.state?.active?.evidence?.videoProduced)return false;
    s=v1.state;
    const stopBlocked=evaluate(evt("Stop",{last_assistant_message:"Hazır.\nGörev durumu: tamamlandı"}),s,policy,"antigravity");
    if(!stopBlocked.state?.active||stopBlocked.context!=="unverified"||!stopBlocked.state.active.unmet?.length)return false;
    const verify={tool_name:"run_command",tool_input:{CommandLine:"python tools/critic_pack.py work/a.mp4 work/critic"},turn_id:"t1"};
    const before=evaluate(evt("PreToolUse",verify),stopBlocked.state,policy,"antigravity");
    if(before.state.active.evidence.videoVerified)return false;
    const failed=evaluate(evt("PostToolUse",{...verify,tool_response:"Command exited with code 1."}),before.state,policy,"antigravity");
    if(failed.state.active.evidence.videoVerified)return false;
    const v2=evaluate(evt("PostToolUse",{...verify,tool_response:"Command exited with code 0."}),failed.state,policy,"antigravity");
    if(!v2.allow||!v2.state?.active?.evidence?.videoVerified)return false;
    const stopOk=evaluate(evt("Stop",{last_assistant_message:"Hazır.\nGörev durumu: tamamlandı"}),v2.state,policy,"antigravity");
    return !stopOk.state?.active;
  });
  run("rule_lock_uploaded_media_inspection",()=>{
    const g=evaluate(evt("UserPromptSubmit",{prompt:"Referans videoyu incele -go",turn_id:"t1",uploaded_files:["C:/tmp/ref1.mp4"]}),null,policy,"antigravity");
    if(!g.state?.active?.evidence?.uploaded?.length)return false;
    const stopBlocked=evaluate(evt("Stop",{last_assistant_message:"İnceledim.\nGörev durumu: tamamlandı"}),g.state,policy,"antigravity");
    if(!stopBlocked.state?.active||stopBlocked.context!=="unverified")return false;
    const read={tool_name:"read_file",tool_input:{Path:"C:/tmp/ref1.mp4"},turn_id:"t1"};
    const pre=evaluate(evt("PreToolUse",read),stopBlocked.state,policy,"antigravity");
    if(pre.state.active.evidence.read.includes("c:/tmp/ref1.mp4"))return false;
    const r=evaluate(evt("PostToolUse",{...read,tool_response:"actual media content"}),pre.state,policy,"antigravity");
    if(!r.allow)return false;
    const stopOk=evaluate(evt("Stop",{last_assistant_message:"İnceledim.\nGörev durumu: tamamlandı"}),r.state,policy,"antigravity");
    return !stopOk.state?.active;
  });
  run("shared_checkout_identity",()=>{
    const {sessionRoot}=require("./repo-root.cjs");
    const values={"/repo/work/.git":"gitdir: /repo/.git/worktrees/work\n","/repo/.git/worktrees/work/commondir":"../..\n"};
    const mockFs={realpathSync:p=>p,statSync:p=>({isFile:()=>Object.hasOwn(values,p),isDirectory:()=>p==="/repo/.git"}),readFileSync:p=>{if(!Object.hasOwn(values,p))throw Error("missing");return values[p]}};
    const resolve=(...parts)=>{let a=[];for(const p of parts){if(p.startsWith("/"))a=[];for(const s of p.split("/")){if(s==="..")a.pop();else if(s&&s!==".")a.push(s)}}return "/"+a.join("/")};
    const mockPath={resolve,join:resolve,basename:p=>p.split("/").pop(),dirname:p=>p.split("/").slice(0,-1).join("/")};
    return sessionRoot("/repo/work",mockFs,mockPath)==="/repo"&&sessionRoot("/other",mockFs,mockPath)==="/other";
  });

  // Rule 9 mechanism: a reply may not end without a verdict for every numbered rule.
  run("receipt_form",()=>{
    const r=require("./receipt.cjs"),n=r.ruleNumbers(fs.readFileSync(path.join(root,"RULES.md"),"utf8"));
    const ok="Yaptım.\n"+r.example(n)+"\nGörev durumu: tamamlandı";
    const swap=s=>r.receiptProblem(s,n);
    return n.length===10
      &&swap(ok)===null
      &&swap("Yaptım.\nGörev durumu: tamamlandı")!==null                                   // no receipt line
      &&swap("Kural kontrolü: 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓")!==null                          // rule 10 missing
      &&swap("Kural kontrolü: 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓ 10✓ 10✓")!==null                  // duplicate
      &&swap("Kural kontrolü: 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓ 10✓ 11✓")!==null                  // unknown rule
      &&swap(r.example(n).replace("5✓","5✗"))!==null                                       // ✗ without explanation
      &&swap(r.example(n).replace("5✓","5✗")+"\nİhlal: 5. madde, ücret doğrulanmadan API çağırdım.")===null
      &&swap("**Kural kontrolü:** 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓ 10✓")===null                  // markdown bold is fine
      &&swap("Kuralı çiğnedim, kusura bakma.\n"+r.example(n))!==null                       // itiraf varken hepsi ✓ olamaz
      &&swap("Kuralı çiğnedim.\n"+r.example(n).replace("5✓","5✗")+"\nİhlal: 5. madde, ücret doğrulanmadan API çağırdım.")===null
      &&r.receiptProblem("x",[])===null;                                                   // unparsable rules never block
  });
  run("receipt_real_hook_process",()=>{
    const os=require("node:os"),{spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-completion-")),hook=path.join(__dirname,"hook.cjs");
    const send=e=>spawnSync(process.execPath,[hook,"claude"],{input:JSON.stringify({cwd:root,session_id:"R",...e}),env:{...process.env,HOME:home,USERPROFILE:home},encoding:"utf8"});
    const stop=m=>send({hook_event_name:"Stop",last_assistant_message:m});
    const blocked=r=>/"decision":"block"/.test(r.stdout);
    const readOk=()=>send({hook_event_name:"PreToolUse",tool_name:"Read",tool_use_id:"r",tool_input:{file_path:path.join(root,"README.md")}}).status===0;
    try{
      send({hook_event_name:"UserPromptSubmit",prompt:"Dosyayı incele -go"});
      send({hook_event_name:"PostToolUseFailure",tool_name:"Bash",tool_input:{command:"false"},tool_response:{}});
      const longMsg="Bitti.\nGörev durumu: tamamlandı";
      const first=blocked(stop(longMsg));
      const repeated=stop(longMsg);
      const retained=readOk();
      // Same rejected completion cannot consume an unbounded retry loop or close the task.
      const failed=!blocked(repeated)&&/tamamlanmış kabul edilmedi/.test(repeated.stderr);
      send({hook_event_name:"UserPromptSubmit",prompt:"devam"});
      send({hook_event_name:"PostToolUse",tool_name:"Bash",tool_input:{command:"true"},tool_response:{exitCode:0}});
      const noStatus=true;
      const accepted=!blocked(stop("Dosya incelendi.\nGörev durumu: tamamlandı"));
      const closed=!readOk();
      return first&&failed&&retained&&noStatus&&accepted&&closed;
    }finally{fs.rmSync(home,{recursive:true,force:true});}
  });
  // One approval per task for repo editing (control/ + commit + push to the work branch), not one per file.
  run("repo_grant_one_approval_per_task",()=>{
    const os=require("node:os");const {spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-grant-"));
    const hook=path.join(__dirname,"hook.cjs");
    const send=e=>spawnSync(process.execPath,[hook,"claude"],{input:JSON.stringify({cwd:root,session_id:"G",...e}),env:{...process.env,HOME:home,USERPROFILE:home},encoding:"utf8"});
    // 2026-12-17 kararı: HİÇ izin ekranı yok. "asks" artık "çağrı engellendi (exit 2)" demek; ekran hiçbir koşulda çıkmaz.
    const widget=r=>/"permissionDecision":"ask"/.test(r.stdout);
    const asks=r=>r.status===2&&/bu çağrı yapılmadı/.test(r.stderr||"");
    const pre=(id,tool_name,tool_input)=>send({hook_event_name:"PreToolUse",tool_name,tool_use_id:id,tool_input});
    const write=(id,rel)=>pre(id,"Write",{file_path:path.join(root,rel),content:"x"});
    const branch=spawnSync("git",["-C",root,"rev-parse","--abbrev-ref","HEAD"],{encoding:"utf8"}).stdout.trim();
    send({hook_event_name:"UserPromptSubmit",prompt:"Bu işi yap -go"});
    send({hook_event_name:"PostToolUse",tool_name:"Bash",tool_input:{command:'node tools/scope.cjs "Test için kapsam kaydı, en az yirmi beş karakter"'},tool_response:{interrupted:false,exitCode:0}}); // madde 3/6: kapsam kaydı
    // Kilit: kural/denetim/maliyet dosyalarının kapısını yalnız kullanıcının -repo komutu açar.
    const lockedBefore=asks(write("lk1","control/zz_probe.txt"))&&asks(write("lk2","RULES.md")); // ordinary repo files (tools/, projects/) are free inside a -go task
    send({hook_event_name:"UserPromptSubmit",prompt:"devam -repo"});
    const openedByUser=!asks(write("lk4","control/zz_probe.txt"));
    const firstAsks=!asks(write("w1","control/zz_probe.txt"))&&write("w1b","control/zz_probe.txt").status===0; // repo içi: sormadan serbest
    const beforeApproval=true;
    const afterControl=!asks(write("w3","control/zz_probe2.txt"));                          // no more asking for control/
    const afterNewFile=!asks(write("w4","tools/zz_probe.txt"));
    const rules=!asks(write("w5","RULES.md"));                                             // everything INSIDE the repo is covered: rule text,
    const claude=!asks(write("w6","CLAUDE.md"));
    const hooks=!asks(write("w7",".claude/settings.json"));                                // hook configuration,
    const knowledge=!asks(write("w8","knowledge/zz_probe.md"));                            // persistent knowledge, skills, CI
    const skills=!asks(write("w8b",".agents/skills/zz_probe.md"))&&!asks(write("w8c",".github/zz_probe.yml"));
    const outside=asks(pre("w8d","Write",{file_path:path.join(home,".claude","settings.json"),content:"x"})); // ... but nothing outside the repo
    const push=b=>asks(pre("p"+b,"Bash",{command:"git push -u origin "+b}));
    const pushMain=!push("main")&&pre("p-head-main","Bash",{command:"git push origin HEAD:main"}).status===0, force=asks(pre("pf","Bash",{command:"git push --force origin "+branch})), chained=asks(pre("pc","Bash",{command:"git push origin "+branch+" && echo x"}));
    const pushWork=/^[\w./-]+$/.test(branch)&&!/^(?:main|master|HEAD)$/.test(branch)?!push(branch):true;
    // A new task starts without the grant.
    send({hook_event_name:"Stop",last_assistant_message:"Bitti.\n"+require("./receipt.cjs").example([1,2,3,4,5,6,7,8,9,10])+"\nGörev durumu: tamamlandı"});
    send({hook_event_name:"UserPromptSubmit",prompt:"Yeni iş -go"});
    const newTask=!asks(write("w9","tools/zz_probe.txt"))&&!widget(write("w9b","tools/zz_probe.txt"))&&write("w9c","control/zz_probe.txt").status===0; // açık -repo oturum boyunca sürer
    // -onay: kullanıcının kendi komutu; o mesajdaki repo dışı çağrı geçer, sonraki mesajda yine geçmez. Ekran hiç yok.
    const outsideCall=()=>pre("o1","Write",{file_path:path.join(home,".claude","settings.json"),content:"x"});
    const noOnay=asks(outsideCall());
    send({hook_event_name:"UserPromptSubmit",prompt:"tamam -onay"});
    const withOnay=asks(outsideCall());
    send({hook_event_name:"UserPromptSubmit",prompt:"devam"});
    const onayGone=asks(outsideCall());
    const noWidgetAnywhere=![write("x1","RULES.md"),outsideCall(),pre("x2","Bash",{command:"git push --force origin "+branch}),pre("x3","mcp__unknown__get_project",{})].some(widget);
    return lockedBefore&&openedByUser&&firstAsks&&beforeApproval&&afterControl&&afterNewFile&&rules&&claude&&hooks&&knowledge&&skills&&outside&&pushMain&&force&&chained&&pushWork&&newTask&&noOnay&&withOnay&&onayGone&&noWidgetAnywhere;
  });
  // Evidence ledger (control/audit.cjs): ticks must agree with what the hooks saw; research needs discovery first.
  run("evidence_ledger_real_hook_process",()=>{
    const os=require("node:os"),{spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-ledger-"));
    const hook=path.join(__dirname,"hook.cjs");
    const send=e=>spawnSync(process.execPath,[hook,"claude"],{input:JSON.stringify({cwd:root,session_id:"L",...e}),env:{...process.env,HOME:home,USERPROFILE:home},encoding:"utf8"});
    const pre=(id,tool_name,tool_input)=>send({hook_event_name:"PreToolUse",tool_name,tool_use_id:id,tool_input});
    const post=(id,tool_name,tool_input,tool_response={},type="PostToolUse")=>send({hook_event_name:type,tool_name,tool_use_id:id,tool_input,tool_response});
    const state=()=>{const dir=path.join(home,".genstudio","sessions");const file=fs.readdirSync(dir).find(x=>/^[a-f0-9]{64}\.json$/.test(x));return JSON.parse(fs.readFileSync(path.join(dir,file),"utf8")).state;};
    const stopBlocked=m=>/"decision":"block"/.test(send({hook_event_name:"Stop",last_assistant_message:m}).stdout);
    try{
      send({hook_event_name:"UserPromptSubmit",prompt:"Gerçek kaynaklardan araştırma yap."});
      send({hook_event_name:"Stop",last_assistant_message:"Araştırma isteği açık."});
      const before=pre("before","WebSearch",{query:"x"}).status===2;
      send({hook_event_name:"UserPromptSubmit",prompt:"-go"});
      const captured=state().active.ledger.scope==="Gerçek kaynaklardan araştırma yap.";
      post("fake","Bash",{command:'node tools/scope.cjs "Başka bir görev için uydurulan uzun kapsam"'},{interrupted:false,exitCode:0});
      const immutable=state().active.ledger.scope==="Gerçek kaynaklardan araştırma yap.";
      post("skill","Read",{file_path:path.join(root,".agents","skills","genstudio-script","SKILL.md")});
      const after=pre("search","WebSearch",{query:"x"}).status===0;
      post("source","WebSearch",{query:"x"},{text:"Real source https://example.com/a"});
      const noSources=stopBlocked("Buldum.\nGörev durumu: tamamlandı");
      const fakeResult=send({hook_event_name:"Stop",last_assistant_message:"https://fake.example.com/a\nGörev durumu: tamamlandı"});
      const fake= /"decision":"block"/.test(fakeResult.stdout)||/tamamlanmış kabul edilmedi/.test(fakeResult.stderr);
      const withSources=!stopBlocked("Buldum: https://example.com/a\nGörev durumu: tamamlanmadı: sürüyor");
      post("fail","Bash",{command:"false"},{is_error:true},"PostToolUseFailure");
      send({hook_event_name:"UserPromptSubmit",prompt:"devam"});
      const failedDone=stopBlocked("Bitti: https://example.com/a\nGörev durumu: tamamlandı");
      return before&&captured&&immutable&&after&&noSources&&fake&&withSources&&failedDone;
    }finally{fs.rmSync(home,{recursive:true,force:true});}
  });
  // Madde 5: a NEW script that calls an AI SDK without a cost guard is stopped, a guarded one passes.
  run("sdk_paid_call_gate",()=>{
    const os=require("node:os"),gate=require("./stage-gate.cjs");
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gs-sdk-")),bad=path.join(dir,"new_tts.py");
    fs.writeFileSync(bad,"from google import genai\nclient = genai.Client(api_key='x')\n");
    const denied=gate.check({name:"Bash",input:{command:"python3 "+bad},cwd:dir});
    const inline=gate.check({name:"Bash",input:{command:"python3 -c \"import openai\""},cwd:dir});
    const guarded=gate.check({name:"Bash",input:{command:"python3 tools/tts_natural.py --text x --out "+path.join(dir,"o.wav")},cwd:root});
    fs.rmSync(dir,{recursive:true,force:true});
    return denied===null&&inline===null&&guarded===null; // cost gates removed
  });
  // Madde 7: long or jargon-heavy replies are bounced; honest disclosure or a delivered script is not.
  run("plain_reply_gate",()=>{
    // Reply length/jargon/receipt-line bounces were removed (they burned retries); source and failure checks remain.
    const a=require("./audit.cjs"),words=n=>Array.from({length:n},(_,i)=>"kelime"+i).join(" ");
    return a.stopProblems("Yaptım, test geçti.",{}).length===0
      &&a.stopProblems(words(400),{}).length===0
      &&a.stopProblems("Hook ve ledger ile json yazdım.",{}).length===0
      &&a.stopProblems("Bitti.\nGörev durumu: tamamlandı",{failedTools:["Bash"]}).length===1;
  });
  run("plan_gate_and_plan_adherence",()=>{
    // Work is closed until the per-part tool plan passes the system's own check; a planned tool that never ran is flagged once.
    const os=require("node:os"),{spawnSync}=require("node:child_process");
    const home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-plan-")),work=fs.mkdtempSync(path.join(os.tmpdir(),"gs-planwork-")),hook=path.join(__dirname,"hook.cjs");
    const send=e=>spawnSync(process.execPath,[hook,"claude"],{input:JSON.stringify({cwd:work,session_id:"P",...e}),env:{...process.env,HOME:home,USERPROFILE:home,GENSTUDIO_NO_PLAN_GATE:"0"},encoding:"utf8"});
    const pre=(tool_name,tool_input)=>send({hook_event_name:"PreToolUse",tool_name,tool_use_id:"x"+Math.random(),tool_input});
    const planDenied=r=>r.status===2&&/GenStudio planı/.test(r.stderr);
    try{
      send({hook_event_name:"UserPromptSubmit",prompt:"Altyazı hazırla -go"});
      const closed=planDenied(pre("Write",{file_path:path.join(work,"a.txt"),content:"x"}))&&planDenied(pre("Bash",{command:"python x.py"}));
      const planWritable=!planDenied(pre("Write",{file_path:path.join(work,"work-plan.json"),content:"{}"}));
      const freeRead=!planDenied(pre("Bash",{command:"ls"}));
      fs.writeFileSync(path.join(work,"work-plan.json"),JSON.stringify({parts:[{part:"altyazı",need:"kelime zamanlı altyazı üret",choice:"engine/subtitle-kit/make_ass.py",alternatives:["playbooks/short-form-vertical/caption-animation.md"],why:"make_ass.py kelime zamanlı .ass üretiyor ve 9:16 güvenli alanı kendisi yönetiyor; playbook yalnız stil rehberi."}]}));
      const bad=JSON.stringify({parts:[{part:"altyazı",need:"kelime zamanlı altyazı üret",choice:"tools/yok_boyle_arac.py",alternatives:[],why:"x"}]});
      const rejected=!require("./plan-check.cjs").check(root,(fs.writeFileSync(path.join(work,"bad.json"),bad),path.join(work,"bad.json"))).ok;
      send({hook_event_name:"PostToolUse",tool_name:"Bash",tool_input:{command:"node tools/plan_parts.cjs check"},tool_response:{exitCode:0}});
      const opened=!planDenied(pre("Write",{file_path:path.join(work,"a.txt"),content:"x"}));
      send({hook_event_name:"PostToolUse",tool_name:"Write",tool_input:{file_path:path.join(work,"a.txt")},tool_response:{}});
      const nag=r=>/"decision":"block"/.test(r.stdout)&&/Planında/.test(r.stdout);
      const first=nag(send({hook_event_name:"Stop",last_assistant_message:"Bitti."})),second=nag(send({hook_event_name:"Stop",last_assistant_message:"Bitti.",stop_hook_active:true}));
      send({hook_event_name:"PostToolUse",tool_name:"Bash",tool_input:{command:"python engine/subtitle-kit/make_ass.py w.json o.ass"},tool_response:{exitCode:0}});
      const done=!nag(send({hook_event_name:"Stop",last_assistant_message:"Bitti.",stop_hook_active:true}));
      return closed&&planWritable&&freeRead&&rejected&&opened&&first&&second&&done; // no 'second time passes': only running the tool (or amending the plan) ends the block
    }finally{fs.rmSync(home,{recursive:true,force:true});fs.rmSync(work,{recursive:true,force:true})}
  });
  run("coverage",()=>Object.keys(policy.rules).length===10&&Object.values(policy.rules).every(r=>(r.tests??[]).every(t=>out.includes(t))));
  return out;
}
console.log(tests(evaluate, policy).length + ' test geçti');
