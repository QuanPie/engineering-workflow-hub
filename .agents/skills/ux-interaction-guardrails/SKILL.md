---
name: ux-interaction-guardrails
description: 'High-throughput, token-conscious UX usability and visual hierarchy guardrails for web UIs (v8.6). Uses a 2+1+Judge pipeline with <12KB full-coverage read-only --compact scanning, universal WCAG alpha-composited optical contrast math (Tailwind/#hex/CSS-vars, separating clickable buttons from static tags), exhaustive R1-R6 rubric, and dual-lock SHA-1 .ux/audit-ledger.json convergence (enforcing independent Final Judge --mark-judge-pass whenever >=2 files are modified). Use when asked to improve UX, 優化使用者體驗, 調整UI互動與視覺層級, 暗色模式按鈕對比, 跨頁元件一致性, 原位操作與快速篩選, 等待進度與防卡頓, 視窗即時縮放, or 防呆設計.'
metadata:
  version: "8.6.0"
  architecture: "universal-optical-contrast-dual-lock-judge-monorepo-v8.6"
---

# ux-interaction-guardrails

Orchestrate exhaustive, deterministic UI usability refactoring and UX audits through an XML-structured, tech-stack-specialized `2+1+Judge` pipeline with `< 1s` / `< 12 KB` read-only full-coverage `--compact` indexing, a **Universal Alpha-Composited Optical Contrast Engine** (`Tailwind` / `#hex` / `rgb()` / `.css` variables), a **6-Gate Per-File Rubric (`R1`-`R6`)**, and a **Dual-Lock SHA-1 Convergence Ledger (`.ux/audit-ledger.json`)** requiring an independent `git diff` **Final Judge (`--mark-judge-pass`)** whenever `>= 2` files are modified.

<core_invariants>
These universal UX invariants (enforced as the **6 Mandatory Rubric Gates `R1`-`R6`** across every interactive file) apply across every framework version, theme polarity, language script, viewport, and LLM model:

- **`R1` - Density-Aware Cross-File Entity & Technical Component Uniqueness (1-Hop, Form-Safe)**: Every recurring technical shell (`Modal`, `Drawer`, `Toolbar`) and **same-density Domain Entity Display Card/Row** (`>= 2` views sharing media-card or compact-row anatomy, excluding `<form>` containers) MUST converge onto **one canonical shared component** with controlled slots (`badgeSlot`, `metaSlot`, `actionSlot`). Across **intentionally different layout densities** (`medium` `cross-density-subprimitive`, e.g., cover card vs. 44px compact lookup row), preserve distinct shells and share canonical **sub-primitives** (ID/source badges, formatters, action hooks).
- **`R2` - In-Place Continuity, Quick Tag Filtering & Anti-Jank Fluency (`< 100ms` Response)**: Execute collection previews/playback, bookmarks, and tag-chip quick-filters **in place** (inline, persistent mini-bar, or Drawer) without forced tab jumps. Light up `:active` / selected states within `< 100ms`, decouple typing from heavy filtering (`useDeferredValue` / `150-250ms` debounce), debounce `history.replaceState` (`>= 300ms`), gate `ResizeObserver` updates on column-count changes, enforce `loading="lazy" decoding="async"` on repeating list `<img>` (`LIST_IMAGE_MISSING_LAZY_DECODE`), and ban `backdrop-blur-*` / `transition-all` inside repeating items and item primitives (`LOOP_EXPENSIVE_VISUAL_EFFECT`).
- **`R3` - Atomic `popstate` URL History Sync & Dirty-State Dual Exit Guards**: Sync view/tab switches via `pushState` and live search/tag filters via debounced `replaceState`. On `popstate` (indexed in `structuralMap.urlSyncHooks`), **reset omitted query params to clean defaults AND apply target tab/view BEFORE hydrating restored filters** so tab-change side effects never wipe restored filters. Guard dirty non-autosaved forms/modals (`isDirty`) with both SPA route/backdrop confirmation and `beforeunload`.
- **`R4` - Waiting ETA, Progressive Backoff Polling, Query Error States & Safe Feedback**: Enforce anti-flicker loading (`150-300ms` delay, `300-500ms` min) and visible `error / isError / ErrorBoundary` handling on every `useQuery / useSWR` view (`QUERY_MISSING_ERROR_STATE`). For tasks `> 3-5s`, show **client-side moving-average ETA** when `M/N` exists (`0` server requests) or **stage milestones + local elapsed timer + background mode** when indeterminate (`2s->4s->8s->15s` backoff + `document.hidden` pause). Route `> 40-50` char prose fields to auto-growing `<textarea>` (search/filter inputs exempt), and keep auth/server errors anti-enumerative and stack-trace-free.
- **`R5` - Content-Typed Viewport Utilization, `<= 85-88dvh` Modals & Live Resize Without Reload**: Constrain prose (`45-75ch`) and single-column forms (`max-w-2xl/3xl`), but use fluid containers (`auto-fill / minmax()`) on multi-column grids, tables, and workspaces (`COLLECTION_NARROW_MAX_WIDTH`). Cap centered Modals at `<= 85-88dvh` (`MODAL_UNBOUNDED_HEIGHT`, never `95vh/100vh`; `fullscreen ? max-h-dvh : max-h-[85vh]` toggles and `inset-y-0` Drawers exempt) with `overflow-y-auto` bodies and pinned footers, and adapt JS grids/virtualizers live on resize without reload.
- **`R6` - Universal Optical Surface Contrast (Clickable Controls != Static Tags), `1:<=2:N` CTA, Icon-vs-Text & CJK**: Compute actual alpha-composited sRGB luminance against the enclosing parent container (`SURFACE_CAMOUFLAGE_CONTROL`, across Tailwind, `#hex`, and `.css` variables; floating media overlays and `<button><img/></button>` thumbnail wrappers are exempt):
  - **Clickable Controls (`<button>`, `<a>`, inputs, tabs)**: MUST achieve **`>= 1.32:1` composited fill contrast OR `>= 2.20:1` border/ring contrast** on dark surfaces (`>= 1.08:1` fill or `>= 1.40:1` border on light surfaces). **Never style clickable dark-card buttons with faint `<= /20` translucent tints** (e.g. `bg-indigo-500/15`, which blends to `1.19:1`); use solid elevated surfaces (`bg-slate-800 hover:bg-slate-700 border/ring-slate-600` or `border-indigo-400/60`) or `>= /30` tinted fill + `>= /60` bright border!
  - **Non-Clickable Static Tags/Badges**: Subtle `/10` to `/20` tints + `/30` borders are reserved strictly for non-interactive pills (`fill >= 1.12:1` or `border >= 1.45:1`).
  - Keep `<= 1` solid Primary CTA per Modal/view branch (`MULTI_PRIMARY_CTA`, `LOOP_REPEATED_PRIMARY_CTA`), polarity danger tokens, 3-Tier Icon-vs-Text, and CJK resilience (`px-* whitespace-nowrap`, `min-w-0`, `>= leading-snug`).
