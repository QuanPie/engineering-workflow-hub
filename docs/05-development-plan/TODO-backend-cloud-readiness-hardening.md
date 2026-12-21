# 待辦規劃：後端上雲前測試優化與強化（Cloud-Readiness Hardening）

> 紀錄日期：2026-12-20  
> 適用範圍：`server/` 後端 API、資料庫存取層、檔案儲存與部署設定（為未來上雲端與多實例擴展做準備）

## 規劃目標
針對後端進行系統性的測試優化與架構強化，涵蓋 **效能、資訊安全、高併發、系統穩定性、程式碼防呆** 五大面向，確保上雲後具備可擴展性、可觀測性與抗壓能力。

---

## 1. 效能（Performance）
- **資料庫索引與查詢優化**：
  - 對高頻查詢與關聯欄位進行索引健檢，並以 `EXPLAIN QUERY PLAN`（未來 PG 以 `EXPLAIN ANALYZE`）排查慢查詢。
  - 消除全表掃描與殘留 N+1（例如 `dashboard.ts` 目前全量載入 `cases` 再於記憶體過濾統計，應改為 SQL 聚合或分區統計）。
- **API 傳輸與儲存擴展**：
  - 對分頁與大清單端點進行回應壓測，導入回應壓縮（gzip / brotli）。
  - 規劃以物件儲存（S3 / Cloudflare R2）取代本機 `UPLOAD_DIR`，並搭配靜態資源與檔案串流快取策略（Cache-Control / ETag）。

---

## 2. 資訊安全（Security）
- **完整 AuthZ 權限矩陣與 IDOR 防護**：
  - 建立「角色（匿名 / `third_party` / `engineer` / `pm` / `admin`）× 所有讀寫端點」自動化權限測試，並驗證跨案／跨權限存取（IDOR）皆回傳 401/403。
- **驗證與存取控制強化**：
  - Token 生命週期管理、持久化與撤銷機制（避免重啟失效或無法登出撤銷）。
  - 密碼雜湊強度檢核與登入暴力破解防護（上雲後改為 Redis 等分散式 Rate Limit）。
  - 檢視雲端環境的 CORS 白名單、CSP 與 Security Headers 設定。
- **檔案上傳與稽核安全**：
  - 維持並強化 MIME / Magic Bytes 驗證、檔名淨化、防路徑穿越；上雲後評估預簽名 URL 直傳與惡意檔案掃描。
  - 確保稽核日誌（`audit_logs`）維持 append-only 防竄改。
- **正式環境設定檢核（對齊 F-30）**：
  - 確認部署範本強制設定 `NODE_ENV=production`、`SEED_PASSWORD` 與外部密鑰，零硬編碼機密（解決 `S-04`）。

---

## 3. 高併發與雲端擴展（High Concurrency & Cloud Scale）
- **消除狀態轉換 Race Condition（對齊 F-17）**：
  - 將「先讀後寫」的狀態檢查改為在 Transaction 內使用條件更新（`UPDATE ... WHERE id = ? AND status = ?`）或樂觀鎖（`version` 欄位），避免多實例同時更新造成狀態錯亂。
- **防重複送出保護（對齊 F-13）**：
  - 為建立與關鍵狀態變更端點（`POST`）加上 `Idempotency-Key` 機制，防止網路重試或連點產生重複資料。
- **PostgreSQL 遷移與無狀態化前置（對齊 F-04、F-26）**：
  - 移除 SQLite 專用語法（如 `INSERT OR IGNORE`，`S-08`），改用標準 `ON CONFLICT DO NOTHING`。
  - 規劃多租戶隔離（`tenant_id` 與 RLS 策略）與資料庫連線池設定，確保後端實例無狀態化（Stateless）。
- **併發壓測**：
  - 使用 k6 或 autocannon 模擬高併發場景：同時送出案件狀態轉換、同時加入／完成點交批次、同時上傳大量檔案。

---

## 4. 系統穩定性與可觀測性（Stability & Observability）
- **可觀測性（Logs & Metrics）**：
  - 導入結構化日誌（JSON format，含 `request_id`、actor、status、耗時），串接集中式日誌與錯誤告警。
  - 完善 `/api/health` 與 Readiness probe（含 DB 連線與關鍵依賴檢查）。
- **韌性與優雅關機**：
  - 實作 Graceful Shutdown（監聽 `SIGTERM` / `SIGINT`，排空進行中請求後再安全關閉 DB 連線）。
  - 設定外部呼叫、資料庫查詢與檔案上傳的逾時（Timeout）限制。
  - 將線上備份與還原演練（延伸 F-02）納入雲端定期排程。

---

## 5. 程式碼防呆與自動化測試（Defensive Coding & Test Matrix）
- **統一輸入驗證（Schema Validation）**：
  - 導入統一的 Request Schema 驗證（如 Zod），嚴格檢查輸入型別、字串長度、數值邊界、非法狀態與空值，將異常攔截在邊界（回 400/422），避免未預期 500 錯誤。
- **擴充自動化測試矩陣（對齊 F-14）**：
  - 補齊狀態機 × 角色權限矩陣、儀表板統計口徑、檔案上傳邊界、交易 Rollback 一致性與併發衝突測試。
- **模組化與可維護性（對齊 `AGENTS.md` 與 F-27）**：
  - 維持單一資料來源規範，並拆分過大檔案（如 `caseService.ts` > 700 行）以降低耦合與測試難度。
