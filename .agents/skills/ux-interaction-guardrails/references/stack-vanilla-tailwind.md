# Layer 3 (Stack T3): Vanilla Web / Other Frameworks + Tailwind CSS

Load this adapter when the project uses plain HTML/JS, Web Components, Svelte, or frameworks outside React/Vue alongside Tailwind CSS (or standard CSS).

<core_invariants>

- **Canonical Shared Templates & Native Semantics**: Converge recurring dialogs, toolbars, and **Domain Entity Display Cards/Rows** (`>= 2` views) onto shared render helpers/components with slot parameters. Use native `<dialog>` (`showModal()`), `<a href="...">` for links, and `<button type="button">` for actions.
- **In-Place Continuity, Atomic `popstate` Reset, Anti-Jank & `<= 85-88dvh` Dialogs**: Keep previews and tag filters in place; on `popstate`, reset omitted `URLSearchParams` keys to clean defaults and set active tab before applying restored filters; debounce heavy DOM filtering (`150-250ms`) and `history.replaceState` (`>= 300ms`), cap `<dialog>` height at `max-h-[85vh]` / `88dvh` (never `95vh/100vh`), gate `ResizeObserver` on column-count changes, ban `backdrop-blur` / `transition-all` on repeated cards, protect dirty forms (`beforeunload` + `<dialog>` `cancel`), and use client-side ETA or `2s->15s` backoff polling.
- **Anti-Camouflage Surface Ladder, Polarity Danger, Icon-vs-Text & CJK Resilience**: Never render `bg-slate-900/950` buttons/pills on `bg-slate-900` dark cards - step up to `bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600` (or `/15-/20` tinted pills + `/30` border); use icon-only + `aria-label` + accessible tooltip (`350ms` delay) for universal dense actions, avoid narrow fixed widths on text buttons, and enforce `min-w-0 break-words leading-snug` with CJK fallback fonts.

</core_invariants>

<illustrative_examples adapt_to_project="true">

- **Atomic `popstate`, `85vh` Dialog, Throttled Resize & Auto-Grow Textarea**:
  - *Atomic `popstate`*: `window.addEventListener('popstate', () => { const p = new URLSearchParams(location.search); state.tab = p.get('tab') || 'all'; state.q = p.get('q') || ''; state.tag = p.get('tag') || ''; renderAll(); });`.
  - *Dialog & Textarea*: `<dialog class="w-[min(92vw,42rem)] max-h-[85vh] flex-col rounded-xl bg-slate-900 border border-slate-700 shadow-xl">` with `overflow-y-auto flex-1` body; `<textarea rows="3" class="w-full min-h-[5rem] max-h-[35vh] overflow-y-auto resize-y [field-sizing:content]"></textarea>`.
- **Anti-Camouflage Dark Cards & CJK Typography**:
  - *Daytime & Dark Controls*: Daytime Card `bg-white border-slate-200 text-slate-900` -> Helper `text-slate-600` -> Input `bg-white border-slate-400 text-slate-900` -> Button `bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 px-3 py-1.5 whitespace-nowrap rounded-lg` -> Pill `bg-indigo-50 text-indigo-700 border border-indigo-200` (Dark-only Card `bg-slate-900 border-slate-800` -> Button `bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-600` -> Pill `bg-slate-800/90 text-slate-200 border-slate-600/70`); titles `min-w-0 leading-snug line-clamp-2 break-words`.

</illustrative_examples>
