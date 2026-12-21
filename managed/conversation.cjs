"use strict";
const forms=require("../control/project-form.cjs");
function createConversation(){
 let pending=null,history=[],lastScript=null;
 return {
  accept(text){
   if(typeof text!=="string"||!text.trim())return null;
   const prompt=text.trim();
   if(/^(?:iptal|dur|cancel|stop)$/i.test(prompt)){pending=null;return {ready:false,cancelled:true};}
   const approval=forms.approve(pending,prompt);
   if(approval){pending=null;return {ready:true,approval,brief:forms.brief(approval),previous:history.slice(-6),source:lastScript&&{text:lastScript.text}};}
   if(/^\s*\{\s*"projectForm"/.test(prompt))return {ready:false,error:"Form geçersiz veya kullanılmış."};
   pending=forms.nextForm(pending,prompt);
   return {ready:false,form:pending};
  },
  complete(brief,result){
   if(!result?.ok)return;
   history.push({request:brief,result:{kind:result.kind,text:result.text,path:result.path,sha256:result.sha256,urls:result.urls}});
   if(result.kind==="script"&&typeof result.text==="string")lastScript={text:result.text};
  }
 };
}
module.exports={createConversation};
