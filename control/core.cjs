"use strict";
// A task grant and approval of a sensitive effect are different decisions.
// Never turn a denial into permission by matching its explanatory text.
const { authorizeEvent, isRevokeCommand, isTaskCompleted, hasGoMarker } = require("./task-state.cjs");
const { evaluateTool } = require("./tool-policy.cjs");
const { adaptAntigravityEvent, approvalRoute, claudeToolDecision } = require("./platform-protocol.cjs");

function evaluate(event, state, policy, platform, options={}) {
  const task=authorizeEvent(event,state,policy,platform,options.now);
  if(!task.checkTool)return task;
  const effect=evaluateTool(event,task.state,policy,platform,options);
  if(effect.allow||effect.ask!==true)return effect;

  // A learning review cannot authorize durable changes or external delivery.
  if(task.state.active?.learningMode==="review" &&
      (effect.repoEntryChange||effect.approvalKind==="special"||/Bu özel işlem için açık onay|Kural ve denetim dosyası|Kalıcı bilgi veya yetenek|Korunan veya kalıcı|Uzak depoya gönderim/i.test(effect.reason??"")))
    return {allow:false,state:task.state,reason:"Öğrenme incelemesi yalnız taslak içindir. Kalıcı değişikliği öneri olarak sun; ayrı açık onay ve -go olmadan uygulama."};

  // Preserve the strict diagnostic API, but the normal runtime never asks
  // users to approve an unverified/agent-correctable technical invocation.
  if(options.relaxAfterGo!==true)return effect;
  if(effect.approvalKind!=="special"){
    const background=/arka plan|oturum dışı/i.test(effect.reason??"");
    const guidance=background
      ?"Oturuma bağlı arka plan aracını kullan. Claude Bash: run_in_background:true ve komutta &/nohup olmadan. Bu yeni bir görev değildir; yeniden GO isteme."
      :"Bu çağrı çalıştırılmadı. Kullanıcıdan teknik tahmin onayı veya yeni GO isteme; görevin izinli kısmını sürdür ve güvenli, doğrulanmış çağrı biçimini kullan.";
    return {allow:false,ask:false,state:task.state,reason:guidance+" "+effect.reason};
  }

  // A genuine exceptional effect needs its own one-call native approval,
  // not another -go. No special approval can override the stage/cost gate.
  const input=event.tool_input??{};
  const cwd=[input.cwd,input.workdir,input.WorkingDirectory,event.cwd,options.repoRoot].find(p=>typeof p==="string"&&p.trim());
  const stage=require("./stage-gate.cjs").check({name:event.tool_name,input,cwd});
  return stage?{allow:false,reason:stage,state:task.state}:effect;
}

module.exports = { evaluate, adaptAntigravityEvent, isRevokeCommand, isTaskCompleted, hasGoMarker, approvalRoute, claudeToolDecision };
