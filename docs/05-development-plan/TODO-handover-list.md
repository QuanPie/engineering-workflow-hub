# 待辦規劃：點交清單與點交批次工作流（Handover）

> 建立日期：2026-12-12（v2：對照規格書 v0.4 修正邏輯漏洞；v3：2026-12-12 決策已確認）
> 狀態：**決策已確認，列入待辦，待排程動工**（見第七節決策紀錄、第八節待辦清單）
> 依據：`docs/03-specifications/engineering-workflow-spec-v0.4.md`（二章 Schema、四章「點交範圍可手動調整」「點交與結案後問題」、五章權限）

---

## 零、專案目前狀態（2026-12-12 檢查）

| 項目 | 狀態 |
| :--- | :--- |
| 最新 commit | `aa3b9a9 feat: add admin Experiment Lab pages for MCP/LLM and AI dispatch` |
| 未 commit 變更 | `client/src/api.ts`、`client/src/pages/CaseDetail.tsx`、`client/src/pages/CaseList.tsx`、`client/src/uiPhrases.ts`、`server/src/routes/cases.ts`、`server/src/routes/handovers.ts`（+563 / −25，前次點交批次新增／編輯／刪除／篩選工作）；本文件為 untracked |
| `npm run build:server` | 通過 |
| `npm run build:client` | 通過（僅既有 `uiPhrases.ts` 重複 key 警告與 chunk > 500 kB 警告） |
| 檔案行數 | `CaseList.tsx` 998 行、`CaseDetail.tsx` 3,382 行、`Handovers.tsx` 472 行、`routes/cases.ts` 824 行 —— 皆已超過 `AGENTS.md` 400 行上限 |

> [!IMPORTANT]
> 建議動工前先將上述未 commit 的點交批次變更 commit，作為重構基準點。

---

## 一、現況盤點（已實作的點交元件與 API）

| 層級 | 檔案 | 目前職責 |
| :--- | :--- | :--- |
| Schema | `server/src/schema.sql` | `handovers`、`handover_locations`（未使用）、`handover_cases`、`handover_assignees`（規格書外的擴充） |
| 後端 | `server/src/routes/handovers.ts` | `GET /`、`GET /:id`、`POST /`、`PATCH /:id`、`DELETE /:id`、`POST /:id/cases`、`POST /:id/assignees`、`POST /:id/result` |
| 後端 | `server/src/routes/cases.ts` | `GET /api/cases` 附 `handover_ids`/`handover_names`；`POST /api/cases/:id/handover` 單案點交 |
| 後端 | `server/src/routes/dashboard.ts` | `pending_handover_results`（預定日已到的 planned 批次數）、`handovers` 準備度 |
| 前端 | `client/src/pages/Handovers.tsx` | `/handovers` 獨立頁（側邊欄無入口） |
| 前端 | `client/src/pages/CaseList.tsx` | 新增批次、批次篩選、批次欄位、加入批次 |
| 前端 | `client/src/pages/CaseDetail.tsx` | 單案點交彈窗、「編輯點交批次」管理彈窗（使用者前次指定放在原「匯出範本」位置） |
| 前端 | `client/src/pages/Dashboard.tsx` | 「預定點交待登記」「區域點交準備度」 |
| 前端 | `client/src/api.ts` | 點交相關 API wrapper（型別多為 `any`） |

---

## 二、規格書 vs. 現況：核心問題清單

### A. 違反規格書的資料規則（最高優先）

