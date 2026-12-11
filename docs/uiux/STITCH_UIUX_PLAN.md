# Stitch + MCP UI/UX 規劃（工程進度與工作流管理平台）

> 目的：用 **Stitch skills + Stitch MCP** 的方式，把既有規格落成可重複的 UI/UX 規劃與生成流程，並對齊目前 MVP 實作。  
> 依據：`docs/03-specifications/stitch-uiux-prompts-v0.1.md`（逐畫面 prompt）、`docs/03-specifications/engineering-workflow-spec-v0.4.md`（產品/權限/狀態機）、`.stitch/SITE.md`（專案憲章）、`docs/uiux/DESIGN.md`（語意化設計系統）。

---

## 1) 使用的 Stitch skills（本次規劃採用）

| skill | 用途 | 本次產出 |
|---|---|---|
| `site-md` | 把專案定位/IA/路線圖整理成憲章 | `.stitch/SITE.md` |
| `design-md`（方法） + `taste-design`（約束/反模式） | 產出 Stitch 可吃的語意化設計系統（DESIGN.md） | `docs/uiux/DESIGN.md` |
| `enhance-prompt`（方法） | 把模糊需求補成可生成 prompt（結構/平台/元件/氛圍） | 以現有 `stitch-uiux-prompts-v0.1.md` 為基底，補上 DESIGN.md token/硬約束 |
| Stitch MCP tools | 實際建立專案/生成畫面/上傳設計系統/套用 | 下方「MCP 執行流程」 |

> 原則：Stitch 產出 = 視覺基準與對齊稿；落地 = 人工轉譯到現有 React/Tailwind + API 契約（不直接覆蓋程式）。

---

## 2) 設計輸入（Single Source of Truth）

- 產品/狀態機/權限/資料模型：`engineering-workflow-spec-v0.4.md`
- 畫面清單 + 逐畫面 prompt（M2/D1 定調優先）：`stitch-uiux-prompts-v0.1.md`
- 設計系統 token：`docs/uiux/DESIGN.md`
- 專案範圍與路線圖：`.stitch/SITE.md`
- 已實作畫面（對齊/重構目標）：`client/src/pages/{Dashboard,CaseList,CaseDetail,MyTasks,QuickReport,SubmitVerification,PMCaseDetail,EngineerDashboard,Login}.tsx`

硬約束（不可違反）：繁體中文台灣用語；手機 390×844 / 桌機 1440×900；觸控 >=48px、手機正文 >=16px；狀態=色塊+圖示+文字（不可只靠顏色）；不真刪除（作廢/合併）；外部角色不登入；只提示不阻擋；動作旁列出「還缺什麼」；不發明規格/DB 不存在欄位；Triage/LINE 為後續（MVP 不啟用）。

---

## 3) 畫面規劃與優先序（MVP → 後續）

### A. 定調基準（先做這兩張，確認風格/密度後再展開）
1. **M2 快速回報**（手機 390×844）— `QuickReport.tsx` `/report`
2. **D1 PM 首頁**（桌機 1440×900）— `Dashboard.tsx` `/`

### B. MVP 對齊（與現有實作一一對應，逐張套用 DESIGN.md）
3. **M1 我的任務**（手機）— `MyTasks.tsx` `/tasks`（含卡關抽屜 M5）
4. **D2 Case 清單**（桌機）— `CaseList.tsx` `/cases`
5. **D4 Case 詳情 PM 三欄**（桌機）— `PMCaseDetail.tsx` `/cases/:id/pm`
6. **D4-lite Case 詳情（共用）**（桌機/響應式）— `CaseDetail.tsx` `/cases/:id`（含卡關抽屜 M5）
7. **M4 提交驗證**（手機）— `SubmitVerification.tsx` `/cases/:id/submit`
8. **ENG 工程師首頁**（桌機/響應式）— `EngineerDashboard.tsx` `/engineer`
9. **AUTH 登入**（桌機/響應式）— `Login.tsx` `/login`

### C. 規格定義、後續迭代（MVP 不做/不啟用）
D3 Triage（待 LINE/甲方登入）、D5 工項單、D6 建立點交批次、D7 點交結果登記、D8 區域點交準備度、D9 專案設定、D10 匯出與範本、D11 承攬商評分（第二階段）。

---

## 4) Stitch MCP 執行流程（可直接照跑）

> MCP namespace：`stitch`（本環境已可見）。以下為建議執行序列（以 `execute` 呼叫 `tools.stitch.*`）。

### Step 0 — 建立/確認 Stitch 專案
```js
// 1) 建專案（若尚無）
const p = await tools.stitch.create_project({ title: "工程進度與工作流管理平台" });
// 記下 projectId，回填 .stitch/SITE.md 與 docs/uiux/DESIGN.md 的 Project ID
return p;
```

### Step 1 — 建立/上傳 Design System（把 DESIGN.md 餵給 Stitch）
```js
// 方案 A：由 design md 建立 design system（推薦）
const ds = await tools.stitch.create_design_system_from_design_md({
  projectId: "<projectId>",
  name: "Field Case Workflow DS",
  designMd: /* 讀入 docs/uiux/DESIGN.md 內容 */
});
// 或 方案 B：upload_design_md 到既有 design system
```

