# Layer 3 (Adapter D2 - Optional, Default OFF): Lite Task-Flow Walkthrough

**Token Budget Rule**: Load and run this sub-category **ONLY** when the user explicitly opts into a task-flow walkthrough. Never run full first-person persona roleplay narratives by default.

## Low-Token Static Step-Count Protocol

Instead of verbose human-perspective storytelling (which consumes heavy output tokens), evaluate **1 to 3 core user tasks** (matched to the active screen role/mode) using a compact step-count and friction audit:

1. **Select 1-3 Primary Tasks**: Pick only the highest-frequency workflows on the target screen (e.g., "Operator scans and commits inbound SKU", "Seller inspects order detail", "Admin deletes warehouse zone").
2. **Count Concrete Interaction Units**: Trace the exact DOM/code path and count:
   - Clicks / Taps / Keystrokes required
   - Context switches (page reloads vs. in-place Drawer/Modal)
   - Cognitive pauses (ambiguous button labels, missing loading/toast feedback, or unnecessary confirmation popups)
3. **Report Only in Terse Table Format**: Do not narrate "As a user, I open the page and feel...". Output a compact table and list only actionable fixes.

| Screen Mode / Task | Current Path & Step Count | Friction / Dead-End Found | Target Optimized Path |
| :--- | :--- | :--- | :--- |
| Portal: View read-only order log | 3 clicks + 2 full page loads (List -> Detail Route -> Back) | Full page jump resets table filter and scroll position | 1 click -> Open AntD `<Drawer>` with `?orderId=` URL param |

## Severity Triage Tags

Adapted from `Rob7850/usability-test-skill` and Nielsen 0-4 severity scales, tag findings strictly as:

- **Blocker**: Task cannot be completed, dead-end screen with no exit/recovery, or unguarded catastrophic deletion.
- **Major**: Extra page jumps, missing loading/error states, right-click-only hidden actions with no visible trigger, or confirmation fatigue on routine edits.
- **Minor**: Suboptimal hit-box padding, missing keyboard shortcut hint, or inconsistent button verb labeling.
