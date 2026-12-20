"use strict";
// GenStudio hook: one entry for Claude Code, Codex, Kimi and Antigravity.
//   UserPromptSubmit -> task start/continue; at -go the system prepares the job and gives the brief (control/brief.cjs)
//   PreToolUse       -> control/guard.cjs (pre-go, rule/control files without -repo, irreversible damage); nothing else
//   PostToolUse(Failure) -> automatic lessons (control/lessons.cjs)
//   Stop             -> never blocks; new lessons are committed and pushed
// The hook never asks the user and never makes the agent redo finished work.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const task = require("./task.cjs");
const guard = require("./guard.cjs");
const lessons = require("./lessons.cjs");

const root = path.resolve(__dirname, "..");
const platform = process.argv[2];
let raw = {};

let written = false;
function out(obj) { written = true; process.stdout.write(JSON.stringify(obj ?? {}) + "\n"); }
function context(type, text) {
  if (!text) return out({});
  if (platform === "antigravity") return out({ injectSteps: [{ systemMessage: { systemMessage: text } }] });
  return out({ hookSpecificOutput: { hookEventName: type, additionalContext: text } });
}
function deny(reason) {
  const msg = "GenStudio: " + reason;
  written = true;
  if (platform === "antigravity") return out({ decision: "deny", reason: msg });
  process.stderr.write(msg);
  process.exitCode = 2;
}
function allow() { return platform === "antigravity" ? out({ decision: "allow" }) : out({}); }

// Host notices that arrive as UserPromptSubmit are not user turns.
function hostNotice(r) {
  if (platform !== "claude" || typeof r.prompt !== "string") return false;
  if (typeof r.source === "string" && !["user", "sdk"].includes(r.source.toLowerCase())) return true;
  if (r.isMeta === true || r.is_meta === true) return true;
  return /^<(?:task-notification|agent-message|cross-session-message|system-reminder|system-note|relay|wake)(?=[\s>])[^>]*>/i.test(r.prompt.trimStart())
    || /^Another Claude session sent a message:/i.test(r.prompt.trimStart());
}

function normalize(r) {
  if (platform === "antigravity") {
    const tc = r.toolCall && typeof r.toolCall === "object" ? r.toolCall : {};
    const n = r.hookEventName;
    const base = { session: r.conversationId, cwd: r.cwd };
    if (n === "PreInvocation") return { ...base, type: (r.invocationNum ?? 0) === 0 ? "UserPromptSubmit" : "Invocation", prompt: r.lastUserInput };
    if (n === "PreToolUse") return { ...base, type: "PreToolUse", tool: tc.name, input: tc.args ?? {} };
    if (n === "PostToolUse") return { ...base, type: r.error ? "PostToolUseFailure" : "PostToolUse", tool: tc.name, input: tc.args ?? {}, response: r.result, error: r.error };
    return { ...base, type: n };
  }
  return {
    session: r.session_id, type: r.hook_event_name, prompt: r.prompt, promptId: r.prompt_id, source: r.source,
    tool: r.tool_name, input: r.tool_input ?? {}, cwd: r.cwd, response: r.tool_response ?? r.tool_output, error: r.error,
  };
}

function resolveBrain() {
  for (const python of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
    const r = spawnSync(python, [path.join(root, "tools", "brain_path.py")], { cwd: root, encoding: "utf8", timeout: 3000, windowsHide: true });
    if (r.error?.code === "ENOENT") continue;
    const p = String(r.stdout ?? "").trim();
    if (r.status === 0 && path.isAbsolute(p) && fs.existsSync(path.join(p, "wiki", "Dizin.md"))) return p;
    break;
  }
  return null;
}

