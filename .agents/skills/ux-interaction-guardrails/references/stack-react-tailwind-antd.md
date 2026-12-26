# Layer 3 (Stack T1): React / Next.js + Tailwind CSS, Ant Design (`antd`), AG Grid & Graph UIs

Load this adapter automatically when `package.json` shows React / Next.js (when `docs/ux-guidelines.md` is not yet locked). Always obey `.ux/env-profile.json` `techStack.majorVersions` and `subagentPromptBrief`.

<core_invariants>

- **Major-Version & Framework-Native Idiom Alignment**:
  - **Ant Design v4 vs v5**: Use AntD v5 `open` / `styles={{ body }}` (`App.useApp().modal.confirm` or `Modal.confirm` / `Popconfirm` are **valid non-blocking Tier-2 dialogs** - never flag them as native `window.confirm`!). Keep `visible` / `bodyStyle` only on AntD v4.
  - **Hydration-Safe AntD Form Dirty Guard (`setFieldsValue` Trap)**: Never bind `isDirty` to `onFieldsChange` or unguarded `form.isFieldsTouched()` after `useEffect(() => form.setFieldsValue(record))`! Always reset `setIsDirty(false)` right after `form.resetFields(); form.setFieldsValue(record);` and set `setIsDirty(true)` inside `<Form onValuesChange={...}>` (which fires **only** on real user edits, never on `setFieldsValue`).
  - **Framework-Managed Grids & Canvases (`AG Grid`, `ReactFlow`, `G6`, `X6`, `ECharts`)**: Inside `cellRenderer` (`ICellRendererParams`) or custom graph nodes, respect the host framework's keyboard/ARIA focus & drag model - do not wrap entire grid cells or graph canvas nodes in `<button>` tags that hijack cell focus or drag events.
  - **Router Safety**: Never call React Router `useBlocker` unless `createBrowserRouter` Data Router is verified (use guarded tab/link handlers + `beforeunload` otherwise).
- **1-Hop Entity Uniqueness, Atomic `popstate` URL Sync & Anti-Jank Fluency**: Converge same-density `*Card/*Row` clones onto one canonical Entity component with `badgeSlot` / `metaSlot` / `actionSlot`; run previews/tag-filters in place; on `popstate`, reset omitted params and switch tab BEFORE hydrating filters; use `useDeferredValue`, `>= 300ms` debounced `replaceState`, column-gated `ResizeObserver`, `<= 85-88dvh` Modals, `loading="lazy" decoding="async"` on list `<img>`, and zero loop `backdrop-blur` / `transition-all`.
- **Worst-Branch Perceptual Contrast + Runtime Token Honesty**: Filled dark buttons require `>= 1.55:1` fill & `|delta L*| >= 14` (`bg-slate-700`, `bg-indigo-500/50`), opaque `bg-slate-800 + border-slate-500|600`, or `bg-transparent` outline (reserve `<= /20` tints for static `<Tag>`s). When AntD `useToken()` / CSS-in-JS colors lower `opticalCoverage.staticCoveragePct`, recommend parallel subagent `--dom-only` `getComputedStyle` verification rather than assuming static contrast coverage.

</core_invariants>

<illustrative_examples adapt_to_project="true">

- **Hydration-Safe AntD Edit Modal Dirty Guard**:
  - `useEffect(() => { if (open) { form.resetFields(); form.setFieldsValue(record); setIsDirty(false); } }, [open, record, form]);`
  - `<Modal open={open} maskClosable={!isDirty} onCancel={() => isDirty ? modal.confirm({ title: 'Discard unsaved edits?', okText: 'Discard Edits', okButtonProps: { danger: true }, onOk: onClose }) : onClose()}><Form form={form} onValuesChange={() => setIsDirty(true)} /></Modal>`
- **Compliant Daytime, Dual-Theme & Dark Controls (Never Leak Dark Pastel Tints into Daytime Mode!)**:
  - *Daytime Card (`bg-white border-slate-200`)*: Secondary button `bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs px-3 py-1.5` -> Input `bg-white text-slate-900 border border-slate-400 placeholder:text-slate-500` -> Static `<Tag>` `bg-indigo-50 text-indigo-700 border border-indigo-200`.
  - *Dual-Theme Card (`bg-white dark:bg-slate-900`)*: Helper copy `text-slate-600 dark:text-slate-400` -> Secondary button `bg-white text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600` -> Badge `bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-400/30`.
  - *Dark-Only Card (`bg-slate-900 border-slate-800`)*: Secondary button `bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-500` -> Static `<Tag>` `bg-indigo-500/15 text-indigo-200 border-indigo-400/30`.

</illustrative_examples>

## 5. Ant Design v5 (`antd` / `antd-style`) Semantic Token Contrast Ladder (`R6`)

On pure `antd-css-in-js` or hybrid projects (`theme.useToken()`, `createStyles`), `ux-scan.js` evaluates AntD v5 tokens statically (`r6StaticMode: "ANTD_V5_TOKEN_SEMANTIC"`) and pairs with `--dom-only` when custom `ConfigProvider` theme overrides exist:

- **Prose & Label Text (`>= 4.5:1` WCAG 1.4.3)**: Use `token.colorText` (`~88%` alpha), `token.colorTextHeading`, or `token.colorTextSecondary` (`~65%` alpha, `>= 5.8:1` on both `defaultAlgorithm` and `darkAlgorithm`). **Never** use `token.colorTextTertiary` (`~45%` alpha, `~3.35:1` -- fails 4.5:1 in Daytime `defaultAlgorithm`; reserve strictly for icons!), `token.colorTextQuaternary` (`~1.8:1`), or `token.colorTextDisabled` on live readable prose (`THEME_LOW_CONTRAST_TEXT`), and never compute sub-12px sizes like `token.fontSizeSM - 2` (`SUB_12PX_READABLE`).
- **Icons & Auxiliary Glyphs (`>= 3.0:1` WCAG 1.4.11)**: `token.colorTextTertiary` (`~45%` alpha, `~3.3:1`) or Tailwind `text-slate-500` on dark (`~3.6:1`) is valid for standalone icons/large headings (`>= 3.0:1`), while decorative `aria-hidden="true"` icons next to visible labels carry no standalone text contrast gate.
- **Interactive Surfaces & Buttons**: Standard `<Button type="primary" | "default" | "dashed">` and `<Button danger>` satisfy `R6` automatically. For custom clickable cards/pills, use `token.colorFillSecondary` or `token.colorBgElevated` + `1px solid ${token.colorBorder}` -- **never** use bare `token.colorFillQuaternary` / `token.colorFillTertiary` (`~1.05-1.12:1`) without `token.colorBorder` (`SURFACE_CAMOUFLAGE_CONTROL`), and never hardcode `#333`/`#666`/`#fff` hex inside `useToken` components.
