"use strict";
const NORMAL=["read","web","work","delegate"];
const HEX=/^[a-f0-9]{64}$/;
const marker=/\n\[GenStudio alt görev bileti: ([a-f0-9]{64})\]\s*$/;
const normalize=s=>String(s??"").replace(/\r\n/g,"\n").trim();
const hasTicket=prompt=>typeof prompt==="string"&&marker.test(prompt);
function activeRecord(key,id,fingerprint,io){
  const seen=new Set();let first=null;
  while(true){
    if(!HEX.test(key??"")||!HEX.test(id??"")||seen.has(key))return null;
    seen.add(key);
    const r=io.readSession(key);
    if(!r||r.fingerprint!==fingerprint||r.namespace!==io.namespace||r.grantId!==id||!Array.isArray(r.state?.active?.scopes))return null;
    first??=r;
    if(!r.delegation)return first;
    key=r.delegation.parentKey;id=r.delegation.parentGrant;
  }
}
function live(link,fingerprint,io){return !!link&&!!activeRecord(link.parentKey,link.parentGrant,fingerprint,io)}
function issue(specs,parent,fingerprint,io,workspacePaths=[]){
  if(!Array.isArray(specs)||!specs.length)throw Error("Alt görev çağrısında geçerli görev metni bulunamadı.");
  const record=activeRecord(parent.key,parent.grantId,fingerprint,io);
  if(!record||!record.state.active.scopes.includes("delegate"))throw Error("Ana görev yetkisi doğrulanamadı.");
  const workspaceKey=s=>String(s).replace(/\\/g,"/").replace(/\/+$/,"").toLowerCase();
  for(const s of specs){
    if(!s||typeof s!=="object"||Array.isArray(s)||typeof s.Prompt!=="string"||!s.Prompt.trim()||hasTicket(s.Prompt))throw Error("Alt görev metni doğrulanamadı.");
    if(s.Workspace!==undefined&&s.Workspace!==null&&s.Workspace!==""&&
      (typeof s.Workspace!=="string"||(!["inherit","branch","share"].includes(s.Workspace.toLowerCase())&&!workspacePaths.some(p=>workspaceKey(p)===workspaceKey(s.Workspace)))))throw Error("Alt görevin açıkça belirtilen çalışma alanı ana göreve ait değil; platformdan çalışma alanını ekle veya inherit kullan.");
  }
  return specs.map(spec=>{
    const token=io.randomId();
    if(!HEX.test(token))throw Error("Alt görev bileti üretilemedi.");
    const context=require("./phase-contract.cjs");
    const specialized=context.bundle(record.state.active,context.workerPhases(record.state.active,spec.Prompt));
    const prompt=normalize(spec.Prompt)+specialized+(record.state.active.learningMode==="review"?"\nÖğrenme incelemesi: kalıcı kayıt veya yetenek değişikliği yapma; yalnız görev içi kanıt ve taslak.":"")+"\n\nYalnız sana devredilen işi yap. Ana görevin sınırları ve GenStudio kuralları geçerli; başka sohbete mesaj, kalıcı kayıt, ücret veya sandbox için ek yetki verilmedi. Normal işlerde yeni GO veya kullanıcı onayı isteme. Korunan klasörü çalışma dizini yapma; gerektiğinde proje/geçici dizinden mutlak kaynak yollarıyla yeniden dene.\n[GenStudio alt görev bileti: "+token+"]";
    const link={parentKey:parent.key,parentGrant:parent.grantId,promptHash:io.hash(normalize(prompt))};
    io.writeTicket(token,{...link,fingerprint,namespace:io.namespace});
    return {...spec,Prompt:prompt};
  });
}
function prepareInvocation(input,parent,fingerprint,io,workspacePaths=[]){
  if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Alt görev çağrısının girdisi geçersiz.");
  if(Array.isArray(input.Subagents)){
    return {Subagents:issue(input.Subagents,parent,fingerprint,io,workspacePaths)};
  }
  if(Object.hasOwn(input,"Subagents"))throw Error("Alt görev çağrısının Subagents alanı geçersiz.");
  // Single-spec protocol observed in Antigravity App. overwrite is a shallow
  // merge, so never insert a Subagents field into a single-spec call.
  const [spec]=issue([input],parent,fingerprint,io,workspacePaths);
  return {Prompt:spec.Prompt};
}
function claim(prompt,childKey,fingerprint,io){
  const m=typeof prompt==="string"?marker.exec(prompt):null;
  if(!m||!HEX.test(childKey))return null;
  const token=m[1],t=io.readTicket(token);
  if(!t||t.fingerprint!==fingerprint||t.namespace!==io.namespace ||t.parentKey===childKey||t.promptHash!==io.hash(normalize(prompt)))return null;
  const parent=activeRecord(t.parentKey,t.parentGrant,fingerprint,io);
  if(!parent||!parent.state.active.scopes.includes("delegate"))return null;
  if(!io.consumeTicket(token))return null;
  const scopes=NORMAL.filter(s=>parent.state.active.scopes.includes(s));
  return {link:{parentKey:t.parentKey,parentGrant:t.parentGrant,promptHash:t.promptHash},scopes,request:parent.state.active.request,ledger:{scope:parent.state.active.request?.text??"",scopeSource:"user",discovery:parent.state.active.ledger?.discovery===true,sourceUrls:[],replyUrls:[],failedTools:[]},...(parent.state.active.learningMode?{learningMode:parent.state.active.learningMode}:{})};
}
function samePrompt(link,prompt,io){return !prompt||io.hash(normalize(prompt))===link.promptHash}
function rootGrant(key,fingerprint,io){
  const seen=new Set();
  while(HEX.test(key??"")&&!seen.has(key)){
    seen.add(key);
    const r=io.readSession(key);
    if(!r||r.fingerprint!==fingerprint||r.namespace!==io.namespace||!HEX.test(r.grantId??"")||!r.state?.active)return null;
    if(!r.delegation)return key+":"+r.grantId;
    const parent=io.readSession(r.delegation.parentKey);
    if(!parent||parent.grantId!==r.delegation.parentGrant)return null;
    key=r.delegation.parentKey;
  }
  return null;
}
function sameTask(a,b,fingerprint,io){
  const x=rootGrant(a,fingerprint,io),y=rootGrant(b,fingerprint,io);
  return !!x&&x===y&&a!==b;
}
module.exports={issue,prepareInvocation,claim,live,hasTicket,samePrompt,sameTask};
