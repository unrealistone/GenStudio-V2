"use strict";
// Bir iş parçası için gerçek envanterden en uygun hazır araç/skill/playbook adayları.
//   node tools/plan_parts.cjs candidates "parça 1 ihtiyacı" ["parça 2 ihtiyacı" ...]
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const { candidates } = require(path.join(root, "control", "candidates.cjs"));
const [cmd, ...needs] = process.argv.slice(2);
if (cmd !== "candidates" || !needs.length) {
  console.error('Kullanım: node tools/plan_parts.cjs candidates "ihtiyaç" ...');
  process.exit(1);
}
console.log(JSON.stringify(needs.map(need => ({ need, candidates: candidates(root, need) })), null, 1));
