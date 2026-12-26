# Stage 2 Core: Daytime-First & Dual-Polarity Optical Contrast, Action Quota, Icon-vs-Text & CJK Resilience

Execute Stage 2 via **Pass 2A (`< 1s` Batch Script for verified mechanical tokens)** -> **Pass 2B (LLM Semantic Hierarchy)**.

<core_invariants>

## 1. Anti-Degradation Law: Daytime / Light Mode First & Symmetric Dual-Theme Pairing

- **Zero Middle-Gray Compromise & Zero Dark-Token Leakage into Daytime Mode**:
  - **NEVER** "fix" contrast or dual-theme warnings by substituting middle-gray tokens (`text-slate-400`, `text-slate-500`) or unprefixed dark-mode tints (`bg-indigo-500/15 text-indigo-200`, `bg-rose-500/20 text-rose-200`, `bg-slate-800 text-slate-200`, `bg-white/10`) onto light or dual-theme surfaces -- `bg-indigo-500/15 text-indigo-200` on white drops to **`1.33:1`** (illegible in daylight!).
  - `ux-scan.js` evaluates **both** the Daytime (`light`) branch and the Dark (`dark:*` / `isDarkMode`) branch independently via alpha-composited sRGB luminance and CIE `L*` (`scripts/lib/color-contrast.js` + `scripts/lib/optical-text-contrast.js`).

### Polarity-Specific High-Contrast Token Ladder (`>= 4.5:1` Prose / `>= 3.0:1` Icons & Input Borders)

| UI Role | Daytime / Light Mode (`bg-white` / `bg-slate-50`) | Dual-Theme (`Light + dark:*`) | Dark Mode (`bg-slate-900` / `bg-slate-950`) |
| :--- | :--- | :--- | :--- |
| **Primary / Heading Text** | `text-slate-900` (`15.4:1`) | `text-slate-900 dark:text-slate-100` | `text-slate-100` (`17.4:1`) |
| **Secondary / Body Copy** | `text-slate-700` (`10.0:1`) | `text-slate-700 dark:text-slate-300` | `text-slate-200` / `text-slate-300` (`12.6:1`) |
| **Muted / Helper Prose** | `text-slate-600` (`>= 6.4:1` even on `slate-100` cards) | `text-slate-600 dark:text-slate-400` | `text-slate-400` (`7.0:1`; never `slate-500/600`) |
| **Form Input & Frame** | `bg-white text-slate-900 border-slate-400` (`2.59:1`) or `border-slate-500` (`4.76:1`) + `placeholder:text-slate-500` | `bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-400 dark:border-slate-600` | `bg-slate-800/900 text-slate-100 border-slate-500/600` (`>= 2.35:1`) |
| **Primary Focal CTA** | `bg-indigo-600 hover:bg-indigo-700 text-white` (`6.29:1`; never `-500 text-white` on amber/emerald/sky/red!) | `bg-indigo-600 hover:bg-indigo-700 text-white` (or `bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900`) | `bg-indigo-600 hover:bg-indigo-500 text-white` |
| **Secondary Button** | `bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs` (or `bg-slate-100 border-slate-300 text-slate-900`) | `bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-600` | `bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-500` (or `bg-indigo-500/50 border-indigo-400/60`) |
| **Static Metadata Badge** | `bg-indigo-50 text-indigo-700 border border-indigo-200` (`7.8:1`; amber/emerald use `-800` text on `-50` fill!) | `bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-400/30` | `bg-indigo-500/15 text-indigo-200 border border-indigo-400/30` |
| **Inline Danger Action** | `bg-red-50 text-red-700 border border-red-200 hover:bg-red-100` (`6.9:1`) | `bg-red-50 text-red-700 border border-red-200 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-400/45` | `bg-rose-500/20 text-rose-200 border border-rose-400/45` |

## 2. Surface Camouflage Physics (`SURFACE_CAMOUFLAGE_CONTROL`) & Action Quota (`1 : <= 2 : N`)

- **Daytime Controls (`!parentIsDark`)**: Never render borderless `bg-slate-50` / `bg-slate-100` / `bg-indigo-50` buttons (`<= 1.09:1` fill) or hairline `border-slate-100..300` form inputs on white cards. Filled light buttons require `>= 1.20:1` fill contrast (`|delta L*| >= 7.5`) OR a crisp `>= 1.45:1` border (`border-slate-300|400`), and form inputs require `>= 2.20:1` border (`border-slate-400|500`).
- **Dark Controls (`parentIsDark`)**: Filled dark buttons require `>= 1.55:1` fill & `|delta L*| >= 14` (`bg-slate-700`, `bg-indigo-500/50`), opaque `bg-slate-800 + border-slate-500|600` (`>= 2.35:1`), or `bg-transparent` outline.
- **Single Primary CTA Per Region (`MULTI_PRIMARY_CTA` & `LOOP_REPEATED_PRIMARY_CTA`)**: Keep `<= 1` solid Primary CTA per isolated region (`Modal`, `TabPane`, `Form`, `Card`); demote secondary actions to polarity-matched secondary buttons (`bg-white border-slate-300 text-slate-800` in Light Mode; `bg-slate-800 border-slate-600 text-slate-100` in Dark Mode).

## 3. Three-Tier Icon-vs-Text, Compositor Fluency & CJK Resilience

- **Icons (`>= 3.0:1`) vs. Prose (`>= 4.5:1`)**: Standalone interactive icons and large headings (`>= 24px` or `>= 18.66px` bold) require `>= 3.0:1`; all readable copy, badges, buttons, and placeholders require `>= 4.5:1`.
- **Anti-Jank & CJK**: Ban `backdrop-blur-*` and `transition-all` inside `.map()` items; add `loading="lazy" decoding="async"` on list `<img>`; keep controls `>= 12px` (`px-* whitespace-nowrap leading-snug`) with CJK fallback fonts.

</core_invariants>
