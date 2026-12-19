"use strict";
// Only provider user events can create user authority. A task's scope and
// a session's maintenance permission are separate, immutable grants.
const COMMANDS="go|repo|uzun|learn";
const production=require("./production-task.cjs");
const intent=require("./creative-intent.cjs");
const token=new RegExp(`-(?:${COMMANDS})\\b`,"giu");
function markers(prompt){
  if(typeof prompt!=="string")return [];
  const s=prompt.replace(/```[\s\S]*?(?:```|$)|`[^`\r\n]*`|"[^"\r\n]*"|“[^”\r\n]*”|‘[^’\r\n]*’|(^|[\s(])'[^'\r\n]*'(?=$|[\s.,!?;:)])/gu,"¤").replace(/^\s*>[^\n]*(?:\n|$)/gm,"¤\n").trim();
  if(/^go[.!]?$/iu.test(s))return ["-go"];
  const group=`(?:-(?:${COMMANDS})(?:[ \\t]+|(?=[.!]?$)))+`;
  const tail=new RegExp(`(?:^|\\s)(${group})[.!]?$`,"iu").exec(s);
  const prefix=new RegExp(`^((?:-(?:${COMMANDS})(?:[ \\t]+|(?=,)))+),`,"iu").exec(s);
  const result=new Set();
  for(const m of [tail,prefix])if(m)for(const v of m[1].match(token)??[])result.add(v.toLowerCase());
  for(const line of s.split(/\r?\n/)){const m=new RegExp(`(?:^|\\s)(${group})[.!]?$`,"iu").exec(line.trim());if(m)for(const v of m[1].match(token)??[])result.add(v.toLowerCase());}
  return [...result];
}
function controlOnly(prompt){
  const s=String(prompt??"").trim();
  if(!s||/^go[.!]?$/iu.test(s))return true;
  return markers(s).length>0&&/^(?:\s*(?:tamam|devam|evet|peki|olur|başla|dene|yap|yine|et|-(?:go|repo|uzun|learn))\b[\s,.!]*)+$/iu.test(s);
}
const append=(a,b)=>[a,b].filter(Boolean).join("\n");
function capture(previous,next,event,context){
  if(!next||!event)return next;
  const prev=previous??{},type=event.hook_event_name;
  const child=typeof event.agent_id==="string"&&Object.hasOwn(prev.active?.children??{},event.agent_id);
  if(child||event.delegated===true)return next;
  if(["SessionEnd","Interrupt","StopFailure"].includes(type)||context==="revoked")return next;
  const out={...next};
  if(type==="SessionStart"&&event.source!=="compact"&&event.source!=="resume"&&!next.active)return out;
  if(prev.repoUnlocked===true)out.repoUnlocked=true;
  if(prev.creativeProfile)out.creativeProfile=prev.creativeProfile;
  if(prev.lastScript)out.lastScript=prev.lastScript;
  const pending=typeof prev.pendingUserText==="string"?prev.pendingUserText:"";
  const pendingFiles=Array.isArray(prev.pendingUploads)?prev.pendingUploads:[];
  if(type!=="UserPromptSubmit"){
    if(type==="Stop"&&out.active)out.active=production.recordVoiceQuestion(out.active,event.last_assistant_message??event.response_text??"");
    if(type==="Stop"&&!out.active&&prev.active?.production?.kind==="script"&&prev.active.production.workspace&&/(?:^|\n)Görev durumu:\s*tamamlandı(?:\s|$)/iu.test(String(event.last_assistant_message??event.response_text??"")))out.lastScript={workspace:prev.active.production.workspace,id:prev.active.production.id};
    // A completed task must not accidentally seed a new GO. Inactive
    // clarification, in contrast, survives the assistant's response.
    if(!prev.active&&!out.active){if(pending)out.pendingUserText=pending;if(pendingFiles.length)out.pendingUploads=pendingFiles;}
    return out;
  }
  if(typeof event.prompt!=="string")return out;
  const prompt=event.prompt,commands=markers(prompt),substantive=controlOnly(prompt)?"":prompt;
  if(commands.includes("-repo"))out.repoUnlocked=true;
  if(!out.active){
    const text=append(pending,substantive);
    if(text)out.pendingUserText=text;
    const profile=intent.profile(prompt);
    if(profile.voiceProvider||profile.brand)out.creativeProfile=intent.carry(prev.creativeProfile,prompt);
    const uploads=[...new Set([...pendingFiles,...(event.uploaded_files??[])])];
    if(uploads.length)out.pendingUploads=uploads;
    return out;
  }
  const fresh=out.active.goTurn===true||!prev.active;
  let active={...out.active};
  if(fresh){
    const request=active.learningMode==="review"?"Kullanıcının -learn komutuyla yetkilendirdiği öğrenme incelemesi (kalıcı değişiklik yok).":append(prev.active?"":pending,substantive);
    if(!request){out.active=null;delete out.pendingUserText;return out;}
    active.request={text:request,grantPrompt:prompt};
    if(active.learningMode!=="review"){const profile=intent.carry(prev.creativeProfile,request);out.creativeProfile=profile;const spec=production.describe(request,profile);if(spec){active.production=spec;if(spec.kind==="audio"&&(/\b(?:bunu|bu metni|son metni|ayni metni)\b/iu.test(request.normalize("NFKD").replace(/\p{M}/gu,""))||/^\s*(?:tamam\b|simdi\b|peki\b|devam\b)/iu.test(request.normalize("NFKD").replace(/\p{M}/gu,"")))){const prior=prev.active?.production?.kind==="script"?prev.active.production:prev.lastScript;if(prior?.workspace)active.sourceScript={workspace:prior.workspace,id:prior.id};}}}
    active.turnMode="work";
    active.ledger={scope:request,scopeSource:"user",web:false,replyUrls:[],sourceUrls:[],readSources:{},sourceScopeVersion:1,failedTools:[],discovery:false};
    const files=[...new Set([...pendingFiles,...(active.evidence?.uploaded??[])].filter(x=>typeof x==="string").map(x=>x.trim().replace(/\\/g,"/").toLowerCase()))];
    if(files.length)active.evidence={...(active.evidence??{}),uploaded:files,read:active.evidence?.read??[],videoProduced:false,videoVerified:false};
  }else{
    if(prev.active?.request)active.request=prev.active.request;
    if(prev.active?.production){
      active.production=prev.active.production;
      const voiceReply=production.voiceApprovalReply(prev.active,prompt);
      if(!voiceReply&&active.production.pendingVoiceApproval)active.production={...active.production,pendingVoiceApproval:false};
      active.turnMode=production.reviewOnly(prompt)?"review":(voiceReply||controlOnly(prompt)||production.refinement(prompt)||/^\s*(?:devam|tamam|basla|başla|düzelt|duzelt)\b/iu.test(prompt))?"work":"conversation";
      if(substantive&&production.refinement(prompt)&&active.turnMode!=="review")active.request={...active.request,refinements:[...(active.request.refinements??[]),prompt]};
    }
    active.ledger={...(active.ledger??{}),web:false,replyUrls:[]};
  }
  delete out.pendingUserText;delete out.pendingUploads;
  out.active=active;
  return out;
}
function stable(value){
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";
  return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stable(value[k])).join(",")+"}";
}
function specialIdentity(event,active){
  if(!active?.request?.text||typeof event?.tool_name!=="string")return null;
  return stable({request:active.request,tool:event.tool_name,input:event.tool_input??{},cwd:event.cwd??null});
}
module.exports={markers,controlOnly,capture,specialIdentity};
