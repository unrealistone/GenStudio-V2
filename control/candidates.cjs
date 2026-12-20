"use strict";
// Candidates for one part of a job, from the real local inventory (tools/capabilities.cjs).
// Used by the -go brief (control/brief.cjs) and by tools/plan_parts.cjs.
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const KINDS = new Set(["skill", "script", "engine", "playbook"]);
const rel = (root, p) => path.relative(root, p).split(path.sep).join("/");
const words = text => [...new Set(String(text ?? "").toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 30).join(" ");

function candidates(root, need, limit = 8) {
  const run = spawnSync(process.execPath, [path.join(root, "tools", "capabilities.cjs"), "--query", words(need), "--limit", String(limit * 3)],
    { cwd: root, encoding: "utf8", timeout: 6000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (run.status !== 0) return [];
  try {
    return (JSON.parse(run.stdout).items ?? [])
      .filter(i => KINDS.has(i.kind) && String(i.entry ?? "").startsWith(root))
      .map(i => ({ kind: i.kind, name: i.name, path: rel(root, i.entry), description: String(i.description ?? "").replace(/\s+/g, " ").slice(0, 140) }))
      .filter((c, i, all) => c.kind !== "skill" || all.findIndex(o => o.kind === "skill" && o.name === c.name) === i)
      .slice(0, limit);
  } catch { return []; }
}
module.exports = { candidates };
