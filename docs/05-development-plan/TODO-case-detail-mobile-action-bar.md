# TODO：Case Detail 手機浮動操作列（Option A + Effortless Return）

- 狀態：IMPLEMENTED（2026-12-30；static gates + 60/60 server tests PASS；live mobile UAT pending）
- 來源：與 Gemma 討論後的使用者追加規格（下方原文照錄）
- 適用：僅手機版 Case Detail 流程頁；桌面版不變
- 追蹤：`docs/acceptance/findings.md` F-39

## 與目前 main 現況的差異（動工前必讀）

1. **規格前提與現況的差異（已釐清並實作）**：實際 `CaseMobileActionBar.tsx` 原已存在並以 `fixed bottom-[72px]` 疊在浮動底導覽列上（缺 `env(safe-area-inset-bottom)`）；本次已以 `CaseDetailActionBar.tsx` 取代並刪除舊檔。`SubmitVerification.tsx:451` 舊式 `bottom-[72px] md:left-64` 延後至獨立 PR（追蹤 `F-40`）。
2. **手機導覽列 hide-on-scroll（已釐清並強化）**：`AppMobileNav.tsx` 原已使用 `window` capture scroll listener；本次已補上換頁重置、過濾非主捲動容器、`rAF` 節流、移除平移光暈 `backdrop-blur-sm`，並於 `/cases/:id` 以 `matchPath` 隱藏全域底導覽列。
3. `handleReturnToList` 用 `window.history.state?.idx` 判斷站內來路：需驗證目前 react-router 用法下是否帶 `idx`（BrowserRouter + Routes 的 history state 形狀），不成立時 fallback `/cases` 仍可運作。
4. 檔案大小以本專案 AGENTS 為準（components ≤400 行、pages >500 審查拆分）；規格的 ≤250 行/檔可作為新檔目標。
5. i18n 建議鍵名 `caseDetail.*` 與既有 `uiPhrases.ts` 的 exact-string 字典風格不同，實作時擇一對齊（建議沿用既有字串 key 風格，zh/en/vi 三語齊全）。

## 原始規格（Gemma 討論版，原文照錄）

Handoff Spec: Case Detail Mobile Floating Action Bar (Option A + Effortless Return)

Target: client/ (React + Vite + TypeScript)
Scope: Mobile viewport (< md / existing mobile breakpoint) on Case Detail route; desktop layout unchanged.
Pre-flight: Create isolated Git worktree / backup branch before modifying files.

### 1. Problem & Goal

On mobile Case Detail, a rectangular sticky dual-button bar (登記卡關 / 提交驗證) is currently stacked directly above the rounded floating Bottom Navigation bar, and both disappear when the user scrolls up.

Target state (Option A + Effortless Return):

Hide the global Bottom Navigation bar on the Case Detail route.

Replace it with a pinned floating rounded Action Bar matching the exact visual tokens (border radius, horizontal inset, surface, shadow) of the new rounded Bottom Navigation bar.

Eliminate duplicate action buttons between the Stage Status Card and the bottom bar by consolidating secondary/exception actions into a Bottom Sheet (matching the existing Stage 1 審核 Bottom Sheet pattern).

Guarantee one-tap effortless return to the previous page at any scroll position and immediately after completing a stage action (提交驗證, 登記卡關, etc.).

### 2. Layout & Visibility Rules

| Element | Mobile Case Detail Behavior |
|---|---|
| Global Bottom Nav | Hidden on Case Detail route (`/cases/:id` or equivalent). |
| Floating Action Bar | Always pinned (fixed bottom-0 inset-x-0), never hides on scroll. Respects `env(safe-area-inset-bottom)`. |
| Scroll Container Padding | Add bottom clearance (`pb-[calc(5.5rem+env(safe-area-inset-bottom))]`) so the last card is never obscured by the pinned bar. |
| Stage Card Buttons | Remove duplicated mobile action buttons （變更派工， 判定重複， etc.) from inside the Stage Status Card once moved to the Action Bar / Bottom Sheet; keep status title and prerequisite checklist inside the card. |
| Desktop (>= md) | Unchanged. |

### 3. Floating Action Bar States & Effortless Return Spec

**State 1: User Has Actionable Steps in Current Stage (e.g., Stage 2 處理中)**

Single floating rounded capsule containing up to 3 thumb-zone controls (all tap targets >= 44×44px):