| # | 規格書規則 | 現況問題 |
| :-- | :--- | :--- |
| A1 | 「點交通過只記一處（`handover_cases`）」 | `POST /api/cases/:id/handover` 通過時**完全不寫 `handover_cases`**，前端還硬編碼 `handover_id: "ho_demo"`。外部結案可以不經任何批次發生，批次統計與「點交一次通過率」失真 |
| A2 | 「一個 Case 只在一個批次外部結案」「一個區域同一時間只屬於一個預定批次」 | `POST /:id/cases` 用 `INSERT OR IGNORE`，同一案件可同時掛在多個 planned 批次 |
| A3 | 「點交範圍只列已內部結案／未外部結案的 Case」「提出方為我方的 Case（內部終態）不納入點交範圍」 | 加入案件時不檢查狀態：`merged`、`voided`、`externally_closed`、內部終態案件都能加入 |
| A4 | 「區域或 Case 從批次移出採軟移除」 | 沒有移出 API；`DELETE /:id` 直接硬刪 `handover_cases`／`handover_assignees` |
| A5 | 「已完成的批次不可改」 | `PATCH`、`POST /:id/cases`、`POST /:id/assignees`、`POST /:id/result` 皆未檢查 `status = 'completed'` |
| A6 | 「未過 → 修正、內部結案、**下次點交建新批次**」 | `POST /:id/result` 送出後無條件設 `completed`；但若改成「全部 pass 才 completed」（v1 規劃），未過案件會讓批次永遠無法完成，與規格衝突 |
| A7 | 「點交登記必填：每個 Case 的結果、簽署人」 | `POST /:id/result` 不收簽署人；`Handovers.tsx` 預設全部 `pass` |
| A8 | 「預定日變更留 audit」「點交範圍調整寫入 Audit」 | `PATCH` 的 audit 只記 name 新舊值，不記 `planned_date`；加入案件只記「件數」，不記哪些案件 |
| A9 | `case_decisions.handover_case_id`「外部退回時指向點交紀錄」；評分需 `attributed_party_id` | `handover_cases` 是複合主鍵、無 `id` 可指向；`POST /:id/result` 未過時不寫 `rework_reason`／`attributed_party_id`；`source` 一處寫 `'external'`、一處寫 `'external_handover'` |
| A10 | 刪除批次不可破壞稽核鏈 | `DELETE /:id` 只擋「已有 pass」；若批次有 `fail` 結果，硬刪後 `case_decisions.handover_case_id` 變成懸空指標 |

### B. 違反 `AGENTS.md` 的實作問題
- `POST /api/cases/:id/handover` 從 `req.body.decided_by`／`changed_by` 取操作者，且多表寫入未包 Transaction。
- `POST /:id/result` 直接 `UPDATE cases SET status`，與 `cases.ts` 的 `updateStatus()` 是兩套狀態轉換邏輯。
- `POST /:id/result` 迴圈內逐筆 `SELECT status`（N+1）。
- `client/src/api.ts` 點交 API 型別為 `any`；`Handovers.tsx` 硬編碼 `ENGINEERS`。

### C. 入口與 UX 問題
- `/handovers` 獨立頁無側邊欄入口，功能與 `CaseList.tsx` 重疊。
- `CaseList.tsx` 選定批次後看不到批次摘要（預定日、狀態、準備度、指派工程師），也無法移出案件或登記結果；URL 不同步 `?handoverId=`。
- `CaseDetail.tsx` 看不到案件所屬批次；單案點交無法選擇批次。
- `Dashboard.tsx` 的「預定點交待登記」連往 `/cases?status=internally_closed`，未對準批次；準備度卡片不可點擊。

---

## 三、v1 規劃本身的邏輯漏洞與修正（Review 紀錄）

