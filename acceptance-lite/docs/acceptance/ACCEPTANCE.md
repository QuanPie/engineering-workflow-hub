# Acceptance Rules

"Done" = this file. AGENTS.md = how to write. Spec of record: latest `docs/03-specifications/engineering-workflow-spec-v*.md`.
Now: single-tenant SQLite, 1 process. Target: PostgreSQL. Open decisions: `decisions.md`. Known problems: `findings.md`.

## 1. Two levels
Pick by what you touched, not by size. Unsure → FULL.

**FULL** if the change touches any of: status transitions · authz/visibility · schema/migration · upload/evidence · metrics/overdue/"closed" definitions · handover/closing · auth/seed/secrets · external entry. Also for any new flow, and before release.
**QUICK** otherwise (copy, style, one page/endpoint, refactor with same behaviour).

| | Do | Evidence |
|---|---|---|
| QUICK | gates + `CHECKLIST.md` sections that apply to the touched code | gate output; one line "why not FULL" |
| FULL | gates + whole `CHECKLIST.md` + walk the flow as each role + test for every new guard | report (§4) |

Gates (paste raw output): `npm run typecheck` · `build:server` · `build:client` · `npm test` · `npm run accept:static`.
`accept:static` FAIL → fix or human waiver. FLAG → explain (fixed, logged in findings, or `// accept-allow: <ID> <reason>`).

## 2. Hard rules
1. Never lower the level, never edit tests or these rules to get green.
2. No evidence = `NOT-VERIFIED`. Any `NOT-VERIFIED` or `BLOCKED` → not PASS.
3. FULL is verified by a fresh session (did not write the code) from rules + diff only.
4. Every finding goes to `findings.md`. No silent fixes, no silent skips.

## 3. Found a gap?
- **Fix now, tell me after**: spec/AGENTS already requires it; small; reversible; no change to data meaning (authz checks, validation, UI states, raw keys, dedupe, orphan-file cleanup, missing tests, anything that only tightens).
- **Fix with a safe default, log as ASSUMED**: spec silent, easy to change (timeouts, size limits, error text).
- **Stop that item and ask** (`BLOCKED-DECISION`, log in `decisions.md`; keep checking the rest): changes who can do what · changes transitions · widens visibility · schema meaning/migration/data deletion · metric definitions · what external roles see · spec contradicts itself · new user-visible feature · irreversible.
Ask format: situation · options · recommendation · cost of not deciding.

## 4. Report (FULL only) → `docs/acceptance/reports/<date>-<topic>.md`, with commit hash
1. Gates: raw output
2. Walkthrough: step · role · expected · actual · evidence (test name or request/response)
3. Proof for each new guard: test fails with guard removed, passes with it (paste both)
4. **Not verified** (never empty) and **blocked items**
5. Findings added
Human 30-second check: sections 3 and 4. Empty or vague → reject.

## 5. Intentionally kept but unused (not redundant)
Add here with reason + decide-by date, or it counts as redundant:
- two static AI mock pages `ExperimentalMcpLlm`, `ExperimentalAiDispatch`: owner keeps them (N1); static, no API or external calls; review by 2027-03-31
- third-party portal and guest code: pending Q3/Q3b; remove unreachable guest code unless Q3b says otherwise

## 6. First pass over existing code (once)
1. Answer `decisions.md`. 2. Fix in this order: seed/default password → backup + restore drill → upload hardening → create-dedupe → one "closed" definition + one Taipei date helper. 3. Add tests: state × role, duplicate submit, per-endpoint authz. 4. Run `CHECKLIST.md` over the whole app, once.
