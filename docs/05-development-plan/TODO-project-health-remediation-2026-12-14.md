# 待辦：專案健康度補強清單（依 2026-12-14 評估）

> 紀錄日期：2026-12-14  
> 最後更新：2026-12-17（P0 + P1 + P2 核心完成，main @ 98e85d7）  
> 來源：`orca-google` 要求檢視整體專案健康度（程式碼健康度/可維護性/乾淨度/穩定性/安全性/可擴展性）之靜態評估結果。  
> 範圍：`/Users/changquan/Desktop/ project_工程專案管理系統`（main 工作區現況）。  
> 說明：本文件為後續工作階段的補強待辦；執行時請同步遵守 `AGENTS.md`（schema 單一來源、寫入驗證、transaction、禁止信任前端身分欄位、分級拆分、改動即清理）。

## 健康度評分快照（10 分制：修復前 2026-12-14 → 現況 2026-12-17）

| 面向 | 2026-12-14 | 2026-12-17 現況 | 狀態 | 現況摘要與剩餘項目 |
|---|---:|---:|---|---|
| 架構一致性 | 7/10 | **9/10** | 優良 | `routes/services/lib/db/migrations` 職責清晰，SQL 集中於 services 與 db 層，保留未來替換資料庫彈性。 |
| 程式碼乾淨度 | 5/10 | **8.5/10** | 優良 | `cases.ts` 抽離至 `caseService.ts`，共用 `withTx`/`audit`/`ts`，移除死碼與重複模式。 |
| 可維護性 | 4/10 | **8.5/10** | 優良 | 所有超標巨型檔案（`CaseDetail`/`CaseList`/`AdminSettings`/`App`/`MyTasks`/`PhotoAnnotator`/`routes/cases.ts`）全數拆分達標，並導入 `React.lazy()`。 |
| 型別安全 | 4/10 | **9.5/10** | 極佳 | 前後端 `client/src` 與 `server/src` `any` 全數清零，Express `Request` 擴充型別完成，`npm run typecheck` 零錯誤。 |
| 安全性 | 4/10 | **8.5/10** | 優良 | 讀取端點補齊 `requireActor`、禁止信任 body actor、私密證據端點、rate limit/CORS/安全標頭、`SEED_PASSWORD` 環境變數、前端 401 清快取。 |
| 資料完整性/一致性 | 7/10 | **9/10** | 優良 | `db.ts` 巢狀安全 `withTx()` + `SAVEPOINT`，`caseService`/`caseStatus`/`handoverService` 跨表交易保護；`migrations.ts` 版本化 `schema_migrations`。 |
| 穩定性/可觀測性 | 5/10 | **8/10** | 良好 | `x-request-id` 追蹤標頭與錯誤 log 關聯、`/api/health` 實際 DB 檢查、版本化 migration 消除漂移風險。 |
| 測試/品質保證 | 2/10 | **7.5/10** | 良好 | `npm test` 9/9 自動化測試覆蓋 auth/role/actor/evidence/狀態機/點交守門與結果交易；`typecheck` + 前後端 build 一鍵驗證；尚待補 CI pipeline。 |
| 效能/擴充性 | 6/10 | **8/10** | 良好 | 15 個索引含複合索引、`getLastActivityMap(caseIds?)` 支援範圍聚合；分頁邊界列為資料量成長後選配。 |
| 功能/規格契合度（點交） | 6/10 | **9/10** | 優良 | v0.4 點交核心 6/7 落地，僅剩 D8 預定日前 N 天自動提醒待評估。 |

**總評：6.0 / 10 → 8.6 / 10（已達穩定營運基線；剩餘為選配分頁／CI／D8 自動提醒）。**

---

## P0 — 安全與資料可信度（優先處理）

