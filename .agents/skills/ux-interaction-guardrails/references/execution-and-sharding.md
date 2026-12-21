# High-Throughput `2+1+Judge` Execution, Read-Only Auto-Rooted `--compact` Dispatch, Scoped Exceptions & Dual-Lock Final Judge Convergence

Load this orchestration reference in the Lead Agent when coordinating full-baseline or multi-file incremental workflows.

<core_invariants>

## 1. Monorepo Auto-Rooted, Read-Only `< 12 KB` `--compact` Dispatch

- **Auto-Resolved `repoRoot` & Zero `git status` Pollution**: `node scripts/ux-scan.js [targetDir] --compact` automatically walks upward from `targetDir` or `--config` to locate the true `repoRoot` (`.ux/env-profile.json`, `docs/ux-guidelines.md`, `pnpm-workspace.yaml`, `.git`) so passing `apps/web/src` never loses `techStack`, `desktopOnlyTouchExempt`, `themePolarity`, or `urlSyncHooks`. Scans are **100% read-only on disk** (write/sync `.ux/env-profile.json` and `docs/ux-guidelines.md` ONLY via `--probe` or `--sync-profile`).
- **Full-Coverage Shards, Full Line Lists & Micro-Badge De-Noising**: Queues both `high`/`medium` static violations (printing **100% of folded line coordinates** without `(+N more)` truncation, omitting decorative `10-11px` counter `<span>`s from hotspot noise) and zero-hotspot interactive views (`[SEMANTIC_AUDIT|R1-R6]`), skipping only stateless leaf icons and unchanged SHA-1 `"PASS"` files in `.ux/audit-ledger.json`. Keep `refactoringLineCapGuards` strictly internal for Mode A file splitting (**never report line counts as UX defects**).

## 2. Turn-1 Batch-Read & Exhaustive 6-Gate Rubric (`R1`-`R6`, Zero Top-K Truncation)

- **Turn-1 Parallel Batch Inspection**: Inspect all assigned `shards[].files` and `pendingUrlSyncHooks` in parallel on Turn 1.
- **Mandatory Per-File 6-Gate Rubric (`R1`-`R6`)**: Evaluate **every assigned file** against all 6 gates without stopping at Top-K findings:
  - **`R1` Reuse**: Same-density entity cards/rows share 1 canonical component with slots; cross-density views share sub-badges/formatters; modals/toolbars use shared shells.
  - **`R2` In-Place & Fluency**: Previews/playback/quick-tag filters run in place; `< 100ms` active feedback; deferred/debounced search; `loading="lazy" decoding="async"` on list `<img>` (`LIST_IMAGE_MISSING_LAZY_DECODE`); zero loop/primitive `backdrop-blur` or `transition-all` (`LOOP_EXPENSIVE_VISUAL_EFFECT`).
  - **`R3` URL `popstate` & Exit Guards**: `pushState` tabs + `>= 300ms` debounced `replaceState` filters; `popstate` (`urlSyncHooks`) resets omitted params and switches tab before hydrating filters; dirty forms have dual exit guards.
  - **`R4` Waiting ETA, Query Errors & Safety**: Anti-flicker loading; every `useQuery / useSWR` view handles `error / isError / ErrorBoundary` (`QUERY_MISSING_ERROR_STATE`); `> 3-5s` tasks show local `M/N` ETA or stage milestones (`2s->15s` backoff + `document.hidden` pause); neutral auth/server errors; auto-grow prose `<textarea>`.
  - **`R5` Viewport, `<= 85-88dvh` Modals & Live Resize**: Fluid collection grids (`auto-fill`); centered modals `<= 85-88dvh` (`overflow-y-auto` + pinned footer); column-gated `ResizeObserver` without reload.
  - **`R6` Universal Optical Contrast, CTA, Icon & CJK**: Clickable controls achieve `>= 1.32:1` fill or `>= 2.20:1` border/ring optical contrast on dark surfaces (never faint `<= /20` translucent fills on buttons; reserve `<= /20` for static tags); `<= 1` Primary CTA per Modal/view branch (`MULTI_PRIMARY_CTA`); polarity danger tokens; 3-Tier Icon-vs-Text; CJK resilience.

