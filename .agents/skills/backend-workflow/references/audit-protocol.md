# Audit Protocol (Mode B & Mode D)

## 1. Scope & Mapping (Recon)
1. Run `bash scripts/detect_stack.sh [project_root]`, `bash scripts/scan_smells.sh [project_root]`, and `bash scripts/run_dep_audit.sh [project_root]`.
2. **Incremental Re-Audit (`--stale-only`)**: If `<project>/docs/backend/coverage-ledger.json` exists and the user asks for an incremental re-audit, run `python3 scripts/coverage_ledger.py stale [project_root] --ledger docs/backend/coverage-ledger.json` and audit only `NEW` + `MODIFIED` files plus their direct cross-module callers/callees (boundary & second-order attack-chain check).
3. Map entrypoints, routes, middleware, services, repositories, background jobs, and external integrations.
4. For **large repositories**: map the architecture first, then split the audit by domain across parallel subagents using the **Domain Auditor (Hunter) Subagent Template** in Section 7.1. Cap the main report at the **top 25 findings**, summarizing remaining low-severity items by count.

## 2. Evidence, Rule IDs & Tri-State Adversarial Gate
- Every finding **must** include `location` (`file:line`), `evidence` (exact quoted snippet or tool output), and `rule_id` when a matching rule exists (e.g., `SEC-001`, `DB-004`, `CONN-001`, `API-002`).
- Assign a **Tri-State Verdict** (`confidence`):
  - `"confirmed"`: directly proven in code or tool output.
  - `"needs_validation"`: depends on facts outside the repository (WAF, reverse-proxy header stripping, Cloud IAM, unmanaged DB settings). **Never** assign `Blocker`; must include `"holds_if"` (exact condition under which it is exploitable) and `"validation_questions"` (concrete checks for infra/ops).
  - `"rejected"`: disproven during verification — drop from final findings.
  - *(Legacy `"suspected"` remains accepted by `audit_json.py` for existing files; prefer `"needs_validation"` for external unknowns).*
