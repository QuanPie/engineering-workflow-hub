# Acceptance Report: F-01 Production Seed Guard (2026-12-17)

- Level: **FULL** (touches auth/seed/secrets)
- Base Commit: `68e66a28e25fe687e33af0886b3cafd38ef54f83` (plus F-01 working-tree changes)
- Scope: `server/src/index.ts`, `server/src/services/userService.ts`, `server/tests/seed-guard.test.js`, `docs/acceptance/findings.md`

## 1. Gates (raw output)

### `npm run typecheck` (Exit Code: `2`)
```text
> npm run typecheck --prefix server && npm run typecheck --prefix client
> tsc -p tsconfig.json --noEmit
> tsc -p tsconfig.json --noEmit
src/pages/SignerWorkbench.tsx(9,8): error TS2459: Module '"../api"' declares 'HandoverDetail' locally, but it is not exported.
src/pages/SignerWorkbench.tsx(10,8): error TS2459: Module '"../api"' declares 'HandoverResultInput' locally, but it is not exported.
src/pages/SignerWorkbench.tsx(11,8): error TS2459: Module '"../api"' declares 'HandoverSigner' locally, but it is not exported.
src/pages/SignerWorkbench.tsx(12,8): error TS2459: Module '"../api"' declares 'HandoverSummary' locally, but it is not exported.
src/pages/SignerWorkbench.tsx(76,21): error TS2339: Property 'result_note' does not exist on type 'HandoverCaseRow'.
src/pages/SignerWorkbench.tsx(86,53): error TS7006: Parameter 'c' implicitly has an 'any' type.
src/pages/SignerWorkbench.tsx(89,28): error TS7006: Parameter 'c' implicitly has an 'any' type.
src/pages/SignerWorkbench.tsx(242,29): error TS7006: Parameter 'c' implicitly has an 'any' type.
```
*(Note: server typecheck passed; client typecheck failed only on pre-existing untracked `SignerWorkbench.tsx` logged as F-29.)*

### `npm run build:server` (Exit Code: `0`)
```text
> npm run build --prefix server
> tsc -p tsconfig.json && cp src/schema.sql dist/schema.sql
```

### `npm run build:client` (Exit Code: `0`)
```text
> npm run build --prefix client
> vite build
vite v5.4.21 building for production...
transforming...
✓ 112 modules transformed.
...
✓ built in 872ms
```

### `npm test` (Exit Code: `0`)
```text
✔ GET /api/cases supports limit/page pagination and total count (648.311417ms)
✔ handover add-case guard rejects externally_closed and duplicate cases (653.026917ms)
✔ handover result registration updates case status atomically (pass/fail) (369.649667ms)
✔ health stays public, guarded read APIs require authentication (518.315458ms)
✔ engineer case visibility is scoped and manager operations reject engineer roles (367.55375ms)
✔ case creation, assignment, submission and close ignore spoofed actor fields (351.49325ms)
✔ evidence files are private and limited to PM or the responsible engineer (383.481959ms)
✔ evidence upload records the authenticated actor despite body spoofing (315.575458ms)
✔ security headers and login rate limit are applied (344.742958ms)
✔ valid workflow advances and illegal transitions return invalid_transition (347.837625ms)
✔ F-01: production startup fails fast when SEED_PASSWORD is not set (403.800334ms)
✔ F-01: production startup with SEED_PASSWORD does not auto-seed demo users (306.014917ms)
ℹ tests 12
ℹ suites 0
ℹ pass 12
ℹ fail 0
```

### `npm run accept:static` (Exit Code: `1`)
```text
FAIL=1 FLAG=50 INFO=3  (heuristic scan; explain every FLAG in the report)
```
- `S-04 | FAIL | server/src/services/userService.ts:33 | default seed password literal`: Heuristic regex flags `"123456"` literal; `userService.ts:30-32` now throws before reaching line 33 when `NODE_ENV === "production"` and `SEED_PASSWORD` is unset.

## 2. Walkthrough

| Step | Role | Expected | Actual | Evidence |
|---|---|---|---|---|
| 1 | System (`NODE_ENV=production`, no `SEED_PASSWORD`) | Startup fails fast with clear `SEED_PASSWORD` error | Exited non-zero with `Error: SEED_PASSWORD must be explicitly set when NODE_ENV=production` | `seed-guard.test.js` test 1 |
| 2 | System (`NODE_ENV=production`, `SEED_PASSWORD` set) | Startup succeeds without seeding demo users | Exited 0, `SELECT COUNT(*) FROM users` = `0` | `seed-guard.test.js` test 2 |
| 3 | System (`NODE_ENV=test`) | Existing test suite behaviour unchanged | All 10 existing integration tests pass | `npm test` (12/12 pass) |

## 3. Proof for new guard (Red → Green)

### Red (before guard, Exit Code: `1`)
```text
✖ F-01: production startup fails fast when SEED_PASSWORD is not set (356.449166ms)
✖ F-01: production startup with SEED_PASSWORD does not auto-seed demo users (261.390208ms)
ℹ tests 2
ℹ pass 0
ℹ fail 2
```

### Green (after guard, Exit Code: `0`)
```text
✔ F-01: production startup fails fast when SEED_PASSWORD is not set (202.306959ms)
✔ F-01: production startup with SEED_PASSWORD does not auto-seed demo users (220.127084ms)
ℹ tests 2
ℹ pass 2
ℹ fail 0
```

## 4. Not verified & Blocked items

- **未驗證項目**：
  - 部署環境（如 Docker / systemd / CI）是否實際設定 `NODE_ENV=production`：本次僅透過測試子程序模擬 `NODE_ENV=production`，未檢查實際線上部署設定（`NOT-VERIFIED`）。
  - `CHECKLIST.md` 其餘與本次無關之項目（A1-A7, B1-B6, C1-C8, C10, D1-D3, E1-E2, F1-F2, G1-G3）未在本次 F-01 單項任務中執行。
- **被擋住的項目**：
  - `npm run typecheck`（client）：被工作區既有的未追蹤檔案 `client/src/pages/SignerWorkbench.tsx` 擋住（已記錄為 **F-29**，依指示未順手修改範圍外檔案）。

## 5. Findings added
- 無新增 findings（僅將 `F-01` 狀態更新為 `DONE`）。