- **Dual-Lock SHA-1 Convergence & Scoped Exception Escape Hatches**: Queue all unverified interactive surfaces into `shards`, fix/report 100% of coordinates without Top-K truncation, avoid global rule disables via inline `// ux-ignore: RULE_ID`, `ruleOverrides.scopedIgnores`, or `--allow-exception "<reason>"`, and pass `node scripts/ux-scan.js --verify-convergence` (which enforces `--mark-judge-pass` whenever `>= 2` files are modified).
</core_invariants>

<project_adaptation_priority>
The repository's auto-detected root (`repoRoot`, even when scanning monorepo subdirectories like `apps/web/src`), `techStack` major versions, `.css` variable tokens, `scopedIgnores` / `projectConventions` in `.ux/env-profile.json`, and `docs/ux-guidelines.md` take strict precedence whenever they satisfy `<core_invariants>`.
</project_adaptation_priority>

<output_communication_contract>
Keep internal orchestration invisible and protect the user's token budget:

- **Read-Only `< 12 KB` `--compact` Scans & Mandatory Judge Disclosure**: `node scripts/ux-scan.js --compact` is **100% read-only on disk** (never dirtying `git status`; only `--probe` / `--sync-profile` writes `.ux/env-profile.json` or `docs/ux-guidelines.md`). In Mode A when `>= 2` files are modified, **never declare completion without running an independent Final Judge Agent (`--mark-judge-pass`) and stating 1 concise line summarizing the Judge's `git diff` verdict and reviewed file count**. Never report ms, shard counts, `Stage 0-3` labels, `refactoringLineCapGuards` line caps, or Track A internal diagnostics.
- **Opt-In Browser / Native-CDP Gate (`skip-by-default`)**: Never launch browsers without Step 1 consent or `"本次跑完整驗證"` / `"本次跑 DOM 快篩"`. Append 1 short reminder sentence when skipped by default noting `--dom-only` (includes live `getComputedStyle` optical button contrast check, 0 images) or `--with-screenshots` is available anytime.
</output_communication_contract>

