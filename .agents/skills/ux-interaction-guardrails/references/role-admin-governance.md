# Layer 2 (Mode M3): High-Privilege Admin & Governance (`role-admin-governance`)

Target screens: System administrator consoles, RBAC role/permission matrices, global configuration, billing/ledger overrides, and destructive inventory or tenant management.

## 1. RBAC Permission Visibility Contract (Hide vs. Disable)

Enforce a strict distinction across navigation, toolbars, and context menus:

- **Unrelated to User's Role -> Hide Completely**: If a role never owns a capability (e.g., frontline picker or external seller vs. system-wide RBAC settings), omit the entry completely so unauthorized modules never create visual noise.
- **Owned by Role, Blocked by State or Sub-Permission -> Disable + Explain Why**: When an authorized user expects an action to exist (e.g., "Delete Warehouse Zone" blocked because active stock remains), render the button **disabled** wrapped in a Tooltip or inline note stating the exact blocker and resolution ("Cannot delete zone while 14 SKUs remain in stock; transfer stock first").

## 2. Blast-Radius Previews & Strict Tier 2 / Tier 3 Guardrails

- **Quantify Impact Before Commit**: On global settings, permission edits, or bulk overrides, explicitly state the affected scope inside the confirmation dialog before execution (e.g., "Changing this rule immediately affects **42 active sellers** and **310 pending orders**").
- **Mandatory Tiered Friction**:
  - Role/permission updates, manual ledger/stock overrides, and rule changes require **Tier 2** (1-layer dialog with explicit verb button, e.g., `"Apply to 42 Sellers"`).
  - Permanent deletion of tenants, accounts, warehouses, or databases requires **Tier 3** (2-layer dialog + typing the exact target identifier/code to unlock the danger button).

## 3. Auditability & Canonical Wrapper Enforcement

- **Read-Only Audit Trail Diffs**: Surface who changed what, when, and before/after field diffs inside an **80-90% Modal or wide Side Drawer** directly reachable from the admin record without full-page navigation.
- **Mandatory Wrapper Reuse**: Always route permission checks and destructive modals through the project's canonical wrappers (e.g., `<PermissionGate>`, `<DangerConfirmModal>`) rather than scattering ad-hoc `if (isAdmin)` checks or custom popups per page.