- **Adversarial Physical Isolation ("Hunters never grade their own homework")**:
  - In Mode B (and Mode F when `Blocker`/`High` candidates exist) when subagents are available: write candidate `Blocker`/`High` items to a scratch JSON file containing **only** `location`, `rule_id`, `evidence`, and `claim` (**omit the Hunter's reasoning chain**), then spawn a fresh-context **Independent Verifier Subagent** (Section 7.2) to read the raw source and return `confirmed`, `needs_validation` (with `holds_if` + `validation_questions`), or `rejected`.
  - **Single-agent fallback**: if subagents are unavailable, execute the 3-question Refutation Gate inline before emitting any `Blocker` or `High` finding:
    1. Is there upstream middleware, a global error handler, or a router-level auth guard protecting this path?
    2. Does the installed framework/ORM version already parameterize, escape, or enforce a safe default here?
    3. Is this file test-only, build-time, or unreachable dead code?
    If disproven, drop the candidate. If ambiguous on external config, emit `"needs_validation"` (never `Blocker`).

## 3. Coverage Table & Content-Hash Ledger (Mandatory)
Every Mode B / Mode D report must include a **Coverage Table** so "no findings" is never mistaken for "verified safe":
```markdown
| Area / Endpoint / File | Domain(s) Checked | Status | Notes |
| :--- | :--- | :--- | :--- |
| `src/routes/orders.js` | Security, DB, Perf | Reviewed | Full file read |
| `src/workers/` | Jobs | Not present | N/A |
| `infra/terraform/` | Ops, Cost | Skipped | Out of scope / not requested |
```
After auditing, record reviewed files into `<project>/docs/backend/coverage-ledger.json` for future `--stale-only` incremental re-audits:
```bash
python3 scripts/coverage_ledger.py record [project_root] --ledger docs/backend/coverage-ledger.json --domains security,db src/routes/orders.js
```

## 4. Severity & Effort Rubric
Score `impact` (1–3) × `likelihood` (1–3):
- **Blocker** (score 9, or confirmed exploitable security/data-loss flaw): immediate fix before deploy.
- **High** (score 6): fix in current sprint/release.
- **Medium** (score 3–4): schedule soon.
- **Low** (score 1–2): backlog/cleanup.

Assign `effort`: `S` (<2h), `M` (2h–1d), `L` (>1d).
Highlight **Quick Wins** (`Blocker`/`High` severity with `S` effort).

## 5. Persistent Audit State (`backend-audit.json`)
Write findings to `<project>/docs/backend/backend-audit.json` using this schema:
```json
[
  {
    "id": 1,
    "rule_id": "SEC-001",
    "category": "security",
    "severity": "Blocker",
    "impact": 3,
    "likelihood": 3,
    "effort": "S",
    "confidence": "confirmed",
    "location": "src/routes/orders.js:22",
    "evidence": "const result = await db.query(`SELECT * FROM orders WHERE id = ${req.params.id}`);",
    "description": "SQL injection via unparameterized template literal in GET /orders/:id",
    "fix": "Use parameterized query: db.query('SELECT id, status FROM orders WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])",
    "verification": [
      "Confirm parameterized query in src/routes/orders.js",
      "Run integration test with malicious id payload and expect 400/404"
    ],
    "passes": false
  }
]
```
Rules:
- Never delete, reorder, or alter `description` of existing items.
- Only flip `"passes": false -> true` after running real verification.
- On re-audit, append new findings with incremented `id`s.
- `rule_id` is recommended for traceability (optional for legacy files).
- When `confidence` is `"needs_validation"`, `holds_if` (string) and `validation_questions` (non-empty string array) are **required**.

## 6. Fix Loop & Mandatory Re-Verification Round
Never modify code without user approval. Once approved:
1. Add or confirm tests before refactoring.
2. Separate refactor commits from behavior-change commits.
3. Fix one item (or tightly coupled group) at a time and run its `verification` steps.
4. **Variant Hunting**: after fixing any confirmed `Blocker` or `High` bug, run the 5-step Variant Hunting loop in [references/workflow-incident.md](workflow-incident.md) to eliminate sibling occurrences across the repo.
5. **Final Re-Verification Round** (never rely on cached test output—re-run fresh checks after the final edit):
   - Run project lint, typecheck, full test suite, and build.
   - Rerun `bash scripts/scan_smells.sh [project_root]` and `bash scripts/run_dep_audit.sh [project_root]`.
   - Update `passes: true` only for items verified after the final edit.
   - Run `python3 scripts/audit_json.py diff <old.json> <new.json>` to confirm zero regressions.
   - Report exact results and any remaining open items.

## 7. Subagent Templates

### 7.1 Domain Auditor (Hunter) Subagent Template
Use this prompt when splitting a large repository audit (Mode B) or large PR diff review (Mode F) across parallel subagents:

```text
You are auditing ONE backend domain of the target repository.
- Target repo: <project_root>
- Assigned domain & reference: <e.g., Security — read references/security-and-auth.md>
- Files/scope assigned: <explicit directory or file list>
- Rules:
  1. Do NOT modify any project files.
  2. Do NOT read images. Use parallel read_file.
  3. Check installed dependency versions and actual framework defaults before claiming a vulnerability.
  4. Apply the REFUTATION GATE to every candidate Blocker/High finding:
     actively check upstream middleware, global error handlers, ORM parameterization,
     and auth guards to try to disprove the issue. Drop disproven candidates.
  5. Every finding MUST include exact `file:line`, quoted `evidence`, `rule_id`,
     `confidence` ("confirmed" | "needs_validation"), `impact` (1-3), `likelihood` (1-3), and `effort` ("S"|"M"|"L").
     Findings with `needs_validation` can NEVER be "Blocker" and MUST include `holds_if` and `validation_questions`.
  6. Return ONLY:
     (a) A short coverage note listing files/endpoints reviewed and skipped.
     (b) A JSON array matching the backend-audit.json schema (max 10 findings, highest severity first).
```

### 7.2 Independent Verifier Subagent Template (Physical Isolation)
Spawn this fresh-context subagent with **only** `<project_root>` and a scratch JSON file of `location`, `rule_id`, `evidence`, and `claim` (**omit the Hunter's reasoning chain**):

```text
You are an independent verifier. You have NOT seen the hunter's reasoning.
- Target repo: <project_root>
- Candidate claims file: <scratch/candidates.json>
- Rules:
  1. Do NOT modify any project files.
  2. Read the exact `location`, its callers, upstream middleware, auth guards, and framework config.
  3. For each candidate, return ONE tri-state verdict:
     - "confirmed": directly proven exploitable/broken in repo code.
     - "needs_validation": depends on external infra/config (WAF, proxy, Cloud IAM, DB). Provide `holds_if` and `validation_questions`. Never "Blocker".
     - "rejected": disproven by middleware, framework default, or dead/test-only code.
  4. Return ONLY a JSON array of `{ "id", "verdict", "evidence", "holds_if"?, "validation_questions"? }`.
```
