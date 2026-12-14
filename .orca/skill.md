# Engineering Skill & Hard Quality Rules

## Naming
- Self-documenting identifiers only: `verb_noun` / `verbNoun` (functions), `is_/has_/can_` / `is/has/can` (booleans), descriptive nouns (variables/types).
- Ban single-letter vars except loop indices (`i`, `j`, `k`).
- Ban vague local names: `temp`, `tmp`, `obj`, `val`, `doStuff` (Express `req`/`res`/`handle` and API `{ data }` envelopes are exempt).

## Hard Size & Complexity Limits (Aligned with `AGENTS.md`)
- `server/src/routes/*.ts`: `<= 400` lines (extract business logic to `services/`).
- `server/src/services/*.ts`: `<= 700` lines (single cohesive domain).
- `client/src/pages/*.tsx`: inspect at `> 500` lines; split required at `> 800` lines.
- `client/src/components/*.tsx`: `<= 400` lines.
- Exempt from line limits: pure type, constant, i18n dictionary, and schema files (`types.ts`, `uiPhrases.ts`, `schema.sql`).
- Logic functions: `<= 40` lines (React components exempt for JSX markup; extract complex state/handlers into hooks or helpers).
- Nesting depth: `<= 3` levels (enforce guard clauses and early returns).
- Parameters: `<= 3` args per function (bundle `>= 4` into typed config/options object).

## Zero-Noise Comments
- Code explains *what*; comments explain *why* only (non-obvious business rules, invariants, workarounds, edge-case trade-offs).
- Ban redundant comments (`# increment counter`), commented-out dead code, and boilerplate docstrings on self-explanatory functions.

## Pre-Flight Isolation Protocol (Before Editing Tracked Files)
1. Ensure work runs in an isolated Git worktree (e.g., `orca/dev-<slug>` or an Orca-managed child worktree, not `main` directly), or create a rollback tag: `git tag backup/$(date +%Y%m%d-%H%M%S)-<task>`.
2. Verify either worktree isolation or a `backup/*` tag exists before modifying tracked files.

## Modularity & Safety
- Prefer standard library / zero new dependencies unless justified.
- Ban dead code, unused imports, and unjustified `any` types.
- Keep diffs atomic; obey repo `AGENTS.md` DB/Auth/Transaction invariants alongside these hard limits.
