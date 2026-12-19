"use strict";
// A phase contract is prepared by the controller from the approved brief,
// existing skills, brand and route. A plan checkbox is never evidence.
// Every adapter uses the same observed tool-result receipts.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const native=require('./native-evidence.cjs');
const {writePaths}=require('./shell-policy.cjs');
const READ=new Set(['Read','ReadFile','read_file','view_file']);
const SHELL=new Set(['Bash','PowerShell','exec_command','shell_command','run_command','Shell']);
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const norm=s=>String(s).replace(/\r\n?/g,'\n');
const split=s=>{const lines=norm(s).split('\n');if(lines.at(-1)==='')lines.pop();return lines;};
function textBody(r){
  const body=r?.file??r;
  if(typeof body==='string')return body;
  if(typeof body?.content==='string')return body.content;
  if(typeof body?.text==='string')return body.text;
  if(typeof body?.stdout==='string')return body.stdout;
  if(Array.isArray(body?.content)&&body.content.every(x=>x?.type==='text'&&typeof x.text==='string'))return body.content.map(x=>x.text).join('\n');
  return null;
}
function shellRead(event){
  if(!SHELL.has(event.tool_name))return null;
  const input=event.tool_input??{},cmd=String(input.command??input.CommandLine??'').trim();
  // Only literal read commands. A command which echoes or fabricates a
  // receipt, or mixes a read with an effect, is not a read receipt.
  const atom=`(?:"([^"\\r\\n]+)"|'([^'\\r\\n]+)'|([^\\s;&|<>\\x60$()]+))`;
  let m=new RegExp('^(?:cat(?: --)?|Get-Content -LiteralPath)\\s+'+atom+'$','i').exec(cmd);
  if(m)return {file:m[1]??m[2]??m[3],from:0};
  m=new RegExp("^sed -n ['\"]([1-9]\\d*),([1-9]\\d*)p['\"]\\s+"+atom+'$').exec(cmd);
  return m?{file:m[3]??m[4]??m[5],from:Number(m[1])-1,to:Number(m[2])}:null;
}
function stripShellOutput(text){
  return norm(text).replace(/^(?:Chunk ID:[^\n]*\n)?(?:Wall time:[^\n]*\n)?Process exited with code 0\n(?:Original token count:[^\n]*\n)?(?:Final output:|Output:)\n/,'').replace(/^\s*Command exited with code 0\.\s*\n(?:Output:\s*\n)?/i,'');
}
function readTarget(event){
  const i=event.tool_input??{};
  if(READ.has(event.tool_name))return {file:i.file_path??i.path??i.Path??i.AbsolutePath,from:Number((event.tool_response??event.tool_output)?.file?.startLine??i.offset??i.StartLine??1)-1};
  return shellRead(event);
}
function cwdOf(event){const i=event.tool_input??{};return i.cwd??i.workdir??i.WorkingDirectory??event.cwd??'.';}
function readReceipt(file,event,previous){
  try{
    const target=readTarget(event);if(!target||typeof target.file!=='string'||path.resolve(cwdOf(event),target.file)!==path.resolve(file))return previous;
    const raw=fs.readFileSync(file,'utf8'),all=split(raw),hash=digest(raw);
    let text=textBody(event.tool_response??event.tool_output);if(text===null)return previous;
    if(SHELL.has(event.tool_name))text=stripShellOutput(text);
    let got=split(text),from=target.from;
    const numbered=got.map(x=>/^\s*(\d+)\t(.*)$/.exec(x));
    if(numbered.length&&numbered.every(Boolean)){
      from=Number(numbered[0][1])-1;
      if(numbered.some((m,i)=>Number(m[1])!==from+i+1))return previous;
      got=numbered.map(m=>m[2]);
    }
    if(!Number.isInteger(from)||from<0||!got.length||from+got.length>all.length||got.some((line,i)=>line!==all[from+i]))return previous;
    if(target.to&&from+got.length>target.to)return previous;
    const ranges=[...(previous?.digest===hash?previous.ranges:[]),[from,from+got.length]].sort((a,b)=>a[0]-b[0]);
    const merged=[];for(const range of ranges){const last=merged.at(-1);if(last&&last[1]>=range[0])last[1]=Math.max(last[1],range[1]);else merged.push([...range]);}
    return {digest:hash,ranges:merged,complete:merged.length===1&&merged[0][0]===0&&merged[0][1]===all.length};
  }catch{return previous;}
}
function contextPath(p,phase){const entry=p.phaseContexts?.[phase];return entry&&path.resolve(p.workspace,entry.path);}
function current(p,phase){
  const entry=p.phaseContexts?.[phase],receipt=p.phaseReads?.[phase];if(!entry)return true;
  try{return receipt?.complete===true&&receipt.digest===entry.sha256&&digest(fs.readFileSync(contextPath(p,phase)))===entry.sha256;}catch{return false;}
}
function missing(p,phases){return [...new Set(phases)].filter(phase=>!current(p,phase));}
function observe(p,event){
  if(!p?.phaseContexts||!p.workspace)return p;
  const target=readTarget(event);if(!target||typeof target.file!=='string')return p;
  const file=path.resolve(cwdOf(event),target.file);
  for(const phase of Object.keys(p.phaseContexts)){
    if(contextPath(p,phase)!==file)continue;
    const receipt=readReceipt(file,event,p.phaseReads?.[phase]);
    if(receipt?.digest===p.phaseContexts[phase].sha256){
      const next={...p,phaseReads:{...p.phaseReads,[phase]:receipt}};
      if(phase==='script'){next.styleRead=receipt.complete;next.styleReadReceipt=receipt;}
      return next;
    }
  }
  return p;
}
function invariant(active){
  const p=active?.production;if(!p?.workspace||!p.phaseContexts)return null;
  try{
    const j=JSON.parse(fs.readFileSync(path.join(p.workspace,'job.json'),'utf8'));
    if(Array.isArray(p.missingContext)&&p.missingContext.length)return 'Gerekli mevcut uzmanlık dosyaları eksik: '+p.missingContext.join(', ')+'.';
    if((j.workflow??1)!==(p.workflow??1)||(p.kind&&j.kind!==p.kind)||Boolean(j.creative_protocol)!==Boolean(p.creativeProtocol)||j.id!==p.id||j.workspace!==p.workspace||j.brief!==active.request.text||JSON.stringify(j.phase_contexts)!==JSON.stringify(p.phaseContexts))return 'Yetkilendirilmiş görev/bağlam kaydı değiştirildi; özgün job.json kaydını geri yükle.';
    for(const k of ['genre','aspect','brand','channel','durationSeconds','voice','clone','gemini','news','realMedia','requiresPhoto','requiresFootage','drive','noOtherProjects','managed_host','native_host']){
      if(j[k]!==p[k])return 'Yetkilendirilmiş görev alanı değiştirildi: '+k+'.';
    }
    for(const phase of Object.keys(p.phaseContexts))if(digest(fs.readFileSync(contextPath(p,phase)))!==p.phaseContexts[phase].sha256)return 'Özgün uzmanlık bağlamı değiştirildi: '+p.phaseContexts[phase].path+'.';
    return null;
  }catch{return 'Yetkilendirilmiş görev kaydı okunamadı; aynı görevin özgün hazırlığını geri yükle.';}
}
// The producer owns these inputs and measured results. Apply this to
// visible file destinations BEFORE both direct writes and shell effects.
function protectedRelative(p,rel){
  if(!p?.native_host||typeof rel!=="string")return false;
  const key=rel.replace(/\\/g,"/").toLowerCase();
  if(p.creativeProtocol && (/^script\/(?!material\.md$)/.test(key) ||
      /^(?:scenes|build)\/.*\.(?:html?|js|jsx|tsx|mjs)$/.test(key) || /draft.*\.(?:txt|md)$/.test(key)))return true;
  return key==="job.json"||key==="brief.md"||key==="cost_ledger.jsonl"||
    key==="plan.json"&&p.workflow===2||
    /^(?:parts\/\.(?:receipts|decisions))(?:\/|$)/.test(key)||
    Object.values(p.phaseContexts??{}).some(c=>String(c.path).replace(/\\/g,"/").toLowerCase()===key)||
    /^(?:audio\/(?:word_integrity|raw_words|voice_delivery|trim_record|tts_cache|voice_report|bridge_tts_request|bridge_tts_result)\.json|audio\/(?:raw|clean|trimmed|master_48k)\.wav|critic\/(?:script_pass|production_gate_pass|job_delivery)\.json)$/.test(key);
}
function protectedTarget(p,targets,filename,at){
  if(!p?.native_host||!p.workspace||!targets)return false;
  const roots=targets.paths(p.workspace,undefined,true);
  return targets.paths(filename,at,true).some(file=>roots.some(root=>file.startsWith(root+"/")&&protectedRelative(p,file.slice(root.length+1))));
}
function phasesFor(active,event,policy){
  const p=active.production,i=event.tool_input??{},n=event.tool_name,phases=new Set(),cmd=String(i.command??i.CommandLine??'');
  const add=(...xs)=>xs.forEach(x=>phases.add(x));
  const target=i.file_path??i.path??i.Path??i.AbsolutePath??i.notebook_path;
  const write=(policy.directWrites??[]).includes(n)||/^(?:write_to_file|replace_file_content|edit_file|write_file)$/.test(n);
  const relative=t=>{if(typeof t!=='string'||!p.workspace)return '';const rel=path.relative(p.workspace,path.resolve(cwdOf(event),t)).replace(/\\/g,'/');return rel.startsWith('../')||path.isAbsolute(rel)?'':rel;};
  const targets=write?[...new Set([...writePaths(n,i),target].map(relative).filter(Boolean))]:[];
  if((policy.tools?.web??[]).includes(n)||/^mcp_.*(?:search_web|web_search|fetch_url|navigate)$/.test(n))add('director');
  for(const rel of targets){
    if(protectedRelative(p,rel))return {protected:rel,phases:[]};
    if(!p.native_host&&(rel==='job.json'||rel==='BRIEF.md'||rel.startsWith('parts/.receipts/')||rel.startsWith('parts/.decisions/')||Object.values(p.phaseContexts??{}).some(c=>c.path===rel)))return {protected:rel,phases:[]};
    if(p.creativeProtocol&&rel==="01_story_radio.json")return {creative:rel,phases:[]};
    add('director');
    if(/(?:^|\/)(?:01_story[^/]*|script[^/]*|senaryo[^/]*|narration[^/]*)\.(?:md|txt|json)$/i.test(rel))add('script');
    if(/^(?:02_storyboard|scenes\/|assets\/|build\/)/i.test(rel))add('visual');
    if(/^audio\//i.test(rel))add('audio');
    if(/\.(?:srt|ass|vtt)$/i.test(rel)||/subtitle|altyaz/i.test(rel))add('subtitles');
    if(/^(?:critic\/|04_independent_critic)/.test(rel))add('quality');
  }
  if((SHELL.has(n)||event.hook_event_name==='PreSkillShellCommand')&&!readTarget(event)){
    // Execution is selected by the actual operation, not by the agent's
    // claim in plan.json. Access probes and literal source reads stay free.
    if(/\b(?:production_run\.py["']?\s+voice|tts_natural\.py|voice_pipeline\.py|audio_master\.py)\b/i.test(cmd))add('director','script','audio');
    if(/\b(?:make_ass\.py|subtitle-kit|\.srt\b|\.ass\b)/i.test(cmd)&&!/^(?:cat|head|tail|ls|sed -n)\b/.test(cmd.trim()))add('director','subtitles');
    if(native.renderAttempt(event)||/\b(?:render_scene|render_webgl|render_webcodecs)\b|\b(?:hyperframes|remotion|manim|blender)\b[^\r\n]*\b(?:render|--render-output|-a)\b/i.test(cmd))add('director','visual','quality');
    if(/\bproduction_run\.py["']?\s+assemble\b/i.test(cmd))add('director','visual','quality',...(p.voice||p.news?['script','audio']:[]));
    if(/\b(?:production_gate\.py|production_run\.py["']?\s+finish)\b/i.test(cmd))add(...Object.keys(p.phaseContexts??{}).filter(x=>x!=='subtitles'||p.usedSubtitles));
    if(/\b(?:01_story_radio\.json|script_draft\.(?:txt|md))\b/i.test(cmd)&&!readTarget(event))add('director','script');
  }
  if((policy.tools?.delegate??[]).includes(n)&&/^(?:Agent|Task|spawn_agent|invoke_subagent|define_subagent|run_workflow)$/.test(n))add('director');
  if(n==='SendUserFile')add(...Object.keys(p.phaseContexts??{}).filter(x=>x!=='subtitles'||p.usedSubtitles));
  return {phases:[...phases]};
}
function gate(active,event,policy){
  const p=active?.production;if(!p?.phaseContexts||!p.workspace)return null;
  const {phases,protected:fixed,creative}=phasesFor(active,event,policy);
  if(creative)return "Bu yaratıcı çıktı seçilen üretim girdisinden ortak yürütücü ile oluşturulur: "+creative+". production_run.py part/execute (operation: creative) kullan; yeni onay gerekmez.";
  if(fixed)return 'GenStudio görev kaydı sistem tarafından oluşturulur; değiştirilemez: '+fixed+'.';
  if(!phases.length)return null;
  const invalid=invariant(active);if(invalid)return invalid;
  // Version 2 delivers the context itself at task/worker startup. The
  // controller no longer requires a separate agent Read or a tick receipt.
  if(p.workflow===2)return null;
  const absent=missing(p,phases);
  return absent.length?'İşlemden önce ilgili mevcut uzmanlık bağlamını tam oku: '+absent.map(k=>contextPath(p,k)).join(' | ')+'. Aynı görev yetkili; kullanıcıdan tekrar izin isteme.':null;
}
function finishIssues(active){
  const p=active?.production;if(!p?.phaseContexts)return [];
  const invalid=invariant(active);if(invalid)return [invalid];
  if(p.workflow===2)return [];
  return missing(p,Object.keys(p.phaseContexts).filter(x=>x!=='subtitles'||p.usedSubtitles)).map(k=>'Gerekli uzmanlık bağlamı okunmadı: '+contextPath(p,k));
}
function bundle(active,selection){
  const p=active?.production;
  if(p?.workflow!==2||!p.workspace||active.turnMode!=="work")return "";
  const issue=invariant(active);if(issue)throw Error(issue);
  const phases=selection??Object.keys(p.phaseContexts??{});
  const text=[];
  for(const phase of [...new Set(phases)]){
    const file=contextPath(p,phase);if(!file)continue;
    text.push(fs.readFileSync(file,"utf8"));
  }
  return text.length?"\n\n# GenStudio otomatik uzmanlık bağlamı\n"+text.join("\n\n"):"";
}
function workerPhases(active,text){
  const s=String(text??"").toLocaleLowerCase("tr");
  const groups=[['script',/metin|senaryo|script|narrat|writing|araştır|research/],['audio',/ses|audio|voice|tts|sound/],['visual',/görsel|visual|motion|render|sahne|scene|animasyon|blender|3d|cad|footage|clip|kurgu/],['subtitles',/altyaz|subtitle|caption/],['quality',/kalite|quality|critic|review|denet/]];
  const selected=groups.filter(([,r])=>r.test(s)).map(([k])=>k);
  return selected.length?['director',...selected]:undefined;
}
module.exports={protectedRelative,protectedTarget,bundle,workerPhases,readReceipt,readTarget,observe,current,missing,phasesFor,gate,finishIssues,invariant};
