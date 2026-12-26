# Layer 3 (Stack T2): Vue 3 / Nuxt + Tailwind CSS & Ant Design Vue (`ant-design-vue`)

Load this adapter automatically when `package.json` or `.vue` SFCs indicate Vue 3 / Nuxt (when `docs/ux-guidelines.md` is not yet locked). Always obey `.ux/env-profile.json` `techStack.majorVersions`.

<core_invariants>

- **Major-Version Idiom Alignment**: Match installed `ant-design-vue` (`v3` `v-model:visible` vs. `v4` `v-model:open`), Pinia / Vue Router idioms, and CSS variable tokens without mixing cross-version props.
- **1-Hop Entity Uniqueness, Atomic Route Hydration & Anti-Jank Fluency**: Converge display `*Card/*Row` SFCs onto one canonical Entity SFC with `#badge` / `#meta` / `#actions` slots; keep previews and tag quick-filters in place; when syncing `route.query` on Back/Forward, reset omitted query keys to defaults and batch `{ activeTab, ...filters }` via Pinia `$patch` so tab-watch side effects never clear restored filters; debounce `router.replace` (`>= 300ms`), cap centered Modals at `<= 85-88dvh`, update `ResizeObserver` refs only on column delta, and ban `backdrop-blur` / `transition-all` inside `v-for` items.
- **Anti-Camouflage Surface Ladder, Polarity Danger, Icon-vs-Text & CJK Resilience**: Step dark-mode buttons and tags `+1/+2` luminance levels above their parent card with a visible border (`bg-slate-800 border-slate-600 text-slate-100` on `bg-slate-900`, or `/15-/20` tinted pills + `/30` border - never same-shade `bg-slate-900`), keep `<= 1` concurrent Primary CTA per branch, use icon-only + `aria-label` + `<a-tooltip>` for universal dense actions, and enforce `px-* whitespace-nowrap` + `min-w-0 break-words leading-snug`.

</core_invariants>

<illustrative_examples adapt_to_project="true">

- **Stage 0 & Stage 1 (`ant-design-vue` + Vue 3 Idioms - Adapt to `techStack`)**:
  - *Atomic Back/Forward Sync*: `watch(() => route.query, (q) => store.$patch({ activeTab: String(q.tab || 'all'), search: String(q.q || ''), tag: q.tag ? String(q.tag) : null }))` (no separate tab watcher wiping `store.tag`!).
  - *Modal Cap, Dirty Guard & Auto-Grow Input*: `<a-modal v-model:open="open" :mask-closable="!isDirty" :body-style="{ maxHeight: '72vh', overflowY: 'auto' }">` + `onBeforeRouteLeave` + `beforeunload`; `<a-textarea :auto-size="{ minRows: 3, maxRows: 8 }" show-count />`.
- **Stage 2 (Anti-Camouflage Dark Surface Ladder & CJK Typography)**:
  - *Daytime & Dual-Theme Controls*: Daytime Card `bg-white border-slate-200 text-slate-900` -> Helper `text-slate-600` (`dark:text-slate-400`) -> Input `bg-white border-slate-400 text-slate-900` (`dark:bg-slate-900 dark:border-slate-600 dark:text-slate-100`) -> Secondary button `bg-white hover:bg-slate-50 text-slate-800 border border-slate-300` (`dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600`) -> Badge `bg-indigo-50 text-indigo-700 border-indigo-200` (`dark:bg-indigo-500/15 dark:text-indigo-200`) -> Danger `bg-red-50 text-red-700 border-red-200` (`dark:bg-rose-500/15 dark:text-rose-200`); titles `min-w-0 leading-snug line-clamp-2 break-words`.

</illustrative_examples>
