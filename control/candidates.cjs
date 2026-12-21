"use strict";
// Candidates for one part of a job, from the real local inventory (tools/capabilities.cjs).
// Used by the -go brief (control/brief.cjs) and by tools/plan_parts.cjs.
const path = require("node:path");
const { scan, select } = require("../tools/capabilities.cjs");

const KINDS = new Set(["skill", "script", "engine", "playbook"]);
const rel = (root, p) => path.relative(root, p).split(path.sep).join("/");
const words = text => [...new Set(String(text ?? "").toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 30).join(" ");

// Reuse one discovery snapshot within this brief only. Rank each part separately.
function candidates(root, need, limit = 8, catalog = null) {
  try {
    const query = words(need);
    const inventory = catalog ?? scan({ root, cwd: root, query });
    const local = inventory.items.filter(i => {
      if (!KINDS.has(i.kind) || !i.entry) return false;
      const relative = path.relative(root, i.entry);
      return relative && !relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative);
    });
    return select({...inventory, items: local}, query, limit * 3).items
      .map(i => ({ kind: i.kind, name: i.name, path: rel(root, i.entry), description: String(i.description ?? "").replace(/\s+/g, " ").slice(0, 140) }))
      .filter((c, i, all) => c.kind !== "skill" || all.findIndex(o => o.kind === "skill" && o.name === c.name) === i)
      .slice(0, limit);
  } catch { return []; }
}
module.exports = { candidates, scan };
