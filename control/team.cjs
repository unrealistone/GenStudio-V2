"use strict";
const crypto=require("node:crypto");
const hash=v=>crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
const list=v=>Array.isArray(v)&&v.length>0&&v.length<=12&&v.every(x=>typeof x==="string"&&x.trim().length>=8&&x.length<=1200);
function groups(roles){
 const buckets={direction:"visual",visual:"visual",footage:"visual",motion:"visual",animation3d:"visual",vfx:"visual",model:"visual",design:"visual",research:"research",script:"writing",audio:"sound",editing:"post",captions:"post",quality:"post"};
 const map=new Map();
 for(const r of roles){
  const id=buckets[r.id]??r.id;
  if(!map.has(id))map.set(id,{id,roles:[],labels:[]});
  map.get(id).roles.push(r.id);map.get(id).labels.push(r.label);
 }
 return [...map.values()];
}
function instruction(approval,g){
 return "Yalnız ön prodüksiyon; üretim, dosya yazma veya ücretli çağrı yok. Onaylı iş: "+JSON.stringify(approval.values)+
 "\nUzmanlığın: "+g.labels.join(", ")+". İlgili gerçek kaynakları ve skill'leri incele. Somut yöntem, araç, yaratıcı karar, bağımlılık ve ölçülebilir kabul koşulları oluştur. Görmediğin kaynağı görmüş gibi yazma."+
 "\nJSON dön: "+JSON.stringify({formId:approval.formId,group:g.id,roles:Object.fromEntries(g.roles.map(r=>[r,{decisions:["somut karar"],acceptance:["ölçülebilir koşul"],sources:[],dependencies:[]}]))});
}
function validate(approval,g,r){
 if(!r||r.formId!==approval.formId||r.group!==g.id||!r.roles||typeof r.roles!=="object"||Object.keys(r.roles).length!==g.roles.length)return null;
 const roles={};
 for(const id of g.roles){
  const a=r.roles[id];
  if(!a||!list(a.decisions)||!list(a.acceptance)||!Array.isArray(a.sources)||!Array.isArray(a.dependencies)||[...a.sources,...a.dependencies].some(x=>typeof x!=="string"||x.length>1200))return null;
  roles[id]={decisions:a.decisions,acceptance:a.acceptance,sources:a.sources.slice(0,20),dependencies:a.dependencies.slice(0,20)};
 }
 return {formId:approval.formId,group:g.id,roles};
}
function objects(v,depth=0){
 if(depth>8||v==null)return [];
 if(typeof v==="string"){
  if(v.length>250000)return [];
  const s=v.trim();
  try{return objects(JSON.parse(s),depth+1)}catch{}
  const out=[];
  for(let i=0;i<s.length;i++)if(s[i]==="{"){
   let n=0,q=false,esc=false,j=i;
   for(;j<s.length;j++){
    const c=s[j];if(q){if(esc)esc=false;else if(c==="\\")esc=true;else if(c==='"')q=false;continue}
    if(c==='"')q=true;else if(c==="{")n++;else if(c==="}"&&--n===0){j++;break}
   }
   if(n===0){try{out.push(...objects(JSON.parse(s.slice(i,j)),depth+1));i=j-1}catch{}}
  }
  return out;
 }
 if(Array.isArray(v))return v.flatMap(x=>objects(x,depth+1));
 if(typeof v==="object")return [v,...Object.values(v).flatMap(x=>objects(x,depth+1))];
 return [];
}
function observe(approval,roles,value,origin){
 if(typeof origin!=="string"||!origin)return [];
 const found=[],candidates=objects(value);
 for(const g of groups(roles)){
  for(const x of candidates){
   const r=validate(approval,g,x);
   if(r){found.push({...r,origin,digest:hash(r)});break}
  }
 }
 return found;
}
function choose(approval,roles,reports){
 const chosen=[],origins=new Set(),missing=[];
 for(const g of groups(roles)){
  const r=(reports??[]).find(x=>x.group===g.id&&!origins.has(x.origin)&&typeof x.origin==="string"&&validate(approval,g,x)&&x.digest===hash(validate(approval,g,x)));
  if(!r)missing.push(g);else{chosen.push(r);origins.add(r.origin)}
 }
 return {chosen,missing};
}
function prompt(approval,roles,transport){
 return "\n## Gerçek uzman ekip\n"+(transport==="managed"?"Önce gs_specialists çağır; her uzman grubu ayrı gerçek abonelik oturumunda çalışır.":"Her gruba ayrı gerçek yerleşik alt ajan görevi ver (Agent/spawn_agent/invoke_subagent); sonuçlarını bekle. Kendi yazdığın uzman raporu geçerli değildir.")+
 "\n"+groups(roles).map(g=>g.id+": "+instruction(approval,g)).join("\n\n")+"\nUzman kararlarını uzlaştır ve ilgili üretim planına uygula.";
}
module.exports={groups,instruction,validate,observe,choose,prompt,hash};
