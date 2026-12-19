// Task-scoped consent, derived from real user turns, never a free-tier attestation.
const paidAliases={"gemini-api":/\b(?:gemini|google ai studio)\b/,"elevenlabs":/\belevenlabs\b/,"openai":/\bopenai\b/,"anthropic":/\banthropic\b/,"replicate":/\breplicate\b/,"fal":/\bfal(?:\.ai|\.run)?\b/,"modal":/\bmodal\b/,"higgsfield":/\bhiggsfield\b/,"antigravity-native":/\bantigravity\b/};
const paidNorm=s=>String(s??"").toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFKD").replace(/\p{M}/gu,"");
const cleanPaid=s=>paidNorm(String(s??"").replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|"[^"\n]*"|“[^”\n]*”/gu," ").replace(/^\s*>[^\n]*/gm," "));
const positivePaid=/\b(?:ucretli\s+(?:api|kullanim|islem|cagri|kredi)\s+(?:kullanma\s+)?(?:onayini\s+veriyorum|onayliyorum|icin\s+onay\s+veriyorum|kullanabilirsin|izin\s+veriyorum)|ucret(?:ini|i)?\s+onayliyorum|maliyeti(?:ni)?\s+onayliyorum|ucretli\s+(?:olarak\s+)?(?:kullan|kullanin|yap|calistir))\b/;
const paidNegative=/\b(?:onaylamiyorum|onayim yok|izin vermiyorum|ucret cikarma|para harcama|sadece ucretsiz|ucretli kullanma|kullanilmasin|istemiyorum|kullanma)\b/;
const paidAction=/\b(?:kullan(?:arak|ip|in|acagiz|ilacak|abilirsin)?|seslendir(?:in|elim|ecek|ilecek)?|uret(?:in|elim|ilecek|erek)?|render(?:la|la[yı]n)?|calistir(?:in|alim|ilacak)?|yap(?:in|alim|acagiz|ilacak)?|olustur(?:un|alim|ulacak)?|hazirla(?:yin|yalim|nacak)?)\b/;
function paidScope(text){
  const s=cleanPaid(text);
  if(paidNegative.test(s.replace(positivePaid," ")))return [];
  const clauses=s.split(/[!?\n]+|\.(?=\s|$)/);
  return Object.entries(paidAliases).filter(([,re])=>clauses.some(c=>re.test(c)&&paidAction.test(c)&&!paidNegative.test(c.replace(positivePaid," ")))||clauses.some(c=>positivePaid.test(c)&&re.test(c))).map(([p])=>p);
}
function canonicalProvider(provider){return provider==="gemini-interactions"?"gemini-api":provider;}
function permitsPaid(active,provider){return !!active?.request?.text&&active.learningMode!=="review"&&active.turnMode!=="review"&&active.turnMode!=="conversation"&&Array.isArray(active.paidProviders)&&active.paidProviders.includes(canonicalProvider(provider));}
function nativePaidProvider(name,input,platform){
  if(name==="generate_image"&&platform==="antigravity")return "antigravity-native";
  const server=name==="call_mcp_tool"?input?.ServerName:/^mcp__([^_]+(?:_[^_]+)*)__/i.exec(name)?.[1];
  const s=paidNorm(server??"").replace(/[_-]/g," ");
  return Object.entries(paidAliases).find(([,r])=>r.test(s))?.[0]??null;
}
function paidFlag(value){
  if(!value||typeof value!=="object")return false;
  return Object.entries(value).some(([k,v])=>(/^(?:allow_overage|allow_paid|paid|use_paid_credits)$/.test(k.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase())&&v===true)||paidFlag(v));
}
module.exports={paidScope,canonicalProvider,permitsPaid,nativePaidProvider,paidFlag};
