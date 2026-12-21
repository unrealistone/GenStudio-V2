"use strict";
// Deterministic rendering of the shared project schema. The widget only
// collects user choices; a subsequent real user message grants consent.
const controls=require("./form-controls.cjs");
const TOOL="mcp__visualize__show_widget",GUIDE="mcp__visualize__read_me";
const CSS=[
 ".gs-project{font:14px/1.5 system-ui,sans-serif;color:var(--color-text-primary,CanvasText);width:100%;box-sizing:border-box}",
 ".gs-project *{box-sizing:border-box}.gs-project h2{font-size:18px;margin:0 0 12px;overflow-wrap:anywhere}.gs-project h3{font-size:15px;margin:16px 0 8px}",
 ".gs-project .field{padding:11px 0;border-bottom:1px solid var(--color-border-tertiary,GrayText)}.gs-project .label{display:block;font-weight:600;margin-bottom:7px}",
 ".gs-project input:not([type=checkbox]),.gs-project select,.gs-project textarea{width:100%;font:inherit;color:inherit;background:var(--color-background-secondary,Canvas);border:1px solid var(--color-border-secondary,GrayText);border-radius:7px;padding:8px}",
 ".gs-project textarea{min-height:62px;resize:vertical}.gs-project input[type=range]{padding:0;border:0;accent-color:var(--color-text-primary,CanvasText)}",
 ".gs-project .options{display:flex;flex-wrap:wrap;gap:5px}.gs-project .options label{display:inline-flex;gap:6px;align-items:center;cursor:pointer;border:1px solid var(--color-border-tertiary,GrayText);border-radius:7px;padding:6px 9px;max-width:100%;overflow-wrap:anywhere}",
 ".gs-project .options label:has(:checked){border-color:var(--color-text-primary,CanvasText);background:var(--color-background-secondary,Canvas)}",
 ".gs-project .help,.gs-project .range-value,.gs-project .option-group,.gs-project summary span,.gs-project .exact span,.gs-project .auto{font-size:12px;color:var(--color-text-secondary,GrayText)}",
 ".gs-project .option-group{margin:9px 0 5px}.gs-project .range-value{margin-left:7px}.gs-project .group{border:1px solid var(--color-border-tertiary,GrayText);border-radius:9px;padding:0 10px;margin:10px 0}",
 ".gs-project summary{cursor:pointer;padding:10px 0}.gs-project summary span{display:block;font-weight:400}.gs-project .auto{display:flex;gap:6px;align-items:center;margin:7px 0}.gs-project .exact{display:block;margin-top:5px}.gs-project .custom-choice{margin-top:5px}",
 ".gs-project footer{margin:14px 0;padding-top:12px}.gs-project button{font:inherit;color:inherit;background:var(--color-background-secondary,Canvas);border:1px solid var(--color-border-secondary,GrayText);border-radius:7px;padding:9px 15px;cursor:pointer;margin-right:6px}",
 ".gs-project button[data-approve]{background:var(--color-text-primary,CanvasText);color:var(--color-background-primary,Canvas);font-weight:600}.gs-project [hidden]{display:none!important}.gs-project :focus-visible{outline:2px solid var(--color-text-primary,CanvasText);outline-offset:2px}"
].join("\n");
function client(root,schema,revision,readValues){
 const project=root.querySelector("form"),status=root.querySelector("[role=status]");
 const fields=new Map(schema.fields.map(f=>[f.id,f]));
 const get=name=>project.elements.namedItem(name);
 const current=()=>readValues(schema,new FormData(project));
 function active(f,values,seen=new Set()){
  if(seen.has(f.id))return false;
  if(f.id==="paidProviders"&&!(values.budget>0))return false;
  if(!f.when)return true;
  const p=fields.get(f.when.field);
  return !!p&&f.when.values.includes(values[p.id])&&active(p,values,new Set([...seen,f.id]));
 }
 function update(){
  for(const f of schema.fields.filter(f=>f.type==="range")){
   const range=get(f.id),exact=get(f.id+"__exact"),auto=get(f.id+"__auto"),amount=root.querySelector('[id="'+f.id+'-value"]');
   range.disabled=Boolean(auto?.checked);
   if(exact)exact.disabled=range.disabled;
   const n=Number(exact?.value||range.value);
   if(amount)amount.textContent=range.disabled?"Ajana bırak":f.id==="budget"?n.toFixed(2)+" USD":n+" sn";
  }
  const values=current();
  for(const section of root.querySelectorAll("[data-field]")){
   const f=fields.get(section.dataset.field);
   if(f)section.hidden=!active(f,values);
  }
 }
 for(const f of schema.fields.filter(f=>f.type==="range"))get(f.id).addEventListener("input",()=>{const exact=get(f.id+"__exact");if(exact)exact.value="";});
 project.addEventListener("input",update);project.addEventListener("change",update);
 function send(message){
  if(typeof sendPrompt!=="function"){status.textContent="Bu istemci form yanıtını sohbete gönderemiyor. Onay verilmedi.";return;}
  try{sendPrompt(JSON.stringify(message));status.textContent="Seçimler sohbete aktarıldı. Otomatik gönderilmediyse mesajı gönder.";}
  catch{status.textContent="Form yanıtı aktarılamadı. Onay verilmedi.";}
 }
 project.addEventListener("submit",event=>event.preventDefault());
 root.querySelector("[data-approve]").addEventListener("click",event=>{
  if(!event.isTrusted)return;
  const values=current();
  if(!values.topic?.trim()){status.textContent="Konu boş olamaz.";return;}
  if(schema.freeOnly&&values.budget>0||Object.hasOwn(values,"budget")&&(!Number.isFinite(values.budget)||values.budget<0)){status.textContent="Maliyet tavanını kontrol et.";return;}
  for(const [required,key,label] of [
   [values.brand==="sahi"&&values.channel==="custom","customChannel","Özel seri adı"],
   [values.brand==="custom","customBrand","Özel marka adı"],
   [values.voice==="gemini"&&values.voiceName==="custom","customVoice","Özel Gemini sesi"],
   [values.voice==="custom","customVoiceMethod","Özel seslendirme yöntemi"]
  ])if(required&&!values[key]?.trim()){status.textContent=label+" gerekli.";return;}
  send({projectForm:schema.id,widgetRevision:revision,values});
 });
 root.querySelector("[data-cancel]").addEventListener("click",event=>{if(event.isTrusted)send({projectForm:schema.id,widgetRevision:revision,cancel:true});});
 update();
}
const js=v=>JSON.stringify(v).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
function payload(form,revision){
 const forms=require("./project-form.cjs");
 // Only the fields and policy needed by the widget, not the entire proposal.
 const schema={id:form.id,freeOnly:!!form.freeOnly,fields:form.fields.map(controls.prepareField)};
 const id="gs-widget-"+form.id;
 const widget_code="<style>"+CSS+"</style>\n"+
 '<div class="gs-project" id="'+forms.escapeHtml(id)+'"><form>'+
 forms.renderFields({...form,fields:schema.fields},{conditionalCss:false})+
 '<footer><button type="button" data-approve>Formu onayla</button><button type="button" data-cancel>İptal</button><p class="help">Bu onay yalnız planlamayı açar. Üretim planı ayrıca onaylanır.</p><p role="status" aria-live="polite"></p></footer></form></div>\n'+
 "<script>("+client.toString()+")(document.getElementById("+js(id)+"),"+js(schema)+","+js(revision)+","+controls.readFormValues.toString()+");</script>";
 return {title:"genstudio_project_form_"+form.id.slice(0,12),loading_messages:["Proje formu hazırlanıyor"],widget_code};
}
function prompt(form,revision){
 return "GenStudio: Claude Desktop sohbetindeki TEK PARÇA interaktif proje widget'ını aç. AskUserQuestion, metin menüsü, tarayıcı ve harici HTML kullanma. Gerekirse ToolSearch ile visualize araçlarını yükle. İlk widget öncesinde "+GUIDE+" aracını kendi güncel araç şemasına uygun interaktif form modülleriyle çağır. Sonra "+TOOL+" aracını "+JSON.stringify(payload(form,revision))+" girdisiyle aynen çağır. GenStudio hook'u desteklendiğinde araç girdisini aynı şemadan yeniden doğrular ve oluşturur. Araç çağrısı onay değildir; kullanıcı formu gönderene kadar dur. Araç mevcut değilse bunu açıkça bildir; başka arayüze otomatik geçme.";
}
module.exports={TOOL,GUIDE,payload,prompt,client};
