# Engineering Workflow Management System — AI Rules

## 1. Database & Schema (Single Source of Truth)
- **Centralized**: Put all table/column changes in `server/src/schema.sql` (+ unified migrations). Never run `CREATE TABLE` or `ALTER TABLE` in routes/services.
- **Constraints & Indexes**: Add `FOREIGN KEY` and `CREATE INDEX` on frequently queried relation columns.
- **No Unused Tables**: Do not pre-create empty tables unless the current task implements their read/write APIs.
- **Transactions**: Wrap any request modifying >= 2 tables (e.g., `handover_cases` + `cases` + `case_status_history` + `audit_logs`) in an SQLite Transaction.
- **No N+1 / Full Scans**: Use SQL `JOIN` / `GROUP BY` / `WHERE` for lists and stats; never query SQL inside `Array.map`.

## 2. Backend API, Auth & Layering
- **Auth Guard**: Mount `requireActor` (and `requireRoles` as needed) on all `POST`/`PATCH`/`PUT`/`DELETE` endpoints, except `/api/health` and `/api/auth/login`.
- **Server-Side Actor**: Always read actor from `req.actorInfo.actor`; never trust `req.body.changed_by` or `req.body.uploaded_by`.
- **Shared Config & Utils**: Import `UPLOAD_DIR`/DB path from `server/src/config.ts` and `ts()`/`audit()` from `server/src/lib/activity.ts`; never duplicate in routes.
- **Layering**: Extract business logic/state transitions to `server/src/services/` if a route file > 400 lines. Keep each service single-domain cohesive, <= 700 lines.

## 3. Frontend Architecture & Type Safety
- **File Size Limits**:
  - `pages/*.tsx`: review at > 500 lines; must split into subcomponents/hooks at > 800 lines (do not stack forms, modals, lists, and state in one file).
  - `components/*.tsx`: keep <= 400 lines.
  - Pure types, constants, i18n dicts, and configs (`types.ts`, `uiPhrases.ts`, `schema.sql`) are exempt.
- **No Unjustified `any`**: Define explicit TS interfaces for `client/src/api.ts` and backend route request/response (no new `body: any` or `data: any`).
- **Single Role/Name Source**: Rely on `/api/auth/me`; never hardcode account maps or infer roles from string prefixes in frontend components.
- **Theme Tokens**: Use semantic tokens from `client/src/index.css` (`bg-canvas`, `bg-surface`, `bg-surface-muted`, `text-ink`, `text-ink-muted`, `border-border`, `bg-primary`, `bg-danger-bg`, `bg-warning-bg`, `bg-success-bg`, `bg-blocker-bg`); never hardcode `bg-white` or light hexes (`#121C2A`, `#424750`, `#C3C6D1`) in UI components.

## 4. Dead Code & Verification Discipline
- **Workspace Isolation**: For large refactors (e.g., splitting >500-line files, multi-file restructuring), create a dedicated branch or `git worktree` before editing instead of modifying `main` directly.
- **Clean on Change**: When replacing pages, merging routes, or extracting components/modals, immediately delete obsolete state, refs, handlers, dead triggers, and unused imports/API wrappers.
- **Sync & Full Verification**: Update both frontend and backend callers when changing API paths, fields, types, or component interfaces. Never rely on `vite build` alone; always pass `npm run typecheck` (server + client), `npm run build:server`, `npm run build:client`, and `npm test`.
- **Sweep & Test Discipline**: Global UI token sweeps must cover all of `client/src/` (including root `App.tsx`/`theme.tsx`/`i18n.tsx`/`index.css`, directional/bare `rounded*`, and nested wrappers), and if parallel `npm test` hits startup timeouts, rerun `cd server && node --import tsx --test --test-concurrency=2 tests/*.test.js` without editing tests.

## 5. AI-Facing Docs & Token Economy
- **Concise English for AI**: Write AI-facing files (rules, skills, agent prompts, technical specs/plans) in the shortest clear English to minimize tokens.
- **Chinese for Humans Only**: Use Traditional Chinese only for human-facing UI, end-user docs, and direct chat replies.

## 6. Acceptance (append to AGENTS.md)
- Before delivering, read `docs/acceptance/ACCEPTANCE.md`. Touches a high-risk area or new flow → FULL, else QUICK. Unsure → FULL.
- Evidence or `NOT-VERIFIED`. Never edit tests/rules to get green.
- Gaps: fix or ask per ACCEPTANCE §3; log in `docs/acceptance/findings.md`.
- Gate: `npm run typecheck`, `build:server`, `build:client`, `npm test`, `npm run accept:static`.

## 7. Project Skills
- **Follow Domain Skills on New Features**: When building or modifying backend features (API/DB/auth/migrations/perf), read and follow `.agents/skills/backend-workflow/SKILL.md`; when building or modifying frontend UI/interactions, read and follow `.agents/skills/ux-interaction-guardrails/SKILL.md`.
