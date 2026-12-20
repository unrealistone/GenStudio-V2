"use strict";
// Source helpers used by stage-gate.cjs (claims/source checks of the managed production path).
function urlList(value) {
  let s = "";
  try { s = typeof value === "string" ? value : JSON.stringify(value ?? ""); } catch { return []; }
  return [...new Set((s.match(/https?:\/\/[^\s"'<>\\\]\[{}]+/giu) ?? []).map(u => u.replace(/[),.;!?]+$/g, "")).filter(u => /^https?:\/\/[^/\s]+\.[^/\s]+/i.test(u)))];
}
const normalizeQuote = s => String(s ?? "").normalize("NFC").replace(/\s+/gu, " ").trim();
module.exports = { urlList, normalizeQuote };
