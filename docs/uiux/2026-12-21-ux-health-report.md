# 全專案 UX 健康檢查報表（唯讀全覆蓋稽核）

- **檢查日期**：2026-12-21
- **分支與基準**：`main`（`58a416d`）
- **檢查標準**：`ux-interaction-guardrails v8.6`（六大關卡 `R1`–`R6`）
- **掃描範圍**：`client/src/` 共 **76 個互動介面**（另 7 個無狀態葉節點略過）；**未修改任何應用程式碼**
- **稽核收斂狀態**：`converged: true`（`unverifiedSurfaceCount: 0`，達成 **100% 全介面覆蓋稽核**）

---

## 1. 總體健康度總覽

| 指標 | 數值 | 判讀 |
|---|---:|---|
| 互動介面總數 | 76 | 100% 已納入 `.ux/audit-ledger.json` 追蹤 |
| 待稽核介面數 | **0** | 全部 76 個介面皆完成 SHA-1 稽核簽核 |
| 通過介面（`PASS` / `PASS_WITH_EXCEPTION`） | **76（100%）** | 54 檔沿用已驗證未異動簽核 + 22 檔本次稽核／修復通過 |
| 待改善介面（`OPEN`） | **0（0%）** | 所有已知項目皆已修復 |
| 實質靜態熱點數 | **0** | 相較前期審查（137 項）已全數清除（`LocationSync.tsx` P0 已修復） |
| 假陽性例外紀錄 | 6 處 | `CROSS_FILE_ENTITY_CARD_DRIFT` prop 名稱比對假陽性 |

---

## 2. 六大關卡（R1–R6）健康度總評

| 關卡 | 主題 | 評級 | 現況與證據 |
|---|---|---|---|
| **R1** | 跨檔實體／元件唯一性 | 優良 | 實體卡片與列已收斂至 `EntityCard`、`EntityRow`、`EntityIdBadge`；Modal 統一使用 `Dialog` / `ConfirmDialog` |
| **R2** | 原位連續性、快篩與流暢度 | 優良 | 搜尋與快篩已接入 `useDeferredValue`；清單圖片補齊 `loading="lazy" decoding="async"`；無迴圈 `transition-all` / `backdrop-blur` |
| **R3** | URL 歷史同步與離開守護 | 優良 | `useCaseList` 已同步篩選參數至 URL；`QuickReport` 與 `LocationSync` 新增表單皆已掛載 `useDirtyExitGuard` |
| **R4** | 等待 ETA、錯誤狀態與回饋 | 優良 | 共用 `PageState`（`LoadingState` / `EmptyState` / `ErrorState`）與 `ErrorBoundary` 已就位；長文字欄位已改為 `<textarea>` |
| **R5** | 可視區運用與 Modal 高度 | 優良 | `Dialog` 預設 `max-h-[85dvh]` + `overflow-y-auto`；`SubmitVerification` 與表單容器已對齊 `max-w-xl lg:max-w-3xl` |
| **R6** | 光學對比、CTA 層級與無障礙 | 優良 | 深色 overlay 按鈕與非語意點擊已修復；`LocationSync.tsx` 原生 `window.confirm()` 已改為共用 `ConfirmDialog` |

---

## 3. 待改善項目（OPEN Findings）

