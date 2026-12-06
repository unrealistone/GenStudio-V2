"use strict";
const NORMAL=["read","web","work","delegate"];
const HEX=/^[a-f0-9]{64}$/;
const marker=/\n\[GenStudio alt görev bileti: ([a-f0-9]{64})\]\s*$/;
const normalize=s=>String(s??"").replace(/\r\n/g,"\n").trim();
const hasTicket=prompt=>typeof prompt==="string"&&marker.test(prompt);
function activeRecord(key,id,fingerprint,io,seen=new Set()){
  if(!HEX.test(key??"")||!HEX.test(id??"")||seen.has(key)||seen.size>=8)return null;
  const r=io.readSession(key);
  if(!r||r.fingerprint!==fingerprint||r.namespace!==io.namespace||r.grantId!==id||!Array.isArray(r.state?.active?.scopes))return null;
  if(r.delegation){
    seen.add(key);
    if(!activeRecord(r.delegation.parentKey,r.delegation.parentGrant,fingerprint,io,seen))return null;
  }
  return r;
}
function live(link,fingerprint,io){return !!link&&!!activeRecord(link.parentKey,link.parentGrant,fingerprint,io)}
function issue(specs,parent,fingerprint,io,workspacePaths=[]){
  if(!Array.isArray(specs)||!specs.length||specs.length>32)throw Error("Alt görev listesi doğrulanamadı.");
  const record=activeRecord(parent.key,parent.grantId,fingerprint,io);
  if(!record||!record.state.active.scopes.includes("delegate"))throw Error("Ana görev yetkisi doğrulanamadı.");
  const workspaceKey=s=>String(s).replace(/\\/g,"/").replace(/\/+$/,"").toLowerCase();
  for(const s of specs){
    if(!s||typeof s!=="object"||Array.isArray(s)||typeof s.Prompt!=="string"||!s.Prompt.trim()||hasTicket(s.Prompt))throw Error("Alt görev metni doğrulanamadı.");
    if(s.Workspace!==undefined&&s.Workspace!==null&&s.Workspace!==""&&
      (typeof s.Workspace!=="string"||!workspacePaths.some(p=>workspaceKey(p)===workspaceKey(s.Workspace))))throw Error("Alt görevün çalışma alanı ana görevin çalışma alanıyla eşleşmiyor.");
  }
  return specs.map(spec=>{
    const token=io.randomId();
    if(!HEX.test(token))throw Error("Alt görev bileti üretilemedi.");
    const prompt=normalize(spec.Prompt)+"\n\nYalnız sana devredilen işi yap. Ana görevin sınırları ve GenStudio kuralları geçerli; başka sohbete mesaj, kalıcı kayıt, ücret veya sandbox için ek yetki verilmedi.\n[GenStudio alt görev bileti: "+token+"]";
    const link={parentKey:parent.key,parentGrant:parent.grantId,promptHash:io.hash(normalize(prompt))};
    io.writeTicket(token,{...link,fingerprint,namespace:io.namespace,expiresAt:io.now()+10*60*1000});
    return {...spec,Prompt:prompt};
  });
}
function claim(prompt,childKey,fingerprint,io){
  const m=typeof prompt==="string"?marker.exec(prompt):null;
  if(!m||!HEX.test(childKey))return null;
  const token=m[1],t=io.readTicket(token);
  if(!t||t.fingerprint!==fingerprint||t.namespace!==io.namespace||!Number.isFinite(t.expiresAt)||t.expiresAt<io.now()||t.parentKey===childKey||t.promptHash!==io.hash(normalize(prompt)))return null;
  const parent=activeRecord(t.parentKey,t.parentGrant,fingerprint,io);
  if(!parent||!parent.state.active.scopes.includes("delegate"))return null;
  if(!io.consumeTicket(token))return null;
  const scopes=NORMAL.filter(s=>parent.state.active.scopes.includes(s));
  return {link:{parentKey:t.parentKey,parentGrant:t.parentGrant,promptHash:t.promptHash},scopes};
}
function samePrompt(link,prompt,io){return !prompt||io.hash(normalize(prompt))===link.promptHash}
module.exports={issue,claim,live,hasTicket,samePrompt};
