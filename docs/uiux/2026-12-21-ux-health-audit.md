# UX 健康度審查報告（唯讀）

- 日期：2026-12-21
- 專案：`project_工程專案管理系統`（branch: `feat/medium-f13-f15-f23-f30`）
- 工具：`ux-interaction-guardrails v8.6`（`ux-scan.js --compact` + `--full-json` + 語意查核）
- 範圍：`client/src/` 92 個 `.ts/.tsx`（78 個互動介面檔）；**未修改任何檔案**

## 1. 總體健康度

| 指標 | 數值 | 判讀 |
|---|---:|---|
| 掃描檔案數 | 78 | — |
| 有熱點的檔案數 | 53 | 約 68% 檔案存在 UX 風險 |
| 待稽核互動介面 | 73 / 73 | 無 SIGN-OFF 紀錄 |
| 熱點總數 | 137 | — |
| 高風險 (high) | 14 | 需優先處理 |
| 中風險 (medium) | 123 | 批量修復 |
| 低風險 (low) | 0 | — |
| 跨檔實體群組 | 4 群 / 10 處 | R1 元件漂移 |

## 2. 六大關卡（R1–R6）健康度

| 關卡 | 主題 | 熱點數 | 風險 | 主要問題 |
|---|---|---:|---|---|
| R1 | 跨檔實體／元件唯一性 | 10 | 高 | 4 群同密度卡片各寫各的，無共用 EntityCard/Row |
| R2 | 原位連續性、快篩、流暢度 | 70 | 高 | 65 處輸入 <16px；4 處迴圈昂貴特效；1 處清單圖未 lazy |
| R3 | URL 歷史同步與離開守護 | 0(靜態) | 中高 | 無 pushState/popstate/beforeunload；10 個表單無 dirty guard |
| R4 | 等待 ETA、錯誤狀態、回饋 | 4 | 中 | 無 ErrorBoundary/ETA/退避輪詢；4 個長文字欄用單行 input |
| R5 | 可視區運用與 Modal 高度 | 4 | 中低 | 3 處 `max-w-xl` 集合容器；1 處 Modal 無高度上限 |
| R6 | 光學對比與 CTA 層級 | 49 | 高 | 2 處高風險按鈕偽裝；38 處過度陰影；6 處 <12px 字；1 處非語意點擊 |

## 3. 熱點規則分布

| 規則 | 關卡 | 數量 | 嚴重度 |
|---|---|---:|---|
| MOBILE_SUB_16PX_INPUT | R2 | 65 | medium |
| EXCESS_ELEVATION_SHADOW | R6 | 38 | medium |
| CROSS_FILE_ENTITY_CARD_DRIFT | R1 | 10 | high |
| SUB_12PX_READABLE | R6 | 6 | medium |
| LOOP_EXPENSIVE_VISUAL_EFFECT | R2 | 4 | medium |
| LONG_TEXT_IN_SINGLELINE_INPUT | R4 | 4 | medium |
| COLLECTION_NARROW_MAX_WIDTH | R5 | 3 | medium |
| SURFACE_CAMOUFLAGE_CONTROL | R6 | 2 | high |
| NON_SEMANTIC_CLICK | R6 | 1 | high |
| OVERLAY_MISSING_DIALOG_ROLE | R6 | 1 | high |
| MODAL_UNBOUNDED_HEIGHT | R5 | 1 | medium |
| LIST_IMAGE_MISSING_LAZY_DECODE | R2 | 1 | medium |
| THEME_LOW_CONTRAST_TEXT | R6 | 1 | medium |

## 4. 高風險問題（P0，共 14 項）

