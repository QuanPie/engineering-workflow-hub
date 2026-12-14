# Project Architecture & State Index

Format: Key-value facts and path mappings only. No narrative prose.

## Architecture Map
- `project`: `engineering-workflow-management-system` (`project_工程專案管理系統`)
- `server_entry`: `server/src/index.ts`, `server/src/db.ts`, `server/src/auth.ts`, `server/src/config.ts`
- `server_schema`: `server/src/schema.sql` (single DDL source of truth; SQLite)
- `server_lib`: `server/src/lib/activity.ts` (`ts()`, `audit()`)
- `server_routes`: `server/src/routes/{auth,cases,contractors,dashboard,evidence,handovers,locations,notifications,users}.ts`
- `server_services`: `server/src/services/{caseStatus,guestReport,handoverService,notifier,userService}.ts`
- `client_entry`: `client/src/{main,App,api,types,i18n,uiPhrases}.ts(x)` (React 18 + Vite 5 + Tailwind v4 + Fabric 7)
- `client_dirs`: `client/src/{pages,components,components/handover,hooks,utils}`
- `repo_rules`: `AGENTS.md` (DB/API/Frontend invariants), `.orca/{skill,cot,memory}.md`

## Active Interfaces
- `build_server`: `npm run build:server` (`tsc -p tsconfig.json && cp src/schema.sql dist/schema.sql`)
- `typecheck_server`: `npm run typecheck`
- `test_server`: `npm test` (`server/tests/security.test.js`)
- `build_client`: `npm run build:client` (`vite build`)
- `typecheck_client`: `./node_modules/.bin/tsc -p tsconfig.json --noEmit` (run in `client/`)
- `dev_cmd`: `npm run dev:server` & `npm run dev:client` (run separately; `concurrently` not installed)
- `public_endpoints`: `/api/health`, `/api/auth/login`, `/api/auth/me`
- `auth_middleware`: `requireActor`, `requireRoles` (mandatory on all write endpoints)
- `actor_source`: `req.actorInfo.actor` (sole trusted operator identity)

## Known Constraints
- `ddl_lock`: Ban `CREATE TABLE`/`ALTER TABLE` outside `server/src/schema.sql`; FK + indexes mandatory; ban unused tables.
- `tx_lock`: SQLite transaction mandatory when single request mutates `>=2` tables; ban N+1 queries in `Array.map`.
- `actor_lock`: Ban reading `req.body.changed_by` or `req.body.uploaded_by`; derive roles from `/api/auth/me` only.
- `hard_metrics`: `AGENTS.md` + `.orca/skill.md` tiered limits (routes `<=400`, services `<=700`, pages `500/800`, components `<=400`, pure types/i18n/schema exempt, logic fn `<=40`, depth `<=3`, args `<=3`, zero-noise comments, ban unjustified `any`).
- `backup_rule`: Isolated Git worktree (non-`main` / Orca child worktree) or `backup/<ts>-<task>` tag required pre-edit.
- `agent_models`: Unpinned in agent YAML frontmatter; tiered runtime routing via `opencode` (`spec-planner`: `google/gemini-4-hydrogen`, `core-builder`/`ui-integrator`: `ollama/qwen3.5:9b`, `qa-reviewer`: `google/gemini-3.6-flash` / `ollama/gemma4:e4b`).

## Recent Decisions
- `2026-12-13`: Initialized project `.orca/{skill,cot,memory}.md` and 5-agent team in `.orca/agents/`.
- `2026-12-14`: Aligned `.orca/` size limits, naming exemptions, worktree isolation checks, and verification commands with `AGENTS.md`. Tracked `.orca/` in git so isolated `git worktree` workers inherit project-specific rules and memory.
