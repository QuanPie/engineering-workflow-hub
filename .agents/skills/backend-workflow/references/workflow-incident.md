# Mode E: Production Incident Triage

Follow this order during a live outage, error spike, or severe degradation.

## 1. Stabilize First (Stop the Bleeding)
- Roll back the latest deploy or migration if correlation is clear.
- Toggle a feature flag / kill switch, shed load, or tighten rate limits.
- Scale up workers/DB pool temporarily if resource exhaustion is confirmed.

## 2. Gather Evidence
- Check error logs (filter by `5xx`, `requestId`, recent exceptions).
- Check RED metrics (Rate, Errors, Duration) and DB/CPU/memory/queue depth.
- Check recent deploys, schema migrations, config/secret rotations, and third-party status pages.

## 3. Isolate Root Cause
- Form 1–2 concrete hypotheses and verify against logs/metrics/repro.
- For code-level bugs, hand off root-cause debugging to `systematic-debugging`.

## 4. Fix & Mandatory Re-Verification
- Implement the minimal safe fix, add a regression test, and run the full re-verification round (lint, typecheck, tests, build, `scan_smells.sh`).

## 5. Prevent Recurrence: 5-Step Variant Hunting
After fixing the immediate bug, hunt down all sibling variants across the repository:
1. **Inspect structure / AST**: run `semgrep --dump-ast <lang> <file>` (if `semgrep` is installed) or trace the exact source-to-sink pattern.
2. **Draft a project rule**: create `<project>/.semgrep/<rule-id>.yml` (prefer `mode: taint` for untrusted-source-to-sink bugs).
3. **Write paired tests first**: create `<project>/.semgrep/<rule-id>.test.<ext>` with both `ruleid:` (vulnerable) and `ok:` (safe) cases.
4. **Verify rule**: run `semgrep --test --config .semgrep/` until 100% pass.
5. **Sweep the repo**: run `semgrep --config .semgrep/` (or `bash scripts/scan_smells.sh [project_root]`, which auto-runs `.semgrep/`) to eliminate all sibling variants. *(If `semgrep` is not installed, run a repo-wide structural search for the same source/sink pattern and add a CI/lint check.)*

## 6. Blameless Postmortem Template
```markdown
## Incident Summary
- **Date / Duration**:
- **Impact**: (users affected, failed requests, revenue/data impact)
- **Root Cause**:
- **Resolution**:

## Timeline (UTC)
- HH:MM — ...

## Action Items
- [ ] [Preventive fix] (Owner, Due date)
```