| # | 規則 | 位置 | 問題 | 建議 |
|---:|---|---|---|---|
| 1-3 | 實體卡片漂移(群組1) | `CaseListFilters.tsx:124-136`, `MyTaskCard.tsx:24-125`, `LocationSync.tsx:273-300` | 案件/標籤卡片重複實作 | 抽共用 EntityCard + badgeSlot/metaSlot/actionSlot |
| 4-5 | 實體卡片漂移(群組2) | `CasePhotosSection.tsx:58-94`, `SubmitVerification.tsx:357-421` | 照片卡片(含媒體)重複 | 共用 MediaCard shell |
| 6-8 | 實體卡片漂移(群組3) | `ExternalHandoverPanel.tsx:44-60`, `HandoversPage.tsx:183-267`, `SignerWorkbench.tsx:198-211` | 交接卡片重複 | 共用 HandoverCard |
| 9-10 | 實體卡片漂移(群組4) | `LocationSync.tsx:435-453`, `QuickReport.tsx:434-446` | 圖號查詢列重複 | 共用 compact lookup row |
| 11 | SURFACE_CAMOUFLAGE_CONTROL | `CaseLightboxModal.tsx:22-27` | `bg-white/15` 在深色 lightbox 上合成對比約 1.19:1 | 改 `bg-slate-800` + border/60 或 ≥/30 填色+≥/60 邊 |
| 12 | SURFACE_CAMOUFLAGE_CONTROL | `ThirdPartyPortal.tsx:415-419` | 同上，關閉預覽鈕偽裝成靜態標籤 | 同上 |
| 13 | NON_SEMANTIC_CLICK | `CaseAuditTimeline.tsx:199-206` | `<div onClick>` 切換封鎖詳情，無鍵盤/a11y 支援 | 改 `<button type="button">` + `aria-expanded` |
| 14 | OVERLAY_MISSING_DIALOG_ROLE | `PhotoAnnotator.tsx:282` | 全螢幕覆蓋層無 `role="dialog"`/`aria-modal` | 包成 Dialog 或補 role/label/focus trap |

## 5. 語意面查核（R1–R6）

| 關卡 | 查核結果 | 證據 | 判讀 |
|---|---|---|---|
| R1 | Dialog shell 重用 39 次；2 個自建全螢層 | `Dialog.tsx`, `PhotoAnnotator.tsx:282` | 技術 shell 集中 ✅；實體卡片未集中 ❌ |
| R2 | 無 `useDeferredValue`；debounce 命中為 toast/transition，非搜尋解耦 | `CaseListFilters` 每擊鍵 setKeyword → `useCaseList` 全量 fuzzy filter；`QuickReport` 同步重算 | 輸入與過濾未解耦 |
| R2 | 清單圖片未 lazy/decode | `QuickReport.tsx:336-340` | 補 `loading="lazy" decoding="async"` |
| R2 | 迴圈昂貴效果 | `MyTaskCard.tsx:40`, `WorkflowPipeline.tsx:48-57,134`, `Dashboard.tsx:726-730` | 移出 backdrop-blur/transition-all/重陰影 |
| R3 | 無 pushState/replaceState/popstate/beforeunload | 全專案 0 命中 | 返回/重整行為不一致 |
| R3 | URL 僅同步 status/tab/q/contractor/emergency/blocked/handoverId | `hooks/useCaseList.ts:25-65` | trade/symptom/priority/engineer 僅在 memory |
| R3 | 10 個表單 `localExitGuard=false` | AdminAreas/UsersTab、各 Modal、Login 等 | 無 dirty-state 雙重離開守護 |
| R4 | 有共用 Loading/Empty/Error(含重試) | `components/PageState.tsx:3-71` | 基礎設施良好 ✅ |
| R4 | 29 檔 catch、21 檔 error state，但 0 ErrorBoundary | 全專案 | 渲染期錯誤可能整頁空白 |
| R4 | 無 ETA / 指數退避 / document.hidden 暫停 | 僅日期差計算 | 長任務缺進度感 |
| R5 | 多數 Modal 已 `max-h-[85vh]` | ExternalHandoverSign/Result/Edit、ThirdPartyPortal:236 | 符合 ✅ |
| R5 | 基底 Dialog 未強制高度上限；3 處集合容器 `max-w-xl` | `Dialog.tsx:128-141`; `QuickReport:282,723`; `SubmitVerification:129` | 改 fluid container |
| R6 | 21 檔有 aria-label；dialog 含 aria-modal | `Dialog.tsx:136-139` | 大部分 OK ✅ |
| R6 | 清除鈕低對比 | `QuickReport.tsx:494-502` `text-slate-400` on white | 改 `text-slate-600` |

## 6. 優先順序與完成狀態

| 優先 | 工作項目 | 狀態 |
|---|---|---|
| P0 | 修 14 項 high：4 群實體卡片共用化、2 個對比按鈕、語意點擊、對話框角色 | ✅ 完成（見 §9） |
| P1 | 輸入 `useDeferredValue`、lazy image、移出迴圈昂貴效果 | ✅ 完成（見 §9） |
| P1 | 補 dirty-state 守護 + URL 快篩同步 + ErrorBoundary | ✅ 完成（見 §9） |
| P2 | 長文字改 textarea、集合容器改 fluid、Dialog 高度收斂 | ✅ 完成（見 §9） |
| P2 | 建立 `docs/ux-guidelines.md` 與 `.ux/audit-ledger.json` | ✅ 完成（`docs/ux-guidelines.md`、`.ux/audit-ledger.json`） |
| P2 | 跑 `--verify-convergence --audit-only` 讓 73 個介面全數進入可追蹤稽核 | ⬜ 未做：Judge gate 已滿足，但仍有未稽核介面；不偽造稽核標記 |
| 選配 | 跑 `--dom-only`（getComputedStyle 光學對比 + jank 快篩，0 張圖） | ⬜ 未做 |