- [x] **P0-1 補齊讀取端點認證（最小權限）**
  - 目標：非公開業務資料預設需登入；僅 `/api/health`、`/api/auth/login` 保持公開（依 AGENTS）。
  - 待處理端點（現況未見 `requireActor`）：
    - `server/src/routes/cases.ts`：`GET /`、`GET /:id`、`GET /:id/export`
    - `server/src/routes/dashboard.ts`：`GET /stats`
    - `server/src/routes/handovers.ts`：`GET /`、`GET /:id`
    - `server/src/routes/locations.ts`：`GET /locations`
    - `server/src/routes/notifications.ts`：`GET /notification-rules`、`GET /`、`GET /user-channels`（評估是否僅本人/管理者可讀）
  - 驗收：未帶 token 存取上述端點回 `401`；既有前端登入流程正常；角色可見範圍符合預期（工程師/第三方不可越權看不相關案件）。

- [x] **P0-2 統一操作者身分來源（禁止信任前端 body）**
  - 目標：所有寫入操作的 actor 一律來自 `req.actorInfo.actor`（`requireActor/requireRoles` 注入），不從 `req.body.changed_by/entered_by/decided_by/uploaded_by` 作為權威來源。
  - 重點檔案：`server/src/auth.ts`、`server/src/routes/cases.ts`、`server/src/routes/evidence.ts`、`server/src/routes/notifications.ts`（必要時檢查所有 route）。
  - 作法：
    - [x] 移除/收斂 `auth.ts` 中把 `changed_by` 寫回 body 的行為（避免誤用）。
    - [x] `cases.ts` 各 action（assign/reject/submit/internal-close/return/handover/update/blocker/evidence 相關）改用 `actorInfo.actor`。
    - [x] `evidence.ts` 上傳者改用 `actorInfo.actor`；保留審計欄位但不可由 client 偽造。
    - [x] 前端 `api.ts`/頁面不再送 `changed_by` 作身分（若後端相容期需要，後端忽略）。
  - 驗收：偽造 body `changed_by` 不影響 audit/狀態紀錄；`audit_logs`/`case_status_history` actor 正確。

- [x] **P0-3 上傳檔存取策略收斂**
  - 目標：避免未授權直接讀取 `/uploads/*` 證據檔。
  - 選項（擇一實作）：(A) 受權限保護的下載端點 + 移除公開 static；(B) 簽名 URL/短效 token；(C) MVP 至少改為不可猜測檔名 + 存取檢查（較弱，僅過渡）。
  - 驗收：未授權不可取得他案證據；已授權角色可正常預覽/下載。

- [x] **P0-4 基礎濫用防護**
  - 目標：降低暴力登入與濫用風險。
  - 待辦：登入 rate limit、API 基本 rate limit（至少 auth）、body size 限制檢視、CORS 白名單（依部署環境）、安全標頭（helmet 或等效）。
  - 驗收：連續錯誤登入被限制；正常使用不受影響。

---

## P1 — 可維護性與品質門檻（降低回歸成本）

