---
name: ux-interaction-guardrails
description: UX usability audit, UI refactoring, and visual hierarchy guardrails for web frontends (React, Next.js, Vue, Tailwind CSS, Ant Design, AG Grid, CSS-in-JS). Use when asked to review or improve UX/UI usability, fix dark/light contrast or WCAG accessibility, refine CTA hierarchy, consolidate duplicate cards/modals, sync tab/filter URL state, fix responsive resize or modal overflow, eliminate scroll/loading jank, or add dirty-form exit guards and CRUD confirmations.
metadata:
  version: "10.2.0"
  architecture: "non-silent-cli-true-prescribed-fastpath-auto-gate-backfill-differential-g5-g6-directive-guard-v10.2"
---

# ux-interaction-guardrails

Orchestrate deterministic, token-disciplined UI usability refactoring and UX audits through a tech-stack-specialized `2+1+Judge` pipeline featuring **Region- & Theme-Ternary-Aware Static Scanning**, **Per-Hotspot Verdict Dispositions (`hotspotDispositions`)**, **Judge `prescribedFix` Fast-Path & Unjudged-Delta Lite Mechanical Judge**, **Pinned Shard Plans with `--extend-session` & `--switch-mode`**, **`HEAD`-Anchored `lint` + `tsc --noEmit` Quality-Gate Ratchets**, **Shared-Write Delegation (`sharedWriteProposals`)**, and **Proportional Browser Topologies with Custom Project Harness Support**.

<core_invariants>
These universal UX invariants (the **6 Mandatory Rubric Gates `R1`-`R6`**) apply across every framework version, styling engine (`tailwind`, `antd-css-in-js`, `css-modules`, `hybrid`), polarity, language, and viewport:

- **`R1` - Density-Aware Cross-File Entity & Technical Component Uniqueness (1-Hop, Form-Safe)**: Converge recurring shells (`Modal`, `Drawer`, `Toolbar`) and **same-density Domain Entity Cards/Rows** (`>= 2` non-form views, `entityViewClusters[].occurrences`) onto **one canonical shared component** with slots (`badgeSlot`, `metaSlot`, `actionSlot`). Across distinct densities (`cross-density-subprimitive`), keep distinct shells and share sub-primitives.
- **`R2` - In-Place Continuity, Framework-Native Cells/Nodes & Anti-Jank Fluency (`< 100ms`)**: Run previews, playback, and quick tag filters in place. Respect framework-managed cells/nodes (`AG Grid` `cellRenderer`, `ReactFlow`/`G6`/`X6` nodes). Enforce debounced search, `>= 300ms` `replaceState`, column-gated `ResizeObserver`, `loading="lazy" decoding="async"` on list `<img>`, and zero loop `backdrop-blur-*` / `transition-all`.
- **`R3` - Atomic `popstate` URL Sync & Hydration-Safe Dirty Exit Guards (`FORM_HYDRATION_DIRTY_TRAP`)**: Sync tabs via `pushState` and filters via debounced `replaceState`; on `popstate`, reset omitted params and switch tab BEFORE hydrating filters. Guard dirty forms/modals **strictly on user-initiated edits** (`onValuesChange` + explicit `setIsDirty(false)` reset after `setFieldsValue`/`resetFields`).
- **`R4` - Waiting ETA, Backoff Polling, Query Error States & Tiered CRUD Safety**: Enforce anti-flicker loading, visible `error / isError / ErrorBoundary` on `useQuery / useSWR`, local `M/N` ETA or stage milestones (`2s->15s` backoff + `document.hidden` pause), auto-grow prose `<textarea>`, and Tier 1/2/3 CRUD safety (`Modal.confirm` / `Popconfirm` are compliant Tier-2 dialogs; only native `window.confirm/alert/prompt` is flagged).
- **`R5` - Content-Typed Viewport Utilization, `<= 85-88dvh` Modals & Live Resize**: Use fluid `auto-fill` grids on multi-column collections, cap centered Modals at `<= 85-88dvh` (`overflow-y-auto` + pinned footer), and reflow live on resize without reload.
- **`R6` - Daytime-First & Dual-Polarity Optical Contrast (`4.5:1` Text / `3.0:1` Icons & Input Borders), AntD v5 Token Semantics, Region `1:<=2:N` CTA & CJK**: Composite foreground text, placeholders, borders, and button fills over true enclosing surfaces independently across **both Daytime (`light`) and Dark (`dark` / `dark:*` / `isDarkMode`) branches**. In Daytime/Light mode, use crisp `text-slate-900` (primary `15.4:1`), `text-slate-700` (secondary `10.0:1`), `text-slate-600` (muted helper `>= 6.4:1` even on `bg-slate-50/100` cards), `border-slate-400|500` on form inputs (`>= 2.59-4.76:1`; NEVER `border-slate-100..300` on inputs), `bg-white border-slate-300|400 text-slate-800` secondary buttons, and deep `-700/-800` text on `-50/-100` semantic badges (`bg-indigo-50 text-indigo-700 border-indigo-200`). **NEVER** degrade Daytime contrast with middle-gray compromises (`text-slate-400/500`), alpha-faded text (`text-slate-900/40`), solid `-500 text-white` (`bg-amber-500/emerald-500/sky-500 text-white`), or dark-mode pastel leaks (`bg-indigo-500/15 text-indigo-200`); in dual-theme apps always pair explicit `light + dark:*` tokens (`text-slate-700 dark:text-slate-300`, `text-slate-600 dark:text-slate-400`). On AntD v5 CSS-in-JS, use `token.colorText` or `token.colorTextSecondary` (`>= 5.7:1`) for prose -- NEVER `token.colorTextTertiary` (`~3.35:1` fails Light Mode prose; icons only) or `colorTextQuaternary`. Keep `<= 1` Primary CTA per region (`Modal`, `TabPane`, `Form`, `Card`), `<Label>`/`<Badge>` `>= 12px`, `<Textarea>` `>= 16px` mobile, and CJK resilience.
</core_invariants>