## 7. 限制
- 僅靜態 + 語意審查；合成對比／閃爍／jank 仍需瀏覽器驗證（`--dom-only` 未跑）。
- 已有 ledger 且 60 個異動檔案已稽核、Judge 已簽核；非異動介面仍為 `pendingAudit`，故 `--verify-convergence` 未達 `converged: true`。
- 掃描器 `urlSyncHooks` 只認 pushState/popstate；本專案用 react-router `useSearchParams`（已人工補查）。
- 剩餘 6 項 high 為 prop 名稱假陽性，已人工確認並以 `--allow-exception` 記錄。

## 8. 使用者補充需求（待辦與已完成）
- [x] **`/cases` 表格欄位排序**（2026-12-21 完成）：`client/src/hooks/useCaseList.ts`、`client/src/components/CaseListTable.tsx`、`client/src/pages/CaseList.tsx` 已於表格欄位名稱（`<th>`）直接支援點擊排序，含方向圖示與 `aria-sort`（無額外按鈕）。
- [x] **`/tasks` 主管權限導覽入口**（2026-12-21 完成）：`client/src/constants/navigation.ts:18` 已將 `/tasks` 角色擴充為 `["pm", "admin", "engineer"]`。
- [x] **`/admin/locations` 寫入防呆與 Toast 通知**（2026-12-21 完成）：`server/src/routes/locations.ts` 新增 `DELETE /api/locations/:id`（檢查 `case_locations` 關聯防誤刪）；`client/src/api.ts` 新增 `deleteLocation`；`client/src/pages/LocationSync.tsx` 補上補綁／新增確認防呆、防連點、編輯／刪除正式區域 Modal 與 `AlertToast` 通知。
- [x] **`/admin/locations` 側邊導覽入口**（2026-12-21 檢查確認已完成）：`App.tsx:157` 與 `adminSettings.ts:28` 確認開放給工程主管（`pm`），且 `client/src/components/AppSidebar.tsx:104` 已包含 `/admin/locations`（「區域主檔與位置管理」）入口。
- [x] **`/cases/:id` 區塊上下對調**（2026-12-21 完成）：`client/src/components/CaseInfoCard.tsx` 已將「處理資訊」與「問題與處置說明」上下對調，順序改為：位置與區域 → 處理資訊 → 問題與處置說明（`npm run typecheck` 通過）。
- [x] **`/cases/:id/submit` 照片整理卡片工程階段**（2026-12-21 完成）：`client/src/pages/SubmitVerification.tsx:375-391` 已由 3 階段 Pill 切換改回 `<select>` 下拉選單。
- [x] **第三方入口路由收斂**（2026-12-21 完成）：`client/src/App.tsx:84-99` 已收斂為單一入口 `/portal`，`/third-party` 改為 `<Navigate to="/portal" replace />`。
- [ ] **PDF 稽核紀錄中文化**（2026-12-28 新增，OPEN，追蹤編號：`docs/acceptance/findings.md` F-37）：匯出 PDF 勾選「稽核紀錄（僅內部）」時，內容是機器字串（動作 `create_location`／`attached`、箭頭 `old → new` 加一串 ID），查核的人看不懂；希望改成中文自然語言句子呈現（如「新增區域 AA101」「將案件 #A-123 綁定至 AA101」），以案號、圖面編號等人類可讀識別代替 UUID；資料庫 `audit_logs` 原始值不動，只在產出 PDF 時翻譯。證據：`server/src/services/pdfRenderer.ts:235`、`server/src/services/reportDataBuilder.ts:251-265`。
- [ ] **桌面收合 icon rail 完整版**（下個階段，OPEN，追蹤編號：`docs/acceptance/findings.md` F-38）：icon rail（功能選單／設定／實驗室分群標題＋圖示列）方向不錯但不完整，已滾回方型漢堡鈕；下個階段再補齊：自訂 tooltip（portal 懸浮提示，原生 title 已因無障礙掃描移除）、語言切換入口、數字徽章、設定子選單不扁平化等，再評估 rail 與方形漢堡的收合模式。
- [x] **Case Detail 手機浮動操作列**（2026-12-30 完成，追蹤編號：`docs/acceptance/findings.md` F-39）：已新增 `CaseDetailActionBar.tsx`、`CaseStageActionsSheet.tsx`、`useCaseStageActions.ts`，取代並刪除舊 `CaseMobileActionBar.tsx`；`App.tsx` 僅於 `/cases/:id` 隱藏全域底導覽列，`CaseActionCard.tsx` 移除手機重複按鈕，`CasePhotosSection.tsx` 加上 `#case-photos-section` 高亮錨點，`AlertToast.tsx` 支援 inline `返回清單` action。全部靜態閘門與 60/60 後端測試通過（實機手機 UAT 待補）。

