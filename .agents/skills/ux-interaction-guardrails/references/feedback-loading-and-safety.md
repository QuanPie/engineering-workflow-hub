# Layer 1 (Category B): System Feedback, Waiting ETA, Anti-Polling, Dirty-State Guards & Tiered CRUD Safety

Grounded in Nielsen Heuristic #1 (Visibility of System Status), Heuristic #3 (User Control & Freedom), Heuristic #5 (Error Prevention), Vercel Web Interface Guidelines, and WCAG timing accessibility practices.

<core_invariants>

## 1. Anti-Flicker Loading, Long-Task ETA & Anti-Polling-Storm Guardrails

Communicate system status and remaining wait time transparently without degrading responsiveness or overloading backend servers:

- **Instant & Short Tasks (`150-300ms` Delay, `300-500ms` Min Visible)**: Show no spinner if an action finishes within `150-300ms`; once shown, keep it visible for `300-500ms` minimum without artificial multi-second delays. Lock only the triggering submit button (preserving width) and match initial skeletons to final geometry.
- **Perceived `< 100ms` Trigger Feedback**: For heavy view transitions or drawer opens, update the clicked control's active state or open the container shell on the very next frame (`startTransition` / skeleton shell) so the UI never freezes silently after a click.
- **Long Operations (`> 3-5s`) - Client-Side ETA vs. Stage Milestones**:
  - **Determinate Denominator (`M / N` items or upload/download bytes)**: Compute smooth **client-side moving-average ETA** (`elapsed / completed * remaining`) locally in the browser (`0` extra server requests) alongside a determinate progress bar.
  - **Indeterminate Heavy Tasks (AI inference, transcoding, report builds)**: **Never fake a progress bar stuck at `99%`**. Display **named business-stage milestones** (`Queued -> Processing -> Finalizing`) + a **local elapsed timer with typical duration range** (e.g., `"Typically 30-60s | Elapsed 14s"`) + non-blocking background execution where feasible.
- **Anti-Polling-Storm Rule (`AGGRESSIVE_POLLING_INTERVAL`)**: Prefer SSE (`EventSource`) or WebSocket push when available. If HTTP status polling is required, **forbid fixed sub-2s `setInterval` loops**; enforce **progressive backoff (`2s -> 4s -> 8s -> 15s` cap)** + **in-flight request mutex** (never stack overlapping requests) + **`document.hidden` pause/slowdown** on background tabs + strict unmount cleanup.

## 2. Dirty-State Dual Exit Guards (Unsaved Input Protection)

Whenever a non-autosaved form, multi-parameter editor, or edit Modal/Drawer has uncommitted user edits (`isDirty === true`), prevent silent data loss using APIs compatible with the repo's installed `techStack`:

- **Browser Close / Reload Guard (`beforeunload`)**: Attach `beforeunload` **only** while `isDirty === true` and clear immediately on save/reset.
- **Hydration-Safe User-Only Dirty Tracking (Preventing `setFieldsValue` False-Dirty Bug)**: **NEVER** compute `isDirty` from raw `onFieldsChange` or unreset `form.isFieldsTouched()` when opening/hydrating edit modals via `form.setFieldsValue(record)` - programmatic hydration can mark fields touched and trap users in false `"Discard changes?"` prompts on clean Cancel! Track strictly user-initiated mutations (`onValuesChange={() => setIsDirty(true)}` or deep equality against the hydrated initial snapshot) and reset `setIsDirty(false)` immediately after `resetFields()` / `setFieldsValue(initialRecord)`.
- **SPA Route / Tab-Switch & Backdrop Guard**: Intercept in-app tab/route changes (never call React Router `useBlocker` unless a Data Router is verified) and gate backdrop/`Esc` dismissal (`maskClosable={!isDirty}`), letting clean overlays close in 1 click.

## 3. Three-Tier CRUD Confirmation & RBAC Guardrails

| Risk Tier | Target Operations | Required UX Pattern |
| :--- | :--- | :--- |
| **Tier 1: Routine / Reversible Writes** | Creating items, editing text/status, toggling preferences, archiving with restore | **Zero submit confirmation modal.** Execute immediately; protect via Undo Toast (`6-8s`) or Dirty-State Exit Guards. |
| **Tier 2: Medium-High Risk / Irreversible Mutations** | Deleting a single record, overwriting existing data, publishing or external sends | **1-Layer Confirmation Dialog.** State impact clearly and label the confirm button with exact `Verb + Object` (never vague `"OK"`). |
| **Tier 3: Catastrophic / Permanent Destruction** | Permanently deleting a project, workspace, database, or bulk irreversible purge | **2-Layer Guardrail.** Require opening the destructive modal AND typing a target identifier/string to enable confirmation. |

- **RBAC Visibility**: Completely **hide** controls unavailable to the user's role; render state-blocked actions **disabled** with a Tooltip explaining how to unlock.

## 4. Toasts, 4-State Completeness & Security-Safe Error Boundary

- **Mutation Toasts vs. Micro-Actions**: Display `aria-live="polite"` mutation Toasts for `4-5s` (`6-8s` with Undo) + `0.5s` fade-out, paused on hover/focus; use inline `1.5-2s` checkmark swaps (`"Copied"`) for local micro-actions.
- **4-State Completeness**: Explicitly handle **Empty** (reason + primary action), **Loading** (matched skeleton), **Populated/Dense** (`min-w-0`, `tabular-nums`), and **Error** (preserve user input + `"Retry"`, respecting repo `<ErrorBoundary>` / Suspense patterns when present).
- **Security-Safe Error Redline**: Keep login, password-reset, and private-access errors neutral and anti-enumerative (never reveal whether an account exists or which credential field matched), and never expose raw backend `error.message`, stack traces, SQL, or server paths in the UI (map to safe user categories + recovery actions).

</core_invariants>
