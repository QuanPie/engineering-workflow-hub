# Acceptance — Backend Audit (21 Findings) & Performance Optimization (2026-12-23)

- Branch: `fix/backend-p0-security`
- Commit: `8d62f2c` (`fix(server): resolve 21 backend audit findings and optimize query performance`)
- Level: **FULL** (touches authz/visibility, schema/migration `007_sessions_and_perf_indexes`, upload/evidence hardening, session persistence, and external entry)

## 1. Gates (raw output)

```
$ npm run typecheck
> engineering-workflow-server@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit
> engineering-workflow-client@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit
(exit 0)

$ npm run build:server
> tsc -p tsconfig.json && cp src/schema.sql dist/schema.sql
(exit 0)

$ npm run build:client
✓ 134 modules transformed.
dist/assets/index-DmOk9Mx8.js                   275.18 kB │ gzip: 90.71 kB
dist/assets/PhotoAnnotator-gK0SFbA5.js          293.41 kB │ gzip: 92.48 kB
✓ built in 4.25s

$ npm test
ℹ tests 37
ℹ suites 0
ℹ pass 37
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 12919.22325

$ npm run accept:static
FAIL=0 FLAG=31 INFO=3  (heuristic scan; explain every FLAG in the report)

$ npm run db:backup:verify
backup_created=/Users/changquan/Desktop/ project_工程專案管理系統/server/data/backups/app-20261223-192317.db
restore_integrity=ok
count_cases=294 (source=294)
count_handovers=8 (source=8)
count_evidences=375 (source=375)
count_audit_logs=316 (source=316)
count_users=16 (source=16)
```

`accept:static` FLAG summary (`FAIL=0`):
- `S-01` (FLAG): route-level `cases.ts` / `handovers.ts` handlers use centralized router-level `requireActor` + service-level `caseAccess.ts` / `canViewCase` / `canEditCase` checks.
- `S-08` (FLAG): pre-existing `INSERT OR IGNORE` in `handovers.ts`, `import-gsheet.ts`, `handoverService.ts`, `userService.ts` (tracked in `F-26`).
- `S-09` (FLAG): `server/src/types/multer.d.ts:53` heuristic false positive; `evidence.ts` cleans up temp/orphaned files on all failure paths.
- `S-10` (FLAG): `Dashboard.tsx` (749L), `LocationSync.tsx` (706L), `QuickReport.tsx` (522L) (tracked in `F-27`).

## 2. Walkthrough

| Step | Role | Expected | Actual | Evidence |
|---|---|---|---|---|
| 1 | `pm` | Dashboard, `/cases` pagination & search, Case Detail timeline/photos, `/handovers`, `/admin/contractors`, `/admin/locations`, Feedback modal load with 200 OK | Passed with 0 console errors and 0 403/500 errors | Live browser QA on `http://localhost:5173` |
| 2 | `engineer` | `/engineer` & `/tasks` load with 200 OK | Passed with 0 console/403/500 errors (quick-login `engineer`; 0 assigned tasks) | Live browser QA on `http://localhost:5173` |
| 3 | `third_party` | `/portal` and `/report` create case + attach initial location & photo | Created `20261223-A101-001` (`POST /api/cases` 201, `POST /api/cases/:id/locations` 200, `POST /api/evidence/upload` 201) | Live browser QA on `http://localhost:5173` (test case subsequently cleaned from local `app.db`) |
| 4 | All roles | Automated security & workflow suite | 37 / 37 tests pass | `server/tests/security.test.js` |

## 3. Guard Verification

4 new test blocks in `server/tests/security.test.js` cover the new guards:
1. `P0 #1 #2 #5 #6 #11: case detail/export IDOR, merge BFLA, role-based edit auth, dashboard/candidates guards`
2. `P0 #3 #7 #8: evidence/location authz, closed-case lock, and polyglot GIF89a .html upload hardening`
3. `P0 #4 #10: notifications lockdown, scoped digest, and production 500 error masking`
4. `P1/P2 #9 #12 #13 #14 #20: session revocation, CORS preflight, contractor audit/PII, unique case_no`

## 4. Not Verified / Blocked

- **Per-guard negative mutation replay**: Temporarily removing each guard to observe test failure and restoring it was not executed separately — `NOT-VERIFIED` per `ACCEPTANCE.md` §2 rule 2.
- **`signer` live browser UI walkthrough**: Covered by automated tests in `handover.test.js` / `security.test.js`, not walked through in live browser.
- **`eng_1` local login**: `eng_1`/`123456` returned 401 in local `app.db` (fallback quick-login `engineer` used instead).
- **Frontend UX polish**: 3 minor UI items (`third_party` `/report` back link, raw keys `water`/`evidence_phase_change`, 1280px table/chart fit) deferred as `F-32`.
- **`NODE_ENV=production` live deploy**: Verified in automated tests (`seed-guard.test.js`, `security.test.js`), not on a live production host.

## 5. Findings Added / Updated

- Updated `F-27`: `caseService.ts` split into `caseQueryService.ts` + `caseWorkflowService.ts` (`PARTIAL`, frontend pages remain).
- Updated `F-31`: `S-04` resolved (`accept:static` `FAIL=0`, dynamic dev password in `userService.ts`).
- Added `F-32` (`Low`, `OPEN`): 3 minor frontend UX items observed during live browser QA.