| # | v1 規劃寫法 | 漏洞 | v2 修正 |
| :-- | :--- | :--- | :--- |
| R1 | 單案點交「若無所屬批次則傳 `null`，允許獨立外部點交」 | 違反 A1「點交通過只記一處」，等於保留目前的漏洞 | **外部結案一律經由批次**：單案點交必須指定案件所屬的 planned 批次；案件不在任何批次時，彈窗提供「加入既有批次／快速建立批次」後才能登記 |
| R2 | 「全部 `in_scope` 案件皆 `pass` 才將批次設為 `completed`」 | 規格書規定未過案件「下次點交建新批次」，因此批次會因未過案件永遠停在 planned，且「已完成不可改」無法生效 | **批次完成 = 所有 `in_scope = 1` 案件都已有結果（pass 或 fail）**。未過案件保留 `result = 'fail'` 作為歷史，案件退回 Processing，之後須加入新批次 |
| R3 | 待決策「案件可否同時屬於多個進行中批次」 | 規格書已有答案，不應列為待決策 | 定為規則：**同一案件同時只能在一個 planned 批次的 `in_scope = 1` 範圍內**；已完成批次中的 fail 紀錄可與新批次並存 |
| R4 | Phase 2 就移除 `/handovers` 路由 | `Handovers.tsx` 是目前唯一能「批次登記點交結果」的 UI，Phase 3 替代品完成前移除會造成功能空窗 | 移除 `Handovers.tsx` 改到 **Phase 3 最後一步**，確認 CaseList 已可完整登記結果後才刪 |
| R5 | Phase 4 移除 `CaseDetail.tsx` 的「編輯點交批次」按鈕 | 該按鈕是使用者前次明確要求放在原「匯出範本」位置，規劃不應擅自移除 | 依 D2 決議**保留**，並在彈窗中可將本案加入既存的 planned 批次 |
| R6 | 移出 API 僅擋 `result = 'pass'` | 有 `fail` 結果的紀錄移出／刪除會破壞 `case_decisions.handover_case_id` 稽核鏈；已完成批次也不該改 | **有任何 `result` 的紀錄不可移出**；`completed` 批次不可移出、不可加入、不可改名改日期、不可刪除 |
| R7 | `DELETE /:id` 維持硬刪 | 違反 A4 軟移除精神 | 僅允許刪除「planned 且無任何結果」的批次；其 `handover_cases` 改為軟移除（見 Schema 變更），批次本體標記 `status = 'cancelled'` 而非真刪 |
| R8 | `case_decisions.handover_case_id` 未定義指向什麼 | `handover_cases` 無單一主鍵，欄位語意不明 | 明定：`handover_case_id` 存 **`handover_id`**（與 `case_decisions.case_id` 組合即唯一定位一筆 `handover_cases`），在 `schema.sql` 註解記錄 |
| R9 | 簽署人僅前端單案必填 | 批次登記同樣是點交登記，規格要求必填 | 批次登記結果時**簽署人（`on_behalf_of`）必填**，寫入 `handovers.signed_by_person_id`（若有 person）或 audit reason；未過必填 `rework_reason`，`attributed_party_id` 預設帶案件 `responsible_party_id` |
| R10 | 未說明 `handover_locations`（依區域建立預設範圍） | 規格書流程「建立預定點交 → 選區域 → 預設範圍」，v1 完全未交代 | 依 D3 決議 MVP 維持手動挑案件，區域帶入列入後續待辦 |
| R11 | `POST /:id/result` 與 `POST /cases/:id/handover` 各自修 | 兩套狀態轉換邏輯仍會漂移 | 抽出 `server/src/services/handoverService.ts`，兩個端點共用同一個 `recordHandoverResult()`（同時也讓 `routes/cases.ts` 往 400 行靠攏） |

---

## 四、確定的業務規則（v2）

1. **批次狀態**：`planned`（預定中，可調整範圍）→ `completed`（所有 in_scope 案件皆有結果，鎖定）；`cancelled`（PM 取消、無任何結果時才可；批次與範圍紀錄保留，並寫入 `audit_logs`：批次 `cancel_handover` 一筆＋每個被軟移除案件 `remove_case` 各一筆，案件稽核軌跡亦可見「所屬點交批次已取消」）。
2. **加入範圍**：只能加入 `status` 非 `merged`／`voided`／`externally_closed`、非內部終態，且目前不在其他 planned 批次範圍內的案件；違反者回傳 `422` 並列出被拒案件與原因（部分成功時回傳 added / rejected 清單）。
3. **移出範圍**：只能從 planned 批次移出、且該筆尚無 `result`；採軟移除（`in_scope = 0` + `removed_at` / `removed_by`）並逐案寫 audit。
4. **登記結果**：只有 `internally_closed` 的案件可登記；可部分登記；簽署人必填；未過必填原因。
5. **外部結案唯一路徑**：所有 `externally_closed` 轉換都經過 `handoverService.recordHandoverResult()`，必寫 `handover_cases.result`。
6. **完成判定**：每次登記後重算，若 in_scope 案件數 > 0 且皆有結果 → `completed` + `handover_date`。
7. **權限**：建立／編輯／加入／移出／指派／登記皆限 `pm`、`admin`（規格書：建立點交為 PM；點交結果由 PM 代登記）。

