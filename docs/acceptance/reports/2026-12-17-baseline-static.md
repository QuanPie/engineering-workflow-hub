# Baseline Static Acceptance Report (2026-12-17)

- Commit: `68e66a28e25fe687e33af0886b3cafd38ef54f83`
- Command: `npm run accept:static`
- Exit Code: `1`

```text
> node scripts/accept-static.mjs
## accept-static  root=/Users/changquan/Desktop/ project_工程專案管理系統  files=112  date=2026-12-17
| ID | Sev | Where | Message |
|---|---|---|---|
| S-04 | FAIL | server/src/services/userService.ts:30 | default seed password literal |
| S-01 | FLAG | server/src/routes/cases.ts:112 | PATCH /:id: no auth guard found |
| S-01 | FLAG | server/src/routes/cases.ts:142 | POST /:id/submit: no auth guard found |
| S-01 | FLAG | server/src/routes/cases.ts:196 | POST /:id/merge: no auth guard found |
| S-01 | FLAG | server/src/routes/cases.ts:206 | POST /:id/updates: no auth guard found |
| S-01 | FLAG | server/src/routes/cases.ts:216 | POST /:id/blockers: no auth guard found |
| S-01 | FLAG | server/src/routes/cases.ts:226 | POST /:id/blockers/:bid/end: no auth guard found |
| S-01 | FLAG | server/src/routes/cases.ts:236 | POST /:id/evidence-links: no auth guard found |
| S-01 | FLAG | server/src/routes/evidence.ts:54 | POST /upload: guest path (see external-entry.md X-07) |
| S-01 | FLAG | server/src/routes/handovers.ts:251 | POST /:id/results: no auth guard found |
| S-01 | FLAG | server/src/routes/handovers.ts:252 | POST /:id/result: no auth guard found |
| S-01 | FLAG | server/src/routes/locations.ts:117 | POST /cases/:id/locations: guest path (see external-entry.md X-07) |
| S-03 | FLAG | server/src/services/caseService.ts:19 | closed-status set defined here: {externally_closed,merged,voided} (sets differ: one definition needed) |
| S-03 | FLAG | server/src/services/caseService.ts:438 | closed-status set defined here: {externally_closed,merged} (sets differ: one definition needed) |
| S-03 | FLAG | server/src/services/caseService.ts:442 | closed-status set defined here: {externally_closed,merged} (sets differ: one definition needed) |
| S-03 | FLAG | server/src/services/caseService.ts:449 | closed-status set defined here: {externally_closed,merged} (sets differ: one definition needed) |
| S-03 | FLAG | server/src/services/handoverService.ts:29 | closed-status set defined here: {externally_closed,merged,voided} (sets differ: one definition needed) |
| S-05 | FLAG | client/src/components/handover/HandoverResultModal.tsx:17 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | client/src/hooks/useCaseDetail.ts:113 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | client/src/hooks/useCaseDetail.ts:541 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | client/src/hooks/useCaseList.ts:119 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | client/src/pages/Dashboard.tsx:78 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | client/src/pages/EngineerDashboard.tsx:64 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | client/src/pages/MyTasks.tsx:146 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | client/src/pages/SignerWorkbench.tsx:30 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | server/src/scripts/import-gsheet.ts:188 | UTC date; use the single Asia/Taipei helper |
| S-05 | FLAG | server/src/services/caseService.ts:409 | UTC date; use the single Asia/Taipei helper |
| S-06 | FLAG | client/src/pages/LocationSync.tsx:70 | hardcoded "t_demo" |
| S-06 | FLAG | server/src/routes/evidence.ts:87 | hardcoded "t_demo" |
| S-06 | FLAG | server/src/routes/locations.ts:34 | hardcoded "t_demo" |
| S-06 | FLAG | server/src/scripts/import-gsheet.ts:52 | hardcoded "t_demo" |
| S-06 | FLAG | server/src/services/caseService.ts:545 | hardcoded "t_demo" |
| S-06 | FLAG | server/src/services/userService.ts:69 | hardcoded "t_demo" |
| S-06 | FLAG | server/src/services/userService.ts:70 | hardcoded "t_demo" |
| S-08 | FLAG | server/src/routes/handovers.ts:230 | SQLite-only syntax: INSERT OR IGNORE |
| S-08 | FLAG | server/src/scripts/import-gsheet.ts:63 | SQLite-only syntax: INSERT OR IGNORE |
| S-08 | FLAG | server/src/scripts/import-gsheet.ts:68 | SQLite-only syntax: INSERT OR IGNORE |
| S-08 | FLAG | server/src/scripts/import-gsheet.ts:75 | SQLite-only syntax: INSERT OR IGNORE |
| S-08 | FLAG | server/src/scripts/import-gsheet.ts:101 | SQLite-only syntax: INSERT OR IGNORE |
| S-08 | FLAG | server/src/services/handoverService.ts:70 | SQLite-only syntax: INSERT OR IGNORE |
| S-08 | FLAG | server/src/services/userService.ts:69 | SQLite-only syntax: INSERT OR IGNORE |
| S-08 | FLAG | server/src/services/userService.ts:70 | SQLite-only syntax: INSERT OR IGNORE |
| S-09 | FLAG | server/src/routes/evidence.ts:42 | upload handler never deletes files (orphans on failure) |
| S-09 | FLAG | server/src/types/multer.d.ts:53 | upload handler never deletes files (orphans on failure) |
| S-10 | FLAG | client/src/pages/Dashboard.tsx | 744 lines (> 500: review) |
| S-10 | FLAG | client/src/pages/QuickReport.tsx | 776 lines (> 500: review) |
| S-10 | FLAG | server/src/services/caseService.ts | 1062 lines (> 700) |
| S-12 | FLAG | client/src/App.tsx:88 | route /third-party: no navigation or link found (orphan?) |
| S-12 | FLAG | client/src/App.tsx:160 | route /handovers: no navigation or link found (orphan?) |
| S-12 | FLAG | client/src/App.tsx:171 | route /admin/locations: no navigation or link found (orphan?) |
| S-12 | FLAG | client/src/App.tsx:173 | route /feedback: no navigation or link found (orphan?) |
| S-01 | INFO | server/src/routes/auth.ts:32 | GET /me: manual actor check; verify it rejects anonymous |
| S-01 | INFO | server/src/routes/cases.ts:82 | POST /: manual actor check; verify it rejects anonymous |
| S-01 | INFO | server/src/routes/evidence.ts:16 | GET /:id/file: manual actor check; verify it rejects anonymous |
FAIL=1 FLAG=50 INFO=3  (heuristic scan; explain every FLAG in the report)
```
