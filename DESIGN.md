# Design System: Engineering Workflow & Progress Platform (Apple HIG Edition)

## 1. Visual Theme & Atmosphere
An authentic, calm **Apple Human Interface Guidelines (HIG)** craft adapted for construction engineering teams tracking field defects, approvals, and handovers. Precision meets warmth: layered neutral surfaces, generous concentric rounded corners, subtle vibrancy on floating chrome only, multi-layer ambient shadows, crisp SF/PingFang typography, and zero decorative AI bloat.
- **Density:** Daily App Balanced (5–6) — scannable tables, calm grouped sections, clear single-primary-CTA hierarchy.
- **Variance:** Disciplined & Asymmetric (3–4) — floating sidebar + clean canvas workspace on desktop, single-column flow with floating bottom bar on mobile.
- **Motion:** Restrained Apple deceleration (2–3) — smooth spring-like cubic-bezier easing on `color`, `opacity`, and `transform` only; honors `prefers-reduced-motion`.

## 2. Color Palette & Roles (WCAG AA Verified)

### Light Mode (macOS Sequoia / iOS 18 Grouped Surface Hierarchy)
- **Canvas** (`#F5F5F7`) — `systemGroupedBackground` / apple.com cool paper (`--color-canvas`).
- **Surface** (`#FFFFFF`) — `secondarySystemGroupedBackground` for primary cards, tables, modals, inputs (`--color-surface`).
- **Surface Muted** (`#ECECF0`) — Hover fills, segmented tracks, neutral pills (`--color-surface-muted`).
- **Ink** (`#1D1D1F`) — Primary headings and body text (`--color-ink`, `16.8:1` on surface, `15.5:1` on canvas).
- **Ink Muted** (`#5E5E63`) — Secondary labels, metadata, placeholders (`--color-ink-muted`, `5.9:1` on canvas, `6.5:1` on surface).
- **Border / Separator** (`#D2D2D7`) — Crisp structural hairlines (`--color-border`, matches Apple separator tone).
- **Apple System Accent** (`#0071E3`) — Single primary CTA & active focus (`--color-primary`, `4.7:1` with white text and on white surface), hover `#0062C4`, tint `#EBF3FC` (`#0055B3` text = `6.4:1`).
- **Semantic Status Tokens (text/bg ≥ 4.8:1):**
  - Danger: `#C92A2A` / bg `#FFECEC` / border `#F5B7B7` (`4.80:1`)
  - Warning: `#9C4A00` / bg `#FFF4E5` / border `#F2C98A` (`5.70:1`)
  - Success: `#1B6E36` / bg `#E8F8ED` / border `#9ED9B0` (`5.73:1`)
  - Blocker: `#A63A12` / bg `#FFF1EB` / border `#F0BCA6` (`5.88:1`)

### Dark Mode (True Elevated Layering — No Pure Black `#000000`)
- **Canvas** (`#0E0E10`) — Deepest base layer (`--color-canvas`). Never pure `#000000`.
- **Surface** (`#1C1C1E`) — Exact Apple `secondarySystemGroupedBackground` (`--color-surface`).
- **Surface Muted** (`#2C2C2E`) — Exact Apple `tertiarySystemGroupedBackground` (`--color-surface-muted`).
- **Ink** (`#F5F5F7`) — Primary text (`--color-ink`, `15.6:1` on surface, `17.7:1` on canvas).
- **Ink Muted** (`#98989D`) — Secondary text (`--color-ink-muted`, `5.9:1` on surface, `4.9:1` on muted).
- **Border / Separator** (`#38383A`) — Exact Apple `opaqueSeparator` (`--color-border`).
- **Dark Accent** (`#0A66C2`) — Solid primary buttons (`--color-primary`, `5.7:1` with white), hover `#0855A3`, tint `#16263A`, text `#64B5FF` (`7.0:1` on tint, `7.8:1` on surface).
- **Semantic Status Tokens (Dark text overrides in `@layer utilities`):**
  - Danger: `#C94A4A` / bg `#2C1618` / border `#522B2F` / text `#FF8A80` (`7.45:1`)
  - Warning: `#B57828` / bg `#2B2112` / border `#4E3B20` / text `#FFC46B` (`10.05:1`)
  - Success: `#2D8A52` / bg `#13291B` / border `#254A33` / text `#6CE395` (`9.60:1`)
  - Blocker: `#B05330` / bg `#2B1B14` / border `#4F3124` / text `#FFA378` (`8.48:1`)