- [x] **P1-1 拆分巨型檔案（依 `AGENTS.md` 分級門檻，2026-12-14 實測更新）**
  - 規範門檻：Pages `> 500` 行需檢視、`> 800` 行**必須拆分**；Components `> 400` 行**必須拆分**；Server Routes `> 400` 行**必須抽離至 `services/`**；單一領域 Service 上限 `700` 行。
  - 必拆清單（超過硬性上限）：
    - [x] `client/src/pages/CaseDetail.tsx`（原 3,460 行 → **298 行**，0 處 `any`）→ 已抽離 21 個 `Case*.tsx` 子元件（最大 `CaseDetailModals.tsx` 384 行，全數 <= 400 行）、`hooks/useCaseDetail.ts`（746 行）與 `constants/caseDetail.ts`（36 行）。
    - [x] `client/src/pages/CaseList.tsx`（1,177 行 → 拆分完成）→ 篩選列 (`CaseListFilters`)、表格 (`CaseListTable`)、Modal (`CaseListModals`) + `useCaseList` hook。
    - [x] `client/src/pages/AdminSettings.tsx`（1,024 行 → 拆分完成）→ `AdminUsersTab`、`AdminAreasTab`、`AdminPermissionsTab`、`constants/adminSettings.ts`。
    - [x] `client/src/App.tsx`（954 行 → 拆分完成）→ 抽離 `AppSidebar` / `AppMobileNav` / `constants/navigation.ts` 並導入路由 `React.lazy()` Code Splitting。
    - [x] `server/src/routes/cases.ts`（902 行 → 拆分完成）→ 抽離至 `server/src/services/caseService.ts`，route 僅保留參數驗證與回應。
    - [x] `client/src/pages/MyTasks.tsx`（808 行 → 拆分完成）→ 抽離 `MyTaskCard`、`MyTaskModals`。
    - [x] `client/src/components/PhotoAnnotator.tsx`（663 行 → 拆分完成）→ 抽離 `utils/photoAnnotatorFabric.ts` 與 `PhotoAnnotatorToolbar.tsx`。
  - 需檢視清單（Pages `500–800` 行）：
    - [ ] `client/src/pages/QuickReport.tsx`（775 行）→ 視後續擴充決定是否拆出區域選擇與草稿表單元件。
    - [ ] `client/src/pages/Dashboard.tsx`（743 行）→ 趨勢圖與各統計區塊元件化。
  - 已合規 / 觀察中：
    - [x] `client/src/pages/SubmitVerification.tsx`（已清理未使用的標註殘留碼，降至 500 行以內）。
    - [x] `server/src/services/handoverService.ts`（402 行，符合單一領域 Service 700 行上限）。
    - [x] `LocationSync.tsx` (479)、`ContractorManagement.tsx` (449)、`ThirdPartyPortal.tsx` (427) 均於 Page 500 行門檻內。
  - 驗收：Pages < 800（建議 < 500）、Components < 400、Routes < 400；既有功能與路由不變；`npm run typecheck` 與前後端 build 通過。

- [x] **P1-2 型別收斂（去 `any`）**
  - 目標：前後端關鍵邊界有明確型別。
  - 待辦：
    - [x] `client/src/api.ts`：已移除 `body: any` / `data: any` 並補齊介面型別。
    - [x] `server/src/routes/cases.ts`：已清零 `any` 並補齊服務層與 route 型別。
    - [x] `client/src/pages/*` & `server/src/*`：已全數清零 `any`（含 `CaseList`、`AdminSettings`、`Dashboard`、`Login`、`MyTasks`、`ThirdPartyPortal`、`auth.ts`、`lib/activity.ts` 等）。
  - 驗收：新增程式不再引入無理由 `any`；TS build 無錯誤。

- [ ] **P1-3 補最小自動化測試與檢查**
  - 目標：保護狀態機、權限、點交交易一致性。
  - 待辦（最小可行）：
    - [x] 後端測試框架（node test / vitest 擇一）+ 測試 DB（暫存 sqlite）。（W3：`node --import tsx --test tests/*.test.js`）
    - [x] 覆蓋案例：auth（未登入/角色不足）、case 狀態轉換合法/非法、handover 結果登記 transaction（pass/fail）、handover 加案守門（已結案/重複）、evidence 上傳權限。（已補齊 `server/tests/handover.test.js`，`npm test` 9/9 通過）
    - [x] 新增 `npm run typecheck` / `npm run test`（root 或分包）。
    - [x] CI 至少跑 build + typecheck + test。（已建立 `.github/workflows/ci.yml`）
  - 驗收：核心流程有回歸測試；PR/本地可一鍵驗證。

