"use strict";
// Regression: the user's full-video request and later corrections are separate
// from critique-only conversation. Real hook subprocess, isolated disk; no API.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(os.tmpdir(),'gs-production-'));
const env={...process.env,HOME:home,USERPROFILE:home,GENSTUDIO_JOB_HOME:path.join(home,'jobs'),GENSTUDIO_PROJECTS_DIR:'',GENSTUDIO_PROJECTS_REMOTE:'',GENSTUDIO_ENV_REMOTE:''};
const base={session_id:'production-regression',cwd:root};
function call(hook_event_name,extra={}){const r=spawnSync(process.execPath,[path.join(root,'control','hook.cjs'),'claude'],{env,input:JSON.stringify({...base,hook_event_name,...extra}),encoding:'utf8',timeout:30000});if(r.error)throw r.error;return r;}
function state(){const d=path.join(home,'.genstudio','sessions');return JSON.parse(fs.readFileSync(path.join(d,fs.readdirSync(d).find(x=>/^[a-f0-9]{64}\.json$/.test(x))),'utf8')).state;}
const prompt=prompt=>call('UserPromptSubmit',{prompt});
const pre=(tool_name,tool_input)=>call('PreToolUse',{tool_name,tool_input});
const post=(tool_name,tool_input,tool_response)=>call('PostToolUse',{tool_name,tool_input,tool_response});
const stop=last_assistant_message=>call('Stop',{last_assistant_message});
try{
  const brief='Sahi Futbol kanalı için bir video yapacağız. Dikey bir video olacak 30 saniyelik. Gündem içerikli bi video olacak. Araştır, gerçek görseller ve videolar kullanarak motion graphics ve animasyonlarla zenginleştir. Seslendirme Gemini Flash TTS ile benim ses klonum ile yapılacak.\n\nDiğer proje dosyalarına bakma yeni klasör aç içinde çalış Drive’da';
  prompt(brief);assert(!state().active);assert(!fs.existsSync(path.join(home,'jobs')));
  const first=prompt('-go');assert.equal(first.status,0,first.stderr);
  const a=state().active,job=a.production;assert(job.workspace,JSON.stringify(job));assert.equal(job.durationSeconds,30);assert.equal(job.aspect,'9:16');assert(job.clone&&job.gemini&&job.requiresPhoto&&job.requiresFootage&&job.drive&&job.noOtherProjects);
  assert(first.stdout.includes(job.workspace),first.stdout);assert.equal(job.missingContext.length,0,JSON.stringify(job.missingContext));
  const story=path.join(job.workspace,'01_story_radio.json'),context=path.join(job.workspace,'script','style_context.md');
  assert.equal(pre('Write',{file_path:story,content:'{}'}).status,2);
  assert.equal(pre('Read',{file_path:context}).status,0);
  post('Read',{file_path:context},{content:fs.readFileSync(context,'utf8')});assert(state().active.production.styleRead);
  const other=path.join(path.dirname(job.workspace),'other','script.md');assert.equal(pre('Read',{file_path:other}).status,2);
  fs.writeFileSync(path.join(job.workspace,'script_draft.md'),'test draft');
  const partial=stop('Metin hazır, video yok.\nGörev durumu: tamamlanmadı');assert.equal(JSON.parse(partial.stdout).decision,'block',partial.stdout);assert.equal(state().active.production.id,job.id);
  prompt('onaylıyorum -go');assert.equal(state().active.production.id,job.id);assert(!state().active.production.voiceApprovalIssued);
  prompt('Devam');
  // Exact real-world regression: a contextual yes must not replace the video job.
  stop('Gemini TTS ses maliyetini onaylıyor musun ve anahtara nasıl erişeyim?');
  assert(state().active.production.pendingVoiceApproval);
  prompt('onaylıyorum -go');assert.equal(state().active.production.id,job.id);assert(state().active.production.voiceApprovalIssued);assert(JSON.parse(fs.readFileSync(path.join(job.workspace,"job.json"),"utf8")).preflight.gemini_task_cost_approved);const grant=path.join(home,'.genstudio','voice-grants',job.id+'.json');assert(fs.existsSync(grant));const claim=spawnSync('python3',['-c','import sys;sys.path.insert(0,"tools");from cost_guard import consume_voice_grant;consume_voice_grant(sys.argv[1],"gemini-3.8-flash-tts","test","")',job.workspace],{cwd:root,env,encoding:'utf8'});assert.equal(claim.status,0,claim.stderr);assert(fs.existsSync(grant.replace(/\.json$/,'.used')));const again=spawnSync('python3',['-c','import sys;sys.path.insert(0,"tools");from cost_guard import consume_voice_grant;consume_voice_grant(sys.argv[1],"gemini-3.8-flash-tts","test","")',job.workspace],{cwd:root,env,encoding:'utf8'});assert.notEqual(again.status,0);
  prompt('Metni daha samimi yap. -go\n\nbi bu dile bak bi senin yazdığına');assert.equal(state().active.production.id,job.id);assert.equal(state().active.turnMode,'work');assert(state().active.request.refinements.at(-1).includes("Metni daha samimi yap"));
  prompt('Bi metni oku kendine kritik ver');assert.equal(state().active.turnMode,'review');assert.equal(pre('Write',{file_path:story,content:'{}'}).status,2);
  stop('Eleştiri: tempo düzensiz.');assert.equal(state().active.production.id,job.id);
  prompt('Devam');assert.equal(state().active.turnMode,'work');assert.equal(state().active.production.id,job.id);
  // A new subject without GO does not inherit a video authorization.
  prompt('Bilgisayarımın fiyatı ne?');assert.equal(state().active.turnMode,'conversation');assert.equal(pre('Read',{file_path:context}).status,2);
  prompt('Devam');assert.equal(state().active.turnMode,'work');
  assert.equal(fs.readdirSync(path.dirname(job.workspace)).length,1);
  console.log('PASS: actual hook process, full-video contract, initial context, no old project, draft-only rejected, multiline GO, same job, critique and unrelated conversation isolated');
}finally{fs.rmSync(home,{recursive:true,force:true});}
