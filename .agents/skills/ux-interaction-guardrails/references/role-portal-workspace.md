# Layer 2 (Mode M2): Self-Service Operations & Data Workspace (`role-portal-workspace`)

Target screens: E-commerce seller backends, merchant inventory/order portals, creator studios, and multi-user B2B operational tables and forms.

## 1. Explicit Submit Boundaries on Shared Business Data

- Because mutations affect live orders, customers, or teammates, forms editing shared business records must use **explicit "Save / Submit" buttons** rather than silent keystroke auto-save.
- **Dirty-Form Exit Guard**: Prompt before closing a Drawer/Modal or navigating away when a multi-field form has unsaved edits; skip the prompt when no values changed.

## 2. Context-Preserving Table & Side-Drawer Workflows

- **URL-Synced Filters & Pagination**: Persist table search queries, status tabs, sort order, page number, and open detail IDs in URL query params (`?status=pending&page=2&detail=ORD-89`) so refreshing or sharing links preserves exact context.
- **Side Drawer for Row Comparison**: Open read-only order, SKU, shipment, and settlement details in a **Side Drawer (`480-640px`)** rather than navigating to a new route, allowing row-by-row inspection without losing scroll position.
- **Contextual Batch Action Bar**: When `>= 1` rows are checked, surface a floating or table-top Batch Action Bar displaying selected count, valid batch operations, and a 1-click "Clear Selection" button. Keep sticky headers, sticky right action columns, and `tabular-nums` on numeric/currency columns.

## 3. Pre-Flight Batch Validation, Jargon Clarity & Inline Guidance

- **Client-Side Batch Pre-Check**: For CSV/Excel bulk imports or batch price/stock edits, run a pre-submit preview table highlighting exact invalid rows and column reasons inline so users fix errors before committing.
- **Domain Jargon & Metric Formula Help**: Translate raw DB/enum codes into plain business terms. Keep mandatory input rules permanently visible inline; explain domain jargon (e.g., `"Available vs. In-Transit Stock"`, `"Volumetric Weight"`) via dashed-underline `<Tooltip>` (`1-2` plain sentences) or `<Popover>` (formulas/links), or a single `"Field & Billing Guide"` Side Drawer when `> 4-5` terms appear in one block.
- **Starter Empty States**: Include a brief explanation + primary "Add / Import" CTA on empty tables, and concrete format hints (`e.g., SKU-001`) on complex fields.
