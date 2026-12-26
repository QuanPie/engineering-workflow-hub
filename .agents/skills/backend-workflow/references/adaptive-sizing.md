# Project Detection & Adaptive Sizing

Use this guide in **Step 0** to size the workflow to the project's actual stage and stack.

## 1. Detection Files

Check for these files at `[project_root]` (or run `bash scripts/detect_stack.sh [project_root]`):
- **Node/TS**: `package.json`, `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `tsconfig.json`
- **Python**: `pyproject.toml`, `requirements.txt`, `Pipfile`, `poetry.lock`, `uv.lock`
- **Go / Rust**: `go.mod`, `Cargo.toml`
- **Edge / Serverless**: `wrangler.toml`, `wrangler.jsonc`, `serverless.yml`, `vercel.json`
- **Containers / CI**: `Dockerfile`, `docker-compose.yml`, `compose.yaml`, `.github/workflows/`
- **Database / Migrations**: `prisma/schema.prisma`, `drizzle.config.*`, `migrations/`, `alembic/`
- **Config / Tests**: `.env.example`, `tests/`, `__tests__/`, `*.test.*`, `*_test.*`

## 2. Stage Signals

| Stage | Typical Signals |
| :--- | :--- |
| **Prototype** | No CI, no migrations, local SQLite/in-memory, single dev, throwaway or demo |
| **MVP** | Early users, basic auth, managed DB, simple deploy, small team (1–3) |
| **Production** | Paying/real users, PII or payments, CI/CD, migrations, uptime expectations |
| **High-Scale** | Multi-service/queues, strict p99 SLA, high QPS, multi-region or compliance audits |

## 3. Stage × Domain Matrix

| Domain | Prototype | MVP | Production | High-Scale |
| :--- | :--- | :--- | :--- | :--- |
| Architecture & Reuse | Recommended | **Required** | **Required** | **Required** |
| Database & Migrations | Recommended | **Required** | **Required** | **Required** |
| Validation & Edge Cases | **Required** | **Required** | **Required** | **Required** |
| Security & Auth | **Required** | **Required** | **Required** | **Required** |
| Performance & Scaling | Deferred | Recommended | **Required** | **Required** |
| Reliability & Resilience | Deferred | Recommended | **Required** | **Required** |
| API Contract | Recommended | **Required** | **Required** | **Required** |
| Observability & Ops | Deferred | Recommended | **Required** | **Required** |
| Testing & Quality | Deferred | Recommended | **Required** | **Required** |
| Background Jobs | N/A unless async | Recommended | **Required** if async | **Required** |
| Files & Notifications | N/A unless used | Recommended | **Required** if used | **Required** if used |
| Privacy & Compliance | Deferred | **Required** if PII | **Required** | **Required** |
| Cost Control | Deferred | Recommended | **Required** | **Required** |
| AI / LLM Integration | N/A unless used | **Required** if used | **Required** if used | **Required** if used |
| Frontend Integration | Recommended | **Required** | **Required** | **Required** |
| Dev Env & Docs | Recommended | **Required** | **Required** | **Required** |
| Supply Chain & Secrets | **Required** | **Required** | **Required** | **Required** |

## 4. Non-Negotiable Baselines (Any App with Real Users)
Never skip these, even on an MVP:
1. Input validation at boundaries.
2. AuthN + object-level AuthZ (IDOR checks).
3. Secrets out of Git and logs.
4. Consistent error handling (no leaked stack traces).
5. Automated DB backups.
6. Dependency & secret audit before launch.
