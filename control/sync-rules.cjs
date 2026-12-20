"use strict";
// CLAUDE.md and AGENTS.md are generated from RULES.md + control/entry-context.md.
//   node control/sync-rules.cjs          check
//   node control/sync-rules.cjs --write  regenerate
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const norm = s => s.replace(/\r\n/g, "\n");
const rules = norm(fs.readFileSync(path.join(root, "RULES.md"), "utf8")).trimEnd() + "\n";
const common = norm(fs.readFileSync(path.join(__dirname, "entry-context.md"), "utf8")).trimEnd() + "\n";
const expected = {
  "CLAUDE.md": "# GenStudio\n\n@RULES.md\n\n" + common,
  "AGENTS.md": "# GenStudio\n\n" + common + "\n" + rules,
};
for (const [name, content] of Object.entries(expected)) {
  const target = path.join(root, name);
  if (process.argv.includes("--write")) fs.writeFileSync(target, content, "utf8");
  else if (!fs.existsSync(target) || norm(fs.readFileSync(target, "utf8")) !== content) {
    console.error("GenStudio: " + name + " güncel değil; node control/sync-rules.cjs --write");
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log("GenStudio: CLAUDE.md ve AGENTS.md güncel.");
