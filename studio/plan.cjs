"use strict";
// Only a compact creative plan comes from the model. Technical registry
// metadata and skill references are filled deterministically.
const roles={direction:"director",research:"footage",script:"script",visual:"visuals",motion:"motion-craft",footage:"footage",animation3d:"3d",vfx:"visuals",audio:"audio-edit",editing:"director",captions:"subtitles",quality:"critic"};
function compile(approval,proposal,catalog){
 if(!proposal||!Array.isArray(proposal.steps)||!proposal.steps.length||proposal.steps.length>80)throw Error("Somut üretim planı gerekli.");
 const steps=proposal.steps.map(s=>{
  if(!s||typeof s!=="object"||typeof s.operation!=="string"||!Array.isArray(s.decisions)||!s.decisions.length)throw Error("Her adımın gerçek üretim kararı ve işlemi gerekli.");
  const [operation,id]=s.operation.split("@");
  const op=id?catalog.find(c=>c.id===id&&c.operation===operation&&c.available):null;
  if(id&&!op)throw Error("Araç hazır değil: "+s.operation);
  const alternatives=s.alternatives??[];
  if(!Array.isArray(alternatives))throw Error("Alternatifler geçersiz.");
  const fallbacks=s.fallbacks??[];
  if(!Array.isArray(fallbacks))throw Error("Alternatif yürütücüler geçersiz.");
  const tool=op?.tool??s.tool??(operation==="creative:script"?"studio/artifacts.py":"native");
  const skills=[roles[s.role],op?.skill,...fallbacks.map(f=>catalog.find(c=>c.operation+"@"+c.id===f.operation)?.skill)].filter(Boolean);
  return {id:s.id,role:s.role,goal:s.goal,method:s.method,reason:s.reason??s.method,decisions:s.decisions,
   skills:[...new Set(skills)].map(n=>".agents/skills/genstudio-"+n+"/SKILL.md"),
   tool,alternatives:alternatives.length?alternatives:[{tool,reason:"Önerilen mevcut yöntem; ek aday belirtilmedi."}],
   operations:[s.operation],fallbacks,dependsOn:s.dependsOn??[],inputs:s.inputs??[],outputs:s.outputs??[s.output],
   acceptance:s.acceptance??[],maxCost:0,provider:"local"};
 });
 return {formId:approval.formId,steps};
}
module.exports={compile};