<project_adaptation_priority>
Deep-probed `techStack`, `docs/ux-guidelines.md`, and `.ux/env-profile.json` take strict precedence whenever they satisfy `<core_invariants>`. Always execute the **dynamic CLI commands** emitted in JSON (`richContextCommand`, `upgradeCommand`, `fastForwardCommand`, `remediationCommands`). Verify `subagentPromptBrief` ends with `[END_BRIEF]` and `--compact` ends with `"eofSentinel": "UX_SCAN_COMPLETE"`. Never add unrequested theme toggles or i18n frameworks to single-theme or single-language apps.
</project_adaptation_priority>

<progressive_reference_routing>
Load **at most 2-3** matching `references/*.md` files on demand (NEVER load all 16 files, and NEVER load `ARCHITECTURE.md` outside Track A Skill maintenance):

- **Orchestration & Project Baseline**: Load `references/execution-and-sharding.md` for Mode A/B sharding, `--verdicts-file` schema, `--extend-session`, `--switch-mode`, and Judge fast-paths; load `references/project-guideline-generator.md` only when creating/updating `docs/ux-guidelines.md`.
- **Tech-Stack Adapter (pick 1 when `docs/ux-guidelines.md` is absent)**: `references/stack-react-tailwind-antd.md` (React/Next/AntD v5 token contrast ladder/AG Grid), `references/stack-vue-tailwind-antdv.md` (Vue/Nuxt), or `references/stack-vanilla-tailwind.md` (Vanilla/Svelte/other).
- **Screen Role / Mode (pick 1 when locking repo profile)**: `references/role-fast-operator.md`, `references/role-portal-workspace.md`, `references/role-admin-governance.md`, `references/mode-immersive-media.md`, or `references/mode-personal-utility.md`.
- **Deep Rubric Specs & Live Browser Playbook (only when relevant)**: `references/ia-and-component-reuse.md` (`R1-R3/R5`), `references/visual-hierarchy-and-attention.md` (`R6`), `references/feedback-loading-and-safety.md` (`R3/R4`), `references/responsive-and-accelerators.md` (touch/shortcuts), `references/task-flow-walkthrough.md` (browser subagents), `references/external-benchmarks.md`.
</progressive_reference_routing>

<output_communication_contract>
Keep orchestration invisible, protect token budgets, and state verification boundaries honestly:

