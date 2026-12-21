# Layer 2 (Mode M1): High-Speed Continuous Operator (`role-fast-operator`)

Target screens: Warehouse Management System (WMS) picking, receiving, packing, cycle-counting screens, retail POS, and high-throughput customer triage queues.

## 1. Zero-Pointer Continuous Entry & Focus Auto-Advance

- **Scan / Enter Auto-Commit**: Submitting a barcode scan or pressing `Enter` in an operational field must immediately validate, commit (or advance focus directly to the next required field, such as `Bin Code -> SKU -> Quantity`), and clear/select the input for the next item without touching the mouse.
- **Keep Hands on Scanner / Keyboard**: Never require clicking a distant "Next" or "OK" button between repetitive line items.

## 2. Zero Confirmation Modals + Instant Undo Bar

- **Eliminate Routine Popups**: Never display "Are you sure?" modals on standard item scans, quantity increments, or status transitions.
- **High-Contrast Status & Audio/Visual Cues**: Pair every scan/commit with an unmistakable inline status banner (high-contrast success flash vs. persistent red alert banner + distinct error message when a wrong SKU/bin is scanned so eyes-free operators notice immediately).
- **Persistent 1-Tap Undo**: Provide a fixed, prominent **"Undo Last Entry"** button (showing the last committed SKU/quantity) so accidental scans are reversed in 1 tap instead of opening an edit dialog.

## 3. Handheld PDA, Tablet & Gloved Ergonomics

- **Enlarged Action Targets**: Size primary operational buttons to **`>= 48px` height** (`min-h-12`) with **`>= 12px` gap** (`gap-3` or higher) separating commit actions from "Reset / Exception" buttons to prevent fat-finger slips.
- **Strip Unrelated Navigation**: Hide administrative menus, analytics widgets, and decorative headers during active floor tasks so 100% of the viewport serves the current queue item and remaining count (`14 / 32 Picked`).
- **Weak-Network / Queue Visibility**: When operating over warehouse Wi-Fi, surface pending sync counts or retry actions inline rather than losing scanned input silently on a network blip.
