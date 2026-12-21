"use strict";
// The form's selection policy. Suggestions affect ordering, not availability.
// Free-form creative answers remain data; they never create a new permission.
const visualLabels=["Gerçek fotoğraflar","Gerçek video görüntüleri","Motion design","Veri görselleştirme","Taktik animasyonları","3D animasyon","AI görsel üretimi","AI video üretimi","Ekran kayıtları"];
const catalogs={
 focus:["Olay özeti","Arka plan ve tarihçe","Kritik anlar","Neden ve sonuç","Teknik açıklama","Karşılaştırma","Veri ve istatistik","Eleştiri ve yorum","İnsan hikâyesi","Tartışmalı yönler","Güvenlik ve etik","İzleyiciye etkisi","Derin analiz","Gelecekteki etkiler"],
 tone:["Net ve akıcı","Ciddi","Dinamik","Haber anlatımı","Merak uyandırıcı","Mizahi","Eleştirel","Analitik","Dramatik","Belgesel","Sinematik","Samimi","Öğretici","Sakin","Editoryal"],
 visuals:visualLabels,
 platform:["YouTube Shorts","YouTube","Instagram Reels","TikTok","X","LinkedIn","Facebook","Web / site","Sunum"],
 language:["Türkçe","İngilizce","Almanca","Fransızca","İspanyolca","Arapça","İtalyanca","Portekizce","Japonca"],
};
const openIds=new Set(["focus","tone","visuals","platform","format","deliverables","language"]);
function customMode(field){
 if(!["multi","select"].includes(field.type))return null;
 if(["music","sfx"].includes(field.id))return "detail";
 if(openIds.has(field.id)||/^context_\d+$/.test(field.id))return field.type==="multi"?"append":"replace";
 return null;
}
const option=o=>Array.isArray(o)?{value:o[0],label:o[1]}:typeof o==="string"?{value:o,label:o}:o;
function expandField(field){
 const mode=customMode(field),catalog=catalogs[field.id];
 if(!catalog)return mode?{...field,custom:mode}:field;
 const otherGroup=field.id==="visuals"?"Diğer üretim teknikleri":"Diğer seçenekler";
 const initial=Array.isArray(field.initial)?field.initial:[field.initial];
 const proposed=(field.options??[]).map(option).filter(o=>o.group!==otherGroup);
 const known=new Map([...catalog.map(option),...(field.options??[]).map(option)].map(o=>[o.value,o]));
 const ordered=[...new Set([...initial.filter(v=>known.has(v)),...proposed.map(o=>o.value)])];
 const options=[
  ...ordered.map(value=>({...known.get(value),group:"Konuya uygun öneriler"})),
  ...[...known.entries()].filter(([value])=>!ordered.includes(value)).map(([value,o])=>({...o,value,group:otherGroup}))
 ];
 return {...field,options,custom:mode};
}
// The same data reader runs in the local form server and the browser.
function readFormValues(form,data){
 const values={};
 for(const field of form.fields){
  const custom=String(data.get(field.id+"__custom")??"").trim();
  if(field.type==="multi"){
   const extras=field.custom==="append"&&custom?custom.split(/\r?\n/).map(v=>v.trim()).filter(Boolean):[];
   values[field.id]=[...new Set([...data.getAll(field.id),...extras])];
  }else if(field.type==="select"){
   values[field.id]=field.custom==="replace"&&custom?custom:String(data.get(field.id)??"");
   if(field.custom==="detail"&&custom)values[field.id+"Detail"]=custom;
  }else if(field.type==="range"){
   const exact=String(data.get(field.id+"__exact")??"").trim();
   values[field.id]=field.manual&&exact?Number(exact):field.auto&&data.has(field.id+"__auto")?null:Number(data.get(field.id));
  }else values[field.id]=String(data.get(field.id)??"");
 }
 return values;
}
function prepareField(field){
 if(field.type==="range")return {...field,manual:true};
 return ["multi","select"].includes(field.type)?expandField(field):field;
}
module.exports={visualLabels,prepareField,readFormValues,customMode};
