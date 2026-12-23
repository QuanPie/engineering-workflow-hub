# UX 實作準則（工程進度與工作流管理平台）

> 建立日期：2026-12-21（同步：`ux-interaction-guardrails v9.8.0`）
> 來源：`ux-interaction-guardrails v9.8.0` 審查（報告見 `docs/uiux/2026-12-21-ux-health-audit.md`）  
> 适用范围：`client/src`。新增或修改畫面時依此檢查，取得共識後再調整。

## 1. 一致性（R1）

- 同密度的實體卡片／列必須使用共用元件，不可在頁面內重刻：
  - `components/entity/EntityCard.tsx`（`idSlot` / `badgeSlot` / `statusSlot` / `titleSlot` / `metaSlot` / `mediaSlot` / `actionSlot`）
  - `components/entity/EntityRow.tsx`（`variant="row" | "chip"`）
  - `components/entity/EntityIdBadge.tsx`（案號、圖面編號）
- 差異用 slot 表達，不改卡片外框；可點列一律渲染 `<button type="button">`。

## 2. 回應性與連續性（R2）

- 搜尋／快篩用 `useDeferredValue`，避免每次按鍵重算整個清單。
- 重複清單中的圖片加 `loading="lazy" decoding="async"`。
- 迴圈項目內禁用 `transition-all`、`backdrop-blur-*`；改用 `transition-colors`、`transition-transform` 等限定屬性。
- 快篩狀態回寫 URL（`setSearchParams(..., { replace: true })`），支援 back/forward 還原。

## 3. 輸入與離開守護（R3）

- 表單有未送出變更時掛 `hooks/useDirtyExitGuard.ts`，攔截 `beforeunload` 與 `popstate`。
- `<Dialog dirty>` 透過 render-prop 提供 `{ requestClose }`，彈窗內的取消／關閉按鈕應呼叫 `requestClose` 以觸發與 backdrop／Escape 一致的放棄確認。
- 不得用 `confirm` 取代正式錯誤提示；守護只防止誤離。

## 4. 狀態與可及性（R4 / R6）

- 按鈕／連結需有可見焦點與語意；深色表面按鈕不可使用 `bg-white/15` 等低對比填充，需有明確 border。
- 小於 12px 的文字不可作為可讀內容；表單控制手機端至少 16px（`text-base md:text-sm`）以免 iOS 自動縮放。
- 長文字用 `<textarea rows>` + `resize-y`，不用固定高度單行 input。
- 全螢幕覆蓋層用共用 `Dialog`，需有 `ariaLabel`、`role/aria-modal`、合理高度上限；停用 backdrop／Escape 誤關。
- 頂層 `<App />` 由 `ErrorBoundary` 包住，錯誤時提供重載入口。

## 5. 層級與容器（R5）

- 非頂層元件禁用 `shadow-2xl`；一律 `shadow-lg` 或更輕。
- 多欄集合容器用流體寬度（如 `lg:max-w-6xl`），窄 `max-w-xl` 僅限讀取／表單內容。

## 6. 驗證

```bash
npm run typecheck
npm run build:server
npm run build:client
npm test
npm run accept:static
node <ux-skill>/scripts/ux-scan.js client/src --compact
git status --short   # 修改 >=2 檔時需 Independent Final Judge 簽核
node <ux-skill>/scripts/ux-scan.js --mark-judge-pass <csv> --notes "..."
node <ux-skill>/scripts/ux-scan.js --verify-convergence client/src --modified-files <csv>
```

已知限制：掃描器對 prop 名稱的 `CROSS_FILE_ENTITY_CARD_DRIFT` 判定可能誤報（共用化後 prop 仍出現在 slot 內容）；需人工確認後以 `--allow-exception` 記錄，不可直接改規則取綠。