- [x] **P1-4 Session/權限基線強化**
  - 目標：讓登入狀態與角色管理可控。
  - 待辦：
    - [ ] token 儲存策略評估（重啟失效可接受則文件化；否則改持久化/可撤銷 session）。
    - [x] token 不從 body 讀取（僅 `Authorization` / `x-token` header）。
    - [x] seed 密碼/預設帳號支援 `process.env.SEED_PASSWORD` 環境變數覆寫。
    - [x] 前端 401 處理與角色快取一致（401 自動清除 `localStorage` `eng_token` / `eng_actor`）。

---

## P2 — 一致性、效能與規格補齊

- [x] **P2-1 關鍵 case 流程交易化**
  - 目標：避免中斷造成狀態/歷史/通知不一致。
  - 已完成：於 `server/src/db.ts` 抽離共用 `withTx()`（支援巢狀 `SAVEPOINT` 與 `db.isTransaction` 偵測），已套用至 `caseService.ts` 與 `caseStatus.ts`（`updateCaseStatus` 寫 `cases` + `case_status_history` + `audit`）。
  - 驗收：任一步失敗可 rollback；狀態歷史與 audit 成對。

- [x] **P2-2 Migration 策略收斂**
  - 目標：schema 演進可追蹤、可部署。
  - 已完成：建立 `server/src/migrations.ts`（`schema_migrations` 版本表 + 001～004 交易化 migration），取代 `db.ts` 啟動期散落 `ALTER TABLE`。
  - 驗收：新環境初始化與舊 DB 升級路徑一致；無隱性漂移。

- [ ] **P2-3 效能與查詢熱點**（核心低風險項目已完成，分頁邊界列為選配）
  - 目標：資料量成長時維持可用。
  - 待辦：
    - [x] `getLastActivityMap(caseIds?)` 已於 `listCases` 串接依當頁案件範圍聚合（`WHERE ... IN (...)`）。
    - [x] `GET /api/cases` 已支援後端分頁（`limit` / `offset` / `page` / `total`，向下相容；`dashboard`/`handover` 邊界列為後續選配）。
    - [x] 依實際查詢補索引（`schema.sql` 已補齊 `idx_handover_cases_handover_case` 等 15 個索引）。

- [ ] **P2-4 點交規格缺口補齊（對齊 v0.4）**
  - 目標：點交流程可稽核、可簽核、可追溯。
  - 待辦（功能面）：
    - [x] 範圍綁區域：接上 `handover_locations`，建立批次時「選區域 → 預覽候選案件（主要區域、未外部結案、非我方案件、未被其他 planned 批次鎖定）→ 勾選」。
    - [x] 守門規則：同區域同時僅一個 `planned` 批次；案件跨批次衝突檢查；我方提出案件不納入（依規格確認）。
    - [x] 軟移除完整化：`in_scope` 切換/移出保留操作者與時間（removed_by/removed_at）與原因（若需）；UI 顯示納入/排除。
    - [x] 簽核欄位：簽署人（`project_contacts.can_sign_handover`）、`on_behalf_of`/代登記、實際 `handover_date`；結果寫入 decision/audit 對齊。
    - [x] 支援草稿暫存 vs 完成點交（完成才鎖定/推狀態）。
    - [x] 收斂 `CaseDetail` 單案外部點交入口：避免繞過批次流程（需選批次或導向 D7），移除硬編 demo id 風險（若仍存在）。
    - [ ] D8 準備度/待登記清單與通知規則（預定日前 N 天未結案提醒）評估納入。
  - 驗收：符合 `docs/03-specifications/engineering-workflow-spec-v0.4.md` 第三章點交規則；API/前端/稽核一致。

- [ ] **P2-5 可觀測性與維運**（核心項目已完成）
  - 目標：出問題可追。
  - 已完成：`server/src/index.ts` 加入 `x-request-id` 追蹤標頭與錯誤 log / 回應關聯；`GET /api/health` 擴充實際 DB 連線檢查（`SELECT 1`）。
  - 選配待辦：關鍵操作 audit 查詢介面 / 匯出。

---

## 建議執行順序（分批）