## Steps

### Step 0: Auto-Rooted Read-Only Profile & SHA-1 Audit Ledger Check

1. **Monorepo-Safe Profile & Ledger**: `ux-scan.js` walks upward to locate the true `repoRoot` (`.ux/env-profile.json`, `docs/ux-guidelines.md`, `pnpm-workspace.yaml`, `.git`) even when passed a subdirectory (`apps/web/src`). Run `--probe` (or `--sync-profile`) ONLY when initializing/updating `.ux/env-profile.json` or syncing `baseline-skill-version: "8.6.0"`.

### Step 1: Interactive Scope & Token-Budget Gate + Single `--compact` Pre-Scan

1. **Interactive Scoping Questions** (Skip items locked in `docs/ux-guidelines.md`; honor conversational overrides):

   - **Q1 - Scan Mode**: **Full Baseline Scan (`full`)** (add `--force-rescan` only to re-audit unchanged SHA-1 verified files) vs. **Incremental Scan (`incremental`)** (`--changed`, `--since`, `--files`).
   - **Q2 - Role, Touch & Density Presets** *(Ask ONLY when `docs/ux-guidelines.md` is absent)*.
   - **Q3 - Baseline Consent & Browser Budget** *(Default OFF / `skip-by-default`)*: Ask before creating `docs/ux-guidelines.md`, and offer **(A) Static + Dual-Lock Convergence Judge Only (Default)**, **(B) DOM, Optical Contrast & Jank Fast-Check (`--dom-only`, 0 images)**, or **(C) Full Contact-Sheet Check (`--with-screenshots`)**.

2. **Run Single Read-Only `--compact` Pre-Scan Silently**: Consume `< 12 KB` full-coordinate `slices` (decorative `10-11px` counter badges omitted from hotspot noise), `[SEMANTIC_AUDIT|R1-R6]` surfaces, `auditLedger`, `structuralMap`, and `entityViewClusters`.

### Step 2 & Step 3: Exhaustive `R1`-`R6` Execution & Dual-Lock Convergence (`references/execution-and-sharding.md`)

- **Turn-1 Parallel Batch-Read & `R1`-`R6` Check**: Parallel-read all assigned shard files and `pendingUrlSyncHooks` in Turn 1; check all `R1`-`R6` gates across 100% of coordinates.
- **Mode A (Refactoring + Dual-Lock Judge Convergence)**: Conditional **Stage 0** -> parallel shards (**Stage 1 + Stage 2**, stamping `node scripts/ux-scan.js --mark-audited <csv> --modified`, using `--allow-exception "<reason>"` or `// ux-ignore: RULE_ID` for verified architectural exceptions) -> **Stage 3**: whenever **`>= 2` files were modified**, spawn an **independent read-only `Final Judge Agent`** to audit `git diff` against `R1`-`R6` and run `node scripts/ux-scan.js --mark-judge-pass <modifiedCsv>`, then run `node scripts/ux-scan.js --verify-convergence` + `qualityGates` until `converged: true` (`EXIT=0`).
- **Mode B (Read-Only Audit)**: Parallel `Stage 0/1/2` Auditors stamp `--mark-audited <cleanCsv>` and `--mark-open <openCsv> --notes "..."`, then verify 100% inspection via `node scripts/ux-scan.js --verify-convergence --audit-only`.

<self_diagnostics>

- **Track A - Maintainer Entry (OFF by Default)**: Never emit internal Skill debug logs unless asked to test/debug the Skill. Read `ARCHITECTURE.md` first when upgrading this Skill.
- **Track B - Project-Adaptive Feedback Loop (Active & Consent-Gated)**: Trigger ONLY when a rule hits **`>= 3` false positives (`< 50%` precision)** from an intentional project pattern or **`>= 2` shards** hit the same repo exception: ask in `<= 2` plain sentences, then persist `scopedIgnores` / `disabledRules` / `projectConventions` in `.ux/env-profile.json` and `docs/ux-guidelines.md`.
</self_diagnostics>

## Gotchas

- **Never declare Mode A completion before `node scripts/ux-scan.js --verify-convergence` exits `0` (`converged: true`)**: When `>= 2` files are modified, `--verify-convergence` blocks completion until an independent Final Judge reviews `git diff` and runs `--mark-judge-pass`.
- **Never demote clickable dark-card buttons to faint `<= /20` translucent fills (`bg-indigo-500/15`)**: Reserve `<= /20` tints for static tags; clickable buttons need `bg-slate-800/700` solid step-up or `>= /30` tint + `>= /60` border.