## 3. Typography Rules
- **UI & Body Stack:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "PingFang TC", "Noto Sans TC", "Segoe UI", Roboto, sans-serif` — renders native SF Pro + PingFang TC on Apple devices and falls back cleanly to Noto Sans TC elsewhere.
- **Optical Tracking & Hierarchy:**
  - Page Titles (`22px–28px`): `font-bold tracking-[-0.022em]` (tight SF Display feel).
  - Section Headings (`16px–18px`): `font-semibold tracking-[-0.015em]`.
  - Body (`14px`): `leading-relaxed tracking-[-0.006em]`.
  - Captions / Metadata (`12px`): `font-medium text-ink-muted`.
- **Numeric / Tabular Data:** `.font-mono-num` applies `font-variant-numeric: tabular-nums` with `"SF Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` for case IDs, counts, dates, metrics, and bind codes.
- **Icons:** `material-symbols-outlined` exclusively for UI glyphs. Never use emojis or raw Unicode UI symbols (`✓`, `✕`, `★`, `☆`, `⚑`, `⚠`).

## 4. Concentric Corner Radii & Materials
- **Concentric Geometry Rule (`R_outer = R_inner + padding`):** Preserves Apple's optically balanced nested curves across the entire app:
  - `rounded-3xl` (24px): Floating desktop sidebar, mobile bottom nav, case action bar, modals/sheets, primary cards & shells.
  - `rounded-2xl` (16px): Nested summary panels, mobile sheet rows, floating dropdowns/toasts, primary pill CTAs inside `rounded-3xl` cards (`24px - 8px ≈ 16px`).
  - `rounded-xl` (12px): Inputs, selects, tabs, sidebar nav items, icon containers, status badges inside `rounded-2xl` / `rounded-3xl` shells.
  - `rounded-full`: Avatars, circular icon buttons, status dots, and progress tracks only.
- **Materials & Vibrancy (`.apple-material`):**
  - **Use subtle frosted glass ONLY on floating chrome:** `Sidebar` floating card, `MobileHeader` sticky bar, `MobileBottomNav`, `CaseDetailActionBar`, dropdowns/popovers, and toasts.
  - Formula: `backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px);` over translucent surface (`rgba(255,255,255,0.78)` light / `rgba(28,28,30,0.78)` dark) with hairline specular rim (`box-shadow: inset 0 1px 0 rgba(255,255,255,0.65)` light / `inset 0 1px 0 rgba(255,255,255,0.08)` dark).
  - **Keep primary content surfaces SOLID (`bg-surface`)**: Cards, tables, forms, and long-form details stay crisp and opaque for maximum field legibility.
- **Elevation & Ambient Shadows:**
  - `.apple-shadow-card`: Soft multi-layer diffused resting shadow instead of harsh borders (`0 1px 2px rgba(0,0,0,0.04), 0 4px 16px rgba(0,0,0,0.04)` light; `0 1px 2px rgba(0,0,0,0.35), 0 0 0 0.5px rgba(255,255,255,0.06) inset` dark).
  - `.apple-shadow-float`: Elevated floating chrome shadow (`0 8px 32px rgba(0,0,0,0.10), 0 2px 8px rgba(0,0,0,0.04)` light; `0 12px 36px rgba(0,0,0,0.52), 0 0 0 0.5px rgba(255,255,255,0.09) inset` dark).
  - `.apple-hairline`: `0.5px` / `1px` crisp specular top/outer border for frosted chrome and dark-mode elevated cards.
  - **Scrims:** `bg-black/35 dark:bg-black/60 backdrop-blur-[4px]` on modal/sheet backdrops only.

## 5. Component Recipes
- **Shell & Floating Nav:**
  - Desktop `Sidebar`: `rounded-3xl apple-material apple-shadow-float apple-hairline`; active item uses `bg-primary-light text-primary font-semibold` with filled glyph.
  - Mobile `MobileHeader`: sticky frosted bar (`apple-material border-b border-border/70`).
  - Mobile `MobileBottomNav` & `CaseDetailActionBar`: floating `rounded-3xl apple-material apple-shadow-float apple-hairline`, `>= 44px` touch targets, smooth scroll hide/reveal.
- **Cards & Tables:**
  - Primary cards: `bg-surface rounded-3xl border border-border/80 apple-shadow-card` (solid, never translucent). Hover lift on interactive cards: `hover:border-primary/40 transition-[border-color,transform] duration-200 apple-ease`.
  - Data tables: Clean horizontal hairline rows (`border-b border-border/60`), zero heavy outer zebra striping, subtle `hover:bg-surface-muted/60`, numeric columns right-aligned with `.font-mono-num`.
- **Modals & Bottom Sheets:**
  - Centered desktop dialogs & mobile sheets: `bg-surface rounded-3xl border border-border/80 apple-shadow-float`, clean header with `44px` close button on mobile.
