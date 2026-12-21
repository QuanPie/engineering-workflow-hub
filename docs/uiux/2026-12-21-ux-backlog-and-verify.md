# UX 待討論需求與後續驗證清單

- **建立日期**：2026-12-21
- **對應基準**：`main`（已完成全站 R3 未儲存離開守護與 R4 方案 A 慢網速耗時提示）

---

## 1. 離線草稿與延後上傳（無網路／地下室現場）

### 階段一：本機草稿箱（IndexedDB）＋ 一鍵續傳 — ✅ 已實作
- **支援範圍**：`QuickReport`（快速回報）與 `PhotoUploadModal`（補傳照片）。
- **圖片壓縮**：存入 IndexedDB 前自動將長邊壓縮至 1600px（JPEG 0.82），節省本機空間。
- **自動兜底與防重複**：無網路或 `Failed to fetch` 時自動轉存本機草稿；`createCase` 帶入 `Idempotency-Key: draft_<id>` 防止閃斷重複建案，照片逐張斷點續傳。
- **全域草稿箱**：[OfflineDraftBanner.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/OfflineDraftBanner.tsx) 顯示離線狀態與待上傳筆數，恢復連線後可一鍵全部上傳或逐筆上傳／刪除。
- **驗證步驟**：DevTools Network 切為 `Offline` → 於 `QuickReport` 或 `PhotoUploadModal` 送出 → 確認上方橫幅顯示待上傳草稿 → 切回 `Online` → 點擊「立即全部上傳」並確認建案與照片完整寫入。

### 階段二：PWA 離線開頁（`vite-plugin-pwa`）— 📋 確認納入未來規劃
- 未來將引入 `vite-plugin-pwa` 快取 App Shell 與區域主檔，支援「進地下室後才點開網址」的離線使用情境。

### 登入 Token 機制現況（待討論）
- 目前 [auth.ts](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/server/src/auth.ts#L13) 採伺服器記憶體 `Map` 存放 Token（**無固定過期時間，但後端重啟即全部失效**）；後續再討論持久化與效期策略。

---

## 2. 後續實機驗證清單

### A. 未儲存離開守護（R3）驗證步驟

| 對象 | 檔案 | 驗證操作與預期結果 |
|---|---|---|
| 整頁表單（新增／編輯） | [LocationSync.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/LocationSync.tsx)、[ContractorManagement.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/ContractorManagement.tsx)、[AdminUsersTab.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/AdminUsersTab.tsx)、[AdminAreasTab.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/AdminAreasTab.tsx)、[SubmitVerification.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/SubmitVerification.tsx) | 輸入任一欄位後（不按儲存），點擊瀏覽器「上一頁」或「重新整理」，應跳出離開確認提示；清空欄位或送出成功後應不再攔截 |
| 彈窗表單（點擊遮罩／Esc／返回） | [Dialog.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/Dialog.tsx)（含 `FeedbackModal`、`PhotoUploadModal`、`CaseBlockerModal`、`CaseDispatchModal`、`CaseHandoverModal`、`CaseMergeModal`、`CaseEditProblemModal`、`CaseHeaderBar` 更正點交、`AdminUsersTab` 編輯帳號、`LocationSync` 編輯區域） | 1. 開啟彈窗不輸入直接點灰色遮罩或按 `Esc` → 直接關閉。<br>2. 修改任一欄位後點灰色遮罩或按 `Esc` → 跳出「尚有未送出的變更」二次確認（「繼續編輯」／「放棄並關閉」）。 |

### B. 慢網速耗時提示（R4 方案 A）驗證步驟

1. 開啟 Chrome DevTools → **Network** → 節流切換為 **Slow 3G**。
2. 依序測試以下操作並確認送出超過 **2 秒** 後顯示秒數提示（2 秒內完成則不閃爍）：
   - **照片上傳**（`PhotoUploadModal`）：按鈕顯示 `上傳中（N 秒）...`，上方出現「網路較慢，上傳照片中（已等待 N 秒），請勿關閉視窗...」。
   - **快速回報**（`QuickReport`）：送出按鈕顯示 `送出中...（已耗時 N 秒）`。
   - **提交驗證**（`SubmitVerification`）：送出按鈕顯示 `提交中（已耗時 N 秒）...`。
   - **批次點交加入／移出**（`CaseListModals`）：按鈕顯示 `加入中（N 秒）...` / `移出中（N 秒）...`。

---

## 3. 待辦：實機瀏覽器動態健檢

- 執行指令（0 張圖快速 DOM、溢位、重疊、Modal 裁切、即時 `getComputedStyle` 光學對比與 jank 快篩）：
  ```bash
  node ".agents/skills/ux-interaction-guardrails/scripts/ux-browser-check.js" --dom-only
  ```
- 如需視覺拼圖人工檢視：
  ```bash
  node ".agents/skills/ux-interaction-guardrails/scripts/ux-browser-check.js" --with-screenshots
  ```
