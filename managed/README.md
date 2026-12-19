# Managed GenStudio (development branch)

The native hooks remain the compatibility path, not an enforcement boundary. This path starts a provider in an isolated tool session, gives it the actual task-specific context, and invokes the existing production runner from the host. The model does not receive raw shell, credentials, arbitrary filesystem writes, or the ability to authorize a charge. The host returns the actual requested artifact instead of trusting the model's status text. Existing RULES.md and specialist sources remain the source of truth.

Implementation contract:
- Reuse production_run.py, work_units.py, creative_work.py, cost_guard.py and the existing approved source material. No parallel video engine, fixed storyboard, aesthetic score or reviewer model.
- User scope and costs are owned by the host; a provider proposal is not authorization. Only real user events are accepted. No automatic paid retry.
- Codex App Server isolated dynamic tools are experimental: refuse to start on an unconfirmed server or API-key account. Do not silently fall back to a normal agent thread.
- Provider-neutral dispatcher allows further adapters; a provider must offer equivalent verified isolation and subscription access before it is advertised as supported.
- This is a separate managed entrypoint; it does not change existing Codex Cloud/Claude chat sessions merely by updating AGENTS.md. Live account access, research/Drive connectors, paid TTS and all video engines must be tested in their actual environment before migration. Do not call simulated protocol tests live production tests.

References: https://github.com/openai/codex/tree/main/codex-rs/app-server and https://learn.chatgpt.com/docs/app-server.


## Current implemented slice

- Host-controlled scope, tool dispatch, task isolation confirmation, ChatGPT login and model-provider checks, actual existing script compiler and standalone Gemini voice runner (the latter still requires its existing configured source and authorized cost path).
- Non-news script and audio-only task entrypoints, not the full video production system. News research, Drive delivery, generated-scene execution, existing native connectors and other model adapters are deliberately not claimed to work.
- Run `npm run test:managed` to execute the simulated transport regressions on a checkout. The branch's JavaScript was tested against a simulated App Server transport, not an actual signed-in model; the production subprocess, cloud routing and audio word completeness remain unverified.
- Experimental local entrypoint: `node managed/run.cjs --kind script "Metin yaz. -go"`. This is a developer test entrypoint, not a replacement for the user's existing chat workflow. Do not deploy it as complete.
