"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const production = require("./production-task.cjs");
const controls = require("./form-controls.cjs");
const consent = require("./approval.cjs");

const normalize = input => String(input ?? "").toLocaleLowerCase("tr").normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
const cleanRequest = text => String(text??"").replace(/(?:^|\s)-(?:go|repo|onay)(?=\s|$)/gi," ").trim();
function formStatus(text){
  const raw=String(text??"").trim(), s=normalize(raw);
  return /(?:^|\s)-(?:go|repo|onay)(?=\s|$)/i.test(raw)&&/\b(?:ne alaka|niye|hani|hala|kald[iı]|istiyor|diyor)\b/.test(s) ||
    /^(?:(?:ee|e|la|lan|cano|abi|reis)\s+)*(?:noldu|ne oldu|ne alaka|hani|ne oluyor|durum ne)\b/i.test(s) ||
    /^(?:devam|tamam)(?:\s+(?:la|lan|abi|cano|reis))?[?.!]*$/i.test(s) ||
    /\b(?:form\w*|arayuz\w*|powershell|codex|antigravity)\b.{0,90}\b(?:bos|nerede|nerde|acil\w*|calism\w*|gelmedi|gorun\w*|goster\w*|cikar\w*|sorun\w*|takil\w*)\b|\b(?:dalga mi gec\w*|arayuzde cikar\w*|ne gorseli|ayni form\w*|sablon gibi)\b/.test(s);
}
function formRefinement(text){
  return /\b(?:saniye|dakika|sure|dikey|yatay|marka|kanal|seslendirme|sesim|daro|gemini|muzik|efekt|butce|altyazi|motion|animasyon|gercek goruntu|gercek video|referans|format|odak|tonu|konu)\w*\b/.test(normalize(text))&&/\b(?:olsun|yap|kullan|ekle|kaldir|degistir|istemiyorum|istiyorum|yapma|kullanma|ver)\w*\b/.test(normalize(text));
}
function refreshForm(form){
  const request=cleanRequest(form.request.split(/\r?\n/).filter(line=>!formStatus(line)).join("\n"));
  const refreshed=createForm(request,form.kind,form.proposal??null);
  return form.version===refreshed.version?{...refreshed,id:form.id}:refreshed;
}
function nextForm(pending,request){
  if(!pending)return createForm(request);
  if(formStatus(request))return refreshForm(pending);
  if(/^\s*(?:yeni\s+(?:iş|görev|proje)|new\s+(?:task|project))(?=\s|:|$)/i.test(request))return createForm(request);
  return formRefinement(request)?createForm(refreshForm(pending).request+"\n"+request):refreshForm(pending);
}
const kinds = [["video","Video"],["audio","Ses"],["script","Senaryo / metin"],["3d","3D / CAD"],["design","Görsel tasarım"],["research","Araştırma"],["review","İnceleme"],["maintenance","Repo / yazılım"],["other","Diğer"]];

function kindOf(request) {
  const s = normalize(request);
  const p = production.describe(request);
  // A repository change mentioning the word video is still engineering work.
  if (/\b(?:repo\w*|mimari\w*|kod\w*|testleri|yazilim|sistem\w*|entegrasyon)\b/.test(s) && /\b(?:duzelt|duzenle|uygula|degistir|temizle|gelistir|kur|calistir|ekle|kaldir)\w*/.test(s)) return "maintenance";
  if (/\b(?:repo\w*|mimari\w*|kod\w*|yazilim|sistem\w*)\b/.test(s)&&/\b(?:incele|elestir|degerlendir|oku)\w*/.test(s))return "review";
  if (p?.kind) return p.kind;
  if (/\b(?:3d|cad|blender|modelleme|stl|step)\b/.test(s)) return "3d";
  if (/\b(?:logo|afis|tasarim|thumbnail|poster|gorsel)\w*/.test(s)) return "design";
  if (/\b(?:video|shorts|reels|mac|macini)\b/.test(s)) return "video";
  if (/\b(?:ses|mix|mastering|seslendirme)\b/.test(s)) return "audio";
  if (/\b(?:metin|senaryo|yazi)\b/.test(s)) return "script";
  if (/\b(?:arastir|bul|karsilastir)\w*/.test(s)) return "research";
  if (/\b(?:incele|elestir|oku|degerlendir)\w*/.test(s)) return "review";
  return "other";
}

