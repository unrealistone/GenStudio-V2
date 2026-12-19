"use strict";
// A single user-authorized exception, scoped to one task and one exact
// tool invocation. No native permission override, OS dialog, or broad grant.
const crypto=require("node:crypto");
const {markers,specialIdentity}=require("./request-contract.cjs");
function identity(event,active){
  const value=specialIdentity(event,active);
  return value===null?null:crypto.createHash("sha256").update(value).digest("hex");
}
function onPrompt(previous,next,event){
  if(event.hook_event_name!=="UserPromptSubmit"||!next?.active||event.delegated===true)return next;
  if(typeof event.agent_id==="string"&&Object.hasOwn(previous?.active?.children??{},event.agent_id))return next;
  const active={...next.active};
  const pending=previous?.active?.exception;
  if(active.goTurn||!pending)delete active.exception;
  else active.exception={identity:pending.identity,approved:markers(event.prompt).includes("-onay")};
  // Only a real user event, never plan.json/tool output, creates paid scope.
  const paid=require("./paid-intent.cjs");
  if(active.learningMode!=="review"){
    if(active.goTurn||!previous?.active)active.paidProviders=paid.paidScope(active.request?.text);
    else if(markers(event.prompt).includes("-onay")||paid.paidScope(event.prompt).length)active.paidProviders=[...new Set([...(previous.active.paidProviders??[]),...paid.paidScope(event.prompt)])];
  }
  active.longReply=markers(event.prompt).includes("-uzun");
  return {...next,active};
}
function decide(event,verdict){
  if(verdict.allow||verdict.ask!==true)return verdict;
  const state=verdict.state,active=state?.active;
  const deny=(reason,next=state)=>({allow:false,reason,state:next});
  if(!active?.request?.text)return deny("Yetkili görev kaydı bulunamadı.");
  if(verdict.grantable===true||verdict.repoEntryChange===true)return deny("Bu işlem için açık oturumluk repo yetkisi gerekir. Normal görevi sürdür; kendiliğinden repo yetkisi üretme.");
  if(verdict.approvalKind!=="special")return deny("Bu çağrı doğrulanamadı. Kullanıcıdan teknik onay isteme; güvenli, doğrulanmış yöntemi kullan. "+verdict.reason);
  if(active.learningMode==="review"||event.delegated===true||typeof event.agent_id==="string"&&Object.hasOwn(active.children??{},event.agent_id))return deny("Alt görev veya öğrenme incelemesi özel yetkiyi genişletemez.");
  const key=identity(event,active);
  if(!key)return deny("Özel çağrı tanımlanamadı.");
  const prior=active.exception;
  if(prior?.approved===true){
    if(prior.identity!==key)return deny("Onay yalnız önceki, aynı özel işlem içindir. Farklı işlemi yürütme.");
    const next={...active};delete next.exception;
    return {allow:true,state:{...state,active:next},exceptionApproved:true};
  }
  return deny("Bu çağrı yapılmadı. "+verdict.reason+" Yalnız gerçek özel işlemse hedefi ve işlemi açıkça belirt; kullanıcı -onay verirse aynı çağrı bir kez çalışabilir. Normal işlerde yeni onay isteme.",{...state,active:{...active,exception:{identity:key,approved:false}}});
}
module.exports={onPrompt,decide};