- **Buttons, Inputs & Segmented Controls:**
  - Primary CTA (max 1 per view section): `bg-primary hover:bg-primary-hover text-white rounded-2xl font-semibold active:scale-[0.98] transition-[background-color,transform] apple-ease`.
  - Secondary button: `bg-surface border border-border text-ink hover:bg-surface-muted rounded-2xl font-medium`.
  - Inputs & Selects: Solid `bg-surface border border-border rounded-xl`, crisp focus ring `focus:border-primary focus:ring-2 focus:ring-primary/20`.
  - Segmented Controls: Track `bg-surface-muted p-1 rounded-2xl`, active pill `bg-surface text-ink font-semibold rounded-xl apple-shadow-card transition-[background-color,color,transform]`.
- **Login Screen:**
  - Left brand panel: calm deep Apple-calibrated blue (`bg-primary dark:bg-surface`) with crisp white typography, zero neon glows or clutter.
  - Right login card: `bg-surface rounded-3xl border border-border/80 apple-shadow-card`, clean hierarchy, single primary sign-in CTA, quiet secondary quick-login strip.
- **Status Badges:**
  - `rounded-xl` semantic tint fill + matching subtle hairline border + high-contrast text (`>= 4.8:1`) + `material-symbols-outlined` icon (`14px–16px`).

## 6. Layout & 8pt Spacing Rhythm
- Full-height shells use `min-h-[100dvh]` / `md:h-[100dvh]` (never `min-h-screen` / `h-screen`).
- Collapse multi-column layouts cleanly to single column below `768px` (`md:`).
- Prevent horizontal overflow on mobile; ensure `>= 44px` tap targets on mobile interactive controls.
- Use CSS Grid / Flexbox naturally without `calc()` percentage hacks.
- Main content wrapper: `max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 md:pb-10` (clears floating mobile bottom bar).
- **Default Root Scale:** Desktop (`>= 768px`) sets `html { font-size: 90%; }` so all `rem`-based type, spacing, radii, and containers match 90% browser zoom by default; mobile (`< 768px`) stays at `100%` (`16px`) to preserve `>= 44px` tap targets and iOS input zoom safety.

| Layer | Apple HIG Target | Tailwind Convention | Usage |
| :--- | :--- | :--- | :--- |
| **Base Grid** | `4pt` / `8pt` multiples | `gap-1` / `2` / `3` / `4` / `6` / `8` | Avoid arbitrary odd spacing (`10px`, `14px`, `18px`) |
| **Page Margins** | Mobile `16px`, Tablet `24px`, Desktop `32px` | `px-4 sm:px-6 lg:px-8` | Pair with `env(safe-area-inset-*)` on mobile |
| **Section Vertical Rhythm** | `24px–32px` | `space-y-6` (generous `space-y-8`) | Separation between page header, KPI strip, and primary panels |
| **Card Padding Tiers** | Compact `16px`, Standard `20px`, Major/Modal `24px` | `p-4` / `p-5` / `p-5 sm:p-6` | Keep sibling cards at matching padding tier |
| **Proximity Grouping** | Related items `8px–12px`, Label→Input `6px–8px`, Field stack `16px` | `gap-2` / `gap-3`, `mb-1.5` / `mb-2`, `space-y-4` | Group by distance before adding dividers |
| **Table & List Rows** | Desktop `44px–48px`, Mobile `>= 48px` | `py-3 px-4` / `min-h-[48px]` | Hairline `border-b border-border/60` dividers |
| **Long-Form Prose Width** | `55–65ch` (`~600–680px`) | `max-w-prose leading-relaxed` | Prevent wide single-line scanning fatigue |
| **CTA Hierarchy** | Max `1` primary CTA per region | `1 Primary : <=2 Secondary` | Place right (modal footer) or top-right (page header) |

## 7. Motion & Interaction
- **Apple Easing Utility (`.apple-ease`):** `transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);` (fast, responsive deceleration).
- Animate only `color`, `background-color`, `border-color`, `opacity`, and `transform` (`transition-colors`, `transition-[opacity,transform]`). Never use `transition-all`.
- Subtle tactile press: `active:scale-[0.98]` on primary buttons and interactive pills.
- Always include `motion-reduce:transition-none` on animated overlays, sheets, and floating bars.

## 8. Anti-Patterns (Banned)
- No glassmorphism / `backdrop-filter` on primary content cards, tables, or forms (floating chrome & toasts ONLY).
- No nested blur layers or low-contrast blurred text.
- No `transition-all`.
- No purple/indigo AI accents (`bg-indigo-*`, `text-indigo-*`, `border-indigo-*`) or neon glows/gradients.
- No emojis or raw Unicode UI icons anywhere in components or phrase dictionaries.
- No hardcoded colors (`bg-white`, `bg-slate-*`, `text-slate-*`, `border-slate-*`, `#F8F9FF`, `#EFF4FF`, `#121C2A`, `#424750`, `#C3C6D1`) in UI components — semantic tokens only.
- No pure black (`#000000`) canvas or surfaces.
- No fabricated metrics or placeholder filler copy.
