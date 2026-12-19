process.env.GENSTUDIO_NO_PLAN_GATE="1"; // tests exercise other gates; the plan gate has its own test
"use strict";
const a=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const l=require("../tools/learning.cjs"),t=require("./task-state.cjs"),policy=require("./policy.json");
const rec=(id,scope={},extra={})=>({id,scope,version:1,status:"active",kind:"method",stage:"voice",slot:"voice.pauses",path:".agents/skills/genstudio-audio-edit/references/"+id+".md",sha256:"a".repeat(64),evidence:["project/test"],verification:["case-a","case-b"],approval:"explicit-user-approval",...extra});
const idx=(...records)=>({schema:1,records}),ids=x=>x.selected.map(r=>r.id);
let count=0;function test(name,fn){fn();count++;}
const s=rec("sahi",{brand:["sahi"],language:["tr"]}),g=rec("general",{},{slot:"voice.common"}),tutorial=rec("tutorial",{genre:["tutorial-screen"]});
test("empty",()=>a.deepEqual(ids(l.resolve(idx(),"voice",{})),[]));
test("brand-language-stage",()=>{a.deepEqual(ids(l.resolve(idx(s,g),"voice",{brand:"SAHİ",language:"tr"})),["general","sahi"]);a.deepEqual(ids(l.resolve(idx(s,g),"voice",{brand:"other",language:"tr"})),["general"]);a.deepEqual(ids(l.resolve(idx(s,g),"voice",{brand:"sahi",language:"en"})),["general"]);a.deepEqual(ids(l.resolve(idx(s),"motion",{brand:"sahi",language:"tr"})),[]);});
test("genre-and-unknown",()=>{a.deepEqual(ids(l.resolve(idx(tutorial),"voice",{genre:"hybrid"})),[]);a.deepEqual(ids(l.resolve(idx(tutorial),"voice",{genre:"documentary-history"})),[]);a.deepEqual(l.resolve(idx(s),"voice",{brand:"sahi"}).pending,[{id:"sahi",missing:["language"]}]);});
test("and-or",()=>{const r=rec("multi",{brand:["sahi","other"],tool:["tts"]});a.deepEqual(ids(l.resolve(idx(r),"voice",{brand:"other",tool:"tts"})),["multi"]);a.deepEqual(ids(l.resolve(idx(r),"voice",{brand:"other",tool:"other"})),[]);});
test("conflict-replacement-retired",()=>{const x=rec("x"),y=rec("y",{brand:["sahi"]});a.equal(l.resolve(idx(x,y),"voice",{brand:"sahi"}).conflicts.length,1);a.deepEqual(ids(l.resolve(idx(x,{...y,replaces:["x"]}),"voice",{brand:"sahi"})),["y"]);a.deepEqual(ids(l.resolve(idx(x,{...y,replaces:["x"]}),"voice",{brand:"other"})),["x"]);a.deepEqual(ids(l.resolve(idx({...x,status:"retired"}),"voice",{})),[]);});
test("invalid",()=>{for(const r of [{...s,scope:{brand:["*"]}},{...s,path:"../RULES.md"},{...s,approval:""},{...s,sha256:"bad"},{...g,verification:["a"]},{...s,stage:"typo"},{...s,replaces:["missing"]}])a.throws(()=>l.validateIndex(idx(r)));a.throws(()=>l.validateIndex(idx(s,s)));a.throws(()=>l.validateIndex(idx(rec("x",{},{replaces:["y"]}),rec("y",{},{replaces:["x"]}))));});
test("knowledge",()=>{const k=rec("note",{brand:["sahi"]},{kind:"knowledge",path:"wiki/Video/note.md"});a.deepEqual(ids(l.resolve(idx(k,s),"voice",{brand:"sahi",language:"tr"})),["note","sahi"]);a.equal(l.material(k).available,false);});
const plan={learning_context:{brand:"sahi",channel:"tech",genre:"documentary-history",aspect:"9:16",language:"tr"},tools:[{part:"narration",stage:"voice",tool:"gemini-tts"},{part:"chart",stage:"motion",tool:"remotion"}]};
test("per-part",()=>{const r=l.planSelection(idx(s),plan);a.deepEqual(r.parts[0].selected.map(x=>x.id),["sahi"]);a.deepEqual(r.parts[1].selected,[]);a.deepEqual(r.problems,[]);a.throws(()=>l.planSelection(idx(s),{...plan,tools:[{...plan.tools[0],learning_context:{brand:"other"}}]}));});
test("hybrid",()=>{const p={...plan,learning_context:{...plan.learning_context,genre:"hybrid"},tools:[{...plan.tools[0],learning_context:{genre:"tutorial-screen"}}]};a.deepEqual(l.planSelection(idx(tutorial),p).parts[0].selected.map(x=>x.id),["tutorial"]);});
test("unrelated-update",()=>a.deepEqual(l.planSelection(idx(s),plan),l.planSelection(idx(s,rec("foreign",{brand:["other"]})),plan)));
test("draft",()=>{const d={schema:1,status:"draft",project:"p",result:"approved example",evidence:["source"],unknowns:[],changes:[]};a.deepEqual(l.reviewProblems(d),[]);a.notEqual(l.reviewProblems({...d,status:"approved"}).length,0);});
test("real-files",()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gs-learn-"));try{const r={...s,sha256:l.digest("tested\n")},dest=path.join(dir,r.path);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,"tested\r\n");fs.writeFileSync(path.join(dir,".agents/skills/learning-index.json"),JSON.stringify(idx(r)));a.equal(l.material(r,dir).available,true);const snap=l.planSelection(idx(r),plan);a.deepEqual(l.planProblems({...plan,learning_selection:snap},dir),[]);a.notEqual(l.planProblems(plan,dir).length,0);fs.writeFileSync(dest,"changed");a.equal(l.material(r,dir).available,false);a.notEqual(l.planProblems({...plan,learning_selection:snap},dir).length,0);}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test("learning-command",()=>{for(const platform of ["claude","codex","antigravity","kimi"]){const step=(type,state,extra={})=>t.authorizeEvent({session_id:"s",hook_event_name:type,turn_id:"t1",...extra},state,policy,platform);const pending=step("UserPromptSubmit",null,{prompt:"-learn"});a.equal(pending.state.active,null);a.equal(pending.state.pendingLearn,true);a.equal(step("PreToolUse",pending.state,{tool_name:"Read"}).allow,false);const grant=step("UserPromptSubmit",pending.state,{prompt:"-go"});a.equal(grant.state.active.learningMode,"review");a.equal(step("UserPromptSubmit",grant.state,{prompt:"-go"}).state.active.learningMode,"review");const end=step("Stop",grant.state,{last_assistant_message:"Görev durumu: tamamlandı"});a.equal(end.state.active,null);a.equal(step("UserPromptSubmit",end.state,{prompt:"-go"}).state.active,null);a.equal(step("UserPromptSubmit",null,{prompt:"\u0060-learn\u0060 nedir"}).state.pendingLearn,undefined);a.equal(step("UserPromptSubmit",null,{prompt:"-learn -go"}).state.active.learningMode,"review");}});
test("receipt-and-stage-isolation",()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gs-load-"));try{
  fs.writeFileSync(path.join(dir,"PROJECT.md"),"# test");
  const r={...s,sha256:l.digest("voice method")},dest=path.join(dir,r.path);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,"voice method");
  const motion=rec("motion",{brand:["sahi"],technique:["chart"]},{stage:"motion",slot:"motion.chart"});
  fs.writeFileSync(path.join(dir,".agents/skills/learning-index.json"),JSON.stringify(idx(r,motion)));
  const snap=l.planSelection(idx(r,motion),plan),p={...plan,learning_selection:snap};
  a.equal(l.planProblems(p,dir,{stages:["research","writing"],project:dir,requireLoad:true}).length,0);
  a.notEqual(l.planProblems(p,dir,{stages:["voice"],project:dir,requireLoad:true}).length,0);
  a.throws(()=>l.recordLoad(dir,snap.parts[0],[]));
  l.recordLoad(dir,snap.parts[0],[l.material(r,dir)]);
  a.equal(l.hasLoad(dir,snap.parts[0]),true);
  a.deepEqual(l.planProblems(p,dir,{stages:["voice"],project:dir,requireLoad:true}),[]);
  a.notEqual(l.planProblems(p,dir,{stages:["motion"],project:dir,requireLoad:true}).length,0);
  const changed={...snap.parts[0],context:{...snap.parts[0].context,language:"en"}};
  a.equal(l.hasLoad(dir,changed),false);
}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test("project-history",()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gs-history-"));try{
  fs.writeFileSync(path.join(dir,"PROJECT.md"),"# test");
  const e={id:"attempt-1",stage:"voice",change:"shorter text",method:"tts-v1",result:"unknown",evidence:["feedback reference"],inputs:["a.txt"],outputs:["a.wav"],feedback:"unknown"};
  a.equal(l.recordAttempt(dir,e).recorded,true);a.equal(l.recordAttempt(dir,e).recorded,false);
  a.deepEqual(l.readHistory(dir),[e]);a.throws(()=>l.recordAttempt(dir,{...e,change:"different"}));
  a.throws(()=>l.recordAttempt(dir,{...e,id:"../bad"}));
}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test("knowledge-access-receipt",()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gs-knowledge-"));try{
  fs.writeFileSync(path.join(dir,"PROJECT.md"),"# test");
  const k=rec("note",{brand:["sahi"]},{kind:"knowledge",path:"wiki/Video/note.md"});
  fs.mkdirSync(path.join(dir,".agents/skills"),{recursive:true});fs.writeFileSync(path.join(dir,".agents/skills/learning-index.json"),JSON.stringify(idx(k)));
  const snap=l.planSelection(idx(k),plan),p={...plan,learning_selection:snap};
  a.notEqual(l.planProblems(p,dir,{stages:["voice"],project:dir,requireLoad:true}).length,0);
  l.recordLoad(dir,snap.parts[0],[l.material(k,dir,null)]);
  a.deepEqual(l.planProblems(p,dir,{stages:["voice"],project:dir,requireLoad:true}),[]);
  fs.writeFileSync(path.join(dir,".agents/skills/learning-index.json"),JSON.stringify(idx({...k,status:"retired"})));
  a.notEqual(l.planProblems(p,dir).length,0);
  a.deepEqual(l.planProblems({...p,learning_selection:{schema:1,parts:[],problems:[]}},dir),[]);
}finally{fs.rmSync(dir,{recursive:true,force:true});}});
console.log(count+" learning tests passed");