## 9. 修復紀錄（P0 + P1 + P2，分支 `fix/ux-health-audit`）

| 階段 | 項目 | 實作 |
|---|---|---|
| P0 | 4 群、10 處重複實體卡片 | 新增 `components/entity/EntityCard.tsx`、`EntityRow.tsx`、`EntityIdBadge.tsx`，全部呼叫點改用共用元件 |
| P0 | 深色 overlay 按鈕對比（2 處） | `bg-white/15` → `bg-slate-700` + `border-slate-400/70` |
| P0 | 非語意點擊 | `CaseAuditTimeline` 改 `<button type="button">` + `aria-expanded` |
| P0 | 對話框角色 | `PhotoAnnotator` 改用共用 `Dialog`，補 `ariaLabel`、`max-h-dvh`、禁止誤關 |
| P1 | 輸入回應性 | `useCaseList`、`QuickReport`、`LocationSync` 搜尋改用 `useDeferredValue`， QuickReport 補 `role="status"` 搜尋中提示 |
| P1 | 清單圖片 | 照片列 `<img>` 補 `loading="lazy" decoding="async"` |
| P1 | 迴圈昂貴效果 | `WorkflowPipeline`、`Dashboard` 的 `transition-all` 改為限定屬性的 transition |
| P1 | 離開守護 | 新增 `hooks/useDirtyExitGuard.ts`，QuickReport 有未送出變更時攔截 beforeunload／popstate |
| P1 | URL 狀態同步 | `useCaseList` 以 `setSearchParams(..., { replace: true })` 回寫快篩（含 `trade`/`symptom`/`priority`/`engineer`），並保留 back/forward 還原 |
| P1 | 錯誤邊界 | 新增 `components/ErrorBoundary.tsx` 並包住 `main.tsx` 的 `<App />` |
| P2 | 長文字欄位 | 4 處單行 input 改為 `<textarea rows>` + `resize-y` |
| P2 | 集合容器 | QuickReport／SubmitVerification 容器加 `lg:max-w-6xl`（含 `SubmitVerification.tsx:449` 底部固定送出列） |
| P2 | Dialog 高度 | `Dialog.tsx` 預設 `max-h-[85dvh]` + `overflow-y-auto`，全螢幕 annotator 可主動 opt-out |
| P2 | 機械性 token | 66 個表單控制改 `text-base md:text-sm`；38 個 `shadow-2xl` 降為 `shadow-lg`；14 處 `text-[11px]` 升為 `text-xs` |

### 驗證結果

| Gate | 結果 |
|---|---|
| `npm run typecheck` | PASS |
| `npm run build:server` / `npm run build:client` | PASS |
| `npm test` | 33/33 PASS |
| `npm run accept:static` | FAIL=1（既有 `userService.ts:33` 環境守衛下的 fallback 字面值，`main` 亦相同；非本次 UX 異動） |
| UX 熱點重掃 | 137 → 129（P0）→ **6**（P0+P1+P2）；severity high 14 → 6，medium 123 → 0 |
| 殘留 6 項 high | `CROSS_FILE_ENTITY_CARD_DRIFT` prop 名稱假陽性；Independent Final Judge 已確認標記集中於共用元件 |

### 稽核簽核

- `.ux/audit-ledger.json`：60 個異動檔案已 `--mark-audited --modified`，並以 `--allow-exception` 記錄 6 項 prop 名稱假陽性。
- Independent Final Judge：`--mark-judge-pass` 已簽核（git diff 逐檔審查、無 regression）。
- `--verify-convergence`：Judge gate 已滿足；仍有未稽核介面時屬全站稽核範圍，非本次 UX 熱點。