// Video/audio/script jobs get their workspace and job.json from the existing executor (production_run.py prepare).
function prepareJob(active) {
  if (!active.production) return { active, jobPrompt: "" };
  let production = require("./production-task.cjs");
  let shim = { request: { text: active.text }, turnMode: "work", production: active.production };
  try { shim = production.prepare(shim, root, os.homedir()); } catch {}
  let jobPrompt = "";
  try { jobPrompt = production.prompt(shim); } catch {}
  return { active: { ...active, production: shim.production }, jobPrompt };
}

// Antigravity subagents run as new conversations: the parent's task is handed over by the exact prompt it sent.
const grantFile = prompt => path.join(task.dir(), "child-" + task.hash(String(prompt ?? "").trim()) + ".json");
function handOver(input, active) {
  const prompts = [input.Prompt, ...(Array.isArray(input.Subagents) ? input.Subagents.map(s => s?.Prompt) : [])].filter(p => typeof p === "string" && p.trim());
  fs.mkdirSync(task.dir(), { recursive: true, mode: 0o700 });
  for (const p of prompts) fs.writeFileSync(grantFile(p), JSON.stringify({ active: { ...active, delegated: true }, expires: Date.now() + 3600000 }), { mode: 0o600 });
}
function claimHandOver(prompt) {
  const f = grantFile(prompt);
  try {
    const g = JSON.parse(fs.readFileSync(f, "utf8"));
    fs.rmSync(f, { force: true });
    return g.expires > Date.now() ? g.active : null;
  } catch { return null; }
}

