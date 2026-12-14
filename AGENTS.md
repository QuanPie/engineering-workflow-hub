# 工程專案管理系統 — AI 開發準則與架構規範

## 1. 資料庫與 Schema 紀律（Single Source of Truth）
- **集中管理**：所有資料表與欄位變更必須集中在 `server/src/schema.sql`（及統一的 migration 腳本），**嚴禁**在 route 或 service 檔案中執行 `CREATE TABLE` / `ALTER TABLE`。
- **約束與索引**：新增任何關聯欄位時，必須同步定義 `FOREIGN KEY` 與常用查詢欄位的 `CREATE INDEX`。
- **禁止空表預建**：除非當前任務會實作該表的讀寫 API，否則不得預先建立未使用的資料表。
- **跨表寫入必用 Transaction**：凡單一請求修改 >= 2 張表（如點交結果更新 `handover_cases` + `cases` + `case_status_history` + `audit_logs`），必須包在 SQLite Transaction 內。
- **禁止 N+1 與無條件全表掃描**：列表與統計查詢優先使用 SQL `JOIN` / `GROUP BY` / `WHERE` 過濾，禁止在 `Array.map` 迴圈內執行 SQL 查詢。

## 2. 後端 API、權限與分層規範
- **強制驗證**：除 `/api/health` 與 `/api/auth/login` 外，所有寫入端點（`POST` / `PATCH` / `PUT` / `DELETE`）一律必須掛載 `requireActor`（以及必要時的 `requireRoles`）。
- **禁止信任前端身分欄位**：操作者身分一律從 `req.actorInfo.actor` 取得，**嚴禁**從 `req.body.changed_by` 或 `req.body.uploaded_by` 讀取。
- **統一設定與工具**：共用設定（如 `UPLOAD_DIR`、DB 路徑）必須從 `server/src/config.ts` 匯入；時間格式 `ts()`、稽核 `audit()` 統一從 `server/src/lib/activity.ts` 匯入，禁止在 route 中重複實作。
- **路由與業務邏輯分離**：單一 route 檔案超過 400 行時，必須將業務邏輯與狀態轉換抽離至 `server/src/services/`；單一 service 檔案以單一領域內聚為原則，上限放寬至 700 行。

## 3. 前端架構與型別安全
- **元件與頁面規模控制**：
  - 單一頁面（`pages/*.tsx`）超過 **500 行** 時應檢視是否職責過重；超過 **800 行** 時**必須**拆分為子元件與 custom hooks，禁止將表單、Modal、列表與狀態全部堆疊在單一檔案。
  - 可重用元件（`components/*.tsx`）原則上維持在 **400 行** 以內。
  - 純型別、常數、語系字典與設定檔（如 `types.ts`、`uiPhrases.ts`、`schema.sql`）不受行數限制。
- **禁止新增無理由的 `any`**：`client/src/api.ts` 與後端 route 的 request/response 必須定義明確 TypeScript interface（禁止新增 `body: any` 或 `data: any`）。
- **單一角色/名稱來源**：使用者顯示名稱與角色權限由後端 `/api/auth/me` 回傳為準，禁止在前端元件中硬編碼帳號對照表或用字串前綴推斷角色。

## 4. 防死碼與清理紀律
- **改動即清理**：替換頁面、合併路由或重構元件時，必須同步刪除不再使用的舊檔案、舊 import 與未使用的 API wrapper，不留「備用」死碼。
- **路徑與契約一致**：修改任何 API 路徑、欄位或資料表結構時，必須在同一次任務中同步檢查前後端呼叫端並通過 `npm run build` 驗證。
