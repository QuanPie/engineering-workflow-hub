# Project-Specific UX Guidelines Generator (Tech-Stack Specialization, Optical Surface Ladder, Density-Aware Entity Registry & Scoped Exceptions)

<core_invariants>

**Consent Gate**: Load and execute this generator **ONLY** after the user explicitly confirms creating or updating the repository's `docs/ux-guidelines.md`. Never create `docs/ux-guidelines.md` without approval (note that routine `--compact` scans are 100% read-only; run `--probe` or `--sync-profile` when explicitly syncing `.ux/env-profile.json` and `baseline-skill-version`).

## Role in the Lifecycle: First-Scan Project Specialization & Adaptive Loop Anchor

During a repository's **Full Baseline Scan**, combine `.ux/env-profile.json` (`configFingerprint`, `techStack.majorVersions`, `browserDriver`, `usesCssVariableTokens`, `ruleOverrides.scopedIgnores`, `projectConventions`) and `.ux/audit-ledger.json` (dual-lock SHA-1 per-file `R1`-`R6` + Final Judge verification ledger) with observed codebase helpers to **specialize universal rules into exact project-native idioms**:

1. **Zero Cross-Version Hallucination Lock**: Subsequent Incremental Scans and the Stage 3 Final Judge read ONLY `docs/ux-guidelines.md` + `.ux/env-profile.json` + `.ux/audit-ledger.json` (locking out `references/*.md`), using the project's exact installed major versions, `.css` variable tokens, URL-sync hooks, and error boundaries.
2. **Explicit Sync & Dual-Lock Ledger Store**: Stamps `baseline-skill-version: "8.6.0"` and `browser-verification-policy: "skip-by-default"`, pairing with `.ux/env-profile.json` (`scopedIgnores` + `projectConventions`) and `.ux/audit-ledger.json` (`--mark-audited`, `--mark-judge-pass`, `--verify-convergence`).

## Required Structure of `docs/ux-guidelines.md` (Keep Under 200 Lines)

```yaml
---
customized-for-project: "<repo-or-app-name>"
baseline-skill-version: "8.6.0"
baseline-established: "YYYY-MM-DD"
last-tuned: "YYYY-MM-DD"
device-scope: "desktop-only | cross-device-touch"
theme-polarity: "light | dark | dual"
density-mode: "fluid-fixed | user-presets-2tier | user-presets-3tier"
browser-verification-policy: "skip-by-default | dom-only | with-screenshots"
---
```

1. **Specialized Tech-Stack, Read-Only Scan & Dual-Lock Judge Policy**:
   - Record `node scripts/ux-scan.js --compact` (read-only, monorepo-root aware) + Stage 3 `node scripts/ux-scan.js --verify-convergence` (enforcing independent Final Judge `--mark-judge-pass` whenever `>= 2` files are modified), `techStack.majorVersions`, `browserDriver`, `device-scope`, internal Mode A `componentLinesSoftCap` / `HardCap` (never reported as UX audit findings), `qualityGates`, and route-to-mode mappings (`M1`-`M5`).
2. **Two-Tier Canonical Component Registry (`R1` Technical + Density-Aware Entity Primitives)**:
   - **Technical Primitives**: Exact repo paths for Modal shells (`max-h-[85vh]` / `88dvh`, optional `fullscreen ? max-h-dvh : max-h-[85vh]`, scrollable body + pinned footer, `<= 1` solid Primary CTA), Edge Drawers, Toolbars, Auto-Growing Inputs, Badges, Toasts, and Tier 1/2/3 Confirm wrappers.
   - **Domain Entity Presentation & Sub-Badge Primitives**: Canonical paths for same-density display cards/rows (`badgeSlot`, `metaSlot`, `actionSlot`) AND shared sub-primitives reused across intentionally distinct layout densities.
3. **Continuity, Atomic `popstate` URL Sync, Anti-Jank, Query Errors & Waiting ETA (`R2`-`R5`)**:
   - Lock **In-Place Execution**, **Atomic `popstate` Hydration** (`urlSyncHooks`), **Anti-Jank Rules** (`< 100ms` active feedback, `useDeferredValue`, `>= 300ms` `replaceState`, column-gated `ResizeObserver`, `loading="lazy" decoding="async"`, zero `backdrop-blur`/`transition-all` in repeating items/primitives), **Visible Query Error States (`isError / ErrorBoundary`)**, **Dirty Exit Guards**, **Client-Side ETA / `2s->15s` Backoff Polling**, **Neutral Auth/Server Errors**, and **Fluid Collection Widths**.
4. **Universal Optical Surface Ladder (Buttons != Static Tags), Polarity Danger, Icon-vs-Text & CJK (`R6`, `>= 9/10`)**:
   - Lock the **Optical Surface Elevation Map** separating **Clickable Controls** (`>= 1.32:1` fill or `>= 2.20:1` border/ring contrast on dark cards: `bg-slate-800 border/ring-slate-600` or `>= /30` tinted fill + `>= /60` border - forbidding faint `<= /20` translucent fills on buttons!) from **Non-Clickable Static Tags** (`/10~/20` tints + `/30` borders), polarity danger tokens, `1 : <= 2 : N` CTAs, **3-Tier Icon-vs-Text**, and **CJK rules**.
5. **Repo Customization, Scoped Exceptions & Project-Adaptive Tuning Log**:
   - Dual-synced with `.ux/env-profile.json` (`ruleOverrides.scopedIgnores`, `disabledRules`, and `projectConventions`).

</core_invariants>
