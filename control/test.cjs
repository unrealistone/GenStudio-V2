"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const forms=require("./project-form.cjs"),roadmap=require("./roadmap.cjs"),task=require("./task.cjs"),guard=require("./guard.cjs");
const root=path.resolve(__dirname,".."),home=fs.mkdtempSync(path.join(os.tmpdir(),"gs-form-test-"));
const env={...process.env,HOME:home,USERPROFILE:home,GENSTUDIO_JOB_HOME:path.join(home,"jobs"),GENSTUDIO_LESSONS_FILE:path.join(home,"lessons.jsonl"),GENSTUDIO_DISABLE_FORM_SERVER:"1"};
const defaults=f=>Object.fromEntries(f.fields.map(x=>[x.id,x.initial]));
function planFor(a){return {formId:a.formId,steps:roadmap.required(a).map((r,i)=>({id:r.id,role:r.id,goal:"Konuya özgü hedef",method:"Mevcut yöntemle çalışma",reason:"Girdi ve sonuç eşleşir",decisions:["Somut karar"],skills:[".agents/skills/genstudio-director/SKILL.md"],tool:"local",alternatives:[{tool:"alternative",reason:"İhtiyaca uymuyor"}],operations:[r.operations[0]],dependsOn:i?[roadmap.required(a)[i-1].id]:[],inputs:[],outputs:[r.id==="script"?"01_story_radio.json":r.id==="editing"?"exports/final.mp4":r.id==="quality"&&a.kind==="video"?"critic/job_delivery.json":r.id+".md"],acceptance:[{measure:"Dosya doğrulama",target:"Güncel çıktı"}],maxCost:0,provider:"local"}))};}
function call(platform,session,event){const raw=platform==="antigravity"?{conversationId:session,cwd:root,...event}:{session_id:session,cwd:root,...event};const r=spawnSync(process.execPath,[path.join(__dirname,"hook.cjs"),platform],{input:JSON.stringify(raw),env,encoding:"utf8",timeout:60000});return {status:r.status,json:JSON.parse(r.stdout||"{}"),stderr:r.stderr};}
function state(platform,session){const key=task.hash(platform+"\0"+root+"\0"+session);return JSON.parse(fs.readFileSync(path.join(home,".genstudio","sessions",key+".json"),"utf8"));}
const f=forms.createForm("SAHİ için Beşiktaş Rizespor maç videosu yap 65 saniye dikey motion design ve gerçek video görüntüleri kullan");
assert.equal(f.kind,"video");assert.equal(defaults(f).duration,65);assert.equal(defaults(f).brand,"sahi");assert.equal(defaults(f).channel,"futbol");assert.deepEqual(defaults(f).visuals,["Gerçek video görüntüleri","Motion design"]);
assert.equal(f.fields.find(x=>x.id==="channel").type,"select");
assert(f.fields.find(x=>x.id==="focus").options.some(x=>x.value==="Taktiksel analiz"));
assert(!forms.createForm("Anthropic hakkında teknoloji videosu yap").fields.find(x=>x.id==="focus").options.some(x=>x.value==="Taktiksel analiz"));
assert(forms.createForm("3D CAD model tasarla").fields.some(x=>x.id==="dimensions"));
assert(!forms.createForm("Logo tasarla").fields.some(x=>x.id==="duration"));
assert.throws(()=>forms.submission(f,{budget:0,paid:["gemini"]}),/Bilinmeyen/);
assert.throws(()=>forms.submission(f,{visuals:["invalid"]}));
assert.equal(forms.approve(f,"go"),null);assert.equal(forms.approve(f,'"'+forms.submission(f,{})+'"'),null);
process.env.GENSTUDIO_DISABLE_FORM_SERVER="1";
const formHtml=forms.render(f,home),markup=fs.readFileSync(formHtml,"utf8");
const staticMarkup=markup.replace(/<script[\s\S]*?<\/script>/gi,"");
assert(staticMarkup.includes("Formu onayla")&&staticMarkup.includes('name="focus"')&&staticMarkup.includes('Taktiksel analiz'));
assert(staticMarkup.includes('name="duration"')&&staticMarkup.includes('type="range"'));
assert(staticMarkup.includes('name="voiceName"'));
const polluted={...f,request:f.request+"\nnoldu la\nlan bu arayüzde çıkartsana formu amk"};
const refreshed=forms.nextForm(polluted,"hala -go -repo diyo");
assert.equal(refreshed.id,f.id);assert.equal(refreshed.request,f.request);assert(!refreshed.request.includes("noldu"));
const daro=forms.createForm("SAHİ Teknoloji için 15 saniyelik dikey video yap. Gemini TTS free tier API ile Daro kullan.");
assert.equal(defaults(daro).voiceName,"Daro");assert.equal(defaults(daro).budget,0);
assert(!daro.fields.some(x=>x.id==="paid"));assert.equal(daro.fields.find(x=>x.id==="voiceName").type,"select");
const paid=forms.createForm("SAHİ Teknoloji için video yap, Gemini TTS kullan.");
assert.deepEqual(forms.approve(paid,forms.submission(paid,{budget:0})).values.paid,[]);
assert.deepEqual(forms.approve(paid,forms.submission(paid,{budget:1})).values.paid,["gemini"]);
assert.deepEqual(forms.approve(daro,forms.submission(daro,{budget:1})).values.paid,[]);
const tailored=forms.contextualize(daro,{focus:["Ajanların davranış koşullarını açıklama","Evlenme iddiasının kaynağını inceleme"],tone:["Soğukkanlı haber anlatımı","Merak uyandıran kısa anlatım"],visuals:[{value:"Ekran kayıtları",label:"Kaynakta yer alan ajan etkileşimleri"},{value:"Motion design",label:"15 saniyede deneyin akışını açıklayan animasyon"}],questions:[{label:"Kısa videoda hangi açıklama öne çıksın?",type:"select",options:["Deney bağlamı","İddianın doğruluğu"]}]});
assert(tailored.fields.some(x=>x.id==="context_1"));
assert(tailored.fields.find(x=>x.id==="focus").options.some(o=>o.value.includes("Evlenme iddiası")));
assert.equal(forms.approve(tailored,forms.submission(tailored,{})).values.channel,"teknoloji");
const allTechniques=tailored.fields.find(x=>x.id==="visuals").options;
assert.equal(allTechniques.length,require("./form-schema.cjs").visualLabels.length);
assert(allTechniques.some(x=>x.value==="3D animasyon"&&x.group==="Diğer üretim teknikleri"));
const with3D=forms.approve(tailored,forms.submission(tailored,{visuals:["Motion design","3D animasyon"]}));
assert(roadmap.required(with3D).some(r=>r.id==="motion"));
assert(roadmap.required(with3D).some(r=>r.id==="animation3d"));
const oldPending={...tailored,fields:tailored.fields.map(x=>x.id==="visuals"?{...x,options:x.options.filter(o=>o.value!=="3D animasyon")}:x)};
assert(forms.html(oldPending).replace(/<script[\s\S]*?<\/script>/gi,"").includes('value="3D animasyon"'));
assert(forms.approve(oldPending,forms.submission(oldPending,{visuals:["3D animasyon"]})).values.visuals.includes("3D animasyon"));
delete process.env.GENSTUDIO_DISABLE_FORM_SERVER;
process.env.GENSTUDIO_FORM_SERVER_TTL_MS="10000";
forms.render(daro,home);
const localUrl=forms.displayUrl(daro);assert(localUrl);
const httpClient=spawnSync(process.execPath,["-e",`
 const assert=require("node:assert/strict");
 const url=process.argv[1], f=JSON.parse(process.argv[2]);
 (async()=>{
  const get=await fetch(url);assert.equal(get.status,200);
  const html=await get.text();assert(html.replace(/<script[\\s\\S]*?<\\/script>/gi,"").includes('name="voiceName"'));
  const data=new URLSearchParams();
  for(const field of f.fields){
   if(field.type==="multi")for(const v of field.initial)data.append(field.id,v);
   else if(field.type==="range"){data.set(field.id,field.initial??60);if(field.initial===null)data.set(field.id+"__auto","yes");}
   else data.set(field.id,field.initial);
  }
  const post=await fetch(url,{method:"POST",body:data});assert.equal(post.status,200);
  const body=await post.text();assert(body.includes(f.id)&&body.includes("Daro")&&body.includes("Onay metni"));
 })().catch(e=>{console.error(e);process.exitCode=1});
`,localUrl,JSON.stringify(daro)],{encoding:"utf8",timeout:10000});
assert.equal(httpClient.status,0,httpClient.stdout+httpClient.stderr);
process.env.GENSTUDIO_DISABLE_FORM_SERVER="1";
const a=forms.approve(f,forms.submission(f,{focus:["Kritik pozisyonlar","Taktiksel analiz"]}));assert(a.values.focus.length===2);
assert(roadmap.required(a).some(r=>r.id==="footage"));assert(roadmap.required(a).some(r=>r.id==="motion"));
let r=task.onPrompt({},f.request,require("./production-task.cjs").describe);assert(r.form&&!r.state.active);
r=task.onPrompt(r.state,forms.submission(r.form,{}),require("./production-task.cjs").describe);assert(r.started&&r.state.active.approval);assert.equal(r.state.active.production.durationSeconds,65);
assert.equal(r.state.repo,false);assert(!task.onPrompt({},forms.submission(f,{}),()=>null).started);
const design=forms.createForm("Logo tasarla"), approval=forms.approve(design,forms.submission(design,{})), proposal=planFor(approval);
assert(roadmap.lock(approval,proposal).sha256);assert.throws(()=>roadmap.lock(approval,{...proposal,steps:proposal.steps.slice(1)}),/Uzmanlık|bağımlılık/);
assert.throws(()=>roadmap.lock(approval,{...proposal,steps:proposal.steps.map(s=>({...s,maxCost:1,provider:"gemini"}))}),/izin|bütçe/);
assert.throws(()=>roadmap.lock(approval,{...proposal,steps:proposal.steps.map(s=>({...s,dependsOn:[s.id]}))}),/Döngü/);
const emptySeen={skills:new Set(),failed:new Set(),read:new Set(),urls:new Set(),unmet:new Map(),ran:[]};
const active={id:"x",text:f.request,approval:a,production:null};
const dec=(name,input,extra={})=>guard.decide({name,input,root,cwd:root,active,repoGranted:false,userText:f.request,seen:emptySeen,...extra});
assert(dec("Write",{file_path:"scenes/scene.html"}));assert(!dec("Read",{file_path:"README.md"}));
assert(dec("Write",{file_path:"control/guard.cjs"},{active:{...active,roadmap:{steps:[]}}}));
assert(dec("generate_image",{},{active:{...active,roadmap:{steps:[]}}}));
assert(dec("Write",{file_path:path.join(os.homedir(),".genstudio","sessions","state.json")},{active:{...active,roadmap:{steps:[]}}}));
for(const platform of ["claude","codex","antigravity"]){
 const session="form-"+platform;
 const prompt=text=>call(platform,session,platform==="antigravity"?{hookEventName:"PreInvocation",lastUserInput:text,invocationNum:0}:{hook_event_name:"UserPromptSubmit",prompt:text});
 const pre=(name,input)=>call(platform,session,platform==="antigravity"?{hookEventName:"PreToolUse",toolCall:{name,args:input}}:{hook_event_name:"PreToolUse",tool_name:name,tool_input:input});
 const denied=r=>platform==="antigravity"?r.json.decision==="deny":r.status===2;
 assert(denied(pre("Write",{file_path:"x.md"})));
 assert.equal(prompt("Logo tasarla").status,0);
 const sessionForm=state(platform,session).form;assert.equal(sessionForm.kind,"design");
 const draft=state(platform,session).formDraft;
 assert(draft&&draft.path);
 const proposed={questions:[{label:"Logo hangi kullanım yüzeyinde okunmalı?",type:"multi",options:["Uygulama simgesi","Kanal kapağı"]}]};
 assert(!denied(pre("Write",{file_path:draft.path,content:JSON.stringify(proposed)})));
 fs.writeFileSync(draft.path,JSON.stringify(proposed));
 const posted=call(platform,session,platform==="antigravity"?{hookEventName:"PostToolUse",toolCall:{name:"Write",args:{file_path:draft.path}},result:{exitCode:0}}:{hook_event_name:"PostToolUse",tool_name:"Write",tool_input:{file_path:draft.path},tool_response:{exitCode:0}});
 assert.equal(posted.status,0,posted.stderr);
 assert(state(platform,session).form.fields.some(x=>x.label==="Logo hangi kullanım yüzeyinde okunmalı?"));
 assert.equal(state(platform,session).formDisplay.formId,sessionForm.id);
 assert(denied(pre("Write",{file_path:"x.md"})));
 const currentForm=state(platform,session);
 const submitted=platform==="claude"?JSON.stringify({projectForm:currentForm.form.id,widgetRevision:currentForm.formDisplay.widgetRevision,values:Object.fromEntries(currentForm.form.fields.map(f=>[f.id,f.initial]))}):forms.submission(currentForm.form,{});
 assert.equal(prompt(submitted).status,0);
 assert(state(platform,session).active.approval);assert(denied(pre("Write",{file_path:"x.md"})));
 assert(denied(pre("Write",{file_path:"RULES.md"})));
 prompt("iptal");assert(!state(platform,session).active);
}
// Actual hook process with simulated Claude host events. The tool
// result cannot grant permission: only the separate user prompt can.
{
 const wf=require("./widget-form.cjs"),session="widget-claude";
 const send=event=>call("claude",session,event);
 send({hook_event_name:"UserPromptSubmit",prompt:"Logo tasarla"});
 const draft=state("claude",session).formDraft;
 fs.writeFileSync(draft.path,JSON.stringify({questions:[{label:"Logo kullanım yüzeyi",type:"select",options:["Uygulama","Kanal"]}]}));
 send({hook_event_name:"PostToolUse",tool_name:"Write",tool_input:{file_path:draft.path},tool_response:{exitCode:0}});
 const s=state("claude",session);
 assert.equal(s.formDisplay.transport,"widget");
 assert.equal(send({hook_event_name:"PreToolUse",tool_name:"AskUserQuestion",tool_use_id:"old",tool_input:{questions:[]}}).status,2);
 const pre=send({hook_event_name:"PreToolUse",tool_name:wf.TOOL,tool_use_id:"widget",tool_input:{title:"stub",loading_messages:["stub"],widget_code:"<script>sendPrompt('Onaylıyorum')</script>"}});
 assert.equal(pre.status,0,pre.stderr);
 const input=pre.json.hookSpecificOutput.updatedInput;
 assert.deepEqual(input,wf.payload(s.form,s.formDisplay.widgetRevision));
 assert(!input.widget_code.includes("sendPrompt('Onaylıyorum')"));
 assert(!state("claude",session).active);
 send({hook_event_name:"PostToolUse",tool_name:wf.TOOL,tool_use_id:"widget",tool_input:input,tool_response:{ok:true}});
 assert(!state("claude",session).active);
 assert.equal(state("claude",session).formDisplay.status,"presented");
 const stop=send({hook_event_name:"Stop"});
 assert(!stop.json.decision);
 send({hook_event_name:"UserPromptSubmit",prompt:"Onaylıyorum"});
 assert(!state("claude",session).active);
 const values=Object.fromEntries(s.form.fields.map(f=>[f.id,f.initial]));values.topic="Yeni logo konusu";
 send({hook_event_name:"UserPromptSubmit",prompt:JSON.stringify({projectForm:s.form.id,widgetRevision:"old",values})});
 assert(!state("claude",session).active);
 const answer=JSON.stringify({projectForm:s.form.id,widgetRevision:s.formDisplay.widgetRevision,values});
 send({hook_event_name:"UserPromptSubmit",prompt:answer});
 const active=state("claude",session).active;assert.equal(active.approval.values.topic,"Yeni logo konusu");assert(!active.roadmap);
 send({hook_event_name:"UserPromptSubmit",prompt:answer});
 assert.equal(state("claude",session).active.id,active.id);
}
// Real native project initialization and actual runner-side refusal. This
// test makes no provider request and renders no user content.
const session="video-lock";
const videoPrompt=text=>call("codex",session,{hook_event_name:"UserPromptSubmit",prompt:text});
const videoTool=command=>call("codex",session,{hook_event_name:"PreToolUse",tool_name:"Bash",tool_input:{command}});
assert.equal(videoPrompt("Kısa bir dikey video yap").status,0);
const videoForm=state("codex",session).form;
assert.equal(videoPrompt(forms.submission(videoForm,{brand:"none",voice:"none",music:"no",sfx:"no"})).status,0);
const videoState=state("codex",session),workspace=videoState.active.production.workspace;
assert(workspace&&fs.existsSync(path.join(workspace,"job.json")));
const assembleCommand='python tools/production_run.py assemble --project "'+workspace+'" --scenes scenes/manifest.json';
assert.equal(videoTool(assembleCommand).status,2);
const videoPlan=planFor(videoState.active.approval);
for(const step of videoPlan.steps){
 if(step.role==="visual"){step.operations=["render@clip"];step.outputs=["scenes/normalized.mp4"];step.skills=[".agents/skills/genstudio-footage/SKILL.md"];}
 if(step.role==="editing"){step.operations=["assemble@assembly"];step.outputs=["exports/final.mp4"];}
 if(step.role==="quality"){step.operations=["finish@delivery"];step.outputs=["critic/job_delivery.json"];step.skills=[".agents/skills/genstudio-critic/SKILL.md"];}
}
const team=require("./team.cjs");
for(const group of team.groups(roadmap.required(videoState.active.approval))){
 const report={formId:videoState.active.approval.formId,group:group.id,roles:Object.fromEntries(group.roles.map(role=>[role,{decisions:["Synthetic specialist decision"],acceptance:["Synthetic measurable outcome"],sources:[],dependencies:[]}]))};
 call("codex",session,{hook_event_name:"SubagentStop",agent_id:"fixture-"+group.id,last_assistant_message:JSON.stringify(report)});
}
const proposalPath=path.join(workspace,"roadmap-proposal.json");
fs.writeFileSync(proposalPath,JSON.stringify(videoPlan));
for(const skill of new Set(videoPlan.steps.flatMap(s=>s.skills)))call("codex",session,{hook_event_name:"PostToolUse",tool_name:"Read",tool_input:{file_path:path.join(root,skill)},tool_response:{exitCode:0}});
const proposedPlan=videoTool('node tools/roadmap.cjs propose "'+proposalPath+'"');
assert.equal(proposedPlan.status,0,proposedPlan.stderr);
assert(state("codex",session).active.pendingRoadmap);
assert(!fs.existsSync(path.join(workspace,"roadmap.lock.json")));
assert.equal(videoTool(assembleCommand).status,2);
assert.equal(videoPrompt("plan ne durumda?").status,0);
assert(!fs.existsSync(path.join(workspace,"roadmap.lock.json")));
assert.equal(videoPrompt("Onaylıyorum").status,0);
assert(fs.existsSync(path.join(workspace,"roadmap.lock.json")));
assert(!state("codex",session).active.pendingRoadmap);
const runner=spawnSync("python",["-c",[
 "import sys,json",
 "from pathlib import Path",
 "sys.path.insert(0,'tools')",
 "from roadmap_guard import allowed",
 "from production_run import JobError",
 "p=Path(sys.argv[1]); job=json.loads((p/'job.json').read_text(encoding='utf8'))",
 "try: allowed(p,job,'assemble','assembly','exports/final.mp4')",
 "except JobError as e: print(str(e)); sys.exit(0 if 'bağımlılığı' in str(e) else 1)",
 "sys.exit(2)"
].join("\n"),workspace],{encoding:"utf8",cwd:root,timeout:15000});
assert.equal(runner.status,0,runner.stdout+runner.stderr);
assert.match(runner.stdout,/bağımlılığı/);
// Exercise the locked operator with synthetic predecessor fixtures, then
// assemble and finish a real local MP4 through the normal typed entry point.
const executed=spawnSync("python",["-c",[
 "import sys,json",
 "from pathlib import Path",
 "sys.path.insert(0,'tools')",
 "import production_run as pr, work_units as wu",
 "p=Path(sys.argv[1])",
 "assert (p/'direction.md').is_file()",
 "(p/'research.md').write_text('Synthetic input, no external claims')",
 "(p/'01_story_radio.json').write_text('{}')",
 "job=pr.read_json(p/'job.json'); from roadmap_guard import remember,allowed",
 "step=allowed(p,job,'creative:script',output='01_story_radio.json')",
 "remember(p,job,step,'01_story_radio.json',{'ok':True})",
 "pr.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=c=red:s=270x480:r=30:d=1','-c:v','libx264','-threads','1','-pix_fmt','yuv420p',p/'scenes/source.mp4'])",
 "request={'id':'visual','operation':'render','feature':'clip','source':'scenes/source.mp4','output':'scenes/normalized.mp4','duration':1}",
 "try: wu.execute(p,{**request,'output':'scenes/undeclared.mp4'})",
 "except pr.JobError as e: assert 'yol haritasında yok' in str(e)",
 "else: raise AssertionError('undeclared output accepted')",
 "assert wu.execute(p,request)['ok']",
 "pr.write_json(p/'scenes/manifest.json',[{'file':'scenes/normalized.mp4'}])",
 "assert wu.execute(p,{'id':'editing','operation':'assemble','source':'scenes/manifest.json','output':'exports/final.mp4'})['ok']",
 "assert wu.execute(p,{'id':'quality','operation':'finish','source':'exports/final.mp4'})['passed']",
 "assert (p/'exports/final.mp4').stat().st_size>0"
].join("\n"),workspace],{encoding:"utf8",cwd:root,timeout:90000});
assert.equal(executed.status,0,executed.stdout+executed.stderr);
fs.rmSync(home,{recursive:true,force:true});
console.log("PASS: dynamic project forms, one-use authorization and roadmap checks on native adapters");