## 3. `2+1+Judge` Pipeline, 3 Exception Escape Hatches & Dual-Lock Final Judge Gate

1. **Stage 0 - Conditional Density-Aware Entity & `urlSyncHooks` Convergence (`shard-0-shared`)**:
   - Converge `same-density-card-or-row` (`high`) onto 1 canonical Card/Row, share sub-badges for `cross-density-subprimitive` (`medium`), fix `urlSyncHooks`, and stamp inspected hooks.
2. **Stage 1 & Stage 2 - Parallel Shards + Deadlock-Free Exception Handling**:
   - Execute Stage 1 (`R1`-`R5` + internal `refactoringLineCapGuards` splitting) -> Stage 2 (`Pass 2A` batch script + `Pass 2B` `R6` optical contrast, CTA, Icon-vs-Text & CJK).
   - **Shard Sign-Off & 3 Exception Escape Hatches (Zero False-Positive Deadlocks)**:
     - **Mode A**: Run `node scripts/ux-scan.js --mark-audited <csv> --modified --notes "R1-R6 verified"`. When a static hit is a **verified architectural exception**, never disable the rule globally - resolve cleanly via: (a) inline `// ux-ignore: RULE_ID <reason>` (or `{/* ux-ignore: RULE_ID */}`), (b) `ruleOverrides.scopedIgnores: [{ "file": "...", "rule": "...", "reason": "..." }]` in `.ux/env-profile.json`, or (c) `--mark-audited <file> --allow-exception "<concrete justification >= 12 chars>"`.
     - **Mode B**: Stamp clean files via `--mark-audited <cleanCsv>` and defective files via `--mark-open <openCsv> --notes "<R1-R6 summary>"`.
3. **Stage 3 - Dual-Lock Independent `Final Judge Agent` (`>= 2` Modified Files) + `--verify-convergence`**:
   - **Mandatory Independent Judge Gate (`modifiedFileCount >= 2`)**: Whenever Mode A modifies **`>= 2` files**, you MUST spawn an **independent read-only `Final Judge Agent`** to audit `{ git diff + R1-R6 Contract }` for missed dark camouflaged buttons, dual Modal Primary CTAs, hollow handlers, or `popstate` bugs. Once clean (after max 1 fix pass if issues are found), the Judge stamps `node scripts/ux-scan.js --mark-judge-pass <modifiedCsv> --notes "<Judge verdict>"`. (Single-file edits `<= 1` file skip this sub-agent automatically to save tokens.)
   - **CLI Convergence Verification**: Run `node scripts/ux-scan.js --verify-convergence` (`--audit-only` in Mode B) + `qualityGates`. `--verify-convergence` exits `2` (`converged: false`) if any static violation, unaudited surface, or required `--mark-judge-pass` signature is missing! Report 1 concise line summarizing the Final Judge verdict and reviewed file count in your user handoff.

## 4. Opt-In Browser & Zero-Dep Native Chrome CDP Gate (`scripts/ux-browser-check.js`)

- Run ONLY with Step 1 consent or `"本次跑完整驗證"` / `"本次跑 DOM 快篩"` (Playwright -> Puppeteer -> local Chrome `--headless=new` RFC-6455 WebSocket; `--dom-only` measures overflow, sibling overlap, modal clipping, Long-Task jank, AND live `getComputedStyle` optical button contrast with 0 images; `--with-screenshots` stitches 1 `contact-sheet.png`).

## 5. Project-Adaptive Feedback Loop (Track B Active, Track A Silent by Default)

- Keep Track A internal logs OFF by default. Trigger Track B ONLY when a rule hits **`>= 3` false positives (`< 50%` precision)** from an intentional project pattern or **`>= 2` shards** hit the same repo exception: ask in `<= 2` plain sentences, then persist `scopedIgnores` / `projectConventions` in `.ux/env-profile.json` (+ `--sync-profile`) and `docs/ux-guidelines.md`.

</core_invariants>
