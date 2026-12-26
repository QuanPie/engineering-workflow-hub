# Standardized Browser Subagent Playbook (`--discover-url`, SPA Hydration Wait, Contention-Safe Jank & `--smoke-forms`)

**Token Budget & Subagent Isolation Rule**: Load this playbook ONLY when the user opts into live browser testing or a walkthrough. NEVER run browser checks in the Lead/Main Agent!

## 1. Two-Tier Contention-Safe Subagent Dispatch Topology

Running 4 headless Chrome instances simultaneously against one local dev server causes CPU contention that artificially inflates `maxLongTaskMs` / `worstFrameGapMs`. Always split browser subagents by role:

1. **Parallel DOM, Contrast, Parity & Form-Smoke Shards (`2-3` concurrent subagents)**:
   - Pass `--discover-url --shard-id b-shard-dom-<k> --dom-only --skip-resize --skip-jank --routes <recommendedFormSmokeRoutes> --smoke-forms [--wait-selector <css>]`.
   - Measures horizontal overflow, sibling overlap, modal clipping, rendered `getComputedStyle` CIE L* button contrast, runtime JS errors, and multi-route/secondary-tab form false-dirty smoke checks (`jankGateMode: "advisory-concurrent-shard"`).
2. **Dedicated Solo Resize & Jank Subagent (`1` solo subagent, zero sibling Chrome contention)**:
   - Pass `--discover-url --shard-id b-shard-perf --routes <primaryRoute> [--with-screenshots] [--wait-selector <css>]` (without `--skip-resize` or `--skip-jank`).
   - Runs the 3-viewport live-resize sequence (`1440x900 -> 768x800 -> 1280x560`), authoritative LongTask/frame-gap jank gate, and stitches `contact-sheet.png` **after** all live-app probes finish.

## 2. SPA Network-Quiet Hydration & Secondary-Tab `--smoke-forms`

- Every `goto` automatically waits up to `--wait-timeout <ms>` (default `8000ms` for cold Vite `React.lazy` module waterfalls) for `document.readyState === 'complete'`, in-flight `fetch`/XHR count (`window.__uxPendingNet === 0` for `>= 180ms`), active spinners (`.ant-spin-spinning`, `[aria-busy="true"]`) to clear, and optional `--wait-selector <css>` and meaningful non-empty DOM content before measuring or screenshotting. If `[aria-busy="true"]`, skeleton placeholders, or empty `Suspense fallback={null}` roots persist past timeout, `ux-browser-check.js` emits `verdict: "HYDRATION_TIMEOUT"` (exit code `2`) instead of a false `PASS` / `0ms` LongTask.
- Always pass `browserVerificationPlan.recommendedFormSmokeRoutes` to `--routes`; if root `/` has `0` modal triggers, `--smoke-forms` also auto-clicks up to 3 inactive in-page tabs (`[role="tab"]`, `.ant-tabs-tab`) to test secondary-tab forms/modals.
