---
name: backend-workflow
description: Backend workflow (後端規劃, 後端健檢, API 設計, 資安檢查, PR 審查, 線上事故) to plan, build, audit (full, domain, git diff), design endpoints, or triage web-service incidents. Use for API/DB/auth/migrations/perf work; not for frontend UI or isolated single-function bug fixes.
---

# Backend Workflow

Project-adaptive, stack-agnostic workflow for planning, building, auditing, reviewing, and optimizing web service backends.

## Global Rules
- **Verify over memory**: Check installed versions, configs, and docs before flagging behavior.
- **Language**: Reply in user's language; write code/comments/technical artifacts in English unless requested.
- **Scope & Evidence**: Pick the narrowest mode; load only touched domain refs. Cached test outputs never count—re-run fresh checks after the final edit and quote exact output.
- **Degrees of Freedom**: High-risk ops (migrations, data deletion/backfill, prod config/secrets) follow fixed procedures below; design/review use engineering judgment.

## Step 0: Detection & Adaptive Sizing (Always First)
1. Run `bash scripts/detect_stack.sh [project_root]` (Windows: `python scripts/detect_stack.py [project_root]`).
2. Read [adaptive-sizing.md](references/adaptive-sizing.md) to classify stage (`prototype` | `MVP` | `production` | `high-scale`) and domain rigor.
3. Load matching `references/stacks/` pack (`node-ts.md`, `python.md`, `go.md`, `cloudflare-workers.md`) if applicable.
4. Output a 3–5 bullet **Adaptive Profile** before proceeding.

## Mode Routing
| Mode | When to use | Load |
| :--- | :--- | :--- |
| **A: From-Scratch** | New service, major subsystem, no codebase yet | Mode A steps below |
| **B: Full Audit** | Mid-project or pre-launch full backend review | [audit-protocol.md](references/audit-protocol.md) + refs |
| **C: Single Feature** | Adding or modifying one endpoint/feature | [workflow-feature.md](references/workflow-feature.md) |
| **D: Domain Audit** | Scoped review (e.g., security only, DB only) | [audit-protocol.md](references/audit-protocol.md) + domain ref |
| **E: Incident** | Production outage, spike, or live failure | [workflow-incident.md](references/workflow-incident.md) |
| **F: Diff / PR Review** | Reviewing a git diff, commit, or PR | [workflow-diff-review.md](references/workflow-diff-review.md) |

## Mode A: From-Scratch Planning & Build
1. **Clarify drivers**: ask 3–5 questions (SLA, data sensitivity, budget, team, timeline); if told "just guess", state assumptions.
2. **Stack selection** *(if undecided)*: [references/framework-selection.md](references/framework-selection.md).
3. **Architecture & reuse**: [references/architecture-and-modularity.md](references/architecture-and-modularity.md).
4. **Core domains**: `database.md`, `api-contract.md`, `validation-and-edge-cases.md`, `security-and-auth.md` (+ lightweight **STRIDE** if PII/payments/multi-tenant).
5. **Conditional**: load Step 0 Required/Recommended refs (`distributed-transactions.md` only for Saga/Outbox).
6. **Persist**: optionally save `blueprint.md`, pure business `GLOSSARY.md`, and ADRs only when passing the 3-Gate Filter (`ARCH-004`).

## Mode B & Mode D: Audit & Optimization
Follow [references/audit-protocol.md](references/audit-protocol.md):
- Findings need `location` (`file:line`), `evidence`, `rule_id`, `confidence` (`confirmed` | `needs_validation` | `suspected`, drop `rejected`), `severity` (`Blocker` | `High` | `Medium` | `Low`), `effort` (`S` | `M` | `L`).
- Run **Independent Verifier Subagent** (or inline Refutation Gate) on `Blocker`/`High` candidates; `needs_validation` (requires `holds_if` + `validation_questions`) and `suspected` are never `Blocker`.
- Include **Coverage Table**, persist `docs/backend/backend-audit.json`, and update `docs/backend/coverage-ledger.json` via `scripts/coverage_ledger.py` for `--stale-only` re-audits.
- **Approval gate**: never modify code without user approval. Once approved, run the **Fix Loop & Mandatory Re-Verification Round** in [references/audit-protocol.md](references/audit-protocol.md).