---

## 五、建議架構方案

### 方案 A（推薦）：以「Case 清單」為點交工作的單一入口
- `CaseList.tsx` 選定批次（下拉或 `?handoverId=`）時，表格上方顯示 **點交批次摘要橫幅**：名稱、預定日（含距今天數）、狀態、準備度（已內部結案 / 範圍件數）、指派工程師、操作按鈕「編輯批次」「登記點交結果」。
- 勾選列：「加入點交批次」（下拉只列 planned 批次），選定批次時多一個「移出此批次」。
- 「登記點交結果」彈窗：只列可登記（`internally_closed` 且無結果）的案件，每列預設**未選**，簽署人必填，未過必填原因。
- `Dashboard.tsx` 卡片導向 `/cases?handoverId=<id>`。
- Phase 3 完成並驗證後刪除 `Handovers.tsx` 與 `/handovers` 路由（改 `Navigate` 到 `/cases`）。

### 方案 B：保留 `/handovers` 並加入側邊欄
- 點交專屬操作集中於 `/handovers`，`CaseList.tsx` 僅保留篩選與加入。
- 缺點：兩套表格／篩選／狀態顯示需同步維護；挑案仍要回 Case 清單。

---

## 六、分階段實作計畫

### Phase 0：基準點
- Commit 目前未提交的點交批次變更。

### Phase 1：Schema 與後端資料一致性（`schema.sql`、`services/handoverService.ts`、`routes/handovers.ts`、`routes/cases.ts`）
1. `schema.sql`：`handover_cases` 新增 `removed_at`、`removed_by`（對齊 `handover_locations`／`case_locations` 軟移除欄位）；`handovers.status` 註明 `planned | completed | cancelled`；註明 `case_decisions.handover_case_id` 存 `handover_id`；新增 `idx_handovers_status`。欄位補齊沿用 `server/src/db.ts` 既有的 `PRAGMA table_info` 補欄方式（集中於 db 初始化，不在 route 內 ALTER）。
2. 新增 `server/src/services/handoverService.ts`：
   - `assertPlanned(handoverId)`、`addCasesToHandover()`（規則 2，回傳 added/rejected）、`removeCaseFromHandover()`（規則 3）、`recordHandoverResult()`（規則 4～6，單一 Transaction，批次預查狀態避免 N+1，統一 `source = 'external_handover'`，fail 寫 `rework_reason`／`attributed_party_id`／`handover_case_id`，操作者一律 `req.actorInfo.actor`）。
3. `routes/handovers.ts`：
   - `POST /:id/cases` 改用 service、逐案 audit。
   - 新增 `DELETE /:id/cases/:caseId`（軟移除）。
   - `PATCH /:id`：completed 禁改；audit 記 name 與 `planned_date` 新舊值。
   - `DELETE /:id`：僅 planned 且無任何結果時可執行，改為 `status = 'cancelled'` + 軟移除範圍。
   - `POST /:id/assignees`：completed 禁改。
   - `POST /:id/result`：改用 `recordHandoverResult()`，`signer` 必填。
   - `GET /` 與 `GET /:id`、`GET /api/cases` 的 handover 查詢一律加 `removed_at IS NULL`，列表排除 `cancelled`。
4. `routes/cases.ts` 的 `POST /:id/handover`：必填 `handover_id` 且案件須在該 planned 批次範圍內，改呼叫 `recordHandoverResult()`；移除 `req.body.decided_by`／`changed_by`。

### Phase 2：前端型別與 API（`types.ts`、`api.ts`）
- 新增 `HandoverSummary`、`HandoverDetail`、`HandoverCaseRow`、`HandoverResultInput`、`AddHandoverCasesResult`；`Case` 加 `handover_ids`、`handover_names`。
- 移除點交 API 的 `any`；新增 `removeHandoverCase()`；`submitHandoverResult()` 加 `signer`；`handoverCase()` 改明確型別並要求 `handover_id`。