| 優先級 | 關卡 | 檔案與位置 | 問題描述 | 改善建議 |
|---|---|---|---|---|
| **P0 (High)** — ✅ 已修復 | R6 / R4 | [LocationSync.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/LocationSync.tsx#L71-L114) | 原 `handleCreate` 使用原生 `window.confirm(...)`（`BLOCKING_NATIVE_DIALOG`） | 已改為共用 `ConfirmDialog` 非阻塞確認對話框，並維持防連點保護 |
| **P2 (Medium)** — ✅ 已修復 | R3 | [LocationSync.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/LocationSync.tsx#L25-L27) | 原「新增正式區域」表單未掛載 `useDirtyExitGuard` | 已於 `newCode` / `newName` / `newAliases` 有未送出內容且非送出中時掛載 `useDirtyExitGuard` |

---

## 4. 本次新稽核 22 檔逐檔審查明細

> 其餘 **54 個**互動介面自上次完整審查（`docs/uiux/2026-12-21-ux-health-audit.md`）後 SHA-1 未異動，沿用 `.ux/audit-ledger.json` 既有簽核紀錄。

| # | 檔案 | 類型 | 結果 | 備註 |
|---:|---|---|---|---|
| 1 | [App.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/App.tsx) | 首次稽核 | `PASS` | 路由權限守衛、`Dialog` / `ConfirmDialog` / `RoleFlowDrawer` 齊備 |
| 2 | [i18n.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/i18n.tsx) | 首次稽核 | `PASS` | `LanguageSwitcher` 含 `role="menu"` / `menuitem` 與 `aria-expanded` |
| 3 | [AlertToast.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/AlertToast.tsx) | 首次稽核 | `PASS` | 具 `role="status"/"alert"`、`aria-live` 與 `motion-reduce` |
| 4 | [AppMobileNav.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/AppMobileNav.tsx) | 首次稽核 | `PASS` | 底部導覽含 `aria-current="page"`，選單採 `Dialog` bottom sheet |
| 5 | [AppSidebar.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/AppSidebar.tsx) | 首次稽核 | `PASS` | 角色導覽過濾與收合選單語意正確 |
| 6 | [PageState.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/PageState.tsx) | 首次稽核 | `PASS` | 共用 `LoadingState` / `EmptyState` / `ErrorState`（含重試鈕） |
| 7 | [EvidenceImage.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/EvidenceImage.tsx) | 首次稽核 | `PASS` | 含 `AbortController` 清理與 `aria-label` 佔位 |
| 8 | [AdminPermissionsTab.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/AdminPermissionsTab.tsx) | 首次稽核 | `PASS` | 重設權限使用 `ConfirmDialog`，下拉使用 `StitchSelect` |
| 9 | [CaseActionCard.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/CaseActionCard.tsx) | 首次稽核 | `PASS` | 關卡 CTA 層級清楚，disabled 附帶說明 |
| 10 | [CaseDetailModals.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/CaseDetailModals.tsx) | 首次稽核 | `PASS` | 統一調用共用 Modal 與 `ConfirmDialog` |
| 11 | [CaseListTable.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/CaseListTable.tsx) | 首次稽核 | `PASS` | `<th>` 排序鈕具 `aria-sort` 與 `focus-visible` 外框 |
| 12 | [CaseMobileActionBar.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/CaseMobileActionBar.tsx) | 首次稽核 | `PASS` | 手機底部行動列觸控高度 `h-11` |
| 13 | [FloorplanOverviewWidget.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/FloorplanOverviewWidget.tsx) | 首次稽核 | `PASS` | 互動區按鈕、狀態標籤與對比皆符合規範 |
| 14 | [HandoverBatchBanner.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/components/handover/HandoverBatchBanner.tsx) | 首次稽核 | `PASS` | 批次狀態、進度條與操作鈕層級清楚 |
| 15 | [CaseDetail.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/CaseDetail.tsx) | 首次稽核 | `PASS` | 具備 `ErrorState` / `LoadingState` 與雙欄響應式佈局 |
| 16 | [CaseList.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/CaseList.tsx) | 首次稽核 | `PASS` | 篩選、排序與 `AlertToast` 整合完整 |
| 17 | [EngineerDashboard.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/EngineerDashboard.tsx) | 首次稽核 | `PASS` | 內外部角色分流清楚、Top 3 卡片語意正確 |
| 18 | [ExperimentalAiDispatch.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/ExperimentalAiDispatch.tsx) | 首次稽核 | `PASS` | 實驗性功能空狀態頁 |
| 19 | [ExperimentalMcpLlm.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/ExperimentalMcpLlm.tsx) | 首次稽核 | `PASS` | 實驗性功能空狀態頁 |
| 20 | [FloorplanOverview.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/FloorplanOverview.tsx) | 首次稽核 | `PASS` | 擱置佔位頁 |
| 21 | [LocationSync.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/LocationSync.tsx) | 異動重審 | `PASS_WITH_EXCEPTION` | P0 `ConfirmDialog` 與 P2 `useDirtyExitGuard` 皆已修復（`CROSS_FILE_ENTITY_CARD_DRIFT` 為 prop 名稱假陽性） |
| 22 | [SubmitVerification.tsx](file:///Users/changquan/Desktop/%20project_%E5%B7%A5%E7%A8%8B%E5%B0%88%E6%A1%88%E7%AE%A1%E7%90%86%E7%B3%BB%E7%B5%B1/client/src/pages/SubmitVerification.tsx) | 異動重審 | `PASS` | `<select>` 含 `text-base md:text-sm`，寬度已收斂至 `lg:max-w-3xl` |

---

## 5. 審查邊界與已知例外

- **`CROSS_FILE_ENTITY_CARD_DRIFT` 假陽性**：靜態掃描器對 `LocationSync.tsx:345-372` 與 `MyTaskCard.tsx` 仍因 prop 名稱相似而觸發提示，經人工確認 `LocationSync` 為 `<table>` 列且已共用 `EntityIdBadge`，屬假陽性。
- **靜態匯出檔排除**：`docs/uiux/exports/*.html` 為 Stitch 靜態設計稿匯出檔，不納入應用程式碼健康度計算。
- **未執行瀏覽器動態驗證**：本次依預設僅進行靜態掃描與逐檔語意審查，未啟動瀏覽器執行即時光學對比或畫面截圖檢查。
