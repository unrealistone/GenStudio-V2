"use strict";
// Shared user-facing confirmation contract. A proposal is data, never consent.
// Native adapters call this only for actual user turns; the managed host reads
// its confirmation directly from the human input stream.
const normalize=value=>String(value??"").toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFKD").replace(/\p{M}/gu,"").trim();
function confirmed(text){
 return /^(?:onayliyorum|onayla|onay|tamam|okey|okay|ok|evet|plani onayliyorum|formu onayliyorum|approve)[.!]?$/.test(normalize(text));
}
function revise(text){
 return /^(?:plani|yol haritasini)\s+(?:degistir|duzenle|revize et|yenile|duzelt)(?:\s|:|$)/.test(normalize(text));
}
function valueLabel(field,v){
 if(v===null)return "Otomatik";
 if(Array.isArray(v))return v.length?v.map(x=>valueLabel(field,x)).join(", "):"Seçilmedi";
 return field.options?.find(o=>o.value===v)?.label??(v===""?"Boş":String(v));
}
function renderForm(form){
 const fields=form.fields.filter(f=>f.id!=="topic");
 const groups=[["preset","Mevcut tercihler"],["main","Proje kararları"],["advanced","Ek tercihler"]];
 const lines=["## Proje formu",form.title??form.request];
 for(const [section,title] of groups){
  const group=fields.filter(f=>(f.section??"main")===section);
  if(!group.length)continue;
  lines.push("### "+title);
  for(const f of group){
   const condition=f.when?" (yalnız "+f.when.field+": "+f.when.values.join(" / ")+")":"";
   lines.push("- **"+f.label+"**"+condition+": "+valueLabel(f,f.initial));
   if(f.options?.length&&section!=="preset")lines.push("  Seçenekler: "+f.options.map(o=>o.label??o.value).join(" · "));
  }
 }
 lines.push("Yalnız değiştirmek istediğin alanları **Alan adı: değer** biçiminde yaz. Çoklu seçimleri virgülle ayır. Serbest metinini kendi ifadelerinle yazabilirsin. Değişiklik yoksa doğrudan **Onaylıyorum** yaz; değişiklik varsa son satıra Onaylıyorum ekle.");
 return lines.join("\n");
}
function parseForm(form,message){
 const raw=String(message??"").trim();
 if(confirmed(raw))return {};
 const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(lines.length<2||!confirmed(lines.at(-1)))return null;
 const result={};
 for(const line of lines.slice(0,-1)){
  const i=line.indexOf(":");
  if(i<1)throw Error("Form alanını 'Alan adı: değer' biçiminde yaz: "+line);
  const key=normalize(line.slice(0,i).replace(/^\s*[-*]\s*/,"").replace(/\*/g,""));
  const f=form.fields.find(f=>normalize(f.id)===key||normalize(f.label)===key);
  if(!f)throw Error("Bilinmeyen form alanı: "+key);
  if(Object.hasOwn(result,f.id))throw Error("Aynı form alanı iki kez yazıldı: "+f.label);
  const rawValue=line.slice(i+1).trim();
  const option=x=>f.options?.find(o=>normalize(o.value)===normalize(x)||normalize(o.label)===normalize(x))?.value??x;
  if(f.type==="multi"){
   result[f.id]=/^(?:yok|bos|hicbiri|secilmedi)$/.test(normalize(rawValue))?[]:rawValue.split(/[,;]+/).map(x=>option(x.trim())).filter(Boolean);
  }else if(f.type==="select")result[f.id]=option(rawValue);
  else if(f.type==="range"){
   const v=normalize(rawValue);
   result[f.id]=/^(?:otomatik|ajana birak)$/.test(v)?null:Number(v.replace(",",".").replace(/\s*(?:saniye|sn|usd|\$)\s*$/,""));
  }else result[f.id]=rawValue;
 }
 return result;
}
function renderRoadmap(plan){
 const lines=["## Onay bekleyen üretim planı","Konu: "+plan.approval.values.topic,"Toplam ek maliyet tavanı: $"+plan.plannedCost.toFixed(2)];
 const values=plan.approval.values;
 lines.push("### Onaylı istek");
 for(const [key,v] of Object.entries(values)){
  if(key==="topic"||key==="paid"||v===""||v==null||Array.isArray(v)&&!v.length)continue;
  lines.push("- "+key+": "+(Array.isArray(v)?v.join(", "):String(v)));
 }
 if(plan.brandReferences){
  const n=plan.brandReferences.images.length;
  lines.push(n?"Marka referansları: "+n+" yerel görsel bulundu.":"Marka referansları: yerel görsel bulunamadı; moodboard doğrulanamadı.");
 }
 if(plan.specialists?.length)lines.push("Gerçek uzman grupları: "+plan.specialists.map(s=>s.group+" ("+Object.keys(s.roles).join(", ")+")").join("; "));
 lines.push("### Uzmanlık planı");
 for(const s of plan.steps){
  lines.push("**"+s.id+" · "+s.role+"**","Hedef: "+s.goal,"Yöntem: "+s.method,"Gerekçe: "+s.reason,
   "Kararlar: "+s.decisions.join(" · "),"Skill: "+s.skills.join(", "),
   "Araç: "+s.tool+" · "+s.operations.join(", "),
   "Alternatifler: "+s.alternatives.map(a=>a.tool+" ("+a.reason+")").join("; "),
   "Onay kapsamındaki çalıştırılabilir yedekler: "+((s.fallbacks??[]).map(f=>f.operation+" ("+f.reason+")").join("; ")||"Yok"),
   "Bağımlılıklar: "+(s.dependsOn.join(", ")||"Yok"),"Girdiler: "+(s.inputs.join(", ")||"Yok"),
   "Çıktılar: "+s.outputs.join(", "),"Kabul koşulları: "+s.acceptance.map(a=>a.measure+" = "+a.target).join("; "),
   "Ek maliyet tavanı: $"+s.maxCost.toFixed(2),"");
 }
 lines.push("Bu planı onaylıyorsan **Onaylıyorum** yaz. Değiştirmek istediğin yer varsa **Planı değiştir:** diyerek normal dille belirt. Onay gelmeden üretim başlamaz.");
 return lines.join("\n");
}
module.exports={normalize,confirmed,revise,parseForm,renderForm,renderRoadmap};
