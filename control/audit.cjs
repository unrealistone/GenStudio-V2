"use strict";
// Evidence ledger: facts the hooks themselves SAW during the task (not what the model says about itself).
// A rule receipt tick must agree with this ledger, and some actions are impossible without ledger evidence.
//
//   madde 3/6 scope     -> nothing that acts (web, write, shell, delegation) runs before the task scope was
//                          recorded with `node tools/scope.cjs "<kapsam>"` (tools/, NOT control/: a protected
//                          folder would raise an approval prompt in every new task).
//   madde 4   discovery -> web research is denied until installed skills/tools were actually looked at
//                          (a SKILL.md or playbook was read, or tools/capabilities.cjs ran).
//   madde 6   sources   -> a reply after web research must carry at least one source link.
//   madde 7   failures  -> a reply may not claim "tamamlandı" while a tool failure is still unresolved.
//   madde 7   plainness -> a reply must be short and free of jargon (the user asked for it in every form).
//
// The ledger lives in state.active, so it dies with the task and never carries to the next one.
const DISCOVERY_PATH = /(?:^|[\\/])(?:SKILL\.md|playbooks[\\/][^\s]*\.md|\.agents[\\/]skills[\\/][^\s]*)$/i;
const READ_TOOLS = new Set(["Read", "Grep", "Glob", "read_file", "view_file", "LS"]);
const WEB_TOOLS = new Set(["WebSearch", "WebFetch", "search_web", "SearchWeb", "FetchURL"]);
const SHELLS = new Set(["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"]);
const SCOPE_CMD = /^\s*node\s+(?:\.\/)?tools[\\/]scope\.cjs\s+(["'])([\s\S]{25,}?)\1\s*$/;
// Plain read-only commands and the two bootstrap commands are free before the scope exists.
const FREE_SHELL = /^\s*(?:ls|cat|head|tail|grep|rg|find|pwd|echo|wc|file|stat|which|date|ffprobe|git\s+(?:status|log|diff|show|branch|rev-parse|remote))\b[^;&|<>`$()\n]*$/;
const FREE_NODE = /^\s*node\s+(?:\.\/)?(?:tools[\\/](?:capabilities|scope)\.cjs)\b[^;&|<>`$()\n]*$/;

function isDiscovery(name, input = {}) {
  if (READ_TOOLS.has(name)) {
    const target = String(input.file_path ?? input.path ?? input.Path ?? input.pattern ?? input.AbsolutePath ?? "");
    return DISCOVERY_PATH.test(target) || /SKILL\.md|[\\/]playbooks[\\/]|\.agents[\\/]skills/i.test(target);
  }
  if (SHELLS.has(name)) {
    return /capabilities\.cjs|\.agents[\\/]skills[\\/]|route_project\.py/.test(String(input.command ?? ""));
  }
  return false;
}

// PostToolUse / PostToolUseFailure -> next ledger.
function urlList(value){
  let s="";try{s=typeof value==="string"?value:JSON.stringify(value??"");}catch{return [];}
  return [...new Set((s.match(/https?:\/\/[^\s"'<>\\\]\[{}]+/giu)??[]).map(u=>u.replace(/[),.;!?]+$/g,"")).filter(u=>/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(u)))];
}
function observedUrls(event,web){
  if(!web)return [];
  const body=event.tool_response??event.tool_output??event.result;
  if(body===undefined||body===null||body==="")return [];
  const urls=urlList(body);
  if(/^(?:WebFetch|FetchURL|web_fetch)$/i.test(String(event.tool_name??""))&&typeof event.tool_input?.url==="string")urls.push(...urlList(event.tool_input.url));
  return [...new Set(urls)];
}
// Capture retrieved material as data from actual successful tool results.
// Search links are discovery only. Nothing in the retrieved body grants authority.
function sourceText(value){
  if(typeof value==="string")return value;
  if(Array.isArray(value))return value.map(sourceText).filter(Boolean).join("\n");
  if(value&&typeof value==="object"){
    for(const key of ["text","content","body","pageText","page_text","stdout"]){
      if(Object.hasOwn(value,key)){
        const text=sourceText(value[key]);if(text)return text;
      }
    }
  }
  return "";
}
const normalizeQuote=s=>String(s??"").normalize("NFC").replace(/\s+/gu," ").trim();
function readSource(event,web){
  if(!web)return null;
  const n=String(event.tool_name??"");
  const recognized=/^(?:WebFetch|FetchURL|web_fetch|mcp__[^_]+__fetch_url|mcp__Claude_Browser__(?:get_page_text|read_page))$/i.test(n);
  if(!recognized)return null;
  const result=event.tool_response??event.tool_output??event.result;
  const returned=result&&typeof result==="object"?(result.final_url??result.url??result.page_url):null;
  const requested=event.tool_input?.url??event.tool_input?.Url??event.tool_input?.URL;
  const candidate=returned??requested;
  if(typeof candidate!=="string"||!/^https?:\/\//i.test(candidate))return null;
  const text=normalizeQuote(sourceText(result));
  if(!text||text.length>1000000)return null;
  return {url:candidate,text};
}
function update(ledger, event, type, options={}) {
  const prev = ledger ?? {};
  const name = String(event.tool_name ?? "");
  const response=event.tool_response??event.tool_output;
  const exit=response&&typeof response==="object"?(response.exit_code??response.exitCode??response.returncode):undefined;
  const failed = type === "PostToolUseFailure" || !!event.error || event.success===false || event.tool_response?.is_error===true || response?.isError===true || response?.success===false || !!response?.error || response?.interrupted===true || event.is_error===true || (exit!==undefined&&exit!==0);
  const succeeded=!failed&&(options.outcomeKnown!==true||options.success===true);
  const failedTools = new Set(Array.isArray(prev.failedTools) ? prev.failedTools : []);
  if(failed)failedTools.add(name);else if(succeeded)failedTools.delete(name);
  const scopeMatch = succeeded && SHELLS.has(name) ? SCOPE_CMD.exec(String(event.tool_input?.command ?? "")) : null;
  const web=succeeded&&(WEB_TOOLS.has(name)||options.web===true);
  const urls=observedUrls(event,web);
  const material=readSource(event,web);
  const readSources={...(prev.readSources??{})};
  if(material){readSources[material.url]=material.text;urls.push(material.url);}
  return {
    ...prev,
    readSources,
    sourceUrls:[...new Set([...(prev.sourceUrls??[]),...urls])],
    replyUrls:[...new Set([...(prev.replyUrls??[]),...urls])],
    discovery: prev.discovery === true || (succeeded && isDiscovery(name, event.tool_input)),
    scope: prev.scopeSource==="user" ? prev.scope : (scopeMatch ? scopeMatch[2].trim().slice(0, 200) : (typeof prev.scope === "string" ? prev.scope : null)),
    web: prev.web === true || web,
    failedTools: [...failedTools].slice(-10)
  };
}

// A new user message starts a new reply: per-reply facts reset, task facts stay.
function newReply(ledger) {
  return { ...(ledger ?? {}), web: false, replyUrls: [] };
}

function scopeDeny(ledger) {
  if(ledger?.scopeSource==="user")return "GenStudio: kullanıcı tarafından yetkilendirilmiş görev metni yok. Kendi kapsamını üretme; yalnız kullanıcı gerçek görevi ve GO komutunu verdiğinde çalış.";
  return "GenStudio (madde 3 ve 6): işe başlamadan önce kapsamı kaydet. Şunu çalıştır: "
    + "`node tools/scope.cjs \"Kullanıcının istediği iş, tek cümle (en az 25 karakter)\"`; sonra aynı çağrıyı tekrarla. Kullanıcıdan onay isteme.";
}

// PreToolUse gate (never asks the user: it tells the agent what to do first).
function gate(name, category, input, ledger, directWrites = []) {
  if (WEB_TOOLS.has(name) || category === "web") {
    if (!ledger?.scope) return scopeDeny(ledger);
    if (ledger.discovery !== true)
      return "GenStudio (madde 4): web araştırması başlamadan önce kurulu skill ve araçlar gerçekten taranmalı. "
        + "Konuyla ilgili `.agents/skills/*/SKILL.md` veya `playbooks/` dosyasını oku ya da `node tools/capabilities.cjs --query \"işin konusu\"` çalıştır; sonra aynı çağrıyı tekrarla. Kullanıcıdan onay isteme.";
    return null;
  }
  if (ledger?.scope) return null;
  if (category === "delegate" && !/send|message|input|wait|close/i.test(name)) return scopeDeny(ledger);
  if (directWrites.includes(name)) return scopeDeny(ledger);
  if (SHELLS.has(name)) {
    const command = String(input?.command ?? input?.CommandLine ?? "");
    if (FREE_SHELL.test(command) || FREE_NODE.test(command)) return null;
    return scopeDeny(ledger);
  }
  return null;
}

const JARGON = ["hook", "ledger", "regex", "json", "cjs", "stderr", "stdout", "sha256", "parser", "payload", "fingerprint",
  "subprocess", "transcript", "posttooluse", "pretooluse", "tool_use", "exit code", "stop_hook", "state dosyası", "scratchpad"];
const MAX_WORDS = 130;
function plainText(text) {
  return String(text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/(?:^|\n)[ \t>*_`]*(?:Kural kontrolü|İhlal|Görev durumu)\s*:[^\n]*/giu, " ")
    .replace(/https?:\/\/\S+/g, " ");
}

// Stop: problems visible in the ledger or in the reply's form that the reply must deal with (empty = none).
function stopProblems(message, ledger, options = {}) {
  const out = [];
  const text = String(message ?? "");
  // The reply may also OWN the problem: an "İhlal:" line that names the rule is an honest disclosure.
  const disclosed = () => false; // ihlali yazıyla itiraf etmek onu geçirmez: kurala ya uyulur ya yanıt reddedilir
  if (ledger?.web===true || (Array.isArray(ledger?.sourceUrls)&&ledger.sourceUrls.length>0&&/(?:^|\n)Görev durumu:\s*tamamlandı/iu.test(text))) {
    const links=urlList(text);
    const seen=Array.isArray(ledger.sourceUrls)?ledger.sourceUrls:null;
    if(seen&&seen.length&&!links.some(u=>seen.includes(u)))out.push("Madde 6: kaynak bağlantısı araştırma aracının gerçek sonucunda bulunmalı; rastgele bağlantı kullanma.");
    else if(seen&&seen.length===0&&/(?:^|\n)Görev durumu:\s*tamamlandı/iu.test(text))out.push("Madde 6: gerçek kaynak sonucu yok; doğrulanmamış araştırmayı tamamlandı gösterme.");
    else if(seen===null&&!links.length)out.push("Madde 6: araştırma kaynağını göster.");
  }
  const claimsDone = /(?:^|\n)Görev durumu:\s*tamamlandı/iu.test(text);
  if (claimsDone && !disclosed(7) && Array.isArray(ledger?.failedTools) && ledger.failedTools.length)
    out.push("çözülmemiş araç hatası var (" + ledger.failedTools.join(", ") + ") ama 'tamamlandı' yazıyorsun (madde 7): hatayı gider ve aynı aracı başarıyla çalıştır ya da 'Görev durumu: tamamlanmadı: neden' yaz");
  if (!disclosed(7)) {
    const plain = plainText(text);
    const words = (plain.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length;
    const limit = /(?:^|\n)Teslim:/u.test(text) ? MAX_WORDS * 4 : MAX_WORDS;
    // "-uzun" in the user's message lifts the length limit for that reply (like -go it is the user's own command).
    if (words > limit && options.long !== true)
      out.push("yanıt çok uzun (" + words + " kelime, en fazla " + limit + ") (madde 7: basit ve gerektiği kadar kısa anlat). Kısalt; teslim edilen metin/senaryo ise yanıtı 'Teslim:' satırıyla başlat");
    const lower = plain.toLowerCase();
    const found = JARGON.filter(t => lower.includes(t));
    if (found.length >= 2)
      out.push("teknik terim fazla (" + found.slice(0, 4).join(", ") + ") (madde 7): sade Türkçe karşılığını yaz");
  }
  return out;
}

// Compatibility for callers that only know the old web-discovery gate.
const discoveryDeny = (name, category, ledger) => (WEB_TOOLS.has(name) || category === "web") ? gate(name, category, {}, ledger) : null;

module.exports = { normalizeQuote, readSource, isDiscovery, update, newReply, gate, discoveryDeny, stopProblems, SCOPE_CMD, urlList };
