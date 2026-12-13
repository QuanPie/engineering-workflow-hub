# 待改善清單：點交批次操作流程順暢度（交接給後續 AI）

> 前置：已完成基準 commit `e5f6c41`。背景與決策見 `TODO-handover-list.md`（D1～D5、B1～B9）。
> 規範：遵守根目錄 `AGENTS.md`（schema 單一來源、多表寫入 Transaction、操作者取 `req.actorInfo.actor`、不留死碼、改完 `npm run build`）。
> 優先級：P0 = 會卡流程／資料不一致；P1 = 明顯不順；P2 = 優化。

## 一、流程斷點與改善方式

### P0

**H1. 批次可被「靜默卡死」：批次內案件無法被完成、也無提示**
- 現象：批次內有案件尚未內部結案（`status != internally_closed`）時，登記結果會被整批 422 拒絕；使用者只看到錯誤，不知道要移出哪件。
- 改善：`HandoverResultModal` 對未內部結案的列直接禁用並標示「尚未內部結案」，附「移出批次」捷徑；批次橫幅顯示「N 件尚未可登記」。
- 檔案：`client/src/components/handover/HandoverResultModal.tsx`、`HandoverBatchBanner.tsx`。

**H2. 批次登記結果非原子（部分失敗時使用者不知所措）**
- 現象：`recordHandoverResults` 有任一 problem 即整批拒絕，但前端只顯示摘要訊息。
- 改善：後端 `problems`（已回傳 `case_id`+`reason`）在前端對應到每一列顯示紅字原因；允許「僅送出可登記的列」選項（前端先過濾，後端不變）。

**H3. 預定日已過仍為 `planned` 的批次沒有處理路徑**
- 現象：逾期批次只有 Dashboard 紅字，無「改期」快捷；`PATCH /api/handovers/:id` 需進編輯彈窗。
- 改善：批次橫幅逾期時顯示「改期」按鈕（僅改日期，寫 audit）；Dashboard 逾期卡片直連該批次並帶 `?handoverId=`。

### P1

**H4. `CaseDetail` 仍用舊版內嵌彈窗（TODO 十.1）**
- 改善：改掛 `HandoverBatchModals.tsx` 的共用管理彈窗並傳 `caseId`，刪除 `CaseDetail.tsx` 內舊彈窗與相關 state（死碼清理）。簽署人編輯、取消批次語意（非「刪除」）同步一致。

**H5. 混選「已入批＋未入批」加入批次的提示（TODO 十.2）**
- 改善：下拉選單旁顯示「其中 N 件已在其他預定批次，送出時自動略過」；送出後 Toast 列出被略過的案號與原因（目前 `rejected` 未完整呈現）。

**H6. `fail` 退回案件的後續追蹤不可見**
- 現象：`fail` 後案件回到處理中，但批次內該列只顯示「未過」，使用者找不到「重新排入哪個批次」。
- 改善：批次檢視中 `fail` 列顯示「重新排入批次」按鈕（呼叫既有 `addCasesToHandover`，已允許 `hc.result IS NOT NULL` 之 fail 重排）；`CaseDetail` 顯示歷次點交紀錄（來自 `handover_cases` 含 result）。

**H7. 簽署人每次手動輸入（TODO 十.3）— 已決策：可選任意用戶（內部＋第三方）**
- 決策（2026-12-13）：驗收簽署人不限權限，可選任何用戶，包含內部帳號與第三方（甲方／業主／監造等 `project_contacts`）。
- 改善：
  1. 新增簽署人選項 API（如 `GET /api/handovers/signers`），合併回傳內部使用者與第三方聯絡人，欄位含 `id`、`name`、`kind`（`internal`｜`external`）、`org`；一次 `UNION` 查詢，不可 N+1。
  2. 前端簽署人欄位改為可搜尋下拉（分組：內部／第三方），保留「自由輸入」作為清單外備援；取代目前暫定單選名單。
  3. 批次可設預設簽署人，登記結果彈窗自動帶入且可改。
  4. 不再以 `can_sign_handover` 過濾；`recordHandoverResults` 仍必填簽署人，並於 audit 記錄簽署人名稱與類型。
  5. 若需儲存簽署人 id／類型，欄位只能加在 `schema.sql`（含 FOREIGN KEY／INDEX），並同步 `db.ts` migration。
- 檔案：`routes/handovers.ts`、`services/handoverService.ts`、`schema.sql`、`HandoverResultModal.tsx`、`HandoverBatchModals.tsx`、`client/src/api.ts`、`types.ts`。

**H8. 批次取消／移出無原因欄位**
- 改善：`DELETE /api/handovers/:id`、`DELETE .../cases/:caseId` 接受選填 `reason`，前端防呆彈窗加原因輸入，寫入 audit 的 reason 欄（`audit()` 已支援第 7 參數）。

### P2

**H9. 批次完成後的終態呈現**：`completed` 批次橫幅顯示通過／未過統計與簽署人、日期；唯讀不顯示編輯按鈕。
**H10. 手機版**：`HandoverResultModal`、`CaseList` 批次橫幅在窄螢幕的按鈕換行與觸控尺寸檢查（`pb-44` 臨時補丁改為彈出層 portal，避免捲動容器裁切，見 B4/B8 同根因）。
**H11. 效能**：`GET /api/handovers` 列表（`routes/handovers.ts` L30–84）確認無 N+1，必要時改單次 `JOIN/GROUP BY`；`idx_handovers_status` 已有。
**H12. 檔案過大（AGENTS.md §3）**：`CaseList.tsx`、`CaseDetail.tsx`（>3000 行）、`routes/cases.ts` 依 hooks／子元件／`services/` 拆分，建議在 H4 完成後進行。

## 二、建議執行順序
1. H4（共用彈窗，消除重複）→ H1 → H2 → H5 → H8
2. H3 → H6 → H7
3. H9～H12

## 三、驗收方式
- 每項完成後：`npm run build:server && npm run build:client` 必須通過。
- 瀏覽器實測流程：建立批次 → 加入案件（含已入批／未結案混選）→ 逾期改期 → 登記結果（含部分 fail）→ fail 案件重新排批 → 取消批次。
- 實測發現的新 Bug 追加到 `TODO-handover-list.md` 第九節（B10 起）。
- 每個 P0／P1 項目單獨 commit，訊息格式 `fix|feat(handover): ...`。

## 四、已知限制（不要誤改）
- Git 操作在沙箱內需 `BypassSandbox: true`。
- 開發伺服器需分開啟動：`npm run dev:server`（3001）、`npm run dev:client`（5173）。
- 軟移除一律用 `removed_at`/`removed_by`，不要實體刪除 `handover_cases`。
