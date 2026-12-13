"use strict";
// Single decision entry point. Task authority, effects and platform routing
// are separate; callers keep the existing public interface.
const { authorizeEvent, isRevokeCommand, isTaskCompleted, hasGoMarker } = require("./task-state.cjs");
const { evaluateTool } = require("./tool-policy.cjs");
const { adaptAntigravityEvent, approvalRoute, claudeToolDecision } = require("./platform-protocol.cjs");

function evaluate(event, state, policy, platform, options={}) {
  const verdict=authorizeEvent(event,state,policy,platform);
  if(!verdict.checkTool)return verdict;
  const result=evaluateTool(event,verdict.state,policy,platform,options);
  // A learning-review grant can never authorize a visible permanent edit or publication.
  // This is checked before the existing post-GO relaxation and before any approval UI.
  if(verdict.state?.active?.learningMode==="review"&&!result.allow&&/Bu özel işlem için açık onay|Kural ve denetim dosyası|Kalıcı bilgi veya yetenek|Korunan veya kalıcı|kalıcı kayıt hedefine|Kalıcı yol ile yazma|Wiki indeksini|Uzak depoya gönderim/i.test(result.reason??""))
    return {allow:false,state:result.state,reason:"Öğrenme incelemesi yalnız taslak içindir. Kalıcı değişikliği öneri olarak sun; ayrı açık onay ve -go olmadan uygulama."};
  // After an explicit GO the user wants no GenStudio approval prompts for the special
  // effects (persistent record, cross-chat message, rule/control file change) nor for
  // text-heuristic retry denials. Platform sandbox, untrusted tool sources and remote
  // push keep their own checks. The stage gate (rules 3-7) still runs on relaxed verdicts.
  const RELAXED=/(Bu özel işlem için açık onay|Kural ve denetim dosyası|Kalıcı bilgi veya yetenek|İşlem biçimi düzeltmesi|Çalışma dizini düzeltmesi|Kalıcı yol ile yazma|Yazma hedefi doğrulanamadı|Wiki indeksini|Yazılacak dosya doğrulanamadı)/;
  if(options.relaxAfterGo!==true||result.allow||!result.state?.active||typeof result.reason!=="string"||!RELAXED.test(result.reason))return result;
  // Rules 1, 2 and 8: rule/control changes, persistent records and cross-chat messages are
  // never carried by an older GO. They run only in the turn whose user message itself has
  // -go/GO. Otherwise a plain deny (no approval dialog): tell the user, wait for -go.
  const SPECIAL=/(Bu özel işlem için açık onay|Kural ve denetim dosyası|Kalıcı bilgi veya yetenek|Wiki indeksini)/;
  if(SPECIAL.test(result.reason)&&result.state.active.goTurn===false)return {allow:false,reason:"Bu işlem (kural/denetim dosyası, kalıcı kayıt veya başka sohbete mesaj) yalnız kullanıcının -go içeren mesajının turunda yapılır; önceki -go taşınmaz. Kullanıcıya ne yapılacağını yaz ve yeni -go bekle. "+result.reason,state:result.state};
  const input=event.tool_input??{};
  const cwd=[input.cwd,input.workdir,input.WorkingDirectory,event.cwd,options.repoRoot].find(p=>typeof p==="string"&&p.trim());
  const stage=require("./stage-gate.cjs").check({name:event.tool_name,input,cwd});
  return stage?{allow:false,reason:stage,state:result.state}:{allow:true,state:result.state,context:""};
}

module.exports = { evaluate, adaptAntigravityEvent, isRevokeCommand, isTaskCompleted, hasGoMarker, approvalRoute, claudeToolDecision };