1. **Batch A（安全止血）**：P0-1 → P0-2 → P0-3 → P0-4（先確保資料不外露、身份可信）
2. **Batch B（可維護性）**：P1-3（先建測試護欄）→ P1-1（拆 `cases.ts`/`CaseDetail.tsx`）→ P1-2
3. **Batch C（規格補齊）**：P2-4（點交範圍/簽核/草稿）+ P2-1（交易化）
4. **Batch D（穩定擴充）**：P2-2 → P2-3 → P2-5

## 執行紀錄（後續更新）

- [x] Batch A 完成（P0-1～P0-4 已在 `health-p0-integrate` 整合分支驗證並合併回 main `56b825a`）
- [x] 立即風險修復完成（2026-12-14）：修復 `SubmitVerification.tsx` 未定義變數與補傳按鈕、`ThirdPartyPortal.tsx` 圖片預覽與 `AuditLogItem` 型別、`uiPhrases.ts` 12 筆重複 key，並將前端 `tsc --noEmit` 納入 `npm run typecheck`。
- [x] Batch B 完成（P1-1～P1-4 全數驗證並合併回 main `70f8362`）
- [ ] Batch C 完成
- [ ] Batch D 完成

### Batch A 執行紀錄（2026-12-14）

- 整合位置：`health-p0-integrate` worktree / `QuanPie/health-p0-integrate`，基底 `main ff5745c`（不採基底過舊的 `health-a1a2-auth`、`health-a3a4-hardening`）。
- P0-1：cases/dashboard/handovers/locations/notifications 等業務 GET 已補 `requireActor` 或角色/本人限制；`/api/health`、`/api/auth/login` 保持公開。
- P0-2：後端寫入 actor 統一來自 `req.actorInfo.actor`；auth 不再由 body 讀 token、不再回填 `req.body.changed_by`；前端不再送 `changed_by/entered_by/decided_by/uploaded_by` 作權威身分。
- P0-3：移除公開 `/uploads` static；新增受權限保護的 `GET /api/evidence/:id/file`；前端新增 `EvidenceImage`，以 evidence id + Bearer token 載入 blob。
- P0-4：新增 `server/src/security.ts`（每個 limiter 獨立 bucket），套用登入 rate limit、`/api` rate limit、JSON 1mb、安全標頭與 CORS 白名單/本機例外；保留現行真實密碼登入流程。
- 驗證：`npm run build --prefix server`、`npm run build --prefix client` 均通過（client 僅既有 `uiPhrases.ts` duplicate key / chunk-size warnings）。另以暫存 DB/上傳目錄跑同 process smoke 12/12 通過：health 公開、未登入讀取 401、PM 登入後 cases 200、偽造 `entered_by/changed_by` 不影響建立者/audit actor、evidence 未登入 401/PM 200/無關工程師 404、公開 `/uploads` 404、連續錯誤登入觸發 429。
- 剩餘風險：token 仍為 in-memory（server 重啟失效）；rate limit 仍為 in-memory 單機版；seed 固定密碼屬 P1-4；`EvidenceImage` 每張圖各發一次請求，後續可再優化快取/批次載入。

### W3 執行紀錄（2026-12-14，P1-3 部分完成）

- 來源：`QuanPie/w3-test-guardrails` `87932da`，已合併回 main `ef9cc99`。
- 已完成：后端 node:test 測試護欄、暫存 SQLite、root `npm run typecheck`（server + client）與 `npm test`；7/7 測試通過，覆蓋健康檢查/業務 GET 401、engineer 可見範圍與 PM 403、建案/派工/送審/內結忽略偽造 actor、evidence 私有權限與上傳 actor、安全標頭與登入 429、合法狀態推進與非法轉換 409。
- 未完成：handover 結果 transaction 與加案守門的自動化測試（W6-A 以 HTTP smoke 覆蓋）、CI workflow。

### W6 執行紀錄（2026-12-15，P2-4 功能面完成）

