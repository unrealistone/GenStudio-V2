"use strict";
// Per-reply rule receipt (RULES.md madde 9: zorunlu mekanizma).
//
// Every closing reply must carry one line that states, for EACH numbered rule
// in RULES.md, whether the reply and the work behind it complied:
//   Kural kontrolü: 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓ 10✓
// A ✗ is a self-reported violation and needs an "İhlal:" line saying which
// rule and how. The gate checks the FORM (every rule present once, a verdict
// each, a violation explained). It cannot judge whether the verdicts are true:
// semantic compliance of a language model is not provable by a hook. What it
// does guarantee is that the model cannot finish a reply without having to
// walk through every rule and put a verdict on record where the user sees it.
const RECEIPT_LINE = /^[ \t>*_`]*Kural kontrolü\s*:(.*)$/gimu;
const VIOLATION_LINE = /^[ \t>*_`]*İhlal\s*:(.*)$/imu;

const ADMISSION = /(?:çiğnedim|çiğnedik|çiğnemişim|ihlal\s+ettim|ihlal\s+yaptım|ihlal\s+etmişim|kuralı\s+ihlal|kurala\s+uymadım|kurallara\s+uymadım|uydurdum|izinsiz\s+ekledim|kendiliğimden\s+ekledim)/iu;

function ruleNumbers(rulesText) {
  return [...String(rulesText).replace(/\r\n/g, "\n").matchAll(/^## (\d+)\. /gm)].map(m => Number(m[1]));
}

function example(numbers) {
  return "Kural kontrolü: " + numbers.map(n => n + "✓").join(" ");
}

// Returns null when the receipt is valid, otherwise a short Turkish problem text.
function receiptProblem(message, numbers) {
  if (!numbers.length) return null; // rules could not be parsed: never block on a broken parser
  const lines = [...String(message).matchAll(RECEIPT_LINE)];
  if (!lines.length) return "'Kural kontrolü:' satırı yok";
  const body = lines[lines.length - 1][1];
  const verdicts = new Map();
  for (const m of body.matchAll(/(\d{1,2})\s*([✓✔✗✘xX])/gu)) {
    const n = Number(m[1]);
    if (verdicts.has(n)) return "'Kural kontrolü:' satırında " + n + ". madde birden fazla yazılmış";
    verdicts.set(n, /[✓✔]/u.test(m[2]));
  }
  const missing = numbers.filter(n => !verdicts.has(n));
  if (missing.length) return "'Kural kontrolü:' satırında eksik madde: " + missing.join(", ");
  const extra = [...verdicts.keys()].filter(n => !numbers.includes(n));
  if (extra.length) return "'Kural kontrolü:' satırında RULES.md'de olmayan madde: " + extra.join(", ");
  const failed = numbers.filter(n => verdicts.get(n) === false);
  // Itiraf kilidi: yanıt metni kendi ihlalini itiraf ediyorsa makbuzda en az bir ✗ olmak zorunda.
  // (Yalan ✓ ile itirafı yan yana yazmak mekanik olarak engellenir.)
  const prose = String(message).replace(RECEIPT_LINE, "").replace(VIOLATION_LINE, "");
  if (!failed.length && ADMISSION.test(prose))
    return "yanıtta kendi ihlalini itiraf ediyorsun ama makbuzda hiç ✗ yok; ihlal ettiğin maddeye ✗ yaz ve 'İhlal:' satırı ekle";
  if (failed.length) {
    const why = VIOLATION_LINE.exec(message);
    if (!why || why[1].trim().length < 15)
      return failed.join(", ") + ". maddede ✗ var ama 'İhlal:' satırında hangi kuralın nasıl ihlal edildiği yazılmamış";
  }
  return null;
}

module.exports = { ruleNumbers, receiptProblem, example };
