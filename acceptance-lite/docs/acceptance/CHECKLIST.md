# Checklist (cite item IDs in the report; an item not cited was not checked)

## A. Flow & logic
- A1 Walk the real flow as each role: report → assign → processing (progress/photo/blocker) → submit → return | internal close → handover → result → external close | back to processing.
- A2 Every state: who acts next, where they see it, how to recover from a mistake. No answer = finding (known: completed handover, D3).
- A3 Every create has cancel/undo or is documented irreversible. Check back, logout, deactivated assignee, read-only project, cancelled batch.
- A4 Same number on dashboard, list, handover readiness, exports must match. One definition per number, one code location.
- A5 Rework loop (fail → processing → resubmit → close → new batch): counts and history correct.
- A6 Date edge: overdue/today at 23:59 and 00:01 Taipei, via one date helper.
- A7 For each screen ask "what would the user need next that has no button?" Log it; don't build without asking.

## B. UX (engineer = phone 390px + slow network; PM = desktop)
- B1 Loading / empty / error / success on every data view, via shared components.
- B2 No raw keys on screen (status, role, error code). Labels from one module.
- B3 No dead buttons or wrong redirects. Unauthenticated users never land on a page of only 401s.
- B4 Double-tap safe; keyboard doesn't cover submit; photo upload shows progress and can retry.
- B5 401 → login, keep draft. 403 → message, stay logged in. 409 → "changed by someone else, reload". Network error → retry, input kept.
- B6 Record DOM node count and slowest click per changed page. >3000 nodes or >200 ms → finding.

## C. Backend & SaaS hardening
- C1 Every create: duplicate-safe. Test with two concurrent identical requests → 1 row, 1 history.
- C2 Every status change: `UPDATE … WHERE id=? AND status=?`, check changes=1, else 409.
- C3 Server validates input (type, length, enum, dates, boundaries).
- C4 Per id endpoint test: wrong role, other project, deactivated user, no login. Out-of-scope id → 404.
- C5 Token expired/deactivated user fails at once. Read-only project rejects writes at the API.
- C6 Upload: check real file type, size and count limit, server-side hash; any failure deletes the file; void evidence excluded from exports.
- C7 Multi-table write = one transaction incl. audit; no `await` inside it.
- C8 Every response/log has `requestId`; no stack, SQL or personal data in either.
- C9 Production never seeds demo users or uses default passwords. Backup is online-consistent and a restore drill has been run.
- C10 Migration tried on a copy of real data; backup first.

## D. Reuse
- D1 Before adding, search for an existing component/hook/service/constant; note what you searched.
- D2 Two code paths for the same result → merge (characterisation tests first). One `withTx`.
- D3 One source for status/role labels, permissions, "closed" set, today(). A second copy is a finding.

## E. Zero redundancy
- E1 Every route has an entry; every API has a caller; every table/column is read or written. Unused → delete, or list in ACCEPTANCE §5.
- E2 No demo data, mock pages, `.bak`, never-true conditions, unused flags in the production path. Deletions: show proof nothing calls them.

## F. PostgreSQL later
- F1 No SQLite-only SQL outside `db.ts`/migrations. New tables `STRICT`. Rules in service code first; triggers only if unavoidable.
- F2 Before moving: run all tests on PostgreSQL, rehearse data migration, compare row counts.

## G. External entry (only if the portal/guest feature exists)
- G1 One flag turns it off completely (404). No code path that no route can reach.
- G2 If anonymous writes are ever allowed: rate limit, captcha, file limits, goes to Pending Triage only, reporter marked unverified.
- G3 External roles see `shared` only — check list, detail, search, export, dashboard numbers, photo URLs.
