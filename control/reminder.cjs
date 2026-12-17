// Presentation only: this module never grants, denies or changes task scope.
const crypto = require("node:crypto");
const MAX_PROMPT_BYTES = 2000;
const normalize = s => String(s).replace(/\r\n/g, "\n");
const rulesDigest = rules => crypto.createHash("sha256").update(normalize(rules), "utf8").digest("hex");
const header = "[GenStudio zorunlu kural kontrolü] Her yanıt/işlem öncesi tam RULES.md ve sonradan eklenen kuralların tümünü kontrol et; özet yerine geçmez.";
const warning = "Özet güncel değil/eksik. Kullanıcıya bildir; güncel tam kurallar esas, özeti onaysız değiştirme.";
const invalidWarning = "Kural özeti okunamadı, eksik, geçersiz veya 2000 bayt sınırını aşıyor. Kullanıcıya bildir; güncel tam RULES.md bağlayıcıdır. Özeti onaysız değiştirme.";
function inspectSummary(rules, summaryText) {
  const text = normalize(summaryText ?? "");
  const match = text.match(/^<!-- RULES\.md SHA256: ([0-9a-f]{64}) -->\n/);
  const body = match ? text.slice(match[0].length).trim() : "";
  const ruleNumbers = [...normalize(rules).matchAll(/^## (\d+)\. /gm)].map(m => Number(m[1]));
  const summaryNumbers = [...body.matchAll(/^(\d+)\. /gm)].map(m => Number(m[1]));
  const complete = ruleNumbers.length > 0 && ruleNumbers.join(",") === summaryNumbers.join(",") && Buffer.byteLength(text, "utf8") <= MAX_PROMPT_BYTES;
  return { body, valid: !!match && !!body && complete, fresh: !!match && match[1] === rulesDigest(rules) && complete };
}
function buildRuleReminder(rules, summaryText) {
  const info = inspectSummary(rules, summaryText);
  if (!info.valid) return header + "\n" + invalidWarning;
  // Rules bind through enforcement at action time and the full RULES.md loaded at session start;
  // the per-message summary body is no longer repeated (token saving).
  return header + (info.fresh ? "" : "\n" + warning);
}
function buildContextText(policy) {
  const request = "İşi doğal dilde netleştir; GO veya -go bekle. Teknik kapsam etiketi isteme.";
  const active = "Onaylı görevde normal araçlar serbest. Uygun aracı kullan, maliyeti ve çıktıyı doğrula; gerekirse node tools/capabilities.cjs. Engeli gizleme. Özel işlem ayrı onay. Son satır: 'Görev durumu: tamamlandı'. Yeni işte yeni GO/-go. İşe başlamadan: node control/scope.cjs \"kapsam\". Yanıt kısa ve sade (en çok 130 kelime). Her yanıtta sondan bir önceki satır: 'Kural kontrolü: 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓ 10✓' (ihlalde ✗ ve 'İhlal:' satırı).";
  return {
    learn_wait: "Öğrenme incelemesi istendi; -go bekle. Kalıcı kayıt veya araştırma yetkisi yok.",
    learn_granted: "Öğrenme incelemesi yetkili. knowledge/LEARNING.md akışını oku; kanıt ve taslak hazırla, kalıcı değişiklik yapma. Bilgi/yetenek için ayrı açık onay ve -go gerekir.",
    learn_active: "Öğrenme incelemesi aktif; yalnız kanıt ve taslak. Kalıcı değişiklik yok. Son satır: Görev durumu: tamamlandı.",
    locked: "GO bekleniyor; yalnız konuş. " + request,
    no_scope: "İşi netleştir; " + request,
    revoked: "Yetki kapatıldı; yalnız konuş. " + request,
    granted: "Görev yetkili. " + active,
    active: "Görev yetkisi aktif. Kurulu uygun aracı kullan, gerçek çıktıyı doğrula. Yeni araç kurulduysa envanteri tazele. Özel işlem ayrı onay. Son satır: 'Görev durumu: tamamlandı'. Yeni işte yeni GO/-go. Her yanıtta sondan bir önceki satır: 'Kural kontrolü: 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓ 10✓' (ihlalde ✗ ve 'İhlal:' satırı)."
  };
}
function wrapPrompt(platform, message) {
  return platform === "antigravity"
    ? {injectSteps:[{systemMessage:{systemMessage:message}}]}
    : {hookSpecificOutput:{hookEventName:"UserPromptSubmit",additionalContext:message}};
}
// Count actual UTF-8 bytes of the whole JSON line, including newline.
// Never truncate a rule or silently drop part of a valid reminder.
function promptBytes(output) {
  return Buffer.byteLength(JSON.stringify(output) + "\n", "utf8");
}
function buildPromptOutput(platform, context, policy, rules, summaryText, inventory="") {
  const status = buildContextText(policy)[context];
  const output = wrapPrompt(platform, status + "\n\n" + buildRuleReminder(rules, summaryText));
  if (promptBytes(output) <= MAX_PROMPT_BYTES) {
    if(inventory){
      const augmented=wrapPrompt(platform,status+"\n"+inventory+"\n\n"+buildRuleReminder(rules,summaryText));
      if(promptBytes(augmented)<=MAX_PROMPT_BYTES)return augmented;
    }
    return output;
  }
  // A broken maintenance edit must not change the permission verdict.
  // Keep status and tell the model/user the summary must be repaired.
  return wrapPrompt(platform, status + "\n\n" + header + "\n" + invalidWarning);
}
function checkSummary(rules, summaryText, policy) {
  const info = inspectSummary(rules, summaryText);
  if (!info.valid || !info.fresh) throw Error("RULES.md değişmiş veya özet eksik. control/rule-summary.md dosyasını tüm maddelerle karşılaştırıp açık onayla güncelle.");
  if (Buffer.byteLength(normalize(summaryText), "utf8") > MAX_PROMPT_BYTES) throw Error("Kural özeti 2000 UTF-8 baytı aşıyor.");
  // Reserve space for the stale warning, too, for later RULES.md edits.
  const staleRules = rules + "\n";
  for (const platform of ["claude","codex","antigravity","kimi"]) {
    for (const status of Object.values(buildContextText(policy))) {
      for (const source of [rules, staleRules]) {
        const output = wrapPrompt(platform, status + "\n\n" + buildRuleReminder(source, summaryText));
        if (promptBytes(output) > MAX_PROMPT_BYTES) throw Error("Kural özeti ve yetki durumu 2000 UTF-8 baytı aşıyor.");
      }
    }
  }
  return true;
}
function buildSessionContext(platform, source, rules, protocol) {
  // Claude loads full project instructions natively through CLAUDE.md's
  // @RULES.md import, at startup and again after compaction. Do not send
  // a second, potentially truncated copy through the hook.
  if (platform === "claude") return "GenStudio başlangıç denetimi çalıştı. Tam RULES.md, CLAUDE.md üzerinden yüklenir; sıkıştırma sonrasında da yeniden yüklenir. Tam kurallar bağlayıcıdır." + protocol;
  return (source === "compact" ? rules : "GenStudio başlangıç denetimi çalıştı.") + protocol;
}
module.exports = { MAX_PROMPT_BYTES, rulesDigest, inspectSummary, buildRuleReminder, buildContextText, promptBytes, buildPromptOutput, checkSummary, buildSessionContext };
