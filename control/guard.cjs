"use strict";
// The only things the hook refuses. Everything else in a -go task runs without a question.
//   1. Before -go: only reading and thinking (RULES.md madde 1).
//   2. Rule and control files (RULES.md, CLAUDE.md, AGENTS.md, control/, .claude/, .codex/, .agents/hooks.json, .git/)
//      change only with the user's -repo in this session (madde 1 ve 9).
//   3. Irreversible damage: force push, deleting the repo, home or filesystem root.
// A refusal names the one call that was refused; the task continues with everything else.
const path = require("node:path");

const READ_ONLY = new Set([
  "Read", "Glob", "Grep", "LS", "ToolSearch", "ListMcpResourcesTool", "ReadMcpResourceTool", "ListSkills", "SearchSkills",
  "ListPlugins", "SearchPlugins", "AskUserQuestion", "TodoWrite", "TaskList", "TaskGet", "EnterPlanMode", "ExitPlanMode",
  "read_file", "list_directory", "grep_files", "ReadFile", "ListDir", "view_file", "find_by_name", "grep_search", "list_dir",
]);
const WRITES = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit", "apply_patch", "write_file", "edit_file", "WriteFile",
  "StrReplaceFile", "write_to_file", "replace_file_content", "multi_replace_file_content"]);
const SHELLS = new Set(["Bash", "PowerShell", "exec_command", "shell_command", "run_command", "Shell"]);
const PROTECTED = ["RULES.md", "CLAUDE.md", "AGENTS.md", "control", ".claude", ".codex", ".agents/hooks.json", ".git"];

function relInRoot(root, cwd, p) {
  if (typeof p !== "string" || !p.trim()) return null;
  const abs = path.resolve(cwd || root, p.replace(/^~(?=$|[\\/])/, process.env.HOME || "~"));
  const rel = path.relative(root, abs).split(path.sep).join("/");
  return rel.startsWith("..") || path.isAbsolute(rel) ? null : rel;
}
const isProtected = rel => rel !== null && PROTECTED.some(x => rel === x || rel.startsWith(x + "/"));
function writeTargets(name, input) {
  if (name === "apply_patch") {
    const patch = String(input.patch ?? input.input ?? input.content ?? "");
    return [...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map(m => m[1].trim());
  }
  return [input.file_path, input.path, input.Path, input.TargetFile, input.notebook_path, input.AbsolutePath].filter(v => typeof v === "string");
}

const WRITE_OPS = /(?:>>?|\btee\b|\brm\b|\bmv\b|\bcp\b|\bsed\s+-i|\bperl\s+-[a-z]*i|\btruncate\b|\bdd\b|\bln\b|\binstall\b|\bchmod\b|\bSet-Content\b|\bAdd-Content\b|\bOut-File\b|\bRemove-Item\b|\bMove-Item\b|\bCopy-Item\b|\bNew-Item\b|\bgit\s+(?:checkout|restore|rm|mv)\b)/i;
function shellProblem(command, root, cwd, repoGranted) {
  const c = String(command ?? "");
  if (/\bgit\s+push\b[^\n;&|]*(?:\s--force\b|\s--force-with-lease\b|\s-f\b|\s\+[\w./-]+)/.test(c)) return "Zorla push (force) geri alınamaz; normal push kullan.";
  if (/\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(?:\/|~|\$HOME|\/home\/?|[A-Za-z]:[\\/]?)(?:\s|$|\*)/.test(c)) return "Kök, ev dizini veya disk silme komutu çalıştırılmaz.";
  if (/\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+["']?(\S+?)["']?(?:\s|$)/.test(c)) {
    for (const m of c.matchAll(/\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+["']?([^\s"']+)/g)) {
      const rel = relInRoot(root, cwd, m[1]);
      if (rel === "" || rel === ".") return "Repo klasörünün tamamı silinmez.";
    }
  }
  if (repoGranted || !WRITE_OPS.test(c)) return null;
  for (const token of c.split(/[\s;&|<>()"'`=]+/)) {
    const rel = relInRoot(root, cwd, token);
    if (rel && isProtected(rel) && !/^\.git$/.test(rel)) return "Kural/denetim dosyası (" + rel + ") yalnız kullanıcının -repo komutuyla değişir.";
  }
  return null;
}

// Returns null (allow) or a short reason.
function check({ name, input = {}, root, cwd, active, repoGranted }) {
  if (!active) {
    if (READ_ONLY.has(name)) return null;
    return "GO yok: kullanıcı -go demeden yalnız konuş ve işi netleştir; araç çalıştırma.";
  }
  if (WRITES.has(name)) {
    for (const t of writeTargets(name, input)) {
      const rel = relInRoot(root, cwd, t);
      if (isProtected(rel) && !repoGranted) return "Kural/denetim dosyası (" + rel + ") yalnız kullanıcının -repo komutuyla değişir; bu dosyaya dokunmadan işe devam et.";
    }
    return null;
  }
  if (SHELLS.has(name)) {
    const p = shellProblem(input.command ?? input.CommandLine ?? input.cmd, root, cwd, repoGranted);
    return p ? p + " Bu çağrı yapılmadı; işin geri kalanına devam et." : null;
  }
  return null;
}

module.exports = { check, isProtected, relInRoot, READ_ONLY, WRITES, SHELLS };