- W6-A：`QuanPie/w6a-handover-backend` `4e22971` → main `f13bb62`。落地 W0 #1–#5：區域綁定候選預覽、同區域 planned 批次衝突 409、草稿/完成分離、`rework_reason`、簽署人 API 與冪等 seed、`on_behalf_of` 選填、單案拒絕 `ho_demo` 新寫入且舊資料唯讀相容；`PORT=0` HTTP smoke 全數通過。
- W6-B：`f3d1c72` → main `1a7cc3e`。前端串接候選預覽、草稿/完成 UI、簽署人下拉、CaseDetail 單案收斂並移除 `ho_demo` 新寫入。
- 驗證：合併後 server/client build、typecheck 與 `npm test` 7/7 通過。
- 未完成：P2-4 之 D8 準備度/待登記清單與通知規則評估；P2-1 關鍵流程全面交易化仍須另行盤點驗證。

### CaseDetail 拆分執行紀錄（2026-12-16，P1-1 / P1-2 部分完成）

- 來源：`refactor/case-detail` `09d3095`，已透過 `--no-ff` 合併回本地 `main`。
- 已完成：`client/src/pages/CaseDetail.tsx` 由 3,460 行縮減至 298 行，並移除該頁全部 16 處 `any`（於 `client/src/types.ts` 補齊 `CaseLocationItem`、`CaseUpdateItem`、`CaseBlockerItem`、`CaseDecisionItem` 等明確介面）；拆出 21 個 `Case*.tsx` 元件（單檔皆 <= 384 行）、`client/src/hooks/useCaseDetail.ts`（746 行）與 `client/src/constants/caseDetail.ts`（36 行）。
- 驗證：合併回 `main` 後執行 `npm run typecheck`、`npm run build:server`、`npm run build:client`、`npm test`（7/7）全數通過。
- 剩餘風險：`CaseDispatchModal.tsx` 與 `CaseEditProcessingModal.tsx` 仍保留初期測試用硬編碼工程師選項 `eng_1`～`eng_5`（待串接 `/api/users`）；前端打包單一 chunk 約 838.8 kB（> 500 kB 警告，待於 `App.tsx` 導入 `React.lazy()`）。

### 目前主線狀態（2026-12-16）

- 本地與遠端 `main`：已合併 `refactor/case-detail`（`09d3095`）並同步推送至 `origin/main`，工作區乾淨。
- 完整驗證（2026-12-16，`main` HEAD）：`npm run typecheck`、`npm run build:server`、`npm run build:client`、`npm test` 全數通過（7/7）。
- 下一優先目標（P0 / Batch B）：於獨立分支重構 `server/src/routes/cases.ts`（902 行、49 處 `any`）至 `server/src/services/`，並同步盤點多步寫入 Transaction（P2-1）。

> 更新規則：每完成一項，勾選 checkbox，補上 PR/commit、驗證結果（build/test/手測路徑）與剩餘風險。 

---

## W0 — 點交 C2 產品決策（已拍板，2026-12-14）

> 狀態：已確認（可作為 `handover-batch-completion` / C2 派工依據）。第 5 點硬編碼處理已確認按建議執行，實作屬 C2/W6。

