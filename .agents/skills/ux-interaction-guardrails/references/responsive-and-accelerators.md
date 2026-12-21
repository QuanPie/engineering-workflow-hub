# Layer 3 (Adapter D1): Touch/Mobile Ergonomics, Context Menus & Keyboard Accelerators

Universal desktop window-resize and half-screen reflow rules live in `ia-and-component-reuse.md` (always active). Load Sections 1-2 below ONLY when touch/mobile devices (`mobile / tablet / PDA`) are in scope; load Sections 3-4 whenever right-click context menus or keyboard shortcuts / `Cmd+K` accelerators are targeted.

<core_invariants>

## 1. Mobile Small-Screen Navigation & Overlay Adaptation (Touch/Mobile Scope)

- **Navigation Bar Cap (`4-6` Entries Max)**: Restrict mobile primary bottom/top navigation bars to `4-6` slots: high-frequency destinations get dedicated slots; medium/low-frequency items fold into a `"More"` Bottom Sheet or drawer (`<= 2` levels).
- **Bottom-Sheet Conversion & Safe Areas**: Convert desktop Side Drawers and compact action popovers into thumb-reachable **Bottom Sheets** on narrow touch screens, honor `env(safe-area-inset-*)`, and never block pinch-to-zoom.

## 2. Touch Ergonomics, Hover Isolation & Tap-to-Open Jargon Tips (Touch/Mobile Scope)

- **Minimum Hit Target**: `>= 44x44px` on mobile phones (`>= 48px` for warehouse PDAs/gloves), with zero dead-zone gaps between adjacent rows.
- **Mobile Input Guardrails**: Enforce `>= 16px` font-size on touch inputs (preventing iOS Safari auto-zoom), forbid mobile autofocus on page/modal open (except hardware barcode scanner fields), and set accurate `type` / `inputmode`.
- **Hover Isolation & Tap Jargon Fallback**: Gate `:hover` visuals inside `@media (hover: hover) and (pointer: fine)` and provide `:active` press feedback on touch. Every dashed-underline jargon term or `?` icon must also open on **tap (`click`)** with transparent hit-box padding around small icons.

## 3. Right-Click Context Menus (Dual-Entry & Mobile Degradation)

- **Never the Sole Entry Point**: Every action in a right-click context menu MUST also be reachable via a visible UI trigger (`...` overflow button or action toolbar). Never hide primary page CTAs exclusively in right-click menus.
- **Fast & Scoped on Desktop, Bottom Sheet on Touch**: Scope items strictly to the clicked object (high-frequency verbs first, destructive actions separated at bottom), skip entrance animations, support `ArrowUp`/`ArrowDown`/`Enter`/`Esc`, and render as a `>= 44px`-row Bottom Sheet on touch screens.

## 4. Keyboard Shortcuts & Command Palette Accelerators

- **Progressive Discoverability**: Right-align shortcut hints inside menu items or button tooltips, optionally expose a `?` cheat-sheet or `Cmd/Ctrl + K` Command Palette (paired with a visible header search trigger in multi-module apps), and hide shortcut badges on small mobile screens.
- **Input Focus Guard & Native Preservation**: Disable single-key shortcuts whenever focus is inside `<input>`, `<textarea>`, `<select>`, or `[contenteditable="true"]`. Never hijack standard OS/browser shortcuts (`Cmd/Ctrl + C/V/X/A/Z/P/F/T/W/R` or `Cmd/Ctrl + Click` on links) or block paste.

</core_invariants>

<illustrative_examples adapt_to_project="true">

- *Tailwind / AntD Touch & Shortcut Examples*: `min-h-11 min-w-11` (`min-h-12` PDA), `text-base md:text-sm` on mobile-enabled inputs, `[@media(hover:hover)]:hover:bg-slate-100 active:scale-[0.98] touch-manipulation`, `hidden md:inline-flex` on `<kbd>` shortcut badges, and `<Drawer placement="bottom" height="auto">` for mobile action sheets.

</illustrative_examples>
