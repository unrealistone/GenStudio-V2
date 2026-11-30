const { evaluate, adaptAntigravityEvent, buildRuleReminder } = require("./core.cjs");
const policy = require("./policy.json");
function tests(evaluate,policy) {
  const out=[];const run=(name,fn)=>{if(!fn())throw Error("FAIL "+name);out.push(name)};
  const evt=(type,extra={})=>({session_id:"s",hook_event_name:type,...extra});
  const step=(type,state,extra={},platform="claude")=>evaluate(evt(type,extra),state,policy,platform);
  const stopped=step("SessionStart",null).state;
  const proposal=(s,labels)=>step("Stop",s,{last_assistant_message:"Planı açıkladım.\nYetki kapsamı: "+labels}).state;
  const grant=(labels,platform="claude")=>step("UserPromptSubmit",proposal(stopped,labels),{prompt:"GO",turn_id:"t1"},platform).state;
  const call=(s,tool,input=tool==="Bash"?{command:"ffmpeg -version"}:{},platform="claude",turn_id="t1")=>step("PreToolUse",s,{tool_name:tool,tool_input:input,turn_id},platform).allow;
  run("no_go",()=>!call(stopped,"Read"));
  run("quoted_go",()=>!step("UserPromptSubmit",proposal(stopped,"web araştırması"),{prompt:'"GO" nedir?'}).state.active);
  run("missing_scope",()=>!step("UserPromptSubmit",stopped,{prompt:"go"}).state.active);
  run("scoped_go",()=>!!step("UserPromptSubmit",proposal(stopped,"web araştırması"),{prompt:"BAŞLA"}).state.active);
  run("multiple_calls",()=>{const s=grant("yerel çalışma");return call(s,"Bash")&&call(s,"Read")&&call(s,"Write",{file_path:"work/output.js"})});
  run("wrong_scope",()=>!call(grant("web araştırması"),"Bash"));
  run("web_denied",()=>!call(grant("yerel çalışma"),"WebSearch"));
  run("web_allowed",()=>call(grant("web araştırması"),"WebSearch"));
  run("message_denied",()=>!call(grant("yerel çalışma"),"SendMessage"));
  run("message_allowed",()=>call(grant("iletişim"),"SendMessage"));
  run("memory_denied",()=>!call(grant("yerel çalışma"),"Write",{file_path:"memory/new.md"}));
  run("memory_allowed",()=>call(grant("yerel çalışma, kalıcı kayıt"),"Write",{file_path:"memory/new.md"}));
  run("protected",()=>!call(grant("yerel çalışma"),"Write",{file_path:"RULES.md"})&&!call(grant("yerel çalışma"),"apply_patch",{command:"*** Update File: control/core.cjs\n+x"})&&!call(grant("yerel çalışma"),"Write",{file_path:"../RULES.md"}));
  run("background",()=>!call(grant("yerel çalışma"),"Bash",{run_in_background:true}));
  run("unknown",()=>!call(grant("yerel çalışma"),"unknown_tool"));
  run("malformed",()=>!call(grant("yerel çalışma"),"Write",{})&&!evaluate({},stopped,policy,"claude").allow);
  run("stop",()=>!call(step("Stop",grant("yerel çalışma"),{last_assistant_message:"Bitti."}).state,"Bash"));
  run("reset",()=>!call(step("UserPromptSubmit",grant("yerel çalışma"),{prompt:"Bir şey soracağım."}).state,"Bash"));
  run("turn_mismatch",()=>{let s=grant("yerel çalışma","codex");return call(s,"Bash",{command:"ffmpeg -version"},"codex","t1")&&!call(s,"Bash",{command:"ffmpeg -version"},"codex","t2")});
  run("invalid_proposal",()=>!step("UserPromptSubmit",proposal(stopped,"yerel çalışma, bilinmeyen"),{prompt:"go"}).state.active);
  run("revoke_on_interrupt",()=>!call(step("Interrupt",grant("yerel çalışma")).state,"Bash"));
  run("compact",()=>call(step("SessionStart",grant("yerel çalışma"),{source:"compact"}).state,"Bash"));
  run("delegation",()=>!call(grant("yerel çalışma"),"Agent")&&call(grant("alt ajan"),"Agent"));
  run("shell_web_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"curl https://example.com"}));
  run("shell_web_allowed",()=>call(grant("yerel çalışma, web araştırması"),"Bash",{command:"curl https://example.com"}));
  run("shell_protected_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"node -e \"require('fs').writeFileSync('RULES.md','test')\""}));
  run("shell_background_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"sleep 100 &"}));
  run("shell_regular_allowed",()=>call(grant("yerel çalışma"),"Bash",{command:"ffmpeg -version && node --version"}));
  run("shell_quoted_ampersand",()=>call(grant("yerel çalışma"),"Bash",{command:"ffmpeg -metadata title='A & B' output.mp4"}));
  run("shell_state_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"rm ~/.genstudio/sessions/state.json"}));
  run("shell_escalation_denied",()=>!call(grant("yerel çalışma"),"Bash",{command:"ffmpeg -version",dangerouslyDisableSandbox:true}));
  run("shell_missing_denied",()=>!call(grant("yerel çalışma"),"Bash",{}));
  run("config_change_denied",()=>!step("ConfigChange",grant("yerel çalışma")).allow);
  run("skill_shell",()=>step("PreSkillShellCommand",grant("yerel çalışma"),{tool_input:{command:"ffmpeg -version"}}).allow&&!step("PreSkillShellCommand",grant("yerel çalışma"),{tool_input:{command:"curl https://example.com"}}).allow);
  run("antigravity_flow",()=>{
    const ag=(raw,st,info)=>{const a=adaptAntigravityEvent(raw,st,info);return a.skip?{allow:true,state:st,skipped:true}:evaluate(a.event,st,policy,"antigravity");};
    let s=ag({conversationId:"c1",hookEventName:"SessionStart"},null).state;
    if(ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},s,{turnId:"0"}).allow)return false;
    s=ag({conversationId:"c1",hookEventName:"Stop",terminationReason:"NO_TOOL_CALL"},s,{lastAssistantMessage:"Öneri.\nYetki kapsamı: yerel çalışma"}).state;
    s=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"başla",invocationNum:1},s,{turnId:"2"}).state;
    if(!ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},s,{turnId:"2"}).allow)return false;
    const mid=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"başla",invocationNum:2},s,{turnId:"2"});
    if(!mid.skipped)return false;
    if(!ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"write_file",args:{Path:".agents/skills/demo/SKILL.md"}}},mid.state,{turnId:"2"}).allow)return false;
    if(ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"search_web",args:{query:"test"}}},mid.state,{turnId:"2"}).allow)return false;
    const next=ag({conversationId:"c1",hookEventName:"PreInvocation",lastUserInput:"teşekkürler",invocationNum:1},mid.state,{turnId:"4"}).state;
    return !ag({conversationId:"c1",hookEventName:"PreToolUse",toolCall:{name:"read_file",args:{Path:"README.md"}}},next,{turnId:"4"}).allow;
  });
  run("antigravity_protected",()=>{
    const s=grant("yerel çalışma","antigravity");
    return !call(s,"write_file",{Path:"RULES.md"},"antigravity","t1")
      &&!call(s,"edit_file",{Path:".agents/hooks.json"},"antigravity","t1")
      &&!call(s,"write_file",{Path:".agents/rules/x.md"},"antigravity","t1")
      &&!call(s,"write_file",{Path:"memory/note.md"},"antigravity","t1")
      &&call(s,"write_file",{Path:".agents/skills/kurgu/SKILL.md"},"antigravity","t1");
  });
  run("antigravity_shell",()=>{
    const s=grant("yerel çalışma","antigravity");
    const sw=grant("yerel çalışma, web araştırması","antigravity");
    return call(s,"run_command",{CommandLine:"ffmpeg -version"},"antigravity","t1")
      &&!call(s,"run_command",{CommandLine:"curl https://example.com"},"antigravity","t1")
      &&!call(s,"run_command",{CommandLine:"ffmpeg -version",IsDaemon:true},"antigravity","t1")
      &&!call(s,"run_command",{CommandLine:"git push",BypassSandbox:true},"antigravity","t1")
      &&call(sw,"run_command",{CommandLine:"git push",BypassSandbox:true},"antigravity","t1");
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
      &&!call(s,"SearchWeb",{query:"test"},"kimi")
      &&call(sw,"SearchWeb",{query:"test"},"kimi");
  });
  run("dynamic_rule_reminder",()=>{
    const sample="# Kurallar\r\n## 1. İlk\r\n- A\r\n## 11. Sonradan eklenen kural\r\n- B";
    const out=buildRuleReminder(sample);
    return out.includes("Zorunlu Kural Kontrolü")&&out.includes("11. Sonradan eklenen kural")&&!out.includes("\r");
  });
  run("coverage",()=>Object.keys(policy.rules).length===10&&Object.values(policy.rules).every(r=>(r.tests??[]).every(t=>out.includes(t))));
  return out;
}
console.log(tests(evaluate, policy).length + ' test geçti');