### Step 2 — 生成定調畫面（先 M2 再 D1）
將 `stitch-uiux-prompts-v0.1.md` 中對應區塊（M2 / D1）作為 prompt 主體，前置拼接 `DESIGN.md` 的關鍵 token（色彩/字級/元件/硬約束）後呼叫：
```js
const m2 = await tools.stitch.generate_screen_from_text({
  projectId: "<projectId>",
  prompt: "<DESIGN.md 核心 token + M2 prompt + 硬約束>",
  deviceType: "MOBILE",   // M2
});
const d1 = await tools.stitch.generate_screen_from_text({
  projectId: "<projectId>",
  prompt: "<DESIGN.md 核心 token + D1 prompt + 硬約束>",
  deviceType: "DESKTOP",  // D1
});
```

### Step 3 — 迭代與一致性
- 用 `list_screens` / `get_screen` 檢視結果；用 `edit_screens` 做小修（文案/間距/狀態標籤）。
- 用 `generate_variants` 比較版面密度（尤其 D1 表格密度、M2 單手可達性）。
- 確認定調後，再依序生成 M1、D2、D4、M4（同樣前置 DESIGN.md token）。

### Step 4 — 套用 Design System / 匯出對照
- `apply_design_system` 套用到後續畫面，確保色彩/字體/圓角一致。
- 下載 HTML/圖片（`download_file`）存到 `docs/uiux/exports/`，作為前端轉譯參考（不直接覆蓋 `client/src`）。

---

## 5) Prompt 組裝規範（enhance-prompt 規則，給 Stitch 用）

每次生成 prompt 固定包含 5 段（避免模糊輸出）：
1. **Context**：工程缺失追蹤平台、誰在用、什麼情境（現場單手/桌機管理）。
2. **Device + layout**：MOBILE 390×844 或 DESKTOP 1440×900；導覽/底部主動作結構。
3. **Design tokens**：貼 `docs/uiux/DESIGN.md` 的色彩角色、字體、元件樣式（至少：主色/狀態色/字級/按鈕/提示條/狀態標籤）。
4. **Screen spec**：直接貼 `stitch-uiux-prompts-v0.1.md` 對應畫面的區塊（含欄位/狀態/空狀態/錯誤/必填）。
5. **Hard constraints**：繁中台灣用語；狀態色塊+圖示+文字；不阻擋提示；不發明欄位；不顯示刪除；外部角色不登入；觸控>=48px。

> 範例（M2 前綴，節錄）：
> "Mobile app screen, 390x844, Traditional Chinese (Taiwan). Pragmatic field-tool style, Noto Sans TC, primary #1E4F8A, canvas #F5F7FA. Status chips = color+icon+text. Bottom fixed primary action 48px. [貼 M2 畫面 spec] Hard constraints: no marketing copy, no delete, no invented fields, inline non-blocking hints."

---

## 6) 對現有 MVP 的 UI/UX 對齊清單（落地到 React）

- [ ] 統一 token：把 `DESIGN.md` 的色彩/字級/圓角/陰影抽成 Tailwind theme / CSS 變數（`client/src/index.css` 或 tailwind config）。
- [ ] 狀態標籤元件化：7 狀態固定色+圖示+文字（對齊 `App.tsx`/各頁 badge）。
- [ ] 按鈕/輸入框/提示條元件化（48px 觸控、缺漏原因文字、inline hint 不阻擋）。
- [ ] M2（QuickReport）：確認單手一路到底、底部固定送出、重複偵測為 inline 提示不擋送出。
- [ ] D1（Dashboard）：待我處理>緊急急件>總覽的視覺層級；卡片數字等寬。
- [ ] D4/CaseDetail：退回/內部結案 dialog 必填原因；時間軸與可見範圍標記一致。
- [ ] M4（SubmitVerification）：必填檢查清單（改善前/後）+ 可補理由；未完成時按鈕停用但顯示缺什麼。
- [ ] 空/錯誤/401/403 狀態樣式統一。

---

## 7) 驗收（UI/UX）
- 對照 `stitch-uiux-prompts-v0.1.md` 第 6 節狀態名稱、第 8 節待決 UX：無多餘欄位、無缺必填。
- 手機實機（強光）可讀；單手可完成 M2 回報；觸控 >=48px。
- 桌機 1440 寬一屏可掃描 D1 待處理與 D2 列表關鍵欄。
- 權限/登入態（401）與角色導向（PM/工程師）行為一致（已實作的 auth 需保留）。

## 8) 下一步（建議立即執行）
1. 用 MCP `create_project` 建立 Stitch 專案 → 回填 Project ID 到 `SITE.md` / `DESIGN.md`。
2. 用 `create_design_system_from_design_md` 上傳 `docs/uiux/DESIGN.md`。
3. 依序生成 **M2 → D1**（定調），確認後再生成 M1/D2/D4/M4。
4. 把定調結果截圖/匯出存 `docs/uiux/exports/`，再按「第 6 節」逐項收斂現有 React 頁面。
