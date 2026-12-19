"use strict";
// Only an actual user task can authorize an effect. No second command or
// agent-created exception is accepted. Exact external messages are a typed,
// one-use effect; ambiguous effects must go through a registered operation.
const crypto=require("node:crypto");
const {markers}=require("./request-contract.cjs");
function onPrompt(previous,next,event){
  if(event.hook_event_name!=="UserPromptSubmit"||!next?.active||event.delegated===true)return next;
  if(typeof event.agent_id==="string"&&Object.hasOwn(previous?.active?.children??{},event.agent_id))return next;
  const active={...next.active};
  delete active.exception;
  if(active.goTurn)delete active.usedTaskEffects;
  const paid=require("./paid-intent.cjs");
  if(active.learningMode!=="review"){
    if(active.goTurn||!previous?.active)active.paidProviders=paid.paidScope(active.request?.text);
    else if(paid.paidScope(event.prompt).length)active.paidProviders=[...new Set([...(previous.active.paidProviders??[]),...paid.paidScope(event.prompt)])];
  }
  active.longReply=markers(event.prompt).includes("-uzun");
  return {...next,active};
}
function explicitMessage(event,active){
  if(!["SendMessage","send_input","send_message"].includes(event.tool_name))return null;
  const q=event.tool_input??{};
  if(Object.keys(q).some(k=>!["to","recipient","Recipient","agent_id","id","target","message","content","text","type"].includes(k)))return null;
  if(q.type!==undefined&&q.type!=="message")return null;
  const targets=["to","recipient","Recipient","agent_id","id","target"].filter(k=>Object.hasOwn(q,k));
  const bodies=["message","content","text"].filter(k=>Object.hasOwn(q,k));
  if(targets.length!==1||bodies.length!==1)return null;
  const target=q[targets[0]],body=q[bodies[0]];
  if(typeof target!=="string"||typeof body!=="string"||!target.trim()||!body.trim())return null;
  const raw=String(active.request?.text??"").replace(/```[\s\S]*?(?:```|$)/g,"");
  for(const line of raw.split(/\r?\n/)){
    if(/^\s*>/.test(line))continue;
    const text=line.trim().replace(/(?:\s+-(?:go|repo|uzun|learn))+[.!]?$/iu,"").trim();
    const m=/^(.+?) sohbetine ["“]([^"”\r\n]+)["”] mesajını gönder[.!]?$/iu.exec(text);
    if(m&&m[1]===target&&m[2]===body)return [target,body];
    const n=/^["“]([^"”\r\n]+)["”] mesajını (.+?) sohbetine gönder[.!]?$/iu.exec(text);
    if(n&&n[2]===target&&n[1]===body)return [target,body];
  }
  return null;
}
function decide(event,verdict){
  if(verdict.allow||verdict.ask!==true)return verdict;
  const state=verdict.state,active=state?.active;
  const deny=reason=>({allow:false,ask:false,reason,state});
  if(!active?.request?.text)return deny("Yetkili görev kaydı bulunamadı.");
  if(verdict.grantable===true||verdict.repoEntryChange===true)return deny("bu çağrı yapılmadı. Repo değişikliği için oturumluk -repo yetkisi gerekir; bağımsız işleri sürdür.");
  if(verdict.approvalKind!=="special")return deny("Bu çağrı doğrulanamadı. Kullanıcıdan teknik onay isteme; güvenli, doğrulanmış yöntemi kullan. "+verdict.reason);
  if(active.learningMode==="review"||event.delegated===true||typeof event.agent_id==="string"&&Object.hasOwn(active.children??{},event.agent_id))return deny("Alt görev veya öğrenme incelemesi özel yetkiyi genişletemez.");
  const message=explicitMessage(event,active);
  const key=message&&crypto.createHash("sha256").update(JSON.stringify(["message",...message])).digest("hex");
  if(key&&!(active.usedTaskEffects??[]).includes(key)){
    return {allow:true,state:{...state,active:{...active,usedTaskEffects:[...(active.usedTaskEffects??[]),key]}},taskEffectAuthorized:true};
  }
  return deny("Bu çağrı yapılmadı. "+verdict.reason+" Ayrı onay isteme. Yalnız mevcut gerçek kullanıcı göreviyle eşleşen, sistemce tanımlı işlemleri yürüt; doğrulanamayan etkiyi atlama veya bağımsız iş parçalarını durdurma.");
}
module.exports={onPrompt,decide,explicitMessage};
