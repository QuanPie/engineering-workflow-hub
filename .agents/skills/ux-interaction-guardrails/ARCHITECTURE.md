# ux-interaction-guardrails Maintainer Architecture & Design Philosophy (v10.2.0)

Load this reference **ONLY** during **Track A Skill Maintenance** (auditing, extending, or benchmarking `ux-interaction-guardrails` itself). Never load during routine user app UX work.

## 1. Strict Layered Acyclic Module Tree (62 Files Total, Every `.js` `153-260` Lines, `0` Import Cycles)

```text
ux-interaction-guardrails/
|-- SKILL.md                                       # Entrypoint workflow, R1-R6 invariants & canonical --verdicts-file JSON schema
|-- ARCHITECTURE.md                                # Maintainer-only layered DAG & self-test governance (this file)
|-- scripts/
|   |-- package.json                               # { "type": "module" }
|   |-- rules-catalog.json                         # Declarative regexes, optical thresholds, focus routing & fixHints (schemaVersion 25)
|   |-- ux-scan.js                                 # Thin CLI flag dispatcher (246L)
|   |-- ux-browser-check.js                        # Parallel-subagent browser verification & form-smoke runner (237L)
|   |-- ux-self-test.js                            # 91-check smoke + structural health ratchet (<= 265L cap, >=3.5% blank lines, 0 cycles)
|   `-- lib/
|       |-- catalog.js                             # Layer 0: JSON catalog loader, compiled RegExps & stateless verdict/fast-path rules
|       |-- fs-and-baseline.js                     # Layer 1: Repo root discovery, UI walker, git diff resolver & ux-guidelines brief builder
|       |-- ledger-io-and-triage.js                # Layer 1: Atomic .ux/audit-ledger.json & .ux/shard-plan.json I/O, SHA-1 & risk triage
|       |-- jsx-class-expander.js                  # Layer 1: Scoped const/object class maps, own-tag class isolation & inline ignore parser
|       |-- semantic-anchors-and-idioms.js         # Layer 1: Drift-proof semantic anchors, Spin/filter-form/emoji FP guards & rolePreset schema
|       |-- jsx-parser.js                          # Layer 1: Multi-line JSX tag parser, polarity inference & text/icon contrast classifier
|       |-- tailwind-palette-tokens.js             # Layer 1: Tailwind shade anchors, CSS variable color loader & WCAG/CIE L* math
|       |-- ts-object-ast.js                       # Layer 1: Zero-eval Unicode/CJK JS/TS object literal AST parser & duplicate-free merger
|       |-- browser-page-probes.js                 # Layer 1: Read-only DOM layout/contrast, SPA hydration & PerformanceObserver probes
|       |-- baseline-and-route-hooks.js            # Layer 2: Stage-1 tag rule evaluators, urlSyncHooks scanner & smoke route discovery
|       |-- repo-discovery.js                      # Layer 2: Monorepo package manager, workspace script/tsc commands & custom browser actor discovery
|       |-- env-probe.js                           # Layer 2: Tech-stack source-import prober, convention detector & token rule synthesizer
|       |-- region-and-custom-rules.js             # Layer 2: JSX region stack (Modal/Tab/Form), isDarkMode ternary splitter & customRules engine
|       |-- color-contrast.js                      # Layer 2: Dual-polarity ancestor surface compositing & Daytime/Dark camouflage evaluator
|       |-- optical-text-contrast.js               # Layer 2: Multi-stop gradient & chip alpha-composited text contrast + honest DOM fallback
|       |-- session-diff-and-directives.js         # Layer 2: Fail-loud CLI flag guard, HEAD locale baseline reader & G6 directive-tamper scanner
|       |-- locale-symmetry-and-prompts.js         # Layer 2.5: HEAD-differential locale ratchet (G5), shard glob loader & O(1) Judge prompt builder
|       |-- entity-cluster.js                      # Layer 2: Cross-file entity card anatomy clustering & form-surface exclusion
|       |-- line-and-surface-probes.js             # Layer 2: Line-level AntD v5 token/inline hex checks, dirty-trap & surface signal probes
|       |-- file-scanner.js                        # Layer 2: Per-file static UX scanner coordinator
|       |-- shared-write-mergers.js                # Layer 2: Format-probed JSON + TypeScript/JS export object + CSS mergers with cross-shard dedupe
|       |-- shared-write-and-schema.js             # Layer 3: Unified verdict schema validator (surgical placeholder check) & detached HEAD worktree
|       |-- shard-formatter.js                     # Layer 3: Stage-0 capped sharder, @shard-0-shared symbolic refs & <10.5KB compact serializer
|       |-- gate-and-verdict-ops.js                # Layer 3: Verdict conflict deduplication, Lite Mechanical Judge & clean HEAD lint/tsc ratchet
|       |-- audit-ledger.js                        # Layer 3: Per-hotspot/fast-path ledger commit engine & non-destructive profile migrator
|       |-- convergence-gate.js                    # Layer 3: Dual-lock G1-G4 convergence verifier (3-tier Judge + custom browser evidence)
|       |-- session-and-fastpath.js                # Layer 4: --extend-session, --switch-mode & proportional browser verification planner
|       |-- cli-subcommands.js                     # Layer 4: --start-session, --migrate-ledger, --verdicts-file & --verify-fix handlers
|       |-- shard-context-builder.js               # Layer 4: Lean --shard-context builder, zero-redundant prompt planner & profile migration check
|       |-- scan-report-builder.js                 # Layer 4: Full/incremental scan aggregator, payload builder & --summary formatter
|       |-- cdp-session.js                         # Layer 4: Unified Playwright / Puppeteer / standard globalThis.WebSocket CDP session
|       |-- self-test-v90-v94.js                   # Self-test shard: core scanner, monorepo, optical contrast & sharding checks (1-17)
|       |-- self-test-v96.js                       # Self-test shard: JSX regions, theme ternaries, customRules, HEAD worktree & schema checks (30-36)
|       |-- self-test-v97.js                       # Self-test shard: hotspotDispositions, prescribedFix, extend/switch & custom harness checks (37-45)
|       |-- self-test-v98.js                       # Self-test shard: audit->fix handoff, R3 hotspots, TS merge, non-mutating live HEAD ratchet (47-55)
|       |-- self-test-v99.js                       # Self-test shard: Daytime/Light-mode & Dual-theme optical contrast regression checks (56-63)
|       |-- self-test-v100.js                      # Self-test shard: All 11 v9.8 production feedback checks (idioms, tsc, G5, anchors, lead-fix) (64-75)
|       |-- self-test-v101.js                      # Self-test shard: All 7 v10.0 field checks (fail-loud gates, timeout, SSOT plan, CJK AST, merge) (76-83)
|       `-- self-test-v102.js                      # Self-test shard: All 6 v10.1 field checks (multi-flag, fastpath, backfill, diff-G5, G6, O(1) prompt) (84-91)
`-- references/                                    # 16 pure-ASCII progressive-disclosure rubric & stack adapters
```

## 2. Structural Health Guardrails (Enforced Automatically by Check 46 in `ux-self-test.js`)

1. **Strict `<= 265`-Line Module Cap**: Every `.js` file in `scripts/` must remain `<= 265` lines (with `>= 3.5%` blank-line breathing room -- zero `0.0%` blank-line cramming).
2. **Acyclic Directed Dependency Graph (`0` ESM Import Cycles)**: `ux-self-test.js` walks all relative `import ... from './...'` edges on every run and fails immediately if any circular dependency is introduced.
3. **100% Pure ASCII Documentation & Zero Domain Leakage**: All 18 `.md` files must remain pure 7-bit ASCII English with zero project-specific domain nouns.
