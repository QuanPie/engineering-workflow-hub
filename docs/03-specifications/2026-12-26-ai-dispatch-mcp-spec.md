# Route A (Lean Final): Read-Only MCP Server, Inline Micro-AI & Admin Bot IA Refactor

- **Date**: 2026-12-26
- **Status**: Implemented on `feat/ai-dispatch-mcp-automation`

## Architecture Summary

1. **BYO-AI via Stateless Streamable HTTP MCP Server (`POST /api/mcp`)**:
   - Per-request `McpServer` + `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })`.
   - `GET` / `DELETE /api/mcp` return `405` (`Allow: POST`).
   - Host/Origin DNS-rebinding allowlist (`localhost`, `127.0.0.1`, `[::1]`, extended via `MCP_ALLOWED_HOSTS`).
   - SHA-256 Bearer PAT auth (`mcp_api_tokens`); query-string tokens rejected (`401`).
   - 24 KB hard output cap with `truncated: true` and `truncation_hint`.
   - 8 read-only tools (`list_cases`, `get_case_detail`, `get_dispatch_clusters`, `find_similar_cases`, `get_workload_summary`, `search_locations`, `list_handovers`, `get_site_context_rules`) with `{ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }`.
   - 3 MCP prompt templates (`triage_by_contractor_window`, `spatial_dispatch_plan`, `duplicate_and_risk_audit`).
2. **Inline Micro-AI (2 single-shot features via `llmRouterService.ts`)**:
   - `POST /api/ai/analyze-photo` (non-blocking QuickReport photo+note prefill, `5mb` JSON limit, `<= 4 MB` image validation, strict taxonomy allowlist, fills empty fields only, denies `contractor`).
   - `POST /api/ai/suggest-case-fields` (PM review modal form-state suggestion only, no auto-save, `admin`/`pm` only).
   - `ai_local_only` hard guard blocks cloud providers (`403`, logs `blocked`). Safe retry only on `[429, 500, 502, 503, 504]` or timeout. Client disconnect aborts via `res.on('close')` `!res.writableFinished`.
3. **Admin IA Split & Anti-Fatigue Push Scheduler**:
   - Kept `AdminBotSettings.tsx` (`/admin/keys`) intact.
   - Added `AdminAutomationSettings.tsx` (`/admin/automation`) with `通訊 Bot` schedule tab (1–3 `Asia/Taipei` `HH:mm` slots, weekdays `0..6`, Zero-Noise, Mute-Self, emergency instant bypass, `bot_last_digest_slot` dedupe) and `AI 與 MCP` tab (`ai_active_provider`, `ai_active_model`, `ai_vision_enabled`, `ai_local_only`, `ai_site_rules_text <= 2000`).
4. **Removed Scope**:
   - Deleted `client/src/pages/ExperimentalAiDispatch.tsx` and removed its dead route, nav items, and i18n keys.