function createForm(request, chosenKind=kindOf(request), proposal=null) {
  request=cleanRequest(request);
  const schema=require("./form-schema.cjs").createFields(request,chosenKind,proposal);
  return {version:2,id:crypto.randomUUID(),kind:chosenKind,request,...schema,proposal:proposal??null};
}
function validateSelection(form, values) {
  if (!values || typeof values !== "object" || Array.isArray(values)) throw Error("Form alanları eksik.");
  const fields=form.version===2?form.fields.map(controls.prepareField):form.fields;
  const keys=new Set(fields.flatMap(f=>f.custom==="detail"?[f.id,f.id+"Detail"]:[f.id]));
  if (Object.keys(values).some(k => !keys.has(k))) throw Error("Bilinmeyen form alanı.");
  const result = {};
  const customText=x=>typeof x==="string"&&x.trim().length>0&&x.length<=20000;
  for (const f of fields) {
    const v = Object.hasOwn(values,f.id) ? values[f.id] : f.initial;
    if (f.type === "multi") {
      const allowed=f.options.map(o=>o.value);
      if (!Array.isArray(v) || new Set(v).size !== v.length || v.some(x => !allowed.includes(x)&&!(f.custom==="append"&&customText(x)))) throw Error(f.label + " için geçersiz seçim.");
    } else if (f.type === "select") {
      if (!f.options.some(o => o.value === v)&&!(f.custom==="replace"&&customText(v))) throw Error(f.label + " için geçersiz seçim.");
    } else if (f.type === "range") {
      const precision=f.manual?0.01:f.step;
      if (!(f.auto && v === null) && (!Number.isFinite(v) || v < (f.manual&&f.id==="duration"?0.01:f.min) || (!f.manual&&v>f.max&&v!==f.initial) || !Number.isSafeInteger(Math.round(v/precision)) || Math.abs(Math.round(v/precision)-v/precision)>1e-6)) throw Error(f.label + " geçersiz.");
    } else if (typeof v !== "string" || v.length > 20000) throw Error(f.label + " geçersiz.");
    result[f.id] = v;
    if(f.custom==="detail"&&Object.hasOwn(values,f.id+"Detail")){
      if(!customText(values[f.id+"Detail"]))throw Error(f.label+" ayrıntısı geçersiz.");
      result[f.id+"Detail"]=values[f.id+"Detail"];
    }
  }
  if (!result.topic.trim()) throw Error("Konu boş olamaz.");
  if (form.version===2)return result;
  if (result.budget === 0 && result.paid.length) throw Error("Ücretli araç izni için bütçe belirle.");
  if (result.budget > 0 && !result.paid.length) throw Error("İzinli ücretli araç türünü seç.");
  if (result.paid.includes("other") && !result.references.trim()) throw Error("İzinli diğer araçları ek notlarda belirt.");
  return result;
}

