process.env.GENSTUDIO_NO_PLAN_GATE="1"; // tests exercise other gates; the plan gate has its own test
"use strict";
const assert=require("node:assert/strict");
const contract=require("./request-contract.cjs");
const audit=require("./audit.cjs");
let count=0;
function test(name,fn){fn();count++;console.log("PASS "+name);}
test("command syntax",()=>{
 for(const s of ["-go","GO","işi yap -go","işi yap -GO -repo","-GO, devam et","işi yap\n-go"])assert(contract.markers(s).includes("-go"),s);
 for(const s of ["-go kuralına uy","-go nedir?","-go da olduğu gibi","GO nedir?","sadece \`-go\` dedim","\"-go\"","-gone","-go kuralı"])assert(!contract.markers(s).includes("-go"),s);
 assert(contract.markers("değiştir -go -repo").includes("-repo"));
 assert(!contract.markers("Sana -repo kuralını anlatıyorum.").includes("-repo"));
});
test("locked request persists",()=>{
 let s=contract.capture(null,{pending:[],active:null},{hook_event_name:"UserPromptSubmit",prompt:"Videoyu haber türünde yap."},"locked");
 assert.equal(s.pendingUserText,"Videoyu haber türünde yap.");
 s=contract.capture(s,{pending:[],active:null},{hook_event_name:"Stop"},"");
 assert.equal(s.pendingUserText,"Videoyu haber türünde yap.");
 s=contract.capture(s,{pending:[],active:{goTurn:true}},{hook_event_name:"UserPromptSubmit",prompt:"-go"},"granted");
 assert.equal(s.active.ledger.scope,"Videoyu haber türünde yap.");
 assert.equal(s.active.ledger.scopeSource,"user");
 assert(!s.pendingUserText);
});
test("model scope cannot replace user request",()=>{
 const l={scope:"Kullanıcının istediği iş",scopeSource:"user"};
 const r=audit.update(l,{tool_name:"Bash",tool_input:{command:'node tools/scope.cjs "tamamen farklı bir görev yapılacak"'}},"PostToolUse");
 assert.equal(r.scope,l.scope);
 assert.equal(audit.gate("Bash","work",{command:"echo x > y"},{scopeSource:"user",scope:null}),"GenStudio: kullanıcı tarafından yetkilendirilmiş görev metni yok. Kendi kapsamını üretme; yalnız kullanıcı gerçek görevi ve GO komutunu verdiğinde çalış.");
});
test("repo grant follows the session, not the individual tool",()=>{
 let s=contract.capture(null,{pending:[],active:null},{hook_event_name:"UserPromptSubmit",prompt:"-repo"},"locked");
 assert.equal(s.repoUnlocked,true);
 s=contract.capture(s,{pending:[],active:null},{hook_event_name:"Stop"},"");
 assert.equal(s.repoUnlocked,true);
 s=contract.capture(s,{pending:[],active:null},{hook_event_name:"SessionEnd"},"");
 assert(!s.repoUnlocked);
});
test("actual source result required",()=>{
 const l=audit.update({scope:"x",scopeSource:"user",sourceUrls:[],replyUrls:[]},{tool_name:"WebSearch",tool_response:{text:"Source https://example.org/report"} },"PostToolUse");
 assert.deepEqual(l.sourceUrls,["https://example.org/report"]);
 assert(audit.stopProblems("Kaynak https://other.org/fake\nGörev durumu: tamamlandı",l).length>0);
 assert.equal(audit.stopProblems("Kaynak https://example.org/report\nGörev durumu: tamamlandı",l).length,0);
 const f=audit.update({sourceUrls:[]},{tool_name:"WebFetch",tool_input:{url:"https://example.org/report"},tool_response:{is_error:true}},"PostToolUseFailure");
 assert.equal(f.sourceUrls.length,0);
});
test("no task, no grant",()=>{
 const s=contract.capture(null,{pending:[],active:{goTurn:true}},{hook_event_name:"UserPromptSubmit",prompt:"-go"},"granted");
 assert.equal(s.active,null);
});
test("bare repeated GO does not discard the approved scope",()=>{
 const s=contract.capture(null,{pending:[],active:{goTurn:true}},{hook_event_name:"UserPromptSubmit",prompt:"Yapılacak gerçek iş -go"},"granted");
 const old=s.active.request;
 const next=contract.capture(s,{pending:[],active:{...s.active,goTurn:false}},{hook_event_name:"UserPromptSubmit",prompt:"-go"},"active");
 assert.equal(next.active.request,old);
});
test("learning command is its own narrow request",()=>{
 const s=contract.capture(null,{pending:[],active:{goTurn:true,learningMode:"review"}},{hook_event_name:"UserPromptSubmit",prompt:"-learn -go"},"learn_granted");
 assert(s.active.request.text.includes("öğrenme incelemesi"));
 assert.equal(s.active.learningMode,"review");
});
test("acknowledgement is not a new request",()=>{
 for(const x of ["tamam -go","devam -go","evet -repo","-go -repo"])assert(contract.controlOnly(x),x);
 assert(!contract.controlOnly("Yeni bir video üret -go"));
});
test("protected approval is bound to exact task and arguments",()=>{
 const active={request:{text:"Görev",grantPrompt:"Görev -go"}};
 const e={tool_name:"Write",tool_input:{file_path:"/a",content:"x"},cwd:"/"};
 const first=contract.specialIdentity(e,active);
 assert.equal(first,contract.specialIdentity({...e,tool_input:{content:"x",file_path:"/a"}},active));
 assert(first!==contract.specialIdentity({...e,tool_input:{file_path:"/b",content:"x"}},active));
 assert(first!==contract.specialIdentity(e,{request:{text:"Başka görev",grantPrompt:"Başka görev -go"}}));
});
test("unknown outcome is not a failed operation or proof of success",()=>{
 const event={tool_name:"Bash",tool_response:{backgroundTaskId:"work"}};
 const l=audit.update({},event,"PostToolUse",{outcomeKnown:true,success:false});
 assert.equal(l.discovery,false);assert.equal(l.failedTools.length,0);
 const e=audit.update({}, {tool_name:"WebSearch",tool_response:{text:"https://example.org/fake",exitCode:1}}, "PostToolUse");
 assert.equal(e.sourceUrls.length,0);assert(e.failedTools.includes("WebSearch"));
});
test("ordinary repo authority cannot become protected authority",()=>{
 const {evaluateTool}=require("./tool-policy.cjs");
 const {makeTargets}=require("./targets.cjs");
 const policy=require("./policy.json");
 const root="/work/GenStudio";
 const options={repoRoot:root,home:"/home/test",workBranch:"work",repoEntryExists:x=>!x.endsWith("new.md"),repoEntryIgnored:()=>false};
 const active={scopes:["read","web","work","delegate"],repoGrant:true,request:{text:"Görev",grantPrompt:"Görev -go"},ledger:{scope:"Görev",scopeSource:"user",discovery:true}};
 const state={pending:[],active};
 const call=(n,input,s=state)=>evaluateTool({hook_event_name:"PreToolUse",session_id:"T",tool_name:n,tool_input:input,cwd:root},s,policy,"claude",options);
 for(const file of ["RULES.md","control/new.md","knowledge/new.md",".claude/settings.json"]){
  const v=call("Write",{file_path:root+"/"+file});assert(!v.allow&&v.grantable!==true,file);
 }
 for(const command of ["echo x > control/new.md","rm control/new.md","echo x > knowledge/new.md"]){
  const v=call("Bash",{command});assert(!v.allow&&v.grantable!==true,command);
 }
 assert(call("Write",{file_path:root+"/work/new.md"}).allow);
 assert(call("Write",{file_path:root+"/RULES.md"},{...state,repoUnlocked:true}).allow);
 assert(makeTargets({root,cwd:root,repoGrant:true}).protected(root+"/.git/config"));
 assert(makeTargets({root,cwd:root,repoGrant:true}).protected(root+"/.genstudio/sessions/a.json"));
});
test("new task cannot inherit previous child or old turn",()=>{
 const {authorizeEvent}=require("./task-state.cjs"),policy=require("./policy.json");
 const old={pending:[],active:{scopes:["read","web","work","delegate"],turn:"old",turns:["old"],children:{child:"child-turn"},repoGrant:true}};
 const next=authorizeEvent({session_id:"T",hook_event_name:"UserPromptSubmit",prompt:"Başka bir görev -go",turn_id:"new"},old,policy,"codex").state;
 assert(!next.active.children);
 assert.deepEqual(next.active.turns,["new"]);
});
console.log(count+" targeted cases passed");
