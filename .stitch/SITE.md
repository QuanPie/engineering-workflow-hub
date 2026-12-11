# 工程進度與工作流管理平台 — SITE.md

> 依 Stitch `site-md` skill 產生的專案憲章（Long-Term Memory）。來源：`docs/03-specifications/engineering-workflow-spec-v0.4.md`、`docs/03-specifications/stitch-uiux-prompts-v0.1.md`。

## 1. Core Identity
- **Project Name:** 工程進度與工作流管理平台（Engineering Case & Workflow）
- **Stitch Project ID:** `77478897664656699`
- **Stitch Preview URL:** https://stitch.withgoogle.com/projects/77478897664656699
- **Mission:** 讓工程現場的缺失（Case）從回報、派工、改善、驗證到點交可追蹤、可交接、可匯出；資訊不斷鏈，責任可追溯。
- **Target Audience:** 我方 PM（桌機為主，管理派工/驗證/點交）、我方現場工程師（手機單手操作，回報/上傳照片/提交）、管理員（專案設定）。承攬商與甲方窗口不登入（以人員/簽署人呈現）。
- **Voice:** 務實、清楚、克制、可靠。不用行銷語、不用誇飾（禁止「Elevate/Seamless/Unleash/Next-Gen」一類文案）。錯誤訊息說明「缺什麼、怎麼補」。

## 2. Visual Language
- **Vibe (Primary):** 務實工務工具（Pragmatic Field-Tool）— 高對比、可掃描、強光下可讀。
- **Vibe (Secondary):** 冷靜專業（Calm Professional）— 冷灰中性色＋單一深工程藍主色，資訊密度中高但不擁擠。
- **Vibe (Tertiary):** 可信賴的紀錄感（Trustworthy Record）— 等寬數字、明確狀態標籤、時間軸與稽核可見。
- **Design reference:** `docs/uiux/DESIGN.md`（Stitch semantic design system / source of truth）。

## 3. Architecture & File Structure
- **App (this repo):** React + Vite + Tailwind 前端（`client/src/pages/*`）、Express + TS + SQLite 後端（`server/src/*`）。
- **Design artifacts (Stitch loop):**
  - `docs/uiux/DESIGN.md` — 語意化設計系統（給 Stitch 生成/對齊用）。
  - `docs/uiux/STITCH_UIUX_PLAN.md` — 畫面規劃、生成順序、MCP 執行步驟與 prompt。
  - `docs/03-specifications/stitch-uiux-prompts-v0.1.md` — 原始逐畫面 prompt 包（保留）。
  - `.stitch/` — Stitch 專案憲章與（後續）生成資產/對照紀錄。
- **Asset flow (when using Stitch):** Stitch 生成 → 下載/檢視 → 對照 `DESIGN.md` 與規格 → 落盤到 `docs/uiux/exports/`（或 `.stitch/`）→ 再手動轉譯進 `client/src/pages/`（不直接覆蓋產品程式）。
- **Navigation strategy (product):** 桌機左側/頂部導覽（首頁、案件、我的任務、工程師首頁、登入）；手機底部導覽（我的任務、回報、通知/點交入口）＋底部固定主動作。狀態與可見範圍以「色塊＋圖示＋文字」呈現。

## 4. Live Sitemap (MVP screens)
> [x] = repo 已有實作頁面；[ ] = 尚未實作（規格定義/後續）。

**已實作（MVP）**
- [x] `D1` PM 首頁 — `client/src/pages/Dashboard.tsx`（`/`）
- [x] `D2` Case 清單 — `client/src/pages/CaseList.tsx`（`/cases`）
- [x] `D4-lite` Case 詳情（共用/PM 操作）— `client/src/pages/CaseDetail.tsx`（`/cases/:id`）
- [x] `D4` Case 詳情（PM 三欄）— `client/src/pages/PMCaseDetail.tsx`（`/cases/:id/pm`）
- [x] `M1` 我的任務 — `client/src/pages/MyTasks.tsx`（`/tasks`）
- [x] `M2` 快速回報 — `client/src/pages/QuickReport.tsx`（`/report`）
- [x] `M3/M4` 提交驗證 — `client/src/pages/SubmitVerification.tsx`（`/cases/:id/submit`）
- [x] `ENG` 工程師首頁 — `client/src/pages/EngineerDashboard.tsx`（`/engineer`）
- [x] `AUTH` 登入 — `client/src/pages/Login.tsx`（`/login`）
- [x] `M5` 登記卡關（抽屜，內嵌於 MyTasks/CaseDetail）

**規格定義、尚未實作（後續迭代）**
- [ ] `D3` Triage 佇列（MVP 不啟用，LINE/甲方登入時啟用）
- [ ] `D5` 工項單（列印/簽收）
- [ ] `D6` 建立點交批次與範圍調整
- [ ] `D7` 點交結果登記
- [ ] `D8` 區域點交準備度（可共享甲方視角）
- [ ] `D9` 專案設定（管理員）
- [ ] `D10` 匯出與範本
- [ ] `D11` 承攬商評分（第二階段，僅收集資料不算分）

## 5. Roadmap (Backlog)

### High Priority（先對齊體驗與一致性）
- 以 `DESIGN.md` 統一既有 MVP 畫面的 token（色彩/字級/間距/狀態標籤/按鈕/表單/提示條）。
- 定調兩張基準畫面並產生 Stitch 參考稿：**M2 快速回報（手機）**、**D1 PM 首頁（桌機）**。
- 依基準稿收斂：M1 我的任務、D4 Case 詳情（PM/共用）、M4 提交驗證 的版面層級與元件一致性。
- 補齊關鍵狀態：空狀態、錯誤/重試、必填缺漏提示、權限拒絕（401/403）呈現。

### Medium Priority（流程補完）
- D5 工項單（A4 列印預覽 + 簽收上傳）。
- D6/D7/D8 點交批次/結果登記/準備度（依規格手動調整、唯讀完成批次、甲方共享視角）。
- D2 篩選/儲存檢視、批次動作列；D4 退回/內部結案對話框與稽核時間軸強化。

### Low Priority（後續/受限）
- D3 Triage（待 LINE 模組或甲方登入啟用）。
- D9 專案設定、D10 匯出範本自訂、D11 評分檢視（第二階段）。
- 通知中心 UI（站內/Email 規則可視化）；LINE 模組（獨立，MVP 不含）。

## 6. Creative Freedom Guidelines
- **可自由發揮（不違反規格）：** 卡片留白微調、圖示樣式（需搭配文字）、桌機表格欄寬/密度、空狀態插圖以「簡潔中性圖形」替代（不得行銷感）。
- **不可違反（硬約束）：** 欄位/必填/狀態機須對齊規格；不憑空新增資料庫不存在的欄位；不把 Triage/LINE 當 MVP 已啟用；不真刪除（作廢/合併）；外部角色不登入；狀態不可只靠顏色；手機觸控 >= 48px、正文 >= 16px。
- **實作落地原則：** Stitch 產出僅作視覺參考與對齊基準，落地時以現有 React 元件與 API 契約為準，人工轉譯進 codebase。
