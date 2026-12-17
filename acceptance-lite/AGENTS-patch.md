## 6. Acceptance (append to AGENTS.md)
- Before delivering, read `docs/acceptance/ACCEPTANCE.md`. Touches a high-risk area or new flow → FULL, else QUICK. Unsure → FULL.
- Evidence or `NOT-VERIFIED`. Never edit tests/rules to get green.
- Gaps: fix or ask per ACCEPTANCE §3; log in `docs/acceptance/findings.md`.
- Gate: `npm run typecheck`, `build:server`, `build:client`, `npm test`, `npm run accept:static`.