| Slot | Control | Behavior |
|---|---|---|
| Left (fixed) | Compact icon button ← (aria-label: 返回清單） | Always-available 1-tap return from any scroll depth without scrolling back to Card 1. Calls `handleReturnToList()`. |
| Middle (conditional) | Secondary button ⋯ 更多 (or direct label if only 1 secondary action exists) | Opens Stage Actions Bottom Sheet listing exception/secondary actions for the current stage (e.g., Stage 2: 登記卡關， 變更派工， 判定重複）. Omit slot if 0 secondary actions exist. |
| Right (flex-1) | Primary CTA (e.g., 提交驗證） | Advances the workflow. Uses semantic primary theme tokens. |

Prerequisite Guard on Primary CTA:

When a mandatory check is incomplete (e.g., ✗ 缺改善後照片（無法略過）), render the primary CTA in a muted/hinted state (e.g., label 待補改善後照片 or muted primary token) while keeping it clickable.

Clicking it in this state must not submit; instead, call `scrollIntoView({ behavior: 'smooth', block: 'center' })` on the missing evidence/photo section, apply a brief highlight ring (~1.5s), and show a concise toast explaining what is missing.

**State 2: Post-Completion / No Remaining Action for Current Role**

Triggered immediately after a stage-completing action succeeds （提交驗證， 登記卡關， 判定重複， etc.) or whenever the current user has no primary CTA in the Case's current stage:

Non-blocking Success Toast with Return Action:

Display a toast confirming completion (e.g., 已提交驗證 / 已登記卡關） with an inline 返回清單 action button.

Do not force an immediate silent redirect (users may want 1–2 seconds to confirm the updated status badge or export PDF).

Action Bar Auto-Transforms to Return CTA:

When the current user has no further primary CTA in the new stage, the floating capsule seamlessly switches to a single prominent thumb-zone pill button: ← 返回清單 (spanning the capsule width, or paired with ⋯ 更多 only if valid post-submission actions remain).

If the user's role does have permission to act on the newly entered stage (e.g., admin/pm transitioning Stage 2 → Stage 3), keep State 1 with the leftmost ← quick-back button + the Success Toast's 返回清單 button so returning remains 1 tap away.

Navigation Helper (`handleReturnToList`)

```ts
// Prefer browser history when arriving from in-app list/tasks to preserve filters & scroll;
// fall back to Case List route when opened via deep link.
function handleReturnToList(): void {
  const hasInAppReferrer = window.history.state?.idx > 0;
  if (hasInAppReferrer) {
    navigate(-1);
    return;
  }
  navigate('/cases', { replace: true });
}
```

### 4. Stage Actions Bottom Sheet Spec

Reuse the existing Bottom Sheet modal pattern (aligned with Stage 1 審核 Bottom Sheet).

Header: Current stage name (e.g., 關卡 2：例外操作） + close button (×).

Items: Uniform list rows (min-h-[48px]), left icon + action label + right chevron.

Stage 2 items: 登記卡關 (semantic warning/amber token), 變更派工 (neutral token), 判定重複 (semantic danger/red token).

Map other stages dynamically via a stage-to-actions config helper (no hardcoded stage conditionals inside JSX).

Dismissal: Backdrop tap, swipe-down (if supported by existing sheet), or Escape key.

### 5. Component & Code Guardrails

Suggested file split (enforce Clean Code: <= 250 lines/file, <= 30 lines/function, <= 3 nesting levels, <= 3 params):

- `CaseDetailActionBar.tsx` — Floating capsule rendering State 1 / State 2 + ← back button.
- `CaseStageActionsSheet.tsx` — Bottom Sheet for secondary/exception stage actions.
- `useCaseStageActions.ts` — Derives `{ primaryAction, secondaryActions, missingCheckTargetId, hasRemainingAction }` from (caseDetail, currentUser).

Theming (#10 Dark Mode readiness): Use semantic CSS variables / Tailwind tokens only; zero hardcoded hex colors.

i18n (#11 uiPhrases.ts): Add/verify keys across all 3 supported locales in uiPhrases.ts:

| Key (suggested) | zh-TW | en | 3rd Locale (uiPhrases.ts) |
|---|---|---|---|
| caseDetail.backToList | 返回清單 | Back to List | [Match existing 3rd locale] |
| caseDetail.moreActions | 更多操作 | More Actions | [Match existing 3rd locale] |
| caseDetail.stageExceptionTitle | 關卡例外操作 | Stage Actions | [Match existing 3rd locale] |
| caseDetail.missingAfterPhotoCta | 待補改善後照片 | Add After Photo | [Match existing 3rd locale] |
| caseDetail.actionDoneReturn | 已完成，返回清單 | Done — Back to List | [Match existing 3rd locale] |

### 6. Acceptance Criteria

- [x] Global Bottom Navigation bar is hidden on mobile Case Detail; no dual-bar stacking occurs.
- [x] Floating Action Bar shares the rounded floating geometry and semantic theme tokens of the Bottom Navigation bar and stays pinned while scrolling. `[STATIC_ONLY — live mobile UAT pending]`
- [x] Tapping the leftmost ← button returns to the previous list/view from any scroll position (preserving list state when navigated from in-app, falling back to role-aware `/cases` or `/tasks` on deep link). `[STATIC_ONLY — live browser history UAT pending]`
- [x] Clicking 提交驗證 when required photos are missing smoothly scrolls to and highlights the photo section instead of failing silently. `[STATIC_ONLY — live animation UAT pending]`
- [x] Secondary/exception actions （登記卡關， 變更派工， 判定重複） open cleanly via ⋯ 更多 Bottom Sheet and are not duplicated inside the Stage Status Card on mobile.
- [x] After 提交驗證 or 登記卡關 succeeds, a toast with a 返回清單 shortcut appears, and if the user has no remaining primary action in the new stage, the pinned bar becomes a full-width ← 返回清單 button.
- [x] All new strings exist in all 3 languages in `client/src/i18n.tsx` (`MESSAGES`); no hardcoded hex colors added; TypeScript build and static gates pass cleanly.
