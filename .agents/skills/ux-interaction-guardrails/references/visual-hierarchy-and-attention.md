# Stage 2 Core: Universal Optical Surface Contrast, Polarity Danger, Icon-vs-Text, Compositor Fluency & CJK Resilience

Synthesized from `s0xDk/refactoring-ui-skill`, `wondelai/skills (refactoring-ui)`, `keysjoao/laws-of-ux-skills`, WCAG 1.4.11 Non-Text Contrast & Relative Luminance Physics, W3C Internationalization Layout Requirements, and `ui-ux-pro-max`. Execute Stage 2 via **Pass 2A (`< 1s` Batch Script)** -> **Pass 2B (LLM Semantic Hierarchy)**.

<core_invariants>

## 0. Two-Pass Stage 2 Execution (`Pass 2A` Script -> `Pass 2B` Semantic)

- **Pass 2A (`< 1s` Batch Script First)**: When `>= 5` mechanical token issues (`THEME_LOW_CONTRAST_TEXT`, `THEME_LOW_CONTRAST_CONTROL_BORDER`, `EXCESS_ELEVATION_SHADOW`, `SUB_12PX_READABLE`, `EM_FONT_UNIT`, `CJK_TIGHT_LINE_HEIGHT`, `LOOP_EXPENSIVE_VISUAL_EFFECT`, `LIST_IMAGE_MISSING_LAZY_DECODE`) appear in a shard, run a scoped script skipping `disabled` / `aria-disabled` controls and decorative icons, then verify `git diff`.
- **Pass 2B (LLM Semantic Focus)**: Reserve LLM patches for **optical Figure-Ground surface elevation (elevating camouflaged buttons vs. static tags)**, single focal Primary CTA selection (especially inside Modals!), polarity-safe danger tokens, Icon-vs-Text conversion, CJK overflow fixes, label subordination, proximity spacing, and the 8-Point Grayscale Diagnostic.

## 1. Universal Alpha-Composited Optical Surface Contrast (`SURFACE_CAMOUFLAGE_CONTROL`)

Instead of relying on brittle color-name blacklists, `scripts/lib/color-contrast.js` (backed at runtime by `ux-browser-check.js --dom-only` `getComputedStyle`) alpha-composites any Tailwind shade, arbitrary `#hex`/`rgb()`, local `const *Class` string, or `.css` variable (`:root` / `.dark`) over its **true enclosing DOM container background** and computes **WCAG sRGB Relative Luminance Contrast `(L1 + 0.05) / (L2 + 0.05)`**:

- **Crucial Distinction - Clickable Controls vs. Non-Clickable Static Tags**:
  1. **Clickable Interactive Controls (`<button>`, `<a>`, `<input>`, `<select>`, `role="button|tab|switch|option|menuitem"`)**:
     - **Optical Threshold**: On dark parent surfaces (`L <= 0.08`, e.g., `slate-950/900/800`), the control MUST achieve **`>= 1.32:1` composited fill contrast OR `>= 2.20:1` composited `border`/`ring` contrast** (`>= 1.08:1` fill or `>= 1.40:1` border on light surfaces).
     - **Why Faint `<= /20` Translucent Fills Fail on Dark-Card Buttons**: Painting `bg-indigo-500/15` + `border-indigo-500/50` over `bg-slate-900` (`#0f172a`) composites to `#1c2348` (`fill = 1.19:1`, `border = 1.88:1`), visually dissolving into the dark card and looking like a dead static label rather than an actionable button!
     - **Compliant Dark-Card Button Patterns**:
       - **Solid Neutral Elevation (`+1/+2` Tiers)**: `bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600` (or `ring-1 ring-slate-500/600` / accent `border-indigo-400/60` on `bg-slate-900` cards; step up to `bg-slate-700 border-slate-500` inside `bg-slate-800` containers).
       - **Medium-Rich Tinted Action Pill**: `>= /30` fill + `>= /60` bright border (`bg-indigo-500/30 hover:bg-indigo-500/40 text-indigo-100 border border-indigo-400/60`, achieving `border >= 2.8:1`).
       - **Intentional Transparent Ghost Control**: Explicit `bg-transparent hover:bg-slate-800` icon/text actions (no camouflaged `bg-*` fill).
  2. **Non-Clickable Static Semantic Badges (`Tag`, `Badge`, `Chip`)**:
     - Subtle `/10` to `/20` translucent fills with `/30` borders (`bg-indigo-500/15 text-indigo-200 border border-indigo-400/30`) ARE ideal here because non-interactive metadata pills should recede behind clickable buttons (`fill >= 1.12:1` or `border >= 1.45:1`).
  3. **Valid Optical Exemptions**: `disabled` controls, `role="dialog|alertdialog|tablist"` container shells, `absolute`/`fixed` dark scrims floating over cover imagery, and `<button><img/></button>` media thumbnail wrappers.

## 2. Action Weight Quota (`1 : <= 2 : N`), Polarity Danger & Compositor Anti-Jank

- **Single Primary CTA Per Modal & View Branch (`MULTI_PRIMARY_CTA` & `LOOP_REPEATED_PRIMARY_CTA`)**:
  - Keep `<= 1` concurrent solid high-contrast Primary CTA per active render branch - **especially inside Modals/Dialogs** (never place two solid `bg-indigo-600` / `bg-blue-600` buttons side-by-side in one Modal; demote auxiliary/preview/split actions to elevated `bg-slate-800 border-slate-600` secondary buttons!).
  - Never repeat unconditional at-rest solid Primary/Danger buttons across `.map()` items (ancestor `opacity-0 group-hover:opacity-100` overlays up to 35 lines above and bidirectional `editingId === item.id` / `item.id === editingId` inline edit branches are exempt).
- **Polarity-Calibrated Destructive Controls (`SEMANTIC_COLOR_POLARITY_CLASH`)**:
  - **Dark Surfaces**: Forbid sunken `text-red-600/700/800` and glaring `< 4.5:1` `bg-red-500 text-white`. Use `bg-rose-500/20 text-rose-200 border border-rose-400/45 hover:bg-rose-500/30` inline, reserving solid `bg-red-600/700 text-white` for final confirm modal buttons.
- **Compositor & Scroll Fluency (`LOOP_EXPENSIVE_VISUAL_EFFECT`, `LIST_IMAGE_MISSING_LAZY_DECODE`)**: Ban `backdrop-blur-*` and `transition-all` inside `.map()` rows and shared `*Primitives` / `*ProgressPanel` item components; add `loading="lazy" decoding="async"` on repeating `<img>` elements.

## 3. Three-Tier Icon-vs-Text, Sub-12px Hygiene & Multilingual/CJK Resilience

- **3-Tier Icon-vs-Text & `< 12px` Rule**: Universal symbols -> icon-only + `aria-label` + Tooltip; domain actions -> `Icon + 2-4 char/word verb`; Primary/Confirm CTAs -> explicit verb text. Interactive controls/links must stay `>= 12px` (`SUB_12PX_READABLE`; non-interactive counter `<span>`s are de-noised).
- **CJK Resilience**: Use `px-* whitespace-nowrap` (`FIXED_WIDTH_TEXT_CONTROL`), `min-w-0 break-words`, `>= leading-snug` (`CJK_TIGHT_LINE_HEIGHT`), and CJK fallback fonts. Verify `>= 9/10` on the 8-Point Grayscale Diagnostic.

</core_invariants>
