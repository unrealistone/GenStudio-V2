"use strict";
// The only approval input is the client's reply to an MCP elicitation.
// No model-authored consent or tool input rewriting.
function formSchema(form){
 const properties={};
 for(const f of form.fields){
  let field={title:f.label,description:f.help??""};
  if(f.when)field.description+=" Yalnız "+f.when.field+": "+f.when.values.join(", ")+" için.";
  if(f.type==="multi")field={...field,type:"array",items:{type:"string",enum:f.options.map(o=>o.value)},default:f.initial};
  else if(f.type==="select")field={...field,type:"string",oneOf:f.options.map(o=>({const:o.value,title:o.label})),default:f.initial};
  else if(f.type==="range"){
   field={...field,type:"number",minimum:f.auto?0:f.min,maximum:Math.max(f.max,f.initial??0),default:f.initial??0};
   if(f.auto)field.description+=" 0: süreyi ajan belirlesin.";
  }else field={...field,type:"string",default:f.initial??"",maxLength:20000};
  properties[f.id]=field;
  if(f.custom)properties[f.id+"__custom"]={type:"string",title:f.label+" / özel tercih",description:f.type==="multi"?"Her ek seçeneği ayrı satıra yaz.":"İsteğe bağlı.",default:"",maxLength:20000};
 }
 properties.confirm={type:"boolean",title:"Bu tercihlerle hazırlığa geç",default:false};
 return {type:"object",properties,required:["confirm"]};
}
function responseValues(form,response){
 if(response?.action!=="accept"||response.content?.confirm!==true)return null;
 const content=response.content;
 const values={};
 const permitted=new Set(["confirm",...form.fields.flatMap(f=>[f.id,...(f.custom?[f.id+"__custom"]:[])])]);
 if(Object.keys(content).some(k=>!permitted.has(k)))throw Error("Bilinmeyen form alanı.");
 for(const f of form.fields){
  let v=Object.hasOwn(content,f.id)?content[f.id]:f.initial;
  if(f.type==="range"&&f.auto&&v===0)v=null;
  const custom=content[f.id+"__custom"];
  if(custom!==undefined&&typeof custom!=="string")throw Error("Özel tercih metin olmalı.");
  if(custom?.trim()){
   if(f.custom==="append"&&Array.isArray(v))v=[...new Set([...v,...custom.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)])];
   else if(f.custom==="replace")v=custom.trim();
   else if(f.custom==="detail")values[f.id+"Detail"]=custom.trim();
  }
  values[f.id]=v;
 }
 return values;
}
const confirmSchema={type:"object",properties:{confirm:{type:"boolean",title:"Gösterilen üretim planını onayla",default:false}},required:["confirm"]};
const accepted=r=>r?.action==="accept"&&r.content?.confirm===true;
function planText(approval,plan){
 const v=approval.values;
 return [
  "Konu: "+v.topic,
  [v.brand,v.channel,v.aspect,v.duration==null?"Süre: otomatik":v.duration+" sn",v.voice].filter(Boolean).join(" · "),
  "Ek ücret üst sınırı: "+plan.plannedCost+" USD",
  ...plan.steps.map(s=>s.id+": "+s.goal+"\nYöntem: "+s.method+" / "+s.tool+"\nKararlar: "+s.decisions.join("; ")+"\nGirdi: "+s.inputs.join(", ")+"\nÇıktı: "+s.outputs.join(", ")+"\nBağımlılık: "+s.dependsOn.join(", ")+"\nKabul: "+s.acceptance.map(a=>a.measure+" = "+a.target).join("; "))
 ].join("\n\n");
}
module.exports={formSchema,responseValues,confirmSchema,accepted,planText};
