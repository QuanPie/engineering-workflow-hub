# 專案健康度評估表（2026-12-15）

依據最新 [AGENTS.md](../../AGENTS.md) 規範與專案現況（`typecheck`、`build:server`、`build:client`、`test` 皆通過）所整理之待修正項目清單。

| 優化類型 | 檔案 | 細節 | 健康度 | 優先程度 | 效益 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 前端頁面拆分 | `client/src/pages/CaseDetail.tsx` | 2,737 行（於 `refactor/case-detail` 分支，已提交 `26b5795`；已清除 16 處 `any`，並抽離 `CaseProgressUpdates` 與 10 個 Modal 元件）；待續拆：合併重複案件彈窗、`CaseAuditTimeline`、`CaseWorkflowSection`、`CaseInfoCard`、`useCaseDetail` | 🔴 進行中 | P0（最高） | 大幅降低修改風險與閱讀成本，方便後續單獨維護各區塊 |
| 後端分層重構 | `server/src/routes/cases.ts` | 902 行（超過 400 行上限），且含 49 處 `any`；商業邏輯與路由混雜 | 🔴 嚴重超標 | P0（最高） | 抽離至 `services/caseService.ts` 後，路由更乾淨且邏輯可單元測試 |
| 前端頁面拆分 | `client/src/pages/CaseList.tsx` | 1,177 行（超過 800 行上限），含 2 處 `any` | 🟠 超標 | P1（高） | 拆出篩選列、列表與批次操作後，元件職責更單一 |
| 前端頁面拆分 | `client/src/pages/AdminSettings.tsx` | 1,024 行（超過 800 行上限），含 2 處 `any` | 🟠 超標 | P1（高） | 依設定頁籤拆分為獨立子元件，減少單檔狀態耦合 |
| 前端頁面拆分 | `client/src/pages/MyTasks.tsx` | 808 行（剛超過 800 行上限），含 1 處 `any` | 🟡 輕微超標 | P2（中） | 抽離任務卡片或篩選 hook 即可達標 |
| 前端元件拆分 | `client/src/components/PhotoAnnotator.tsx` | 663 行（超過 400 行上限），含 2 處 `any` | 🟠 超標 | P2（中） | 將畫布繪圖邏輯與 UI 工具列分離，提升複用性 |
| 型別安全強化 | `client/src/api.ts`<br>`client/src/types.ts` | 分別有 18 處與 7 處 `any`，API 請求/回應型別未完全定義 | 🟠 需改善 | P1（高） | 讓前後端介面契約更嚴謹，減少執行期資料格式錯誤 |
| 型別安全強化 | `server/src/routes/notifications.ts`<br>`server/src/routes/evidence.ts`<br>`server/src/routes/handovers.ts` | 分別有 16 / 11 / 11 處 `any` | 🟡 需改善 | P2（中） | 補齊 Request/Response interface，避免未預期的欄位存取 |
| 前端頁面檢視 | `client/src/pages/QuickReport.tsx`<br>`client/src/pages/Dashboard.tsx` | 775 行 / 743 行（介於 500–800 行警戒區） | 🟡 警戒區 | P3（低） | 暫未強制拆分，但新增功能前應先抽離子元件 |
| 權限與稽核檢查 | `server/src/routes/cases.ts`<br>`server/src/routes/evidence.ts` | 需確認所有 `POST`/`PATCH`/`PUT`/`DELETE` 皆掛載 `requireActor` 且不信任 `req.body.changed_by` / `uploaded_by` | ⚪ 待稽核 | P1（高） | 確保資安與操作稽核紀錄不可被前端偽造 |
| 測試覆蓋率補強 | `server/tests/` | 目前僅 7 個測試（全數通過），核心案件流程缺乏完整整合測試 | 🟡 偏低 | P1（高） | 在重構 `cases.ts` 與 `CaseDetail.tsx` 前建立安全網，避免改壞既有功能 |
| 建置與基礎檢查 | 全專案 | `typecheck`、`build:server`、`build:client`、`test` 全數通過；無路由內建表違規 | 🟢 健康 | — | 目前可安心進行漸進式重構 |
| 效能與打包優化 | `client/src/App.tsx` | `vite build` 產出 `index-*.js` 約 829 kB（超過 500 kB 警告）；建議對大型頁面改用 `React.lazy()` + `Suspense` 做路由層級 Code Splitting | 🟡 需改善 | P2（中） | 降低首屏載入體積與等待時間 |
| 移除硬編碼名單 | `CaseDispatchModal.tsx`<br>`CaseEditProcessingModal.tsx` | 負責工程師下拉選單仍硬編碼 `eng_1`～`eng_5`（初期測試遺留）；應改由 `/api/users` 動態取得 | 🟡 需改善 | P2（中） | 符合 `AGENTS.md` 單一來源規範，人員異動免改前端 |