function validate(form,values){
  const selected=validateSelection(form,values);
  return form.version===2?require("./form-schema.cjs").applyPolicy(form,selected):selected;
}
function submission(form, values) {
  const selected=validateSelection(form,values); validate(form,selected);
  return JSON.stringify({projectForm:form.id, values:selected});
}
function approve(form, message) {
  if (!form) return null;
  let parsed;
  try { parsed=JSON.parse(String(message).trim()); } catch {
    const prepared={...form,fields:form.fields.map(controls.prepareField)};
    const values=consent.parseForm(prepared,message);
    if(values===null)return null;
    parsed={projectForm:form.id,values};
  }
  if (parsed?.projectForm !== form.id || !Object.hasOwn(parsed,"values")) return null;
  const questions=Object.fromEntries(form.fields.filter(f=>f.id.startsWith("context_")).map(f=>[f.id,f.label]));
  return { formId:form.id, kind:form.kind, request:form.request, values:validate(form,parsed.values),questions };
}
function brief(approved) {
  const v=approved.values;
  return v.topic + "\n\nOnaylı proje formu ("+approved.kind+")\n" + Object.entries(v).filter(([k,x])=>k!=="topic"&&x!==""&&(!Array.isArray(x)||x.length>0)).map(([k,x])=>(approved.questions?.[k]??k)+" = "+(x===null?"Ajan karar versin":Array.isArray(x)?x.join(", "):x)).join("\n");
}
function productionSpec(approved,describe=production.describe) {
  if(!["video","audio","script"].includes(approved.kind))return null;
  const v=approved.values;
  const prefix={video:"Video yap",audio:"Seslendir",script:"Metin yaz"}[approved.kind];
  if(approved.kind==="audio"&&!describe(v.topic)&&!["gemini","clone"].includes(v.voice))return null;
  const spec=describe(v.topic)??describe(prefix+"\n"+v.topic);
  if(!spec)return null;
  const channel=normalize(v.channel);
  const slug=channel.startsWith("futbol")?"futbol":channel.startsWith("teknoloji")?"teknoloji":channel.replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  const brand=v.brand==="auto"?spec.brand:v.brand==="none"||v.brand==="custom"?null:v.brand;
  return {...spec,kind:approved.kind,brand,channel:slug||spec.channel,
    aspect:Object.hasOwn(v,"aspect")?(v.aspect==="auto"?null:v.aspect):spec.aspect,
    durationSeconds:Object.hasOwn(v,"duration")?v.duration:spec.durationSeconds,
    voice:v.voice==="none"?false:v.voice==="auto"||!v.voice?spec.voice||brand==="sahi"&&approved.kind==="video":true,
    gemini:["none","own","custom"].includes(v.voice)?false:v.voice==="gemini"||v.voice==="clone"||spec.gemini||v.voice==="auto"&&brand==="sahi",
    clone:["own","none","gemini","custom"].includes(v.voice)?false:v.voice==="clone"||spec.clone||v.voice==="auto"&&brand==="sahi",
    voiceName:Object.hasOwn(v,"voiceName")?v.voiceName?.trim()||null:spec.voiceName,
    voiceProfile:v.voiceProfile??null,
    requiresPhoto:v.visuals?.includes("Gerçek fotoğraflar")||spec.requiresPhoto,
    requiresFootage:v.visuals?.includes("Gerçek video görüntüleri")||spec.requiresFootage,
    realMedia:v.visuals?.some(x=>["Gerçek fotoğraflar","Gerçek video görüntüleri"].includes(x))||spec.realMedia,
    projectForm:approved.formId,budget:v.budget,paid:v.paid,approvedForm:approved};
}
const escapeHtml = value => String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderField(f) {
  const id=escapeHtml(f.id),label=escapeHtml(f.label);
  let control,amount="";
  if(f.type==="multi"){
    const buttons=options=>'<div class="options">'+options.map(o=>'<label><input type="checkbox" name="'+id+'" value="'+escapeHtml(o.value)+'"'+(f.initial.includes(o.value)?" checked":"")+'> <span>'+escapeHtml(o.label)+'</span></label>').join("")+'</div>';
    const groups=[...new Set(f.options.map(o=>o.group??""))];
    control=groups.map(g=>(g?'<p class="option-group">'+escapeHtml(g)+'</p>':"")+buttons(f.options.filter(o=>(o.group??"")===g))).join("");
  }else if(f.type==="select"){
    const options=list=>list.map(o=>'<option value="'+escapeHtml(o.value)+'"'+(o.value===f.initial?" selected":"")+'>'+escapeHtml(o.label)+'</option>').join("");
    const groups=[...new Set(f.options.map(o=>o.group??""))];
    control='<select id="'+id+'" name="'+id+'">'+groups.map(g=>g?'<optgroup label="'+escapeHtml(g)+'">'+options(f.options.filter(o=>o.group===g))+'</optgroup>':options(f.options.filter(o=>!o.group))).join("")+'</select>';
  }else if(f.type==="range"){
    const value=f.initial??60;
    amount='<span class="range-value" id="'+id+'-value">'+(f.initial===null?"Otomatik":id==="budget"?"$"+value.toFixed(2):value+" sn")+'</span>';
    control='<input type="range" id="'+id+'" name="'+id+'" min="'+f.min+'" max="'+Math.max(f.max,value)+'" step="'+f.step+'" value="'+value+'">'+
      (f.manual?'<label class="exact"><span>Kesin değer ('+(f.id==="budget"?"USD":"saniye")+')</span><input type="number" step="0.01" min="'+(f.id==="duration"?0.01:f.min)+'" name="'+id+'__exact" placeholder="İsteğe bağlı"'+(f.initial!==null&&Math.abs(Math.round(value/f.step)-value/f.step)>1e-7?' value="'+value+'"':"")+'></label>':"")+
      (f.auto?'<label class="auto"><input name="'+id+'__auto" type="checkbox" value="yes"'+(f.initial===null?" checked":"")+'> Süreyi ajan belirlesin</label>':"");
  }else if(f.type==="textarea"){
    control='<textarea id="'+id+'" name="'+id+'">'+escapeHtml(f.initial)+'</textarea>';
  }else{
    control='<input id="'+id+'" name="'+id+'" value="'+escapeHtml(f.initial)+'">';
  }
  if(f.custom){
    const caption=f.custom==="detail"?"Kendi tercihini ayrıntılandır":f.type==="multi"?"Kendi seçeneklerini ekle":"Kendi seçeneğini yaz";
    control+='<details class="custom-choice"><summary>'+caption+'</summary>'+
      (f.type==="multi"?'<textarea name="'+id+'__custom" aria-label="'+escapeHtml(f.label+' - özel seçenekler')+'" placeholder="Her seçeneği ayrı satıra yaz"></textarea>':'<input name="'+id+'__custom" aria-label="'+escapeHtml(f.label+' - özel tercih')+'" placeholder="Kendi tercihin">')+'</details>';
  }
  return '<section class="field" data-field="'+id+'"><label class="label" for="'+id+'">'+label+amount+'</label>'+control+(f.help?'<p class="help">'+escapeHtml(f.help)+'</p>':"")+'</section>';
}
function renderFields(form,{conditionalCss:includeConditionalCss=true}={}){
  if(form.version!==2)return form.fields.map(renderField).join("\n");
  const main=form.fields.filter(f=>f.section==="main"),preset=form.fields.filter(f=>f.section==="preset"),advanced=form.fields.filter(f=>f.section==="advanced");
  const display=f=>{
    const chosen=f.options?.find(o=>o.value===f.initial);
    return chosen?.label??(Array.isArray(f.initial)?f.initial.join(", "):f.initial===null?"Otomatik":f.id==="duration"?f.initial+" sn":f.initial);
  };
  const profileValues=preset.filter(f=>f.id!=="topic"&&(!f.when||f.when.values.includes(form.fields.find(x=>x.id===f.when.field)?.initial)))
    .map(f=>display(f)).filter(Boolean);
  if(form.voiceFreeOnly)profileValues.push("Gemini ücretsiz kullanım");
  const profile=profileValues.map(escapeHtml).join(" · ");
  const topic=preset.find(f=>f.id==="topic");
  const conditionalCss=form.fields.filter(f=>f.when).map(f=>{
    const select=f.when.values.map(v=>'select[name="'+f.when.field+'"] option[value="'+String(v).replace(/["\\]/g,"\\$&")+'"]:checked').join(",");
    return 'form:not(:has('+select+')) [data-field="'+f.id+'"]{display:none}';
  }).join("\n");
  return (includeConditionalCss?'<style>'+conditionalCss+'</style>':"")+'<h2 class="topic">'+escapeHtml(form.title??topic?.initial??form.request)+'</h2>'+
    (preset.length?'<details class="group"><summary>İstekteki tercihler <span>'+profile+'</span></summary>'+preset.map(renderField).join("\n")+'</details>':"")+
    (main.length?'<h3 class="group-title">Bu proje için kararlar</h3>'+main.map(renderField).join("\n"):"")+
    (advanced.length?'<details class="group"><summary>Ek tercihler ve toplam maliyet <span>$'+Number(advanced.find(f=>f.id==="budget")?.initial??0).toFixed(2)+'</span></summary>'+advanced.map(renderField).join("\n")+'</details>':"");
}
function valuesFromForm(form, data){
  return controls.readFormValues(form.version===2?{...form,fields:form.fields.map(controls.prepareField)}:form,data);
}
const formUrls=new Map();
function startFormServer(form,directory){
  if(process.env.GENSTUDIO_DISABLE_FORM_SERVER==="1")return "";
  const token=crypto.randomUUID(), marker=path.join(directory,"."+token+".ready.json"),config=path.join(directory,"."+token+".json");
  fs.writeFileSync(config,JSON.stringify({form,token,marker}),{mode:0o600});
  const child=spawn(process.execPath,[path.join(__dirname,"project-form-server.cjs"),config],{detached:true,stdio:"ignore",windowsHide:true});
  child.on("error",()=>{});child.unref();
  const deadline=Date.now()+2500;
  while(Date.now()<deadline){
    try{const {url}=JSON.parse(fs.readFileSync(marker,"utf8"));fs.rmSync(marker,{force:true});return url;}
    catch{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,35);}
  }
  fs.rmSync(config,{force:true});fs.rmSync(marker,{force:true});
  return "";
}
function html(form,action="") {
  if(form.version===2)form={...form,fields:form.fields.map(controls.prepareField)};
  const template=fs.readFileSync(path.join(__dirname,"project-form.html"),"utf8");
  const label=kinds.find(k=>k[0]===form.kind)?.[1]??"Proje";
  return template.replace("__FORM_KIND__",()=>escapeHtml(label))
    .replace("__FORM_ACTION__",()=>escapeHtml(action))
    .replace("__FORM_FIELDS__",()=>renderFields(form))
    .replace("__FORM_DATA__",()=>JSON.stringify(form).replace(/</g,"\\u003c"))
    .replace("__FORM_READ_FUNCTION__",()=>controls.readFormValues.toString());
}
function render(form, directory) {
  fs.mkdirSync(directory,{recursive:true});
  const filename=path.join(directory,form.id+".html");
  const url=startFormServer(form,directory);
  if(url)formUrls.set(form.id,url);
  else formUrls.delete(form.id);
  fs.writeFileSync(filename,html(form,url),"utf8");
  return filename;
}
function displayUrl(form){return formUrls.get(form.id)||"";}
function proposalPrompt(form,draftPath){
 const defaults=Object.fromEntries(form.fields.filter(f=>f.section==="preset").map(f=>[f.id,f.initial]));
 const contract=JSON.stringify({title:"Kısa ve konuya özgü başlık",focus:["Konuya özel seçenek 1","Konuya özel seçenek 2"],tone:["İşe özel anlatım 1","İşe özel anlatım 2"],visuals:[{value:"Gerçek video görüntüleri",label:"Bu konuyla ilgili gerçek klipler"},{value:"Motion design",label:"Bu konuyu açıklayan özgün animasyon"}],questions:[{label:"Konuya özgü eksik bir yaratıcı karar",type:"select",options:["Seçenek 1","Seçenek 2"]}],preselected:{focus:[],tone:[],visuals:[]}});
 return "GenStudio: önce kullanıcının bu işe özel formunu tasarla. Bu adım yalnız form tasarımıdır; üretim ve repo düzenleme yetkisi oluşturmaz. Kullanıcı isteği: "+form.request+
 "\nİş türü: "+form.kind+" · mevcut bağlam: "+JSON.stringify(form.context)+" · belirlenmiş tercihler: "+JSON.stringify(defaults)+
 "\nKullanıcının konusuna gerçekten özgü yaratıcı kararlar oluştur; genel video anketleri kopyalanmaz. Belirlenmiş tercihi tekrar sorma. Aynı kararı focus ve ek sorularda tekrarlama. Marka/kanal, ses profili, ücret ve teknik yetki alanlarını sistem yönetir. Gerekiyorsa seçilen markanın BRAND.md profilini oku. Gerçekliği araştırılmamış iddiayı doğrulanmış olay gibi yazma. Form için eksik gerekli karar yoksa questions dizisini boş bırak. visuals listesi önerileri sıralar; kayıtlı diğer teknikler otomatik olarak seçilebilir kalır. Görsel teknik value değerleri: "+JSON.stringify(require("./form-schema.cjs").visualLabels)+
 "\nYalnız şu geçici öneri dosyasını Write/apply_patch ile oluştur: "+draftPath+"\nJSON sözleşmesi örneği "+contract+
 "\nÖrnekteki metinleri kopyalama. Video/metin işinde konuya özgü focus seçenekleri zorunlu; diğer işlerde yalnız ilgili questions yeterli. Sistem geçerli öneri yazıldığında formu oluşturur. Sistemin verdiği istemciye özgü arayüz aracını çağır; seçenekleri metin olarak sıralama, ayrı bağlantı veya JSON kopyalama isteme.";
}
function contextualize(form,proposal){
 if(["video","script"].includes(form.kind)&&!Array.isArray(proposal?.focus))throw Error("Bu konuya özel içerik odağı seçenekleri gerekli.");
 return {...createForm(form.request,form.kind,proposal),id:form.id};
}
function prompt(form,platform,interaction) {
  if(platform==="claude")return require("./widget-form.cjs").prompt(form,require("./task.cjs").hash(JSON.stringify(form)));
  return require("./native-form.cjs").prompt(platform,form,interaction);
}
module.exports={kindOf,createForm,validate,validateSelection,submission,approve,brief,productionSpec,render,prompt,displayUrl,proposalPrompt,contextualize,kinds,html,renderFields,valuesFromForm,escapeHtml,cleanRequest,formStatus,refreshForm,nextForm};
