# Design System: Engineering Workflow & Progress Platform

## 1. Visual Theme & Atmosphere
A restrained, utilitarian interface built for construction engineering teams tracking field defects, approvals, and handovers. The atmosphere prioritizes crisp legibility, neutral stone/zinc surfaces, flat hairline borders, and zero decorative AI bloat.
- **Density:** Daily App Balanced (5–6) — scannable tables, structured forms, clear status hierarchy.
- **Variance:** Disciplined & Asymmetric (3–4) — consistent sidebar + content shell on desktop, single-column mobile flow.
- **Motion:** Restrained CSS (2–3) — fast color/opacity/transform transitions only, honoring `prefers-reduced-motion`.

## 2. Color Palette & Roles

### Light Mode (Warm Neutral Stone/Zinc)
- **Canvas Stone** (`#F5F5F4`) — Primary page background (`--color-canvas`).
- **Pure Surface** (`#FFFFFF`) — Cards, panels, modals, sidebar, inputs (`--color-surface`).
- **Muted Stone** (`#ECECE9`) — Hover fills, secondary tabs, neutral badges (`--color-surface-muted`).
- **Charcoal Ink** (`#18181B`) — Primary headings and body text (`--color-ink`).
- **Muted Zinc** (`#52525B`) — Secondary labels, metadata, placeholders (`--color-ink-muted`, >= 6.4:1 contrast).
- **Hairline Border** (`#D4D4D8`) — Structural dividers and control outlines (`--color-border`).
- **Engineering Steel Blue** (`#1D4E89`) — Single primary accent for CTAs, active nav, focus rings (`--color-primary`), hover `#163C6B`, tint `#E8F0F8`.
- **Semantic Status Tokens:**
  - Danger: `#B91C1C` / bg `#FEE2E2` / border `#FCA5A5`
  - Warning: `#92400E` / bg `#FEF3C7` / border `#FCD34D`
  - Success: `#166534` / bg `#DCFCE7` / border `#86EFAC`
  - Blocker: `#9A3412` / bg `#FFEDD5` / border `#FDBA74`

### Dark Mode (True Charcoal Zinc)
- **Canvas Charcoal** (`#111113`) — Primary background (`--color-canvas`). Never pure black `#000000`.
- **Surface Zinc** (`#18181B`) — Panels, modals, sidebar, inputs (`--color-surface`).
- **Muted Zinc Surface** (`#232327`) — Hover states and secondary fills (`--color-surface-muted`).
- **Off-White Ink** (`#F4F4F5`) — Primary text (`--color-ink`).
- **Silver Muted Ink** (`#A1A1AA`) — Secondary text (`--color-ink-muted`).
- **Zinc Border** (`#2E2E33`) — Structural hairlines (`--color-border`).
- **Dark Accent** (`#3B6EA5`) — Primary actions (`--color-primary`), hover `#2E5A8A`, tint `#1C2632`, text `#8CB6E0`.
- Keep dark semantic text overrides inside `@layer utilities`.

## 3. Typography Rules
- **UI & Body:** `Noto Sans TC`, system sans fallback — clear Traditional Chinese rendering, relaxed line-height.
- **Headings:** `tracking-tight`, weight-driven hierarchy (`font-semibold` / `font-bold`) rather than oversized display text.
- **Numeric / Tabular Data:** `JetBrains Mono` via `.font-mono-num` (`tabular-nums`) for case IDs, counts, dates, metrics, and bind codes.
- **Icons:** `material-symbols-outlined` exclusively for UI glyphs. Never use emojis or raw Unicode symbols (`✓`, `✕`, `★`, `☆`, `⚑`, `⚠`).

## 4. Rounded Corner Scale & Elevation
- **Major Shells, Cards, Modals, Drawers, Floating Nav:** `rounded-3xl` (24px) — matches the floating desktop sidebar, mobile bottom nav, case action bar, and primary card containers.
- **Nested Panels, Interactive Mobile Controls, Toasts:** `rounded-2xl` (16px).
- **Buttons, Inputs, Selects, Tabs, Nav Items, Status Badges:** `rounded-xl` (12px).
- **Circular Exception (`rounded-full`):** Avatars, circular icon buttons, status dots, and progress tracks only.
- **Elevation:** Flat hairline borders (`border border-border`) on resting cards and inputs. Floating navigation shells and overlays (sidebar, mobile bottom nav, modals, popovers, dropdown menus, toasts) carry subtle `shadow-sm` / `shadow-md` / `shadow-lg` elevation.
- **Scrims:** Clean `bg-black/50` without blur.

## 5. Component Stylings
- **Buttons:** Flat solid primary (`bg-primary text-white hover:bg-primary-hover active:translate-y-px`) or bordered secondary (`border border-border bg-surface hover:bg-surface-muted`). Minimum `44px` tap target on mobile interactive controls.
- **Navigation Shell:** Floating rounded desktop sidebar (`rounded-3xl border border-border bg-surface shadow-lg` inside `p-4`) and floating rounded mobile bottom nav / case detail action bar with subtle bottom fade.
- **Status Badges:** Semantic tint background + hairline border + high-contrast text + `material-symbols-outlined` glyph.
- **Inputs & Selects:** Solid `bg-surface` with `border-border`, focus ring `border-primary`, label above, inline error below.
- **Toasts & Banners:** Solid `bg-surface` with semantic border and subtle `shadow-md` — no translucency or blur.

## 6. Layout Principles
- Full-height shells use `min-h-[100dvh]` / `md:h-[100dvh]` (never `min-h-screen` / `h-screen`).
- Collapse multi-column layouts cleanly to single column below `768px` (`md:`).
- Prevent horizontal overflow on mobile.
- Use CSS Grid / Flexbox naturally without `calc()` percentage hacks.

## 7. Motion & Interaction
- Animate only color, `opacity`, and `transform` (`transition-colors`, `transition-[opacity,transform]`).
- Never use `transition-all`.
- Provide subtle tactile feedback (`active:translate-y-px`) on primary CTA buttons.
- Always include `motion-reduce:transition-none` on animated overlays and bars.

## 8. Anti-Patterns (Banned)
- No `backdrop-blur-sm` / `backdrop-blur-md` glassmorphism.
- No decorative `bg-gradient-to-*` dividers or neon glows.
- No purple/indigo AI accents (`bg-indigo-*`, `text-indigo-*`, `border-indigo-*`).
- No emojis or raw Unicode UI icons anywhere in components or phrase dictionaries.
- No hardcoded icy light colors (`#F8F9FF`, `#EFF4FF`, `#121C2A`, `#424750`, `#C3C6D1`, `bg-white`, `bg-slate-*`, `text-slate-*`, `border-slate-*`).
- No pure black (`#000000`) surfaces.
- No fabricated metrics or placeholder filler copy.
