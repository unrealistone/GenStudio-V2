"use strict";
const assert=require("node:assert/strict"),nf=require("./native-form.cjs");
const form={id:"f1",title:"SAHİ Teknoloji",fields:[
 {id:"topic",label:"Konu",type:"textarea",section:"preset",initial:"15 sn video"},
 {id:"brand",label:"Marka",type:"select",section:"preset",initial:"sahi",options:[{label:"SAHİ",value:"sahi"},{label:"Markasız",value:"none"}]},
 {id:"visuals",label:"Görsel anlatım",type:"multi",section:"main",initial:["Motion design"],options:[{label:"Motion design",value:"Motion design"},{label:"3D animasyon",value:"3D animasyon"},{label:"Gerçek fotoğraflar",value:"Gerçek fotoğraflar"}]},
 {id:"voice",label:"Ses",type:"select",section:"main",initial:"auto",options:[{label:"Marka",value:"auto"},{label:"Gemini",value:"gemini"}]},
 {id:"voiceName",label:"Ses profili",type:"select",initial:"Daro",when:{field:"voice",values:["gemini"]},options:[{label:"Daro",value:"Daro"},{label:"Charon",value:"Charon"}]},
 {id:"budget",label:"Bütçe",type:"range",min:0,max:10,initial:0,section:"advanced"}]};
const validate=(f,v,final)=>{if(!Number.isFinite(v.budget)||v.budget<0)throw Error("budget");return final?JSON.stringify({projectForm:f.id,values:v}):v;};
for(const platform of ["claude","codex","antigravity"]){
 let ui=nf.start(form),p=nf.makePage(platform,form,ui);
 assert(nf.matches(platform,p,p.input));
 assert(!nf.matches(platform,p,{...p.input,answers:{}}));
 assert(!nf.decode(platform,p,{}));
 assert(!nf.decode(platform,p,{answers:{wrong:"Onayla"}}));
 assert(p.choices.length===3);
 assert(!p.question.includes("Ses profili"));
 assert(p.question.includes("0 USD"));
 const response=platform==="codex"?{answers:{[p.id]:{answers:["Onayla"]}}}:{answers:{[p.question]:"Onayla"}};
 assert.deepEqual(nf.decode(platform,p,response),["Onayla"]);
 let r=nf.apply(form,ui,p,["Düzenle"],validate);ui=r.ui;
 assert.equal(ui.screen,"fields");
 p=nf.makePage(platform,form,ui);
 r=nf.apply(form,ui,p,[p.choices.find(x=>x.value==="visuals").label],validate);ui=r.ui;
 assert.equal(ui.screen,"field");
 p=nf.makePage(platform,form,ui);
 r=nf.apply(form,ui,p,[p.choices.find(x=>x.value==="3D animasyon").label],validate);ui=r.ui;
 assert.deepEqual(ui.values.visuals,["Motion design","3D animasyon"]);
 assert(!nf.matches(platform,p,{questions:[{...p.input.questions[0],question:"changed"}]}));
 r=nf.apply(form,ui,nf.makePage(platform,form,ui),["Motion design, Gerçek fotoğraflar"],validate);ui=r.ui;
 assert.equal(ui.screen,"home");
 assert.deepEqual(ui.values.visuals,["Motion design","Gerçek fotoğraflar"]);
 p=nf.makePage(platform,form,ui);
 assert(p.question.includes("Gerçek fotoğraflar"));
 assert(JSON.parse(nf.apply(form,ui,p,["Onayla"],validate).approved).values.visuals.includes("Gerçek fotoğraflar"));
 assert(nf.apply(form,ui,p,["İptal"],validate).cancelled);
 assert(!nf.apply(form,ui,p,["maybe"],validate).approved);
 const changed={...ui,revision:ui.revision+1};assert.notEqual(nf.makePage(platform,form,changed).id,p.id);
 const newForm={...form,id:"f2"};assert.equal(nf.current(newForm,ui).formId,"f2");
}
assert.equal(nf.makePage("unsupported",form,nf.start(form)),null);
assert(!nf.decode("claude",nf.makePage("claude",form,nf.start(form)),"User has answered your questions: ."));
const oldPage=nf.makePage("claude",form,nf.start(form));
assert(!nf.apply(form,{...nf.start(form),revision:1},oldPage,["Onayla"],validate).approved);
assert(nf.summary(form,{...nf.start(form).values,topic:"Edited subject"}).includes("Edited subject"));
const durationForm={id:"duration-test",request:"video",fields:[{id:"topic",label:"Konu",type:"text",initial:"video"},{id:"duration",label:"Süre",type:"range",initial:15,auto:true}]};
const durationUI={...nf.start(durationForm),screen:"field",field:"duration",values:{topic:"video",duration:null}};
assert(nf.makePage("claude",durationForm,durationUI).question.includes("Ajana bırak"));
console.log("PASS: native form state, edits, host limits, conditional fields, no empty/fake approval");
