# Layer 1 (Category A): Density-Aware 1-Hop Entity Uniqueness, Continuity, Anti-Jank Fluency, Atomic `popstate` URL Sync, Fluid Reflow & Inputs

Grounded in Progressive Disclosure (Nielsen Heuristics #1, #3, #4, #6, #7, #8), Information Foraging Theory, Core Web Vitals (INP), WCAG 1.4.10 Reflow, and WCAG 1.4.13 Hover/Focus.

<core_invariants>

## 1. Technical & Density-Aware 1-Hop Domain Entity Component Uniqueness (Form-Safe Anti-Drift)

- **Two Mandatory Shared Component Tiers**:
  1. **Technical Primitives**: Modal/Drawer shells (`ADHOC_MODAL_BYPASS`), search/filter toolbars, status badges, toasts, and empty/error blocks.
  2. **Density-Aware Domain Entity Presentation Primitives (`CROSS_FILE_ENTITY_CARD_DRIFT`)**:
     - **Same-Density Views (`same-density-card-or-row`, Severity `high`)**: Any core business display entity rendered in `>= 2` views at the **same layout-density role** (`>= 2` media-bearing cards OR `>= 2` media-free compact rows, excluding `<form>` data-entry containers) MUST share **one canonical Entity Card / Entity Row component** locking media ratio, title/metadata hierarchy, badge placement, and action bar anatomy via controlled slots (`badgeSlot`, `metaSlot`, `actionSlot`).
     - **Cross-Density Views (`cross-density-subprimitive`, Severity `medium`)**: When two views render the same entity for **genuinely different spatial roles** (e.g., a `4:3` / `16:9` gallery cover card vs. a `44px` compact sidebar lookup/picker row without cover media), do NOT force both into one bloated card geometry - preserve their distinct card vs. row shells and extract **shared sub-primitives** (canonical ID/source badges, title/duration formatters, and action hooks).

## 2. In-Place Action Continuity, Quick Tag Filtering & Anti-Jank Input Fluency

- **In-Place Execution (Zero Forced Tab Jumps)**: Collection previews (inline audio/video snippet playback, quick inspect, expand summary) and lightweight actions (favorite, queue, copy, status toggle) MUST execute **in place** (inline controls, persistent floating mini-player/bar, or side Drawer) while preserving scroll offset and active filters. Navigate away ONLY when clicking an explicit full-page title/workspace link.
- **Quick Tag Filtering & Keystroke Fluency**: Support one-click in-place tag/chip filtering. On large collections, update input text immediately while deferring heavy list filtering (`useDeferredValue` / `startTransition` or `150-250ms` debounce), and **debounce `history.replaceState` (`>= 300ms`)**.

## 3. Browser Back/Forward URL Sync & Atomic `popstate` Hydration Contract

- **Two-Tier URL History Synchronization** (using the repo's installed router / URL library or custom `urlSyncHooks`):
  - **`pushState` / Router Push (Back Steps Back)**: Top-level tabs, sub-views, pagination, and deep inspection overlays (`?tab=...`, `?inspect=...`).
  - **`replaceState` / Router Replace (Debounced `>= 300ms`, Reload-Safe)**: Live search queries, quick tag filters, and sort order.
- **Atomic `popstate` Restoration & Default-Reset Rule**: When handling Browser Back/Forward (`popstate` or router query sync, indexed in `structuralMap.urlSyncHooks`):
  1. **Reset Omitted Parameters to Clean Defaults**: Parse the full URL snapshot and explicitly reset any omitted filter/search/overlay key back to its default empty state (never leave stale filter values from the previous URL).
  2. **Switch Tab Before Hydrating Filters (Prevent Side-Effect Wipeout)**: Apply the target `tab/view` **first** (or commit `{ activeTab, filters }` in one atomic store transaction without firing "onTabChange -> clearFilters" reset side effects) so tab-change handlers never overwrite the filters being restored from the URL!
- **Frequency Tiers & `<= 4`-View Zero-Sidebar Rule**: High-frequency actions `1-click` (`<= 1` Primary CTA/branch); medium-frequency menus `<= 2` levels; low-frequency in `"More"` / `...`. When top-level views `<= 4`, forbid persistent left Sidebars, Breadcrumbs, and filler overview Dashboards.

## 4. Two-Tier Feature & Setting Findability (Action Search != Data Search)

- Separate UI action/setting search from domain data search: add an instant **Scoped Settings Filter** (indexing synonyms) at `>= 12` options or `>= 3` tabs, and a **Global Command Jump (`Cmd/Ctrl + K` + header trigger)** at `>= 5` views or `>= 15` tucked actions (omit on `< 10`-action tools).

## 5. Content-Typed Viewport Utilization, `<= 85-88dvh` Modals & Throttled Live Resize

- **Content-Typed Width Governance (`COLLECTION_NARROW_MAX_WIDTH`)**: Constrain prose (`45-75ch`) and single-column forms (`max-w-2xl/3xl`), but **forbid narrow `max-w-*` dead side margins around multi-column card grids, tables, and workspaces** - use fluid containers (`auto-fill / minmax()`) so wide screens add columns naturally (offering `2-3` discrete `localStorage` density presets only when opted in).
- **Half-Screen Reflow, `<= 85-88dvh` Modal Ceiling & Jank-Free Live Resize**:
  - Convert wide docked panels (`>= 280-320px`) into overlay Drawers on horizontal halving (`640-1024px`).
  - Cap centered Modals/Dialogs at **`max-h-[85vh]` / `max-h-[88dvh]` / `calc(100dvh - 3rem)`** (never bare `95vh` or `100vh`, which clips headers/footers on `500-600px` half-height windows; modal shells pairing an explicit `fullscreen ? "max-h-dvh" : "max-h-[85vh]"` toggle and full-height `inset-y-0` edge Drawers are valid exemptions), with `overflow-y-auto` bodies and pinned headers/footers.
  - Drive JS grids/virtualizers via `ResizeObserver` without reload, updating state **only when computed column count / breakpoint changes (or via `requestAnimationFrame`)**. Add `loading="lazy" decoding="async"` on collection images.

## 6. Proportional Auto-Grow Inputs & Hover Jargon Routing

- **Auto-Grow Textareas & Search-Input Exemption**: Use auto-growing `<textarea>` (`minRows: 2-3`, clamped at `maxRows: 8-10` / `max-h-[35vh]`) for `> 40-50` char / multi-line prose fields (`LONG_TEXT_IN_SINGLELINE_INPUT`; single-line search/filter inputs such as `"Search transcript content..."` or `"Filter message body..."` are exempt); scale single-line inputs proportionally with `maxLength` counters and `Cmd/Ctrl + Enter` submit.
- **Hover Jargon Routing (WCAG 1.4.13)**: Keep required constraints inline; route plain `1-2` sentence jargon -> `Tooltip`, formulas/links -> `Popover`, `> 4-5` terms -> `Drawer` (`300-500ms` delay, zero native HTML `title` explanations).

</core_invariants>

<illustrative_examples adapt_to_project="true">

- *Atomic `popstate` Hydration*: `const next = parseUrlSnapshot(window.location.search); store.setState({ activeTab: next.tab ?? 'all', query: next.q ?? '', tags: next.tags ?? [] });` (resets omitted `q`/`tags` to empty defaults and avoids calling `handleUserTabClick(next.tab)` which would clear `next.tags`!).

</illustrative_examples>
