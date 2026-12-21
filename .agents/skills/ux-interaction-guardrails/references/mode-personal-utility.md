# Layer 2 (Mode M5): Personal Lightweight Utility & Side Project (`mode-personal-utility`)

Target screens: Solo-user productivity tools, personal trackers/utilities, indie MVPs, and single-purpose web apps.

## 1. Zero-Chrome First Screen (No Enterprise Bloat)

- **Workspace on Frame 1**: Drop enterprise sidebars, breadcrumb bars, filler KPI dashboard landing pages, welcome banners, and multi-step onboarding wizards. Render the core interactive tool immediately upon load.
- **Compact Utility Controls**: Use segmented tabs or a slim header for `<= 4` views, tucking low-frequency settings, import/export, and info into a single top-right popover or `Cmd/Ctrl + K` palette.
- **Actionable Empty State**: Skip lengthy tutorial prose; offer a 1-click **"Load Sample Data"** button or a focused primary input so the tool works immediately.

## 2. Auto-Save + Undo Over Manual Submit & Confirm Modals

- **Instant Persistence**: Because edits affect only the individual user, default to automatic saving (debounced API write or `localStorage` / `IndexedDB` sync) paired with a quiet inline status badge (`Saving...` -> `Saved`) instead of manual Save buttons and dirty-form popups.
- **Undo-First Deletion**: Execute routine single-item deletions or archive actions immediately and display a `5-6s` Toast with an **Undo** button; reserve blocking confirmation modals strictly for irreversible bulk wipes ("Clear All Data" / "Delete Account").

## 3. Rule-of-3 Anti-Overengineering (Solo-Maintainer Discipline)

- **Compose Directly with Native Primitives**: Build screens directly with standard Ant Design (`<Button>`, `<Drawer>`, `<Modal>`, `<Table>`, `<Input>`) and Tailwind CSS utilities.
- **Rule of 3 Extraction Threshold**: **Forbid creating custom wrapper components or abstract layout layers unless the exact UI + logic block repeats in `>= 3` places**, keeping the codebase flat and effortless for one person to maintain.
