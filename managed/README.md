# Managed GenStudio

GenStudio's execution host owns user authorization, dispatch and delivery. Existing RULES.md, specialist skills, approved brand methods, and production tools remain the source of truth.

- Reads actual user authorization and retains verified script/research results for follow-up. Prior task results are not new payment permission.
- Uses isolated Codex App Server dynamic tools; Claude, Kimi and Antigravity have experimental native CLI decision adapters. The Codex path uses the existing ChatGPT sign-in and requires the App Server to confirm isolation before sending the task.
- Supplies task-specific skill and Brain material. Compiles selected creative recipes and invokes existing work_units / production_run operators. No extra critic or aesthetic score.
- Connects public HTTPS research, factual quote binding, script, voice, media, scene HTML, rendering, subtitles, assembly, finishing and verified delivery. Quote binding is not semantic proof that a claim is true.
- Keeps raw speech, uses existing Whisper word alignment for safe helper removal and checks processed speech. Alignment cannot certify every phoneme or natural delivery.
- Reads existing mounted or configured rclone AI Brain notes; uses exact approved references and the index. Uses existing Drive remote or deployed Modal bridge with verified cost evidence. Local mount alone does not prove cloud upload.
- Scoped scene renderer exposes project assets and selected local libraries only; fast canvas renderer remains in the native compatibility path until isolated execution is tested.
- When the model ends a turn before delivery, the host keeps the task open and guides it back to unfinished work. If it stops again without advancing the job, the host returns the actual blocker. Equivalent calls with new call IDs reuse the existing result while task state stays the same.

Run `npm run managed` with a Codex CLI that supports `isolatedDynamicTools` (verified with 0.179.0). Use `GENSTUDIO_CODEX_BIN` to select a specific installed CLI when several versions are available. Enter the task in natural language and add `-go`. Other native CLI adapters can be selected with `node managed/run.cjs --agent claude` (also kimi and antigravity). Use `--source` for an existing narration text file or an existing video clip. For audio, the last verified script in the same conversation can also supply narration.

## Verification and deployment status

`npm run test:managed` covers simulated transport/dispatch and synthetic voice-boundary regressions. The isolated Codex thread and the normal Work Cloud chat are separate entry points. This execution host has no control over the native tool menu of an ordinary Work Cloud chat.

Official interfaces: https://github.com/openai/codex/tree/main/codex-rs/app-server ; https://code.claude.com/docs/en/cli-reference ; https://moonshotai.github.io/kimi-cli/ ; https://antigravity.google/docs/cli/reference/ .

## Native conversational entry
Normal Codex Cloud and other native chat sessions keep their existing GO entry. When the native user-prompt hook runs, its authorized job automatically uses the shared production runner's managed production and speech checks. No nested model, extra API or terminal UI is required. Native research uses the actual platform web/connector result ledger. This is not equivalent to the isolated App Server transport: hook coverage and trust remain platform-controlled, and uncovered tools cannot be claimed to be isolated. The standalone CLI is optional, not the normal chat entrypoint. Live Cloud hook activation, real TTS/ASR and rendering still require environment verification.
