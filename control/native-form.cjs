"use strict";
// A single schema, a single pending selection, host-specific presentation.
// The native tools have different limits. Never represent plain text as UI,
// accept model-supplied answers as consent, or silently open a browser.
const controls=require("./form-controls.cjs");
const consent=require("./approval.cjs");
const {createHash}=require("node:crypto");
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const HOSTS={claude:{tool:"AskUserQuestion",max:4,multi:true},codex:{tool:"request_user_input",max:3,multi:false},antigravity:{tool:"ask_question",max:3,multi:true}};
const defaults=form=>Object.fromEntries(form.fields.map(f=>[f.id,f.initial]));
const prepared=form=>form.fields.map(controls.prepareField);
const visible=(form,values)=>prepared(form).filter(f=>!f.when||f.when.values.includes(values[f.when.field]));
function editable(form,values){
 const fields=visible(form,values);
 return fields.flatMap(f=>f.custom==="detail"?[f,{id:f.id+"Detail",label:f.label+" ayrıntısı",type:"text",section:f.section,initial:""}]:[f]);
}
const display=(f,v)=>Array.isArray(v)?v.length?v.map(x=>display(f,x)).join(", "):"Ajana bırak":v===null?"Ajana bırak":v===""||v===undefined?"Belirtilmedi":f.options?.find(o=>o.value===v)?.label??String(v);
function summary(form,values){
 const topic=values.topic??form.request;
 const lines=[form.title??topic];
 if(form.title&&form.title!==topic)lines.push("Konu: "+topic);
 for(const f of visible(form,values)){
  if(f.id==="topic"||values[f.id]===""&&f.type!=="range"||Array.isArray(values[f.id])&&!values[f.id].length)continue;
  lines.push(f.label+": "+display(f,values[f.id])+(f.id==="budget"?" USD":f.id==="duration"&&values[f.id]!=null?" sn":""));
  if(values[f.id+"Detail"])lines.push("  Ayrıntı: "+values[f.id+"Detail"]);
 }
 if(!visible(form,values).some(f=>f.id==="budget"))lines.push("Ek ücret izni: yok");
 return lines.join("\n");
}
function start(form){return {formId:form.id,revision:0,values:defaults(form),screen:"home",offset:0};}
function current(form,ui){return ui?.formId===form.id?ui:start(form);}
function menuFieldList(form,ui){
 // Known presets are editable, but not asked again automatically.
 const rank=f=>f.section==="main"?0:f.section==="preset"?1:2;
 return editable(form,ui.values).sort((a,b)=>rank(a)-rank(b));
}
function makePage(platform,form,ui){
 const host=HOSTS[platform];
 if(!host)return null;
 ui=current(form,ui);
 const choices=[];
 let header="Proje formu",question="",multi=false;
 function add(label,description,action,value){choices.push({label,description,action,value});}
 if(ui.screen==="home"){
  question="Proje tercihleri:\n"+summary(form,ui.values)+"\nBu haliyle planlamaya geçilsin mi?";
  add("Onayla","Gösterilen tercihlerle yalnız ön prodüksiyon planlamasına geç.","approve");
  add("Düzenle","İçerik, görseller, ses ve tüm diğer ayarları değiştir.","edit");
  add("İptal","Bu projeyi başlatma.","cancel");
 }else if(ui.screen==="fields"){
  header="Alan seç";
  const fields=menuFieldList(form,ui);
  const size=host.max-1;
  const page=fields.slice(ui.offset,ui.offset+size);
  question="Değiştirmek istediğin alanı seç. Diğer yanıtında alan adını doğrudan yazabilirsin.\nMevcut: "+page.map(f=>f.label+" = "+display(f,ui.values[f.id])).join(" · ");
  page.forEach((f,i)=>add((i+1)+". "+f.label.slice(0,60),display(f,ui.values[f.id]),"field",f.id));
  add(ui.offset+size<fields.length?"Diğer alanlar":"Özete dön","Seçenekler arasında ilerle veya proje özetine dön.",ui.offset+size<fields.length?"nextFields":"home");
 }else if(ui.screen==="field"){
  const f=editable(form,ui.values).find(x=>x.id===ui.field);
  if(!f)return makePage(platform,form,{...ui,screen:"home"});
  header=f.label.slice(0,12);
  const v=Object.hasOwn(ui.values,f.id)?ui.values[f.id]:f.initial;
  question=f.label+"\nMevcut: "+display(f,v);
  if(f.type==="multi"||f.type==="select"){
   const opts=f.options??[],size=host.max-1;
   const page=opts.slice(ui.offset,ui.offset+size);
   multi=f.type==="multi"&&host.multi;
   question+=f.type==="multi"?"\nSeçilenleri ekle/çıkar; diğer seçimler korunur.":"\nBir seçenek belirle.";
   page.forEach((o,i)=>{
    const selected=Array.isArray(v)?v.includes(o.value):v===o.value;
    add((i+1)+". "+String(o.label).replace(/,/g," ").slice(0,65),(selected?"Seçili · ":"")+o.label,"value",o.value);
   });
   add(ui.offset+size<opts.length?"Diğer seçenekler":"Özete dön","Kalan seçenekler veya özet.",ui.offset+size<opts.length?"nextOptions":"home");
   question+="\nDiğer yanıtında "+(f.type==="multi"?"virgülle ayrılmış seçimlerin tamamını": "istediğin değeri")+" yazabilirsin.";
  }else{
   question+="\nDiğer yanıtına "+(f.type==="range"?(f.id==="budget"?"USD tutarını":"saniye değerini"):"kendi metnini")+" yaz.";
   add("Mevcut kalsın","Değeri değiştirmeden özete dön.","home");
   if(f.auto)add("Ajana bırak","Otomatik değer kullan.","value",null);
   else if(f.id==="budget")add("0 USD","Ek harcamaya izin verme.","value",0);
   else add("Alanı boşalt","Mevcut metni kaldır.","value","");
  }
 }
 if(choices.length<2)return makePage(platform,form,{...ui,screen:"home"});
 // Binding to exact form revision prevents old answers authorizing new inputs.
 const id="gs_"+hash([form.id,ui.revision,ui.screen,ui.field??"",ui.offset,ui.values]).slice(0,18);
 const options=choices.map(({label,description})=>({label,description}));
 let q;
 if(platform==="claude")q={question,header,options,multiSelect:multi};
 else if(platform==="codex")q={id,header,question,options};
 else q={question,options:options.map(o=>o.label),is_multi_select:multi};
 return {id,tool:host.tool,input:{questions:[q]},choices,question,screen:ui.screen,multi};
}
function prompt(platform,form,ui){
 const p=makePage(platform,form,ui);
 if(!p)return "Bu ajan arayüzünde yerleşik interaktif proje formu doğrulanmadı. Kullanıcıya bunu açıkça bildir; düz metni form diye sunma. Onay olmadan üretim yapma. Kullanıcı isterse ayrı HTML formu veya açık metin onayı kullanılabilir.";
 return "GenStudio: aşağıdaki gerçek yerleşik soru aracını şimdi çağır. Bu kullanıcı arayüzüdür; seçenekleri mesaj olarak yazma, HTML/tarayıcı açma, kullanıcı adına yanıt üretme. Sonuç gelince sistem sonraki ekranı veya onay durumunu verir. Araç: "+p.tool+"\nGirdi: "+JSON.stringify(p.input)+"\nAraç bu oturumda mevcut değilse veya gerçek yanıt dönmezse, açıkça 'Bu oturum interaktif formu desteklemiyor' de. Seçim uydurma veya tekrar tekrar aynı aracı çağırma.";
}
function equal(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function matches(platform,page,input){
 if(!page||!input||!Array.isArray(input.questions)||input.questions.length!==1||Object.hasOwn(input,"answers"))return false;
 const actual=input.questions[0],expected=page.input.questions[0];
 if(actual.question!==expected.question||!Array.isArray(actual.options)||actual.options.length!==expected.options.length)return false;
 if(platform==="claude"&&(actual.header!==expected.header||Boolean(actual.multiSelect)!==expected.multiSelect))return false;
 if(platform==="codex"&&(actual.id!==expected.id||actual.header!==expected.header))return false;
 if(platform==="antigravity"&&Boolean(actual.is_multi_select)!==expected.is_multi_select)return false;
 return expected.options.every((o,i)=>typeof o==="string"?actual.options[i]===o:actual.options[i]?.label===o.label&&actual.options[i]?.description===o.description);
}
function decode(platform,page,response){
 // Only structured host result maps. Never accept arbitrary prose, a model
 // echo, input.answers, empty success, or a merely present tool result.
 let r=response;
 if(typeof r==="string"){
  try{r=JSON.parse(r);}catch{
   // Claude's documented/user-observed result wording is also emitted by
   // some versions. Accept exact complete question/answer pair only.
   if(platform!=="claude")return null;
   const prefix="User has answered your questions: "+JSON.stringify(page.question)+"=";
   if(!r.startsWith(prefix))return null;
   const rest=r.slice(prefix.length);
   // The string answer is quoted; require the complete suffix to be the
   // known host boilerplate or empty. No substring approval.
   const m=/^("(?:\\.|[^"\\])*")(?:\.\s*(?:You can now continue with the user's answers in mind\.)?)?$/.exec(rest);
   if(!m)return null;
   try{return [JSON.parse(m[1])];}catch{return null;}
  }
 }
 if(!r||typeof r!=="object"||r.error||r.isError||r.cancelled||r.interrupted||r.success===false)return null;
 let answer;
 if(platform==="claude")answer=r.answers?.[page.question];
 else if(platform==="codex")answer=r.answers?.[page.id]?.answers;
 else answer=r.answers?.[page.question]; // only a keyed, exact response; unknown formats fail closed
 if(typeof answer==="string"&&answer.trim())return [answer];
 if(Array.isArray(answer)&&answer.length&&answer.every(x=>typeof x==="string"&&x.trim()))return answer;
 return null;
}
function apply(form,ui,page,answers,validate){
 ui=current(form,ui);
 const next={...ui,values:{...ui.values},revision:ui.revision+1};
 if(!page||page.id!==makePage(Object.keys(HOSTS).find(k=>HOSTS[k].tool===page.tool),form,ui)?.id)return {ui,error:"Eski form ekranı; seçim uygulanmadı."};
 if(!answers?.length)return {ui:next,error:"Gerçek kullanıcı yanıtı alınamadı."};
 let tokens=answers;
 // Claude multi-select answers join labels by commas. Labels generated above
 // contain no comma, so only split an exact list of known menu labels.
 if(answers.length===1&&page.multi&&!page.choices.some(o=>o.label===answers[0])){
  const parts=answers[0].split(",").map(s=>s.trim());
  if(parts.length>1&&parts.every(x=>page.choices.some(o=>o.label===x)))tokens=parts;
 }
 const selected=tokens.map(a=>page.choices.find(o=>o.label===a));
 if(ui.screen==="home"){
  if(tokens.length!==1||!selected[0])return {ui:next,error:"Onay, düzenleme veya iptal seçilmedi."};
  if(selected[0].action==="approve"){
   try{return {ui:next,approved:validate(form,next.values,true)};}catch(e){return {ui:{...next,screen:"fields",offset:0},error:e.message};}
  }
  if(selected[0].action==="cancel")return {ui:next,cancelled:true};
  return {ui:{...next,screen:"fields",offset:0}};
 }
 if(ui.screen==="fields"){
  const c=selected[0];
  if(tokens.length!==1)return {ui:next,error:"Bir alan seç."};
  if(c?.action==="nextFields")return {ui:{...next,offset:ui.offset+page.choices.length-1}};
  if(c?.action==="home")return {ui:{...next,screen:"home",offset:0}};
  const f=menuFieldList(form,ui).find(f=>f.id===c?.value||consent.normalize(f.label)===consent.normalize(tokens[0])||consent.normalize(f.id)===consent.normalize(tokens[0]));
  return f?{ui:{...next,screen:"field",field:f.id,offset:0}}:{ui:next,error:"Bu formda böyle bir alan yok."};
 }
 const f=editable(form,ui.values).find(x=>x.id===ui.field);
 if(!f)return {ui:{...next,screen:"home",offset:0}};
 let value=Object.hasOwn(next.values,f.id)?next.values[f.id]:f.initial;
 const setValue=v=>{if(f.id.endsWith("Detail")&&v==="")delete next.values[f.id];else next.values[f.id]=v;};
 try{
  if(selected.every(Boolean)){
   const edits=selected.filter(c=>c.action==="value");
   if(f.type==="multi"){
    value=[...value];
    for(const c of edits){const i=value.indexOf(c.value);if(i>=0)value.splice(i,1);else value.push(c.value);}
   }else if(edits.length===1)value=edits[0].value;
   else if(edits.length>1)throw Error("Tek bir değer seç.");
   setValue(value);
   validate(form,next.values,false);
   if(selected.some(c=>c.action==="nextOptions"))return {ui:{...next,offset:ui.offset+page.choices.length-1}};
   if(f.type==="multi"&&edits.length&&!selected.some(c=>c.action==="home"))return {ui:next};
  }else{
   if(tokens.length!==1)throw Error("Serbest yanıt tek metin olmalı.");
   const raw=tokens[0].trim();
   const lookup=x=>f.options?.find(o=>consent.normalize(o.label)===consent.normalize(x)||consent.normalize(o.value)===consent.normalize(x))?.value??x;
   if(f.type==="multi")value=/^(yok|bos|hicbiri|ajana birak)$/.test(consent.normalize(raw))?[]:raw.split(/[,;]/).map(x=>lookup(x.trim())).filter(Boolean);
   else if(f.type==="select")value=lookup(raw);
   else if(f.type==="range")value=f.auto&&/^(otomatik|ajana birak)$/i.test(consent.normalize(raw))?null:Number(raw.replace(",",".").replace(/\s*(usd|sn|saniye)$/i,""));
   else value=raw;
   setValue(value);validate(form,next.values,false);
  }
  return {ui:{...next,screen:"home",offset:0}};
 }catch(e){return {ui:{...next,values:ui.values},error:e.message};}
}
module.exports={HOSTS,start,current,summary,makePage,prompt,matches,decode,apply};