// What the hook saw: skills actually read, pages actually fetched, calls that failed or succeeded.
function observe(file, id, e) {
  const rec = (t, v) => task.record(file, { task: id, t, v });
  const key = guard.callKey(e.tool, e.input);
  if (e.type === "PostToolUseFailure") return rec("fail", key);
  rec("ok", key);
  const input = e.input ?? {}, cmd = String(input.command ?? input.CommandLine ?? "");
  const skillOf = p => /(?:^|[\\/])skills[\\/]([A-Za-z0-9_.-]+)[\\/]SKILL\.md$/.exec(String(p ?? ""))?.[1];
  for (const p of [input.file_path, input.path, input.Path, input.AbsolutePath]) { const s = skillOf(p); if (s) rec("skill", s); }
  if (e.tool === "Skill" && typeof input.skill === "string") rec("skill", input.skill.split(":").pop());
  if (guard.SHELLS.has(e.tool) && /\b(?:cat|head|tail|sed|less|more|type|Get-Content)\b/.test(cmd))
    for (const m of cmd.matchAll(/(?:^|[\s"'])([^\s"']*skills[\\/][A-Za-z0-9_.-]+[\\/]SKILL\.md)/g)) { const s = skillOf(m[1]); if (s) rec("skill", s); }
  const urls = new Set();
  if (/fetch|browser|navigate|read_page|get_page_text|read_url|web_fetch|FetchURL/i.test(e.tool) || e.tool === "WebFetch")
    for (const v of [input.url, input.Url, input.URL, e.response?.url, e.response?.final_url]) if (typeof v === "string" && /^https?:\/\//i.test(v)) urls.add(v);
  if (guard.SHELLS.has(e.tool) && /\b(?:curl|wget|Invoke-WebRequest|iwr)\b/.test(cmd))
    for (const m of cmd.matchAll(/https?:\/\/[^\s"'<>]+/g)) urls.add(m[0]);
  for (const u of urls) rec("url", u);
}

function persistLessons() {
  try {
    const git = (...a) => spawnSync("git", ["-C", root, ...a], { encoding: "utf8", timeout: 25000, windowsHide: true });
    if (!git("status", "--porcelain", "--", "knowledge/lessons.jsonl").stdout.trim()) return;
    git("add", "knowledge/lessons.jsonl");
    if (git("-c", "user.name=GenStudio", "-c", "user.email=genstudio@users.noreply.github.com", "commit", "-m", "Add automatic lessons", "--", "knowledge/lessons.jsonl").status === 0) git("push", "origin", "HEAD");
  } catch {}
}

function main() {
  if (!["claude", "codex", "kimi", "antigravity"].includes(platform)) return out({});
  try { raw = JSON.parse(fs.readFileSync(0, "utf8") || "{}"); } catch { return out({}); }
  const e = normalize(raw);
  if (typeof e.session !== "string" || !e.session.trim()) return out({});
  const file = task.fileFor(platform, root, e.session);
  let state = task.load(file);

  if (e.type === "UserPromptSubmit") {
    if (hostNotice(raw)) return out({});
    if (e.promptId && state.lastPromptId === e.promptId) return out({});
    if (e.promptId) state.lastPromptId = e.promptId;
    if (platform === "antigravity" && !state.active) {
      const handed = claimHandOver(e.prompt);
      if (handed) { task.save(file, { ...state, active: handed }); return context("UserPromptSubmit", handed.brief ?? ""); }
    }
    const r = task.onPrompt(state, e.prompt, text => require("./production-task.cjs").describe(text));
    state = r.state;
    if (r.started) {
      const job = prepareJob(state.active);
      const brainRoot = resolveBrain();
      const brief = require("./brief.cjs").build({ root, active: job.active, jobPrompt: job.jobPrompt, brainRoot });
      state.active = { ...job.active, brainRoot, brief };
      task.save(file, state);
      return context("UserPromptSubmit", brief);
    }
    task.save(file, state);
    if (r.continued) return context("UserPromptSubmit", "GenStudio: süren görev — " + String(state.active.text).slice(0, 120) + ". Bu mesaj onun devamıysa işi sürdür; yeni bir işse yalnız konuş ve -go bekle.");
    return context("UserPromptSubmit", "GenStudio: bu mesajda -go yok. Yalnız konuş ve işi netleştir; araç çalıştırma.");
  }

  if (e.type === "SessionStart") {
    // After compaction or resume the brief is given again; a fresh session gets nothing extra.
    return state.active?.brief ? context("SessionStart", state.active.brief) : out({});
  }

  if (e.type === "PreToolUse") {
    const seen = state.active ? task.ledger(file, state.active.id) : null;
    const userText = state.active ? [state.active.text, ...(state.active.refinements ?? [])].join("\n") : "";
    const reason = guard.check({ name: e.tool, input: e.input, root, cwd: e.cwd || root, active: state.active, repoGranted: state.repo === true, userText, seen });
    if (reason) {
      if (state.active) task.record(file, { task: state.active.id, t: "deny", v: guard.callKey(e.tool, e.input) });
      return deny(reason);
    }
    if (platform === "antigravity" && e.tool === "invoke_subagent" && state.active) handOver(e.input, state.active);
    return allow();
  }

  if (e.type === "PostToolUse" || e.type === "PostToolUseFailure") {
    if (!state.active) return out({});
    observe(file, state.active.id, e);
    const lf = file.replace(/\.json$/, ".lessons.json");
    let pending = {};
    try { pending = JSON.parse(fs.readFileSync(lf, "utf8")); } catch {}
    const seen = lessons.observe({ hook_event_name: e.type, tool_name: e.tool, tool_input: e.input, tool_response: e.response, error: e.error },
      { lessonPending: pending, request: { text: state.active.text } });
    try { fs.writeFileSync(lf, JSON.stringify(seen.active.lessonPending ?? {}), { mode: 0o600 }); } catch {}
    if (seen.lesson) lessons.append(root, seen.lesson);
    return out({});
  }

  if (e.type === "Stop") { persistLessons(); return out({}); }
  return out({});
}

try { main(); }
catch (err) {
  // A broken hook must not stop the user's work: report it and let the call through.
  process.stderr.write("GenStudio hook hatası: " + String(err?.message ?? err).slice(0, 200));
  if (!written) out(platform === "antigravity" && raw?.hookEventName === "PreToolUse" ? { decision: "allow" } : {});
  process.exitCode = 0;
}