### Phase 3：Case 清單整合與元件拆分
- 新增 `client/src/components/handover/HandoverBatchBanner.tsx`、`HandoverResultModal.tsx`、`HandoverBatchModals.tsx`（新增／編輯／取消批次、加入批次、指派工程師改用動態工程師清單）。
- `CaseList.tsx`：同步 `?handoverId=`、掛載上述元件、勾選列「移出此批次」，並把既有點交彈窗搬出以降低行數。
- 驗證 CaseList 可完整登記結果後，刪除 `Handovers.tsx`、`/handovers` 路由改 `Navigate`，清除無用 import。

### Phase 4：聯動頁面與驗證
- `CaseDetail.tsx`：顯示「所屬點交批次」標籤（連到 `/cases?handoverId=`）；單案點交彈窗帶入所屬 planned 批次，無批次時引導加入；保留「編輯點交批次」按鈕（D2），彈窗改用共用的 `HandoverBatchModals`，並新增「將本案加入既存批次」（下拉只列 planned 批次，套用規則 2 檢核；本案已在某 planned 批次時顯示目前批次並提供移出）。
- `Dashboard.tsx`：準備度列與「預定點交待登記」導向 `/cases?handoverId=`（待登記多筆時導向第一筆到期批次並於橫幅切換）。
- 執行 `npm run build:server`、`npm run build:client`，並手動跑：建批次 → 加入（含被拒案例）→ 移出 → 部分登記 → 全部登記後鎖定 → 未過案件加入新批次 → 再登記通過。

---

## 七、決策紀錄（2026-12-12 已確認）

| # | 問題 | 決議 |
| :-- | :--- | :--- |
| D1 | 入口架構 | **方案 A**：併入 Case 清單，Phase 3 驗證後移除 `/handovers` 與 `Handovers.tsx` |
| D2 | `CaseDetail.tsx`「編輯點交批次」按鈕 | **保留**，並可在此將本案加入既存批次 |
| D3 | 依區域建立預設範圍（`handover_locations`） | **MVP 維持手動挑案件**，區域帶入列入後續 |
| D4 | 批次刪除改 `status = 'cancelled'` 軟刪除 | **同意**，且取消動作與範圍軟移除都要寫入稽核軌跡 |
| D5 | 簽署人來源 | **暫時擱置，先自由填入**（`on_behalf_of`）。理論上應由權限更高的對象簽署：甲方／業主（`owner`）、監造（`supervisor`），或同單位上司，列入後續待辦 |

---

## 八、待辦清單

### 本次範圍
- [ ] Phase 0：commit 目前未提交的點交批次變更作為基準點
- [ ] Phase 1：Schema 軟移除欄位、`handoverService`、`routes/handovers.ts` 與 `POST /api/cases/:id/handover` 修正（含取消批次稽核）
- [ ] Phase 2：前端點交型別與 API wrapper（移除 `any`、新增 `removeHandoverCase`）
- [ ] Phase 3：Case 清單批次摘要橫幅、登記結果彈窗、移出批次、`?handoverId=` 同步；驗證後移除 `/handovers`
- [ ] Phase 4：`CaseDetail.tsx` 所屬批次標籤＋加入既存批次、`Dashboard.tsx` 連結；建置與流程驗證

### 後續（不在本次範圍）
- [ ] 依區域建立預設點交範圍（`handover_locations`，規格書四章「點交範圍可手動調整」）
- [ ] 簽署人改為權限更高的對象：甲方／業主、監造（`project_contacts.can_sign_handover = 1` 下拉），或同單位上司核簽；甲方登入後改由其本人確認（規格書五章「點交結果確認」）
- [ ] 預定點交日前 N 天、區域仍有未結案 Case 的通知（規格書通知規則）
- [ ] 拆分超過 400 行的既有檔案：`CaseDetail.tsx`（3,382 行）、`CaseList.tsx`（998 行）、`routes/cases.ts`（824 行）

---

## 九、實測 Bug 蒐集與修復紀錄（2026-12-13）

