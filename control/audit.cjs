"use strict";
// Evidence ledger: facts the hooks themselves SAW during the task (not what the model says about itself).
// A rule receipt tick must agree with this ledger, and some actions are impossible without ledger evidence.
//
//   madde 4  discovery  -> web research is denied until installed skills/tools were actually
//                          looked at (a SKILL.md or playbook was read, or tools/capabilities.cjs ran).
//   madde 6  sources    -> a reply after web research must carry at least one source link.
//   madde 7  failures   -> a reply may not claim "tamamlandı" while a tool failure is still unresolved.
//
// The ledger lives in state.active, so it dies with the task and never carries to the next one.
const DISCOVERY_PATH = /(?:^|[\\/])(?:SKILL\.md|playbooks[\\/][^\s]*\.md|\.agents[\\/]skills[\\/][^\s]*)$/i;
const READ_TOOLS = new Set(["Read", "Grep", "Glob", "read_file", "view_file", "LS"]);
const WEB_TOOLS = new Set(["WebSearch", "WebFetch", "search_web", "SearchWeb", "FetchURL"]);

function isDiscovery(name, input = {}) {
  if (READ_TOOLS.has(name)) {
    const target = String(input.file_path ?? input.path ?? input.Path ?? input.pattern ?? input.AbsolutePath ?? "");
    return DISCOVERY_PATH.test(target) || /SKILL\.md|[\\/]playbooks[\\/]|\.agents[\\/]skills/i.test(target);
  }
  if (name === "Bash" || name === "PowerShell") {
    return /capabilities\.cjs|\.agents[\\/]skills[\\/]|route_project\.py/.test(String(input.command ?? ""));
  }
  return false;
}

// PostToolUse / PostToolUseFailure -> next ledger.
function update(ledger, event, type) {
  const prev = ledger ?? {};
  const name = String(event.tool_name ?? "");
  const failed = type === "PostToolUseFailure" || event.tool_response?.is_error === true || event.is_error === true;
  const failedTools = new Set(Array.isArray(prev.failedTools) ? prev.failedTools : []);
  if (failed) failedTools.add(name); else failedTools.delete(name);
  return {
    discovery: prev.discovery === true || (!failed && isDiscovery(name, event.tool_input)),
    web: prev.web === true || (!failed && WEB_TOOLS.has(name)),
    failedTools: [...failedTools].slice(-10)
  };
}

// A new user message starts a new reply: per-reply facts reset, task facts stay.
function newReply(ledger) {
  return { ...(ledger ?? {}), web: false };
}

// PreToolUse gate (never asks the user: it tells the agent what to do first).
function discoveryDeny(name, category, ledger) {
  if (ledger?.discovery === true) return null;
  if (category !== "web") return null;
  return "GenStudio (madde 4): web araştırması başlamadan önce kurulu skill ve araçlar gerçekten taranmalı. "
    + "Konuyla ilgili `.agents/skills/*/SKILL.md` veya `playbooks/` dosyasını oku ya da `node tools/capabilities.cjs --query \"işin konusu\"` çalıştır; sonra aynı çağrıyı tekrarla. Kullanıcıdan onay isteme.";
}

// Stop: problems visible in the ledger that the reply must deal with (empty = none).
function stopProblems(message, ledger) {
  const out = [];
  const text = String(message ?? "");
  // The reply may also OWN the problem: an "İhlal:" line that names the rule is an honest disclosure.
  const disclosed = n => new RegExp("(?:^|\\n)[ \\t>*_`]*İhlal\\s*:[^\\n]*\\b" + n + "\\b", "iu").test(text);
  if (ledger?.web === true && !disclosed(6) && !/https?:\/\/\S+/i.test(text))
    out.push("web araştırması yaptın ama yanıtta kaynak bağlantısı yok (madde 6: kaynakları göster, bulguyu varsayımdan ayır)");
  const claimsDone = /(?:^|\n)Görev durumu:\s*tamamlandı/iu.test(text);
  if (claimsDone && !disclosed(7) && Array.isArray(ledger?.failedTools) && ledger.failedTools.length)
    out.push("çözülmemiş araç hatası var (" + ledger.failedTools.join(", ") + ") ama 'tamamlandı' yazıyorsun (madde 7): hatayı gider ve aynı aracı başarıyla çalıştır ya da 'Görev durumu: tamamlanmadı: neden' yaz");
  return out;
}

module.exports = { isDiscovery, update, newReply, discoveryDeny, stopProblems };
