"use strict";
// Prior products are reference material, never authorization for a new charge.
function createConversation(contract){
 let pending=[],history=[],lastScript=null;
 return {
  accept(text){
   if(typeof text!=="string"||!text.trim())return null;
   const prompt=text.trim(),go=contract.markers(prompt).includes("-go");
   if(!go){pending.push(prompt);return {ready:false};}
   if(contract.controlOnly(prompt)&&!pending.length)return {ready:false};
   const brief=[...pending,prompt].join("\n");pending=[];
   return {ready:true,brief,previous:history.slice(-6),source:lastScript&&{text:lastScript.text}};
  },
  complete(brief,result){
   if(!result?.ok)return;
   history.push({request:brief,result:{kind:result.kind,text:result.text,path:result.path,sha256:result.sha256,urls:result.urls}});
   if(result.kind==="script"&&typeof result.text==="string")lastScript={text:result.text};
  }
 };
}
module.exports={createConversation};
