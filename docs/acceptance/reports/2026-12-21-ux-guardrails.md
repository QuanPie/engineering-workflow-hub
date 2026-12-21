# Acceptance — UX guardrails P0+P1+P2 (2026-12-21)

- Branch: `fix/ux-health-audit` (uncommitted; base `8477ccc`)
- Level: **QUICK**
- Why not FULL: frontend-only styling, shared components, deferred search, form guards and error boundary. No status transition, authz/visibility, schema/migration, upload/evidence, metrics, handover or session semantics changed; behaviour of existing flows preserved and covered by the same tests.

## 1. Gates (raw output tails)

```
$ npm run typecheck
> engineering-workflow-server@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit
> engineering-workflow-client@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit
(exit 0)

$ npm run build:server
> tsc -p tsconfig.json && cp src/schema.sql dist/schema.sql
(exit 0)

$ npm run build:client
dist/assets/index-CWbFaDW7.js   260.96 kB │ gzip: 86.36 kB
dist/assets/PhotoAnnotator-A-Xk9Uh6.js 293.41 kB │ gzip: 92.47 kB
✓ built in 1.22s

$ npm test
ℹ tests 33
ℹ suites 0
ℹ pass 33
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8030.601167

$ npm run accept:static
FAIL=1 FLAG=32 INFO=3  (heuristic scan; explain every FLAG in the report)
```
FAIL=1 is pre-existing `S-04` at `server/src/services/userService.ts:33`; `git show main:server/src/services/userService.ts` contains the same guarded fallback. Logged as F-31, no rule or test was changed.

## 2. Checklist items applied

- **B1** (loading/empty/error/success): `ErrorBoundary.tsx` now wraps `<App />`; existing `PageState` shared states untouched. PASS by typecheck/build.
- **B2** (no raw keys): labels and i18n dictionaries unchanged. PASS by diff review.
- **B3** (no dead buttons/wrong redirects): all original handlers preserved through `EntityCard`/`EntityRow` slot migration; Independent Final Judge confirmed no lost handlers. PASS.
- **B6** (node count / slowest click): `useDeferredValue`, lazy image decode and scoped transitions reduce work; actual DOM node count and click latency **NOT-VERIFIED** (browser DOM probe `--dom-only` not run).

## 3. UX scan evidence

```
before P0: totalHotspots 137, severity {high:14, medium:123}
after P0:  totalHotspots 129, severity {high:6,  medium:123}
after P1+P2: totalHotspots 6, severity {high:6, medium:0}
ruleCounts: { CROSS_FILE_ENTITY_CARD_DRIFT: 6 }
```
The remaining 6 HIGH are prop-name false positives (markup centralized in `components/entity/`); confirmed by Independent Final Judge and recorded via `--allow-exception`. Ledger: `.ux/audit-ledger.json` (60 files audited, judge PASS).

## 4. Not verified / blocked

- Browser-computed contrast, flicker and jank (`--dom-only`) not run.
- `--verify-convergence` still `converged: false`: judge gate satisfied (`missingJudgeSignoffCount: 0`), but 40 non-modified files remain unaudited and 60 surfaces unverified. No audit marks were fabricated.
- `accept:static` FAIL=1 (F-31) unchanged from `main`; human waiver needed for a fully green gate.

## 5. Findings added

- F-31: `accept:static` S-04 heuristic false positive on env-guarded `SEED_PASSWORD` fallback (DONE, documented above).
