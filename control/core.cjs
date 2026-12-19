"use strict";
// A task grant and approval of a sensitive effect are different decisions.
// Never turn a denial into permission by matching its explanatory text.
const { authorizeEvent, isRevokeCommand, isTaskCompleted, hasGoMarker } = require("./task-state.cjs");
const { evaluateTool } = require("./tool-policy.cjs");
const approvals=require("./approval.cjs");
const nativeEvidence=require("./native-evidence.cjs");
const audit=require("./audit.cjs");
const production=require("./production-task.cjs");
const { adaptAntigravityEvent, approvalRoute, claudeToolDecision } = require("./platform-protocol.cjs");

function evaluate(event, state, policy, platform, options={}) {
  if(options.runtime&&event?.hook_event_name==="Stop"&&state?.active&&!event.delegated&&!(typeof event.agent_id==="string"&&Object.hasOwn(state.active.children??{},event.agent_id))){
    const msg=String(event.last_assistant_message??event.response_text??"").trim();
    const incomplete=/(?:^|\n)Görev durumu:\s*tamamlanmadı(?:\s|:|$)/iu.test(msg);
    const completed=isTaskCompleted(msg);
    const full=state.active.production&&(!state.active.production.kind||state.active.production.kind==="video")&&state.active.turnMode==="work";
    const script=["script","audio"].includes(state.active.production?.kind)&&state.active.turnMode==="work";
    const delivery=!!msg&&state.active.evidence?.videoProduced&&!incomplete;
    // A full production job has its own output contract. A chat status label,
    // old search failure, or draft does not replace the actual delivery proof.
    const issues=full||state.active.production?.workflow===2?[]:msg?audit.stopProblems(msg,state.active.ledger,{long:state.active.longReply===true}):[];
    if(full){
      const missing=production.finishIssues(state.active);
      event={...event,delivery_attempt:missing.length===0,completion_issues:missing};
    }else{
      if(script&&(completed||state.active.production.workflow===2))issues.push(...production.finishIssues(state.active));
      if(delivery&&state.active.production?.workflow!==2)issues.push(...nativeEvidence.completionIssues(state.active,msg,event.cwd??options.repoRoot));
      if(msg&&["claude","codex"].includes(platform)&&!event.stop_hook_active&&!/(?:^|\n)Görev durumu:[^\n]*\s*$/i.test(msg))issues.push("Görev durumunu açıkça belirt; tamamlanmamış işi bitmiş gösterme.");
      event={...event,delivery_attempt:event.delivery_attempt===true||delivery||completed,completion_issues:issues};
    }
  }
  const task=authorizeEvent(event,state,policy,platform,options.now);
  if(!task.checkTool)return options.runtime&&task.allow?{...task,state:approvals.onPrompt(state,task.state,event)}:task;
  if(options.runtime){
    const problem=require("./pre-operation.cjs").check(task.state.active,event,policy,platform,options)||production.preTool(task.state.active,event,policy);
    if(problem)return {allow:false,state:task.state,reason:problem};
  }
  const effect=evaluateTool(event,task.state,policy,platform,options);
  if(effect.allow||effect.ask!==true)return effect;
  if(options.runtime){
    const decision=approvals.decide(event,effect);
    if(!decision.allow)return decision;
    const input=event.tool_input??{};
    const cwd=[input.cwd,input.workdir,input.WorkingDirectory,event.cwd,options.repoRoot].find(p=>typeof p==="string"&&p.trim());
    const stage=require("./stage-gate.cjs").check({name:event.tool_name,input,cwd,ledger:task.state.active?.ledger,active:options.runtime?task.state.active:undefined});
    if(stage)return {allow:false,reason:stage,state:task.state};
    return {...decision,state:{...decision.state,active:nativeEvidence.noteAttempt(decision.state.active,{...event,cwd})}};
  }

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
  const stage=require("./stage-gate.cjs").check({name:event.tool_name,input,cwd,ledger:task.state.active?.ledger,active:options.runtime?task.state.active:undefined});
  return stage?{allow:false,reason:stage,state:task.state}:effect;
}

module.exports = { evaluate, adaptAntigravityEvent, isRevokeCommand, isTaskCompleted, hasGoMarker, approvalRoute, claudeToolDecision };
