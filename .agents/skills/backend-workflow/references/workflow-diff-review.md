# Mode F: PR / Diff Differential Review

Use this mode to review a git diff, commit range, or pull request without running a full repository audit.

## 1. Size the Diff & Scope
Run read-only git checks (`git diff --stat`, `git log -n 5 --oneline`):
- **Small** (`<= 100` changed lines): inspect every changed hunk + direct callers/callees.
- **Medium** (`101–500` lines): map changed files by risk tier; deeply inspect high-risk hunks first.
- **Large** (`> 500` lines): split review across parallel subagents using the Domain Auditor template in `references/audit-protocol.md`, prioritizing risk tier 1 files.

## 2. High-Risk Change Tiers (Inspect First)
1. **Tier 1 (Critical)**: AuthN/AuthZ, permission checks, tenant scoping, crypto/hashing, JWT/session config, SQL/raw queries, value transfer/billing/refunds, webhooks, secrets/env defaults.
2. **Tier 2 (High)**: DB migrations (expand/contract safety), external HTTP/LLM calls (timeouts/retries), file uploads, rate limits, background job handlers.
3. **Tier 3 (Standard)**: DTO/API contract changes (breaking changes?), error handling, logging (PII leaks?), shared helper reuse.

## 3. Regression & Git-History Checks
- Check `git log -p -n 3 -- <file>` for changed high-risk files to catch **re-introduced regressions** (e.g., previously removed auth bypass or timeout).
- Flag **removed guards**: deleted `if` permission checks, removed validation schemas, widened CORS/RLS policies, disabled lint/security rules.
- Flag **fail-open changes**: fallback defaults like `|| 'dev-secret'`, `timeout: 0`, `verify: false`.

## 4. Verifier Gate & Output
For `Blocker`/`High` candidates, run a fresh-context **Independent Verifier Subagent** (Section 7.2 of `references/audit-protocol.md`, passing only `location`/`rule_id`/`evidence`/`claim`)—or execute the 3-question Refutation Gate inline if subagents are unavailable. When exploitability depends on repo-external config (WAF, reverse proxy, Cloud IAM), emit `needs_validation` with `holds_if` and `validation_questions` instead of guessing `Blocker`.

Output a concise review:
1. **Diff Profile**: size tier, files inspected, files skipped (coverage).
2. **Findings**: `Severity | Rule ID | File:Line | Evidence | Issue | Suggested Fix` (only verified/high-signal issues).
3. **Regression Checks**: whether any existing guards, contracts, or migrations risk breaking callers.
4. **Test Gap**: missing test cases for the changed behavior (happy path, authZ, edge case).
5. **Verdict**: `Approve` | `Approve with minor notes` | `Request changes`.

## 5. PR Comment Template
*Never post comments to GitHub/GitLab without explicit user approval.*

**Summary Comment:**
```markdown
## Backend Diff Review — Verdict: <Approve | Request changes>
- **Scope**: <N files, Tier 1/2/3>
- **Coverage**: <files reviewed / skipped>
- **Blockers / High**: <count>
- **Test Gaps**: <missing tests>
```

**Inline Comment:**
```markdown
**[Severity] RULE-ID** — <short issue title>

**Why**: <impact & evidence>
**Suggested fix**:
```suggestion
<minimal replacement>
```
```