## Mode C, E, F
- **Mode C**: [workflow-feature.md](references/workflow-feature.md) (reuse check → test-first → endpoint checklist; code only if requested).
- **Mode E**: [workflow-incident.md](references/workflow-incident.md) (stabilize → evidence → root cause → fix & re-verify → 5-step Variant Hunting → postmortem).
- **Mode F**: [workflow-diff-review.md](references/workflow-diff-review.md) (risk-tiered diff, git history, Verifier Gate, PR template).

## High-Risk Procedures (Low Freedom)
- **Migrations**: backup → expand-and-contract SQL → dry-run on copy/staging → apply → verify schema & health → keep rollback/forward-fix ready.
- **Data deletion / backfill**: `SELECT COUNT(*)` → backup → bounded batches in TX or resumable cursor → verify counts.
- **Prod config / secrets**: diff config → staged rollout → verify `/readyz` & logs → keep instant rollback.

## Gotchas
- Express 4 ignores async errors; check for `express-async-errors`, Express 5, or wrappers.
- ORM ≠ no SQLi; raw queries, `text()`, and template literals remain injectable.
- SQLAlchemy 2.0 requires `text()` for raw SQL and `row._mapping` for dicts.
- `httpx` defaults to 5s timeout; Node `fetch` and Python `requests` have none.
- Per-request DB pool/engine creation exhausts connections (especially serverless/edge).
- Parsing webhook JSON before HMAC verification breaks raw-body signature checks.
- `SELECT ... FOR UPDATE` is a no-op outside an explicit transaction.
- `Math.random()` is predictable; never use for tokens, OTPs, or IDs.
- Treat LLM outputs/tool args as untrusted input; grep hits are heuristics—verify context.
- `EXPLAIN ANALYZE` executes DML—wrap in `BEGIN; ... ROLLBACK;`; never drop prod indexes from small local `Seq Scan` plans.
- Postgres Views bypass RLS unless `security_invoker = true` (PG15+); JWT `user_metadata` is user-writable.

## Red Flags
| Thought | Reality |
| :--- | :--- |
| "Small project, skip verification" | Non-negotiable baselines still apply; run checks. |
| "Framework probably handles it" | Verify installed version & middleware in code. |
| "List findings now, evidence later" | No `file:line` + quoted evidence = do not report. |
| "Tests passed, so it's done" | Quote the actual fresh command and its output. |
| "Suspected issue is surely Blocker" | Run Verifier/Refutation Gate; `suspected`/`needs_validation` ≠ `Blocker`. |
| "Refactor while fixing" | Separate refactor commits from behavior-change commits. |
| "No findings = secure" | Check the Coverage Table for unreviewed areas. |

## Output Templates & Coordination
- Follow [output-examples.md](references/output-examples.md) for Mode A, B/D, and C outputs.
- Hand off Mode A blueprints to `writing-plans`; isolated bugs to `systematic-debugging`; Workers to `stacks/cloudflare-workers.md`.
- Maintenance: [skill-feedback.md](references/skill-feedback.md) & [CHANGELOG.md](CHANGELOG.md).

## Reference Index (`references/`)
- **Core**: `adaptive-sizing.md`, `audit-protocol.md`, `output-examples.md`, `framework-selection.md`, `skill-feedback.md`, `automation-hooks.md`
- **Workflows**: `workflow-feature.md`, `workflow-incident.md`, `workflow-diff-review.md`
- **Domains**: `architecture-and-modularity.md` (`ARCH-`), `database.md` (`DB-`, `CONN-`), `validation-and-edge-cases.md` (`VAL-`), `security-and-auth.md` (`SEC-`), `performance-and-scaling.md` (`PERF-`), `reliability-and-resilience.md` (`REL-`), `distributed-transactions.md` (`REL-005`, `REL-007`), `api-contract.md` (`API-`), `observability-and-ops.md` (`OBS-`), `testing-and-quality.md` (`TEST-`), `background-jobs.md` (`JOB-`), `files-and-notifications.md` (`FILE-`), `privacy-and-compliance.md` (`PRIV-`), `cost-control.md` (`COST-`), `ai-llm-integration.md` (`AI-`), `frontend-integration.md` (`FE-`), `dev-environment-and-docs.md` (`DEV-`), `dependencies-and-supply-chain.md` (`SUP-`)
- **Stacks** (`references/stacks/`): `node-ts.md`, `python.md`, `go.md`, `cloudflare-workers.md`