- **3-Tier Anti-Cascade Judge (`lite-mechanical-auto` | `prescribed-fix-fast-path` | `full-semantic-subagent`), `G6` Directive Guard & `STATIC_ONLY` Boundary**: In Mode A with `>= 2` session-modified files, pure mechanical diffs auto-pass `G4` (`lite-mechanical-auto`); if Final Judge prescribes `prescribedFixes`, applying the snippet and running `<ux-scan> --verify-fix <file>` directly stamps `judgeHash` (`prescribed-fix-fast-path`, zero extra Judge round!). `G6_SIDE_EFFECT_OR_DIRECTIVE_TAMPER` blocks unauthorized `eslint-disable`/`@ts-expect-error` deletions or out-of-scope `.ts` edits (`< 15ms` `git diff`). When browser testing is skipped, state `[Verification Scope: STATIC_ONLY]`.
- **Proportional Browser Topology & Custom Project Browser Harness**: Never run browser tools in Lead. Follow `browserVerificationPlan.recommendedTopology`: use **1 single spot-check subagent** (`single-spot-check-subagent`) when `<= 3` files and `<= 2` routes are queued, or **2-3 parallel DOM/Form shards + 1 solo `b-shard-perf` shard** (`two-tier-parallel`) for multi-route sweeps. Any declared/detected project browser agent or skill (`browserHarness.customActor.name`, recorded via `browserEvidence`) is a first-class execution actor.
</output_communication_contract>

## Steps

### Step 0: Read-Only Pre-Scan, Migration Sync, Mode Switch & Pinned `--start-session`

1. **Run `<ux-scan> [targetDir] --compact` FIRST**: Clean prior-rubric entries are pre-fast-forwarded before sharding.
2. **Sync Migrations & Lock Shard Plan BEFORE Dispatching Any Subagent**:
   - If `profileMigrationAlert` is present, run `<ux-scan> --sync-profile` (backfills `tsc --noEmit` into `qualityGates` for TypeScript repos while preserving overrides).
   - If `auditLedger.ledgerMigrationAlert` is present, run `<ux-scan> --migrate-ledger`.
   - Run **`<ux-scan> --start-session`** to snapshot `sessionBaselineHashes`, capture clean `HEAD` `qualityGateBaseline` (`lint` + `tsc --noEmit`), and pin **`.ux/shard-plan.json`**.
   - **Same-Session Mode B -> Mode A Transition**: Run **`<ux-scan> --switch-mode refactor`** to promote prior `CONFIRMED_DEFECT` (`OPEN_ISSUES`) findings directly into pinned Mode A refactor shards while keeping clean surfaces skipped!
3. **Zero-Redundant-Question Scoping (`interactivePromptPlan`)**: Ask **ONLY** unresolved items in `questionsRequiredNow`.

### Step 1 & Step 2: Pinned Shards, `--extend-session`, Shared-Write Delegation & `--verdicts-file` Schema