| # | 問題現象 | 根因 | 修復方式 |
| :-- | :--- | :--- | :--- |
| B1 | 點交清單內已內部結案的案件誤顯示為「免點交」 | `CaseDetail.tsx` 將 `!c.reporter_party_id` 也視為內部終態，且 `GET /api/cases/:id` 未回傳 `handover_ids` | `isInternalSelfClose` 改為僅限 `reporter_party_id === "我方"` 且無所屬批次；`GET /api/cases/:id` 補回傳 `handover_ids` 與 `handover_names` |
| B2 | 在案件明細頁直接登記單案點交時，未先開過「編輯點交批次」會失敗或送到錯誤批次 | `handoversList` 未載入時為空陣列，且僅取第一筆 `planned` 批次而非該案實際所屬批次 | `handleHandoverSubmit` 若未載入則即時抓取 `listHandovers()`，並比對 `c.handover_ids` 鎖定本案所屬的 `planned` 批次 |
| B3 | 首頁「預定點交待登記」凌晨跨日顯示為 `0` | `dashboard.ts` 使用 UTC 日期計算 `today`，台灣時間 `00:00–08:00` 會落後一天 | 改用 `Asia/Taipei` 本地日期計算 `today` |
| B4 | 「編輯點交批次」下拉選單被捲動容器與下張卡片遮蓋，且關閉再開啟未重置狀態 | `overflow-y-auto` 裁切絕對定位選單，且未在 `open` 關閉時清除 `editingId` | 編輯時改 `overflow-visible`＋`relative z-20`，並於關閉時重置狀態 |
| B5 | `CaseDetail` 關卡 4 橫幅顯示空白「提出方： 」 | `c.reporter_party_id` 為空時仍硬顯示括號文字 | 改為有值才顯示 `（提出方：...）` |
| B6 | `CaseDetail` 內已加入批次的案件仍顯示「加入本案」且被拒時顯示綠色成功 Toast | 未檢查 `c.handover_ids` 與既有所屬 `planned` 批次，且被拒訊息誤用 `setMsg` | 已在此批次顯示「已在此批次」標籤，已屬其他預定批次則隱藏「加入本案」；被拒改用 `setError` 紅色提示 |
| B7 | `CaseDetail` 稽核軌跡顯示原始英文事件鍵（`handover_added`、`evidence_upload` 等） | 缺少對應中文標籤映射 | 補齊 `handover_added`、`handover_removed`、`handover_cancelled`、`evidence_upload` 中文標籤 |
| B8 | 「登記點交結果」彈窗選「未過退回」時，「未過原因類別」下拉最下方選項被捲動容器裁切 | 列表容器底部無預留空間 | 有任一列選擇 `fail` 時容器加上 `pb-44` 預留展開空間 |
| B9 | 篩選特定點交批次（`?handoverId=`）時，表格預設隱藏已外部結案（通過）案件，與橫幅總件數對不上 | `hideExternallyClosed` 預設為 `true` 未排除特定批次視圖 | 選定特定 `handoverId` 時不隱藏 `externally_closed`，完整呈現批次內所有案件 |

---

## 十、點交流程釐清與待優化項目

1. **案件明細頁（`CaseDetail`）與清單頁（`CaseList`）的「編輯點交批次」彈窗尚未完全共用**：目前 `CaseDetail.tsx` 仍使用舊版內嵌彈窗（無點交簽署人編輯、顯示「刪除」而非「取消批次」），後續應統一改掛共用的 `HandoverManagerModal` 並傳入 `caseId` 以消除重複程式碼。
2. **混合選取「已入批＋未入批」案件加入批次的體驗**：目前批次勾選若同時選到「已在 `test2`」與「未入批」案件，下拉仍會列出 `test2` 並由後端部分略過；若希望更嚴格，可在選單旁標註「其中 N 件已在其他預定批次，送出時將自動略過」。
3. **點交簽署人權限與身分**：目前暫以自由輸入＋暫定下拉名單運作，後續需對接 `project_contacts`（甲方／業主／監造）或同單位上司帳號，並在登記結果時自動帶入批次預設簽署人。