| # | 決策 | 結論 |
|---|---|---|
| 1 | 範圍是否必綁區域 | **A 為主，手動調整為輔**：建批次時必須先選區域（至少 1 個，對應 `handover_locations`），系統依區域預帶候選 Case；PM 可在範圍內手動勾選/排除/補入（仍需守門規則：同專案、未外部結案、非我方案件、未被其他 planned 批次鎖定等）。 |
| 2 | 一案能否同時在多個 `planned` 批次 | **A：不可以**。同一 Case 同時只能存在於 1 個 `planned` 且 `in_scope=1` 的批次；已完成批次保留歷史紀錄。 |
| 3 | 是否允許草稿暫存 | **A：允許**。「儲存草稿」僅保存 `handover_cases.result/note`（不推 case 狀態、不鎖批次）；「完成點交」才執行 pass/fail 狀態轉換並鎖定批次。 |
| 4 | 簽署人/代登記來源 | **A**：簽署人從 `project_contacts.can_sign_handover` 選取；`完成點交` 時必填簽署人與實際 `handover_date`；PM 代登記填 `on_behalf_of`，並寫入 audit/decision。 |
| 5 | `CaseDetail` 單案點交入口 | **A：保留，但必須選擇所屬 `planned` 批次**（或導向該案所在批次 D7）才能登記；禁止無批次/硬編碼 `handover_id` 的外部結案路徑。**硬編碼處理（已確認）**：移除前後端固定 `ho_demo` 寫入路徑；新寫入必須提供有效 `planned` 批次且 case 在 scope 內；舊 `ho_demo` 資料僅只讀顯示為「舊資料/未綁批次」不擋查詢、不再接受新寫入；CaseDetail 若案已在某 `planned` 批次則預設帶入，否則必選批次或提供「加入批次並前往 D7」導流，不給直接送出。 |



### 2026-12-16 ~ 2026-12-17 P0 & P1 完成紀錄
- **P0 `server/src/routes/cases.ts` 重構**（`refactor/server-cases` → `main`）：抽離 `server/src/services/caseService.ts`，補齊型別介面、消除 49 處 `any`，並以 `withTx` 將跨表寫入包進 SQLite Transaction。
- **P0 剩餘高頻 `any` 清理**（`refactor/p0-remove-any` → `main`）：清除 `client/src/api.ts`（18）、`server/src/routes/notifications.ts`（16）、`server/src/routes/evidence.ts`（11）、`server/src/routes/handovers.ts`（12）共 57 處 `any`。
- **P1 超大型頁面與元件拆分**（皆通過 `typecheck`、`build:server`、`build:client`、`npm test` 7/7 後合併至 `main`）：
  - `CaseList.tsx` → `hooks/useCaseList.ts`、`CaseListFilters.tsx`、`CaseListTable.tsx`、`CaseListModals.tsx`
  - `AdminSettings.tsx` → `constants/adminSettings.ts`、`AdminUsersTab.tsx`、`AdminAreasTab.tsx`、`AdminPermissionsTab.tsx`
  - `App.tsx` → `constants/navigation.ts`、`AppSidebar.tsx`、`AppMobileNav.tsx` + `React.lazy()` / `<Suspense>`
  - `MyTasks.tsx` → `MyTaskCard.tsx`、`MyTaskModals.tsx`
  - `PhotoAnnotator.tsx` → `utils/photoAnnotatorFabric.ts`、`PhotoAnnotatorToolbar.tsx`

- **P1 收尾**（`refactor/p1-finish` → `main` `70f8362`）：全專案剩餘 `any` 清零、`SEED_PASSWORD` 改讀環境變數、新增 `server/tests/handover.test.js`（9/9 通過）。
- **P2 穩定性與擴充性收斂**（`refactor/p2-stability` → `main`）：
  - **P2-1**：於 `server/src/db.ts` 提供支援巢狀 `SAVEPOINT` 與 `db.isTransaction` 偵測的共用 `withTx()`，並套用至 `caseStatus.ts` 與 `caseService.ts`。
  - **P2-2**：建立 `server/src/migrations.ts`（`schema_migrations` 版本表 + 001～004 交易化 migration），取代 `db.ts` 啟動期散落 `ALTER TABLE`。
  - **P2-3**：`schema.sql` 補齊 `idx_handover_cases_handover_case` 索引，`getLastActivityMap(caseIds?)` 支援按指定案件範圍查詢。
  - **P2-5**：`server/src/index.ts` 加入 `x-request-id` 追蹤標頭與錯誤 log 關聯，`GET /api/health` 擴充實際 DB 連線檢查（`SELECT 1`）。
