# Findings register

Source: agy read-only investigation + live probe on temp DB, 2026-12-17. Evidence = file:line quoted by agy; not re-read by the author of this file.
Action: FIX-NOW · ASSUMED (fix with default) · ASK · OUT. Status: OPEN · DONE · BLOCKED-DECISION · UNVERIFIED.

| ID | Sev | Finding | Evidence | Action | Status |
|---|---|---|---|---|---|
| F-01 | High | `ensureSeedUsers()` runs at every start, no `NODE_ENV` check; default password `"123456"` unless `SEED_PASSWORD` set | index.ts:70, userService.ts:30 | FIX-NOW (guard by env; prod fails fast without explicit password). Confirm deploy env sets `NODE_ENV` | OPEN |
| F-02 | High | No DB backup, no restore drill | search found none | FIX-NOW (C9) | OPEN |
| F-03 | High | Upload: no content-type check, no per-case count limit; file written before DB tx, no unlink on failure → orphan files | evidence.ts:42-108 | FIX-NOW (C6) | OPEN |
| F-04 | High (SaaS) | Single tenant: 3 of ~34 tables have `tenant_id`; `"t_demo"` hardcoded in ≥4 places; no enforcement layer (5 sampled endpoints have no tenant filter) | schema.sql, caseService.ts:545, evidence.ts:87 | ASK Q1; one customer per DB until decided | OPEN (decided Q1=A: independent DB, single-site trial; keep one customer per DB) |
| F-05 | Med | Guest reporting is unreachable: anonymous `POST /api/cases` → 401 (probe); `sanitizeGuestCase`, `requireActorOrGuestCase` on upload/locations cannot get a guest case. Contradicts the "unregistered users can report" intent, matches AGENTS.md. Latent: removing the router-level guard would open it with no rate limit/captcha/count limit | cases.ts:28-32, guestReport.ts | ASK Q3 | BLOCKED-DECISION (direction: restricted registered accounts, Q3b open; verify whether any register endpoint exists, agy found none) |
| F-06 | Med | `/portal` renders without login, then its own API calls return 401 | App.tsx:81-92, ThirdPartyPortal.tsx | FIX-NOW after Q3 (B3) | OPEN |
| F-07 | Med | Logged-in `third_party` creates case with `visibility=internal` (default) and `entered_by=<actor>`; list filter checks `entered_by='third_party'` (literal). The reporter may not see their own report. Hypothesis | caseService.ts:427,530-532,555 | Probe first (G3); then ASK | UNVERIFIED |
| F-08 | Med | "Closed" defined 4 ways: `TERMINAL` {externally_closed, merged, voided}; list tabs exclude only {externally_closed, merged} (so `voided`, and maybe `rejected`, show as overdue/open); evidence upload blocks only {externally_closed, merged}; handover `NON_HANDOVER_STATUSES` has 3 | caseService.ts:19,438-449; evidence.ts:68; handoverService.ts:29 | Centralise = FIX-NOW; membership of the set = ASK N2 | OPEN (decided N2: closed = externally_closed, merged, voided, rejected; overdue = new/processing only) |
| F-09 | Med | "today" uses UTC (`toISOString().slice(0,10)`); Taipei 00:00-08:00 is off by one day | caseService.ts:409 | ASSUMED (single `taipeiToday()` helper) | OPEN |
| F-10 | Med | Handover "complete" logic exists twice (`recordHandoverResults` complete mode, `completeHandover`); handoverService has a private `transaction()` with no SAVEPOINT, unlike `withTx` | handoverService.ts:85-95,297-351,380-400 | FIX (L3; characterisation tests first) | OPEN |
| F-11 | Med | Completed handover is locked (409 `handover_locked`); no correction flow | handoverService.ts:100-102 | ASK D3 | OPEN (decided D3=B: controlled correction) |
| F-12 | Med | `externally_closed_at` = registration time, not handover date | caseStatus.ts:12,23-26 | ASK D2 | OPEN (decided D2=C) |
| F-13 | Med | No duplicate-submit protection on any create endpoint | grep: no `Idempotency` | FIX-NOW (C1) | OPEN |
| F-14 | Med | Only 10 tests in 3 files: pagination, handover, security. No coverage of state machine × role, metrics, upload, work orders, concurrency | server/tests | FIX-NOW (first pass step 3) | OPEN |
| F-15 | Med | No shared Loading/Empty/Error components (only a local `PageFallback`) | client/src/components | FIX-NOW (B1) | OPEN |
| F-16 | Med | Two static mock pages with no nav entry, no API calls: `ExperimentalMcpLlm`, `ExperimentalAiDispatch` | App.tsx:173-174 | ASK N1 (recommend delete) | DONE (decided N1: keep as reserved) |
| F-17 | Low | Transitions check status before `withTx`, then `UPDATE … WHERE id=?`. Safe today (sync `node:sqlite`, 1 process, no `await`); becomes a real race on PG or multi-process | caseService.ts:772-944, caseStatus.ts:5-28 | FIX before PG (C2, C7) | OPEN |
| F-18 | Low | Unreachable filter `entered_by = 'third_party'`; legacy redirects `/handovers`, `/cases/:id/pm` | caseService.ts:427; App.tsx | FIX-NOW after confirming no inbound (E2) | OPEN |
| F-19 | Low | No `STRICT` tables; audit append-only and external-close lock enforced by code only (today no UPDATE/DELETE exists) | schema.sql | Static rule S-02; STRICT for new tables | OPEN |
| F-20 | Low | No PWA (no manifest, no SW) although the target is "PWA" | grep client/ | ASK Q2 | OPEN (decided Q2=B) |
| F-21 | Low | `.bak` CAD files and a PDF under `docs/01-reference` | docs listing | Confirm intent (E2) | UNVERIFIED |
| F-22 | Info | Probe (e) (20 anonymous POSTs) all 401: rate limiter on anonymous writes never exercised | probe output | Re-test if Q3 enables guest reports | OPEN |
| F-23 | Med | Spec/schema of record unclear: repo has `spec-v0.4`; the PostgreSQL schema doc and spec v0.2 are not in the repo, so the coding AI never saw them. v0.4 adds `voided`, `case_updates`, `handover_assignees` | docs listing | ASK D8 | OPEN (decided D8: v0.4 only; update docs/README.md) |
| F-24 | Low | Handover cancel exists (`DELETE /api/handovers/:id`); not verified that it releases area/cases and writes audit | handovers.ts:195 | Verify in baseline (A3) | UNVERIFIED |
