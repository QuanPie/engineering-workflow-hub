# External UX Agent Skill Benchmarks & Reference Index

Load this file only when you need deeper provenance or supplementary industry patterns beyond the core modules.

## 1. Vercel `web-design-guidelines` (`vercel-labs/agent-skills`)

- **Focus**: Code-level compliance with Vercel's Web Interface Guidelines (100+ interaction, form, accessibility, and performance rules).
- **Adopted Patterns**: Anti-flicker loading (`150-300ms` delay, `300-500ms` min display), URL query state persistence, mobile `<input> >= 16px`, `>= 44px` mobile hit targets, no mobile autofocus, semantic `<a>` vs. `<button>`, `:focus-visible`, and `aria-live="polite"`.

## 2. Refactoring UI Skills (`s0xDk/refactoring-ui-skill` & `wondelai/skills/refactoring-ui`)

- **Focus**: Mechanical, non-artistic visual hierarchy systems from Adam Wathan & Steve Schoger's *Refactoring UI* (adopted in **Stage 2: `visual-hierarchy-and-attention.md`**).
- **Adopted Patterns**:
  - Grayscale-first hierarchy + **8-Point Quick Diagnostic (`0-10` score)**.
  - `"Visual hierarchy != document hierarchy"`: 2 font weights (`400/500` vs. `600/700`, nothing `< 400`), 3 text luminance tiers (`>= 4.5:1`), `"Combine levers, don't multiply"`, and `"Emphasize by de-emphasizing"`.
  - `"Actions: style by hierarchy, not semantics"` & `"Destructive != big red button"` (demote delete on main views; make it red Primary only inside the confirmation dialog).
  - `"Labels are a last resort"` (subordinate labels/headers to data values) and constrained non-linear spacing (`4-64px`) & type (`12-36px` in `px`/`rem`, never `em`) scales.

## 3. Cognitive Laws & Anti-AI-Slop Skills (`keysjoao/laws-of-ux-skills` & `ui-ux-pro-max`)

- **Focus**: Mapping Gestalt & UX laws (Proximity, Von Restorff Isolation, Hick's Law, Miller's Law) and spacing density bands (`Dense 8-32px` vs. `Standard 16-64px`) to concrete CSS/Tailwind thresholds while banning `card-in-card` border clutter and uniform KPI card walls.

## 4. Nielsen Heuristics, State Machines & Task Walkthroughs

- **`wondelai/skills/ux-heuristics`**: Progressive disclosure, Undo over confirmation fatigue, verb-first clarity.
- **`jakubkrehel/skills` (`state-machine`, `viewport-audit`)**: Mandatory 4-state completeness (Empty, Loading, Populated/Dense, Error) and pointer/touch media isolation.
- **`Rob7850/usability-test-skill`**: Blocker/Major/Minor task triage, adapted in `task-flow-walkthrough.md` as an opt-in terse step-count table.
