"use strict";
// Single decision entry point. Task authority, effects and platform routing
// are separate; callers keep the existing public interface.
const { authorizeEvent, isRevokeCommand, isTaskCompleted, hasGoMarker } = require("./task-state.cjs");
const { evaluateTool } = require("./tool-policy.cjs");
const { adaptAntigravityEvent, approvalRoute, claudeToolDecision } = require("./platform-protocol.cjs");

function evaluate(event, state, policy, platform, options={}) {
  const verdict=authorizeEvent(event,state,policy,platform);
  return verdict.checkTool ? evaluateTool(event,verdict.state,policy,platform,options) : verdict;
}

module.exports = { evaluate, adaptAntigravityEvent, isRevokeCommand, isTaskCompleted, hasGoMarker, approvalRoute, claudeToolDecision };
