"use strict";
// Task playbook: at the user's -go the system itself finds the skills, tools and
// playbooks that fit the task and injects their real instructions once, so the
// agent does not have to hunt for them (and cannot "read the name but skip the
// content"). Read-only; local files only; no provider call.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const MAX_TOTAL = 8800;   // chars; Claude Code caps hook context near 10k
const PER_SKILL = 2300;
const MAX_SKILLS = 3;
const MAX_TOOLS = 6;
const MAX_PLAYBOOKS = 4;

function readBody(file) {
  try {
    const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    return text.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  } catch { return ""; }
}
function oneLine(s, n) { return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n); }
function frontDescription(file) {
  try {
    const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    const m = /^---\n([\s\S]*?)\n---/.exec(text);
    const d = m && /description:\s*(?:>-?\s*\n)?([\s\S]*?)(?:\n[a-z_-]+:|$)/.exec(m[1]);
    return oneLine(d ? d[1] : "", 140);
  } catch { return ""; }
}
function skillIndex(root) {
  const dir = path.join(root, ".agents", "skills");
  let names = [];
  try { names = fs.readdirSync(dir).filter(n => fs.existsSync(path.join(dir, n, "SKILL.md"))).sort(); } catch {}
  return names.map(n => ({ name: n, file: path.join(dir, n, "SKILL.md"), description: frontDescription(path.join(dir, n, "SKILL.md")) }));
}
function queryWords(text) {
  const words = String(text ?? "").toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(words)].slice(0, 30).join(" ");
}
function catalog(root, request) {
  const run = spawnSync(process.execPath, [path.join(root, "tools", "capabilities.cjs"), "--query", queryWords(request), "--limit", "24"],
    { cwd: root, encoding: "utf8", timeout: 4500, maxBuffer: 1024 * 1024, windowsHide: true });
  if (run.status !== 0) return [];
  try { const c = JSON.parse(run.stdout); return Array.isArray(c.items) ? c.items : []; } catch { return []; }
}

// Repo tools a skill's own text tells the agent to run (the measurable proof of "applied").
const TOOL_REF = /(?:tools|engine)\/[A-Za-z0-9_\-.\/]*[A-Za-z0-9_](?:\.(?:py|cjs|mjs|js|sh))?/g;
function expectedTools(root, file) {
  const refs = new Set();
  for (const m of readBody(file).matchAll(TOOL_REF)) {
    const rel = m[0].replace(/[.\/]+$/, "");
    if (/\.(?:py|cjs|mjs|js|sh)$/.test(rel) || (fs.existsSync(path.join(root, rel)) && fs.statSync(path.join(root, rel)).isDirectory())) refs.add(rel);
  }
  return [...refs].filter(r => fs.existsSync(path.join(root, r))).slice(0, 12);
}
function build(opts) { return buildWithMeta(opts).text; }
function buildWithMeta({ root, request, brainRoot }) {
  const all = skillIndex(root);
  if (!all.length) return { text: "", expect: [] };
  const items = catalog(root, request);
  const byFile = new Map(all.map(s => [path.resolve(s.file), s]));
  const picked = [];
  for (const it of items) {
    const s = it.kind === "skill" && byFile.get(path.resolve(String(it.entry ?? "")));
    if (s && !picked.includes(s)) picked.push(s);
    if (picked.length >= MAX_SKILLS) break;
  }
  const out = [];
  out.push("# Bu iş için sistemin yüklediği uzmanlık bağlamı");
  out.push("İş: " + oneLine(request, 220));
  out.push("Sistem bu iş için skill, araç ve playbook'ları taradı ve aşağıya gerçek içeriklerini koydu. İşi parçalara böl; her parçada ilgili skill/aracı UYGULA (adını anmak veya okumak yetmez: komutunu çalıştır, kuralını üretim girdisine bağla). Başlamadan önce `node tools/plan_parts.cjs candidates \"parça ihtiyacı\"` ile her parça için sistemin bulduğu adayları gör, work-plan.json'a seçimini ve reddettiklerini yaz, `node tools/plan_parts.cjs check` çalıştır (plan kabul edilmeden iş yapan araçlar kapalı). Varsayılana kaçma: her parçada en uygun olanı seç. İlgili parça için burada yoksa 'Tüm skill'ler' listesinden SKILL.md'yi oku. Kendi yöntemini uydurma, kurulu aracı yeniden yazma.");
  for (const s of picked) {
    const body = readBody(s.file);
    out.push("\n## Skill: " + s.name + " (" + path.relative(root, s.file) + ")\n" + body.slice(0, PER_SKILL) + (body.length > PER_SKILL ? "\n[… devamı: dosyayı oku]" : ""));
  }
  const tools = items.filter(i => ["script", "engine"].includes(i.kind) && String(i.entry ?? "").startsWith(root)).slice(0, MAX_TOOLS);
  if (tools.length) out.push("\n## Araçlar (kurulu, kullan)\n" + tools.map(t => "- " + path.relative(root, t.entry) + " — " + oneLine(t.description, 110)).join("\n"));
  const books = items.filter(i => i.kind === "playbook").slice(0, MAX_PLAYBOOKS);
  if (books.length) out.push("\n## Playbook'lar (ilgili parçada oku)\n" + books.map(b => "- " + path.relative(root, b.entry)).join("\n"));
  out.push("\n## Tüm skill'ler\n" + all.map(s => "- " + s.name + ": " + s.description).join("\n"));
  const lessons = require("./lessons.cjs").relevant(root, request);
  if (lessons.length) out.push("\n## Geçmiş hatalardan dersler (aynı hatayı tekrarlama)\n" + lessons.map(l => "- " + l.tool + ": `" + l.failed + "` şu hatayı verdi: " + l.error.slice(0, 140) + " → şöyle düzeldi: `" + l.fixed + "`").join("\n"));
  if (brainRoot) out.push("\n## AI Brain\n" + path.join(brainRoot, "wiki", "Dizin.md") + " dosyasından konuya uygun notu bul ve oku; üretim kararlarına uygula.");
  let text = out.join("\n");
  if (text.length > MAX_TOTAL) text = text.slice(0, MAX_TOTAL - 40) + "\n[… kısaltıldı]";
  const expect = picked.map(sk => ({ name: sk.name, tools: expectedTools(root, sk.file) })).filter(e => e.tools.length);
  return { text, expect };
}

module.exports = { build, buildWithMeta, queryWords, skillIndex, expectedTools };
