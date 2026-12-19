"use strict";
// İşi parçalara böl, her parça için sistemin gerçek envanterden bulduğu adayları gör, seçimini planla.
//   node tools/plan_parts.cjs candidates "parça 1 ihtiyacı" "parça 2 ihtiyacı"
//   node tools/plan_parts.cjs check [work-plan.json]
// work-plan.json: {"parts":[{"part":"ad","need":"ne gerekiyor","choice":"tools/x.py","alternatives":["engine/y"],"why":"neden bu, diğerleri neden değil"}]}
// Hazır araç yetmiyorsa choice "yeni: ne yazacaksın" olur; önce sistemin en iyi adayları alternatiflerde reddedilmelidir.
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
const { candidates, check } = require(path.join(root, "control", "plan-check.cjs"));
const [cmd, ...args] = process.argv.slice(2);
if (cmd === "candidates" && args.length) {
  console.log(JSON.stringify(args.map(need => ({ need, candidates: candidates(root, need) })), null, 1));
} else if (cmd === "check") {
  const file = path.resolve(args[0] ?? "work-plan.json");
  const r = check(root, file);
  if (r.ok) console.log("PLAN-OK " + r.parts.length + " parça");
  else { console.error("Plan kabul edilmedi:\n- " + r.errors.join("\n- ")); process.exit(1); }
} else {
  console.error("Kullanım: node tools/plan_parts.cjs candidates \"ihtiyaç\"... | check [work-plan.json]");
  process.exit(1);
}
