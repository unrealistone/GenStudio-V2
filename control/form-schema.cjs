"use strict";
// One trusted form schema: user context sets defaults and policy; an agent may
// choose the content-specific questions, never the permission fields.
const production=require("./production-task.cjs");
const controls=require("./form-controls.cjs");
const normalize=value=>String(value??"").toLocaleLowerCase("tr").normalize("NFKD").replace(/\p{M}/gu,"").replace(/ı/g,"i");
const opt=(value,label=value)=>({value,label});
const choice=(id,label,options,initial,extra={})=>controls.prepareField({id,label,type:extra.multi?"multi":"select",options:options.map(o=>Array.isArray(o)?opt(...o):typeof o==="object"?o:opt(o)),initial,...extra});
const text=(id,label,initial="",extra={})=>({id,label,type:"text",initial,...extra});
const range=(id,label,min,max,step,initial,extra={})=>controls.prepareField({id,label,type:"range",min,max,step,initial,...extra});
const channels=[["auto","Konuya göre otomatik"],["teknoloji","Teknoloji"],["futbol","Futbol / Spor"],["gundem","Gündem"],["belgesel","Belgesel"],["custom","Özel seri"]];
const visualLabels=controls.visualLabels;
const validVisuals=new Set(visualLabels);
function visualOptions(recommendations, chosen=[]){
 return controls.prepareField({id:"visuals",type:"multi",options:recommendations,initial:chosen}).options;
}
const voiceOptions=[["auto","Marka varsayılanı / uygun ses"],["gemini","Gemini TTS"],["own","Kendi ses kaydım"],["clone","Klon ses"],["custom","Diğer seslendirme yöntemi"],["none","Seslendirmesiz"]];
const voiceNames=[["prebuilt","Varsayılan hazır Gemini sesi"],["brand","Marka için tanımlı ses"],["Daro","Daro"],["Charon","Charon"],["custom","Diğer ses adı"]];
const active=(field,values)=>!field.when||field.when.values.includes(values[field.when.field]);
const when=(field,...values)=>({field,values});
function topicContext(request,kind){
 const s=normalize(request),spec=production.describe(request)??{};
 const football=/\b(?:futbol|besiktas|rizespor|fenerbahce|galatasaray|lig|spor|transfer)\b/.test(s)||
  /\bmac(?:i|in|inda|lar|lari|larinda|tan|ta)?\b/.test(s)&&!/\b(?:apple|macbook|macos)\b/.test(s);
 const tech=/\b(?:open\s*ai|anthropic|claude|gemini|teknoloji|yapay zeka|agent\w*|ajan\w*|iphone|samsung|apple|model\w*)\b/.test(s);
 const experiment=tech&&/\b(?:evlen\w*|deney\w*|ajan\w*|agent\w*|iddia\w*)\b/.test(s);
 const comparison=/\b(?:karsilastir\w*|vs|fark\w*|kiyas\w*)\b/.test(s);
 const domain=football?(/\btransfer\w*\b/.test(s)?"transfer":"football"):experiment?"experiment":tech?(comparison?"comparison":"technology"):/\b(?:belgesel|tarih\w*)\b/.test(s)?"documentary":"general";
 const brand=spec.brand??(/\bsahi\b/.test(s)?"sahi":/\bunrealistone\b/.test(s)?"unrealistone":"auto");
 const channel=spec.channel??(brand==="sahi"?football?"futbol":tech?"teknoloji":domain==="documentary"?"belgesel":/\b(?:gundem|haber)\b/.test(s)?"gundem":"auto":"auto");
 const namedVoice=spec.voiceName??(/\bdaro\b/.test(s)?"Daro":/\bcharon\b/.test(s)?"Charon":"");
 const voice=/\b(?:seslendirmesiz|ses olmasin|seslendirme yapma)\b/.test(s)?"none":/\b(?:kendi sesim|ses kaydim)\b/.test(s)?"own":/\b(?:klon ses|ses klon\w*)\b/.test(s)?"clone":/\b(?:gemini|daro|charon)\b/.test(s)?"gemini":"auto";
 const voiceFreeOnly=/\b(?:free tier|ucretsiz\w*|bedava)\b/.test(s);
 const freeOnly=/\b(?:ek ucret\w* olmasin|ucretli\w* kullanma|sifir maliyet|tum araclar ucretsiz)\b/.test(s);
 const costMatch=/(?:\$\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:usd|dolar))/.exec(s);
 const budget=freeOnly?0:costMatch?Number((costMatch[1]??costMatch[2]).replace(",",".")):0;
 return {s,spec,domain,brand,channel,voice,namedVoice,freeOnly,voiceFreeOnly,budget,costSpecified:freeOnly||voiceFreeOnly||Boolean(costMatch),kind};
}
function fallbackDecisions(c){
 const domain=c.domain;
 const focuses={
  experiment:["Olayın doğruluğu ve kaynağı","Ajanların rolü ve deney koşulları","Gözlenen sonuç ve sınırları"],
  technology:["Somut gelişme ve doğrulanmış yeni bilgi","Ürün ya da modelin işlevi","Kullanıcıya etkisi"],
  comparison:["Karşılaştırılacak özellikler","Ölçülebilir farklar ve sınırlamalar","Kime hangi seçenek uygun"],
  football:["Maç özeti","Kritik pozisyonlar","Taktiksel analiz","Oyuncu performansları","Maç istatistikleri"],
  transfer:["Doğrulanmış transfer gelişmesi","Oyuncunun profili ve takıma uyumu","Transferin sportif etkisi"],
  documentary:["Kronolojik olay örgüsü","Arşiv ve tarihsel bağlam","Neden ve sonuç ilişkisi"],
  general:["Somut olay veya ana fikir","En önemli ayrıntılar","Sonuç ve izleyiciye etkisi"]
 };
 const visualOrder=domain==="football"?["Gerçek video görüntüleri","Taktik animasyonları","Veri görselleştirme","Gerçek fotoğraflar","Motion design"]:domain==="experiment"?["Ekran kayıtları","Gerçek video görüntüleri","Motion design","Veri görselleştirme","Gerçek fotoğraflar"]:domain==="comparison"?["Veri görselleştirme","Gerçek video görüntüleri","Ekran kayıtları","Motion design"]:domain==="documentary"?["Gerçek fotoğraflar","Gerçek video görüntüleri","Motion design","3D animasyon"]:["Gerçek video görüntüleri","Gerçek fotoğraflar","Motion design","Ekran kayıtları","Veri görselleştirme"];
 return {focus:focuses[domain],tone:domain==="football"?["Dinamik","Analitik","Haber anlatımı","Eleştirel"]:["Net ve akıcı","Haber anlatımı","Merak uyandırıcı","Analitik","Belgesel"],visuals:visualOrder,questions:[],preselected:{}};
}
function sanitizeProposal(proposal,c){
 if(!proposal)return fallbackDecisions(c);
 const object=proposal&&typeof proposal==="object"&&!Array.isArray(proposal);
 if(!object||Object.keys(proposal).some(k=>!["title","focus","tone","visuals","questions","preselected"].includes(k)))throw Error("Form önerisi yalnız içerik kararlarını içerebilir.");
 if(proposal.title!==undefined&&(typeof proposal.title!=="string"||!proposal.title.trim()||proposal.title.length>100))throw Error("Proje başlığı geçersiz.");
 const strings=(values,{max=8,min=0}={})=>{
  if(!Array.isArray(values)||values.length<min||values.length>max||values.some(v=>typeof v!=="string"||!v.trim()||v.length>120)||new Set(values).size!==values.length)throw Error("Geçersiz konuya özel seçenek listesi.");
  return values;
 };
 const fallback=fallbackDecisions(c);
 const result={focus:proposal.focus===undefined?fallback.focus:strings(proposal.focus,{min:2}),tone:proposal.tone===undefined?fallback.tone:strings(proposal.tone,{min:2}),visuals:fallback.visuals,questions:[],preselected:{}};
 if(proposal.visuals!==undefined){
  if(!Array.isArray(proposal.visuals)||proposal.visuals.length<2||proposal.visuals.length>9)throw Error("Görsel seçenekler mevcut teknikler arasından seçilmeli.");
  result.visuals=proposal.visuals.map(o=>{
   const value=typeof o==="string"?o:o?.value,label=typeof o==="string"?o:o?.label;
   if(!validVisuals.has(value)||typeof label!=="string"||!label.trim()||label.length>150)throw Error("Görsel teknik seçenekleri geçersiz.");
   return opt(value,label);
  });
  if(new Set(result.visuals.map(o=>o.value)).size!==result.visuals.length)throw Error("Görsel teknik tekrarı.");
 }
 if(proposal.questions!==undefined){
  if(!Array.isArray(proposal.questions)||proposal.questions.length>4)throw Error("En fazla dört konuya özel ek soru.");
  result.questions=proposal.questions.map((q,i)=>{
   if(!q||typeof q.label!=="string"||!q.label.trim()||q.label.length>140||!["select","multi","text"].includes(q.type)||Object.keys(q).some(k=>!["label","type","options"].includes(k)))throw Error("Geçersiz konuya özel soru.");
   if(/\b(?:api|butce|ucret|anahtar|onay|izin|marka|seslendirme)\b/.test(normalize(q.label)))throw Error("Yetki, ücret, marka ve ses soruları sistem tarafından oluşturulur.");
   const id="context_"+(i+1);
   return q.type==="text"?text(id,q.label,""):choice(id,q.label,q.type==="select"?[["auto","Ajana bırak"],...strings(q.options,{min:2,max:8})]:strings(q.options,{min:2,max:8}),q.type==="multi"?[]:"auto",{multi:q.type==="multi"});
  });
 }
 if(proposal.preselected!==undefined){
  if(!proposal.preselected||typeof proposal.preselected!=="object"||Array.isArray(proposal.preselected)||Object.keys(proposal.preselected).some(k=>!["focus","tone","visuals"].includes(k)))throw Error("Geçersiz ön seçim.");
  for(const [id,values] of Object.entries(proposal.preselected)){
   const options=controls.prepareField({id,type:"multi",options:result[id],initial:[]}).options.map(o=>o.value);
   result.preselected[id]=strings(values).filter(v=>options.includes(v));
   if(result.preselected[id].length!==values.length)throw Error("Ön seçim konu seçenekleriyle eşleşmeli.");
  }
 }
 return result;
}
function createFields(request,kind,proposal){
 const c=topicContext(request,kind),{s,spec}=c,d=sanitizeProposal(proposal,c);
 const fields=[text("topic","Konu",request,{type:"textarea",section:"preset"})];
 const set=(f,known=false)=>{fields.push({...f,section:known?"preset":"main"});};
 const advanced=f=>fields.push({...f,section:"advanced"});
 if(["video","script"].includes(kind)||c.brand!=="auto"&&["audio","design","3d"].includes(kind)){
  set(choice("brand","Ana marka",[["auto","Otomatik"],["sahi","SAHİ"],["unrealistone","UNREALISTONE"],["none","Markasız"],["custom","Özel marka"]],c.brand),c.brand!=="auto");
  set(choice("channel","SAHİ alt kanalı",channels,c.channel,{when:when("brand","sahi")}),c.channel!=="auto");
  set(text("customChannel","Özel seri", "",{when:when("channel","custom")}));
  set(text("customBrand","Özel marka adı","",{when:when("brand","custom")}));
 }
 if(kind==="video"){
  const platforms=controls.prepareField({id:"platform",type:"multi",options:["YouTube Shorts","YouTube","Instagram Reels","TikTok","X"],initial:[]}).options.map(o=>o.value);
  const platform=platforms.filter(v=>v==="X"?/\bx\b/.test(s):s.includes(normalize(v))||v==="YouTube Shorts"&&/\bshorts\b/.test(s)||v==="Instagram Reels"&&/\breels\b/.test(s));
  set(choice("platform","Platform",["YouTube Shorts","YouTube","Instagram Reels","TikTok","X","Diğer"],platform,{multi:true}),platform.length>0);
  const aspect=spec.aspect??(/shorts|reels|dikey/.test(s)||c.brand==="sahi"?"9:16":"auto");
  set(choice("aspect","En-boy oranı",[["auto","Ajana bırak"],"9:16","16:9","1:1","4:5"],aspect),aspect!=="auto");
  set(range("duration","Süre",0.1,Math.max(1200,spec.durationSeconds??0),0.1,spec.durationSeconds??null,{auto:true}),spec.durationSeconds!=null);
  const contentOptions=controls.prepareField({id:"focus",type:"multi",options:d.focus,initial:[]}).options.map(o=>o.value);
  set(choice("focus","Videonun içerik odağı",d.focus,[...new Set([...contentOptions.filter(x=>s.includes(normalize(x))),...(d.preselected.focus??[])])],{multi:true}));
  const toneOptions=controls.prepareField({id:"tone",type:"multi",options:d.tone,initial:[]}).options.map(o=>o.value);
  const tones=toneOptions.filter(x=>s.includes(normalize(x)));if(/\bhaber\b/.test(s)&&toneOptions.includes("Haber anlatımı"))tones.push("Haber anlatımı");
  set(choice("tone","Anlatım yaklaşımı",d.tone,[...new Set([...tones,...(d.preselected.tone??[])])],{multi:true}),tones.length>0);
  const selected=visualLabels.filter(x=>({ "Gerçek fotoğraflar":/gercek (?:gorsel|fotograf)/,"Gerçek video görüntüleri":/gercek (?:video|goruntu|klip)/,"Motion design":/motion design|motion grafik/,"3D animasyon":/\b3d\b/,"Ekran kayıtları":/ekran kaydi/,"Veri görselleştirme":/veri gorsellestirme/,"Taktik animasyonları":/taktik animasyon/,"AI görsel üretimi":/ai gorsel|yapay zeka gorsel/,"AI video üretimi":/ai video|yapay zeka video/})[x]?.test(s));
  const chosen=[...new Set([...selected,...(d.preselected.visuals??[])])];
  // Context chooses the order and descriptions. The registry determines the
  // selectable techniques, including those the proposal did not recommend.
  const visuals=visualOptions(d.visuals,chosen);
  set(choice("visuals","Görsel anlatım",visuals,chosen,{multi:true}),selected.length>0);
 }else if(kind==="3d"){
  set(text("purpose","Modelin kullanım amacı"));set(text("dimensions","Ölçüler ve ölçek"));
  set(choice("format","Çıktı formatı",["Ajana bırak","GLB","OBJ","STL","STEP","BLEND"],"Ajana bırak"));
 }else if(kind==="design"){
  set(text("dimensions","Boyut / kullanılacağı yer"));set(text("style","Görsel dil"));
  set(choice("format","Çıktı formatı",["Ajana bırak","PNG","SVG","PDF","Düzenlenebilir proje"],"Ajana bırak"));
 }else if(kind==="script"){
  set(choice("focus","Metnin odağı",d.focus,[],{multi:true}));
  set(choice("tone","Metnin anlatım tonu",d.tone,[],{multi:true}));
  set(range("duration","Okuma süresi",0.1,Math.max(1200,spec.durationSeconds??0),0.1,spec.durationSeconds??null,{auto:true}),spec.durationSeconds!=null);
 }else if(kind==="maintenance"){
  set(choice("deliverables","Beklenen teslim",["Çalışan kod","Test sonucu","Dokümantasyon"],["Çalışan kod","Test sonucu"],{multi:true}));
 }
 for(const q of d.questions)set(q);
 const speechTask=kind==="video"||kind==="audio"&&(Boolean(spec.voice)||c.voice!=="auto"||!(/\b(?:mix|master\w*|gurultu|temizle|sfx|muzik|efekt)\b/.test(s)));
 if(speechTask){
  set(choice("voice","Seslendirme",voiceOptions,c.voice),c.voice!=="auto");
  set(text("customVoiceMethod","Seslendirme yöntemi veya araç","",{when:when("voice","custom")}));
  const voiceName=!c.namedVoice?"prebuilt":voiceNames.some(o=>o[0]===c.namedVoice)?c.namedVoice:"custom";
  // Presets never ask for a billing tier. One overall budget drives permission.
  set(choice("voiceName","Ses profili",voiceNames,voiceName,{when:when("voice","gemini")}),Boolean(c.namedVoice));
  set(text("customVoice","Özel ses adı",voiceName==="custom"?c.namedVoice:"",{when:when("voiceName","custom")}));
 }
 if(kind==="video"||kind==="audio"&&/\b(?:mix|master\w*|muzik|efekt)\b/.test(s)){
  for(const [key,label,pat] of [["music","Müzik",/muzik/],["sfx","Ses efektleri",/ses efekt|sfx/]]){
   const known=pat.test(s),value=known?(/(?:muzik|ses efekt\w*|sfx)\s+(?:kullanma|istemiyorum|olmasin|yok)/.test(s)?"no":"yes"):"auto";
   advanced(choice(key,label,[["auto","Ajana bırak"],["yes","Kullan"],["no","Kullanma"]],value));
  }
 }
 if(["video","audio","script"].includes(kind)){
  const languages=controls.prepareField({id:"language",type:"select",options:["Türkçe","İngilizce"],initial:"Türkçe"}).options.map(o=>o.value);
  const language=/\benglish\b/.test(s)?"İngilizce":languages.find(l=>s.includes(normalize(l)))??"Türkçe";
  advanced(choice("language","Anlatım dili",["Türkçe","İngilizce"],language));
 }
 if(kind==="video")advanced(choice("deliverables","Ek teslimler",["Final video","Düzenlenebilir proje","Senaryo","Kaynak listesi","Altyazı dosyası","Ayrı ses dosyaları","Thumbnail","Kalite kontrol raporu"],["Final video"],{multi:true}));
 if(!c.freeOnly&&(["video","audio","design","3d"].includes(kind)||c.costSpecified)){
  advanced(range("budget","Projenin toplam ek maliyet tavanı (USD)",0,Math.max(100,c.budget),0.01,c.budget,{help:c.freeOnly||c.voiceFreeOnly?"İstekte ücretsiz kullanım belirtilmiş. Gemini için ücretli anahtara geçilmez.":"0 USD ücretsiz araçlar ve mevcut abonelikler demektir. Pozitif tutar seçildiğinde seçilen sağlayıcı için bu tavan uygulanır."}));
  advanced(text("paidProviders","Varsa izin verdiğin diğer ücretli servisler","",{type:"textarea",help:"Sadece ek maliyet sınırı pozitif olduğunda geçerlidir."}));
 }
 advanced(text("references","Referanslar, kesin istekler ve kaçınılacaklar","",{type:"textarea"}));
 return {fields,freeOnly:c.freeOnly,voiceFreeOnly:c.voiceFreeOnly,context:{domain:c.domain,brand:c.brand,channel:c.channel},title:proposal?.title??request.split(/[.!?\n]/)[0].slice(0,120)};
}
function applyPolicy(form,result){
 // Inapplicable choices cannot grant permissions or survive in the job.
 result.budget=result.budget??0;
 const channelBrand=result.brand==="sahi";
 if(channelBrand&&result.channel==="custom"&&!result.customChannel?.trim())throw Error("Özel seri adını belirt.");
 if(result.brand==="custom"&&!result.customBrand?.trim())throw Error("Özel marka adını belirt.");
 if(result.voice==="gemini"&&result.voiceName==="custom"&&!result.customVoice?.trim())throw Error("Özel Gemini sesinin adını belirt.");
 if(result.voice==="custom"&&!result.customVoiceMethod?.trim())throw Error("Özel seslendirme yöntemini belirt.");
 result.channel=channelBrand?(result.channel==="custom"?result.customChannel:result.channel==="auto"?"":result.channel):"";
 if(result.voice!=="gemini"){result.voiceName="";result.voiceProfile="brand";}
 else if(result.voiceName==="custom"){result.voiceName=result.customVoice||"";result.voiceProfile="named";}
 else if(result.voiceName==="prebuilt"||result.voiceName==="brand"){result.voiceProfile=result.voiceName;result.voiceName="";}
 else result.voiceProfile="named";
 delete result.customVoice;
 if(result.voice!=="custom")delete result.customVoiceMethod;
 delete result.customChannel;
 if(result.brand!=="custom")delete result.customBrand;
 const namedProviders=result.budget>0?String(result.paidProviders??"").trim():"";
 result.paid=[];
 if(result.budget>0&&!form.freeOnly&&!form.voiceFreeOnly&&(["gemini","clone"].includes(result.voice)||result.voice==="auto"&&result.brand==="sahi"))result.paid.push("gemini");
 if(namedProviders&&!form.freeOnly){result.paid.push("other");result.references=[result.references,namedProviders].filter(Boolean).join("\n");}
 result.paidProviders=namedProviders;
 if(result.budget>0&&form.freeOnly)throw Error("İstekte ücretsiz kullanım sınırı belirtilmiş; ücretli kullanımı ancak yeni kullanıcı tercihiyle açabilirsin.");
 return result;
}
module.exports={createFields,normalize,topicContext,active,applyPolicy,visualLabels,visualOptions};