- **Pinned Shard Execution & Regression Extension**: Prepend `subagentPromptBrief` into each subagent prompt. Subagents run `<ux-scan> --shard-context <shardId>` (aborting immediately with `verdicts: []` on `SHARD_NOT_FOUND_ABORT`). Edit **ONLY** `exclusiveWriteFiles`; if a regression fix requires touching out-of-shard files, Lead formally registers them via **`<ux-scan> --extend-session a.tsx,b.tsx --reason "regression fix"`**! Never edit `sharedWriteFiles` (`locales/*.json`, `tokens.ts`) directly in shards; return `sharedWriteProposals` for Lead atomic merge. Run only file-scoped `<ux-scan> --verify-fix <ownEditedCsv>` inside shards.
- **Shift-Left Validated File-Backed Handoff (`--write-verdict` / `--validate-verdicts` -> `--merge-shared-writes` -> `--merge-shard-verdicts`) & 3-Way Disposition Schema (auto-injected into `subagentPromptBrief` & `--shard-context`; accepts `verdicts` or `results`)**:
  ```json
  {
    "verdicts": [
      {
        "file": "src/components/EditorPanel.tsx",
        "outcome": "CLEAN",
        "modified": true,
        "rulesFixed": ["FORM_MISSING_DIRTY_EXIT_GUARD", "THEME_LOW_CONTRAST_TEXT"],
        "summary": "Added dirty-exit guard and raised helper copy contrast",
        "hotspots": [
          { "rule": "RIGID_WIDE_PANEL", "anchor": "RIGID_WIDE_PANEL@EditorPanel:aside#a1b2c3", "disposition": "NOT_A_DEFECT", "reason": "Intentional fixed 320px desktop split-pane rail" }
        ]
      }
    ],
    "sharedWriteProposals": [
      { "targetFile": "src/locales/en.ts", "entries": { "editor.save": "Save" } }
    ],
    "browserEvidence": { "actor": "ux-browser-check-subagent", "routesTested": ["/editor"], "passed": true },
    "judgePassFiles": ["src/components/EditorPanel.tsx"],
    "judgeNotes": "Verified R1-R6 diff and contrast tokens"
  }
  ```
  - **Explicit 3-Way `hotspots[].disposition` & Semantic Anchors (`anchor`)**: Use `NOT_A_DEFECT` (scanner FP or intentional design -> auto-suppressed in `notADefectRules`), `DEFERRED_OUT_OF_SCOPE` (real UX debt acknowledged out of current scope -> tracked in `deferredOutOfScopeRules`, never blocks `G3` or `--verify-fix`), or `CONFIRMED_DEFECT` (in-scope defect -> auto-generates `fixerDispatches` prompts in `--switch-mode refactor`). Subagents and Final Judge MUST write verdict files to disk and run **`<ux-scan> --validate-verdicts <verdictFile>`** (`EXIT=0` required; or `<ux-scan> --write-verdict <verdictFile> '<json>'`) BEFORE returning so malformed hotspots or drifted fields fail inside the subagent turn. Lead runs **`<ux-scan> --merge-shared-writes`** (pure Unicode/CJK AST parser + cross-shard dedupe + `TS1117` prevention + **`HEAD`-differential `G5_I18N_LOCALE_ASYMMETRY` ratchet** that blocks ONLY newly introduced missing keys while exempting pre-existing `HEAD` locale debt). `--verdicts-file` accepts repeated flags and shell-expanded globs cleanly while failing loud (`EXIT=2`) on conflicting command flags or unknown flags. Lead direct edits use `--lead-fix <files> --notes "..."`. Use `outcome: "CLEAN"` (all real defects resolved; attach residual `FALSE_POSITIVE` / `ARCH_EXCEPTION` / `DEFERRED` rules in `hotspots[]` using `reason` or `summary`) or `outcome: "CONFIRMED_DEFECT"` (Mode B unfixed defect; any sibling `FALSE_POSITIVE` rules in `hotspots[]` are pre-suppressed for Mode A Fixers!). Legacy file-level `status` values remain 100% supported. `sharedWriteProposals` merges into **both `.json` and `.ts`/`.js` export objects** and auto-deduplicates repeated keys across shards.

### Step 3: Lead Post-Wave Barrier (`--run-gates`, Anti-Cascade Judge, `--verify-convergence --summary`)

- **Mode A (`--mode refactor`)**: Lead commits `.ux/verdicts.json` via `<ux-scan> --verdicts-file .ux/verdicts.json`, runs **`<ux-scan> --run-gates`** (auto-backfills playable `lint` + `tsc --noEmit` gates even on Vite `"build": "tsc && vite build"` repos when `qualityGates` was empty, compares against clean `HEAD` worktree, and fails loud `EXIT=2` on skipped/timed-out gates; `45s-240s` adaptive timeout), and checks `<ux-scan> --verify-convergence --mode refactor --summary` -> `EXIT=0` (using `O(1)` compact `<680`-char `judgeDispatchPrompt` + `G6` directive-tamper check).
- **Mode B (`--mode audit`)**: Lead commits verdicts via `--verdicts-file` and verifies `<ux-scan> --verify-convergence --mode audit --summary` (`EXIT=0`).

<self_diagnostics>

- **Track A - Maintainer Entry (OFF by Default)**: Read `ARCHITECTURE.md` and run `node scripts/ux-self-test.js` before packaging any Skill update.
- **Track B - Project-Adaptive Custom Rules**: Register repo conventions (`conventionsConfig.enforceI18n`, `enforceDualThemeTokens`, `customRules`, or `browserHarness.customActor` in `.ux/env-profile.json`) so `ux-scan.js` enforces them statically.
</self_diagnostics>

## Gotchas

- **Use `hotspotDispositions` inside `status: "PASS"` when a fixed file still has a residual FP**: Never bury real Mode A fix summaries inside a file-level `"FALSE_POSITIVE"` status.
- **Use `--extend-session <files> --reason "..."` for out-of-shard regression edits**, and let Judge attach `prescribedFix` on `JUDGE_FAIL` so verbatim fixes fast-pass `G4` without cascading extra Final Judges.
- **Never run repo-wide lint/`tsc` inside parallel shards**: Subagents run `--verify-fix <ownFiles>`; Lead runs `--run-gates` and `--verify-convergence --summary` once per wave.
