# Changelog

## v2.2 (2026-12-23)
- Added **Adversarial Hunter/Verifier Physical Isolation** (`audit-protocol.md` §7.2, `workflow-diff-review.md`), **Tri-State Verdict** (`confirmed` | `needs_validation` with `holds_if` & `validation_questions` | `rejected`) in `audit_json.py`, and lightweight SHA-256 `scripts/coverage_ledger.py` for `--stale-only` incremental re-audits.
- Added **5-Step Variant Hunting** (`workflow-incident.md` §5) with test-first `.semgrep/` rule support in `scan_smells.py` and **Sensitive Data Blast-Radius Trace** (`PRIV-004`).
- Added **Runtime Query Plan & Migration Verification Gate** (DML `BEGIN...ROLLBACK`, small-data `Seq Scan` guardrail), Postgres **RLS & Views (`DB-008`)**, and `pprof` profiling guidance in `stacks/go.md` and `stacks/cloudflare-workers.md`.
- Added **Ubiquitous Language (`GLOSSARY.md` / `GLOSSARY-MAP.md`) + 3-Gate ADR Filter** (`ARCH-004`) and on-demand **`references/distributed-transactions.md`** (`REL-007` Saga reverse compensation + Outbox).
- Added **Destructive SQL/Shell `PreToolUse` Hook** and **Test-Cache Hygiene** (`automation-hooks.md`), front-loaded `SKILL.md` description triggers within 150 chars, and upgraded `backend-workflow-dev` linter (`#anchor` + 8 KB checks) and 60/40 stratified trigger evals.

## v2.1 (2026-12-22)
- Defined all 77 Rule IDs across all 18 rule prefixes (`ARCH-`, `VAL-`, `PERF-`, `OBS-`, `TEST-`, `JOB-`, `FILE-`, `PRIV-`, `COST-`, `AI-`, `FE-`, `DEV-`, `SUP-`, plus existing `SEC-`, `DB-`, `CONN-`, `API-`, `REL-`) and added `--rules` validation to `audit_json.py`.
- Added **Gotchas**, **Red Flags** table, **High-Risk Operation Procedures** (low-freedom), proportionate scope routing, and evidence-quoting rule to `SKILL.md`, while trimming `description` to <400 chars.
- Upgraded `detect_stack` and `scan_smells` to cross-platform Python (`detect_stack.py`, `scan_smells.py`) with `.sh` wrappers, Go detection, `semgrep` integration, and multi-line HTTP timeout heuristic.
- Added `references/stacks/go.md`, `references/automation-hooks.md`, and `PR Comment Template` in `workflow-diff-review.md`.
- Aligned `frontend-integration.md` error example with RFC 9457 Problem Details.
- Moved evals, fixtures, and `check_skill.py` into separate `backend-workflow-dev/` directory.

## v2.0 (2026-12-22)
- Added **Mode F (`workflow-diff-review.md`)** for PR / git diff differential review with risk tiers and git-history regression checks.
- Added **global Verify-over-Memory rule** and proportionate-scope rule in `SKILL.md`.
- Upgraded **audit protocol** with mandatory **Refutation Gate** (anti-false-positive verification) and **Coverage Table** (reviewed vs. skipped scope).
- Added **Rule IDs & Impact Levels** (`SEC-`, `DB-`, `CONN-`, `API-`, etc.) across references and optional `rule_id` validation in `audit_json.py`.
- Added **OWASP API Security Top 10 (2023)** mapping (including API3, API6, API9, API10), **fail-open / sharp-edges** defaults, and lightweight **STRIDE** threat modeling in `security-and-auth.md`.
- Added **Connection Management (`CONN-`)** section to `database.md`.
- Adopted **RFC 9457 Problem Details** as default error payload format in `api-contract.md` (preserving existing project formats).
- Added **anti-pattern tables** in core references, **test-first (TDD)** guidance in `workflow-feature.md`, and `agents/domain-auditor.md` subagent template.
- Added `references/skill-feedback.md` and `CHANGELOG.md`.
- Added Python **FastAPI sample fixture** (`evals/fixtures/sample-fastapi/`), generalized Mode A eval scenario, and aligned eval workspace structure with `aggregate_benchmark.py`.

## v1.0 (2026-12-22)
- Initial skill release with Modes A–E, adaptive sizing, 20 domain/workflow references, 3 stack packs, 4 helper scripts, Express fixture, and evals.
