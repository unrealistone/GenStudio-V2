"use strict";
// Native event normalization and approval routing. Never change task authority here.
const { isRevokeCommand } = require("./task-state.cjs");

function approvalRoute(event, verdict, platform) {
  if (verdict.allow || !event || typeof event.session_id !== "string" || !event.session_id.trim()) return null;
  // Missing task authorization, mismatched turns and malformed calls must not produce repeated approval widgets.
  if (verdict.ask !== true) return null;
  const type = event.hook_event_name;
  if (type === "PreToolUse" && typeof event.tool_name === "string" && event.tool_name.trim()) {
    if (platform === "claude") return "claude";
    if (platform === "antigravity") return "antigravity";
    if (platform === "codex" || platform === "kimi") return "local";
  }
  if (platform === "claude" && type === "PreSkillShellCommand") return "local";
  return null;
}

// Claude delivers background-task results and other host notices through
// UserPromptSubmit too. Only the outer host envelope is inspected: its text
// is data, never a new user turn, approval, revocation or refinement. Untagged
// messages cannot be distinguished reliably by the documented hook payload.
function internalClaudePrompt(raw, platform) {
  if (platform !== "claude" || raw?.hook_event_name !== "UserPromptSubmit" || typeof raw.prompt !== "string") return false;
  // Prefer origin metadata when the provider supplies it. A host or agent
  // event must never become a user grant, even if it contains plain text.
  if (typeof raw.source === "string" && !["user", "sdk"].includes(raw.source.toLowerCase())) return true;
  if (raw.isMeta === true || raw.is_meta === true) return true;
  const prompt = raw.prompt.trimStart();
  return /^<(?:task-notification|agent-message|cross-session-message|system-reminder|system-note|relay|wake)(?=[\s>])[^>]*>/i.test(prompt)
    || /^Another Claude session sent a message:/i.test(prompt);
}

function adaptAntigravityEvent(raw, state, transcriptInfo = {}) {
  if (!raw || typeof raw !== "object") return { event: raw, skip: false };
  const session_id = raw.conversationId;
  const name = raw.hookEventName;
  if (name === "SessionStart") return { event: { session_id, hook_event_name: "SessionStart" }, skip: false };
  if (name === "PreInvocation") {
    const turnId = transcriptInfo.turnId ?? (raw.invocationNum != null ? "inv:" + raw.invocationNum : null);
    if (state && state.active && !isRevokeCommand(raw.lastUserInput) && turnId && state.active.turn === turnId) {
      return { event: null, skip: true };
    }
    return { event: { session_id, hook_event_name: "UserPromptSubmit", prompt: raw.lastUserInput, turn_id: turnId, uploaded_files: transcriptInfo.uploadedFiles ?? [] }, skip: false };
  }
  if (name === "PreToolUse" || name === "PostToolUse") {
    const tc = raw.toolCall && typeof raw.toolCall === "object" ? raw.toolCall : {};
    const turnId = transcriptInfo.turnId ?? (state && state.active ? state.active.turn : null);
    return { event: { session_id, hook_event_name: name, tool_name: tc.name, tool_input: tc.args ?? {}, tool_use_id: tc.id, turn_id: turnId, cwd: raw.cwd, ...(name==="PostToolUse"?{tool_response:raw.result,error:raw.error}:{}) }, skip: false };
  }
  if (name === "Stop") {
    if (["USER_CANCELED", "ERROR", "MAX_INVOCATIONS", "MAX_FORCED_INVOCATIONS", "MAX_TOKEN_BUDGET_EXCEEDED", "TERMINAL_CUSTOM_HOOK"].includes(raw.terminationReason))
      return { event: { session_id, hook_event_name: "Interrupt" }, skip: false };
    return { event: { session_id, hook_event_name: "Stop", last_assistant_message: raw.fullyIdle===false ? "" : (transcriptInfo.lastAssistantMessage ?? ""), stop_hook_active:raw.continuationActive===true, cwd:raw.cwd }, skip: false };
  }
  return { event: { session_id, hook_event_name: name }, skip: false };
}

// Normal calls keep the platform's existing permission mode and hooks.
// GenStudio never returns a positive native permission override.
function claudeToolDecision(){return null;}

module.exports = { internalClaudePrompt, adaptAntigravityEvent, approvalRoute, claudeToolDecision };
