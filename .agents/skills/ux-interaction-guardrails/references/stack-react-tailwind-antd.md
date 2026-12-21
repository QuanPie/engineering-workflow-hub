# Layer 3 (Stack T1): React / Next.js + Tailwind CSS & Ant Design (`antd`)

Load this adapter automatically when `package.json` shows React / Next.js (when `docs/ux-guidelines.md` is not yet locked). Always obey `.ux/env-profile.json` `techStack.majorVersions`.

<core_invariants>

- **Major-Version Idiom Alignment**: Match installed major versions - use AntD v5 `open` / `styles={{ body }}` (keep `visible` / `bodyStyle` only on AntD v4); respect React 18/19 `<Suspense>` + `<ErrorBoundary>` trees; **never call React Router `useBlocker` unless `createBrowserRouter` Data Router is verified** (use guarded tab/link handlers + `beforeunload` otherwise).
- **1-Hop Entity Uniqueness, Atomic `popstate` URL Sync & Anti-Jank Fluency**: Converge display `*Card/*Row` clones onto one canonical Entity component with `badgeSlot` / `metaSlot` / `actionSlot`; execute previews/tag-filters in place; on `popstate`, reset omitted query params to defaults and commit `{ activeTab, ...filters }` atomically so tab-change side effects never wipe restored filters; use `startTransition` / `useDeferredValue`, debounce `replaceState` (`>= 300ms`), gate `ResizeObserver` `setState` on column changes, cap centered Modals at `<= 85-88dvh`, ban `backdrop-blur` / `transition-all` inside repeating items, and use client-side ETA or `2s->15s` backoff polling + security-safe neutral errors.
- **Anti-Camouflage Surface Ladder, Polarity Danger, Icon-vs-Text & CJK Resilience**: Never place `bg-slate-900/950` or unbordered `bg-slate-800/30` buttons/tags inside `bg-slate-900` dark cards - step up to `bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600` (or `bg-slate-700 border-slate-500` on `bg-slate-800` parents, or `/15-/20` tinted pills + `/30` border). Keep `<= 1` concurrent Primary CTA per branch, use icon-only + `aria-label` + delayed `<Tooltip>` for universal dense actions, and enforce `px-* whitespace-nowrap` + `min-w-0 break-words leading-snug` with CJK fallback fonts.

</core_invariants>

<illustrative_examples adapt_to_project="true">

- **Stage 0 & Stage 1 (Version-Safe React Idioms - Adapt to `techStack`)**:
  - *Atomic `popstate` Sync*: `window.addEventListener('popstate', () => { const p = new URLSearchParams(location.search); useNavStore.setState({ activeTab: p.get('tab') ?? 'all', q: p.get('q') ?? '', tag: p.get('tag') ?? null }); });`.
  - *Jank-Free Filter, `85vh` Modal & Auto-Grow Input*: `const deferredQ = useDeferredValue(q)` + `300ms` debounced `replaceState`; `ResizeObserver` `setCols(prev => prev === next ? prev : next)`; `<Modal open={open} maskClosable={!isDirty} styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}>`; `<Input.TextArea autoSize={{ minRows: 3, maxRows: 8 }} showCount />`.
- **Stage 2 (Anti-Camouflage Dark Surface Ladder, Icon & CJK Resilience)**:
  - *Dark Card Controls*: Card `bg-slate-900 border border-slate-800` -> Secondary button `bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 px-3 py-1.5 whitespace-nowrap` -> Neutral pill `bg-slate-800/90 text-slate-200 border border-slate-600/70` -> Inline danger `bg-rose-500/15 text-rose-200 border border-rose-500/35`; text wrappers `min-w-0 leading-snug line-clamp-2 break-words`.

</illustrative_examples>
