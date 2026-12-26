# Framework & Stack Selection Guide

*Last reviewed: 2026-12. Before recommending a stack, verify current stable versions and status via official docs or web search, and state which versions you checked.*

Use this reference **only in Mode A when the project has not yet chosen its stack**. Do not propose rewriting an existing stack unless the user explicitly asks for a migration.

## 1. Evaluate Decision Drivers First

Ask or infer these five drivers before recommending a stack:
1. **Team familiarity**: what language/ecosystem can the team build, debug, and hire for fastest?
2. **Project archetype**:
   - Standard CRUD / SaaS REST API
   - Full-stack SSR web app
   - Realtime (WebSockets, chat, live collaboration)
   - High-throughput / low-latency microservice
   - Data / ML / AI pipeline or heavy background processing
   - Global edge / serverless API with bursty traffic
3. **Traffic & latency profile**: steady internal tool vs. bursty public traffic vs. strict p99 latency / cold-start sensitivity.
4. **Ops capacity & budget**: solo dev/small team (favor managed/serverless) vs. platform team (containers/VPS/Kubernetes fine).
5. **Timeline & longevity**: throwaway prototype / MVP vs. multi-year core system.

## 2. Quick Selection Matrix

| Archetype | Strong Primary Options | Notes / Trade-offs |
| :--- | :--- | :--- |
| Standard SaaS / CRUD API | Node/TS (Hono, Fastify, NestJS), Python (FastAPI, Django), Go (Chi, Gin, Echo) | TS shares types with frontend; FastAPI/Django excel at speed of development; Go excels at simple deployment & concurrency. |
| Full-stack SSR web app | Next.js, SvelteKit, Nuxt, Astro, Rails, Django | Co-located frontend/backend speeds up MVP; watch server/client bundle boundaries. |
| Edge / Serverless API | Hono (Cloudflare Workers), Fastify/Node (serverless), Go (Cloud Run) | Great global latency & zero idle cost; check CPU time limits, DB connection pooling, and Node API compatibility. |
| Realtime / WebSockets | Node/TS, Go, Elixir/Phoenix, Durable Objects | Prefer runtimes with cheap persistent connections and explicit state/pubsub design. |
| High-throughput / CPU-light service | Go, Rust (Axum), Java/Kotlin (Spring Boot) | Higher upfront structure/typing cost, strong predictable latency and lower memory footprint. |
| Data / AI / Python ecosystem | Python (FastAPI + Celery/ARQ/background workers) | Best library ecosystem for ML/data; offload CPU-heavy work from request threads. |

## 3. Supporting Layer Defaults

- **Database**: PostgreSQL as default relational DB; SQLite/D1 for small/single-node/edge apps; Redis for cache/rate limits/ephemeral state; object storage (S3/R2) for files/blobs (never store large files in DB rows).
- **Data access**: Typed query builder or lightweight ORM (Drizzle, Prisma, SQLAlchemy, sqlc, GORM). Avoid heavy abstractions that hide generated SQL on hot paths.
- **Validation**: Schema-first runtime validator (Zod, Valibot, Pydantic, go-playground/validator) as the single source of truth for request parsing and types.
- **Hosting**: Managed PaaS / serverless (Cloudflare Workers, Railway, Fly.io, Cloud Run, Render) for small teams; Docker + VPS or managed K8s only when compliance, cost, or scale demands it.

## 4. Output Format

Always recommend:
- **1 Primary Pick**: framework + DB + data access + hosting, and **why** it fits the drivers above.
- **1–2 Alternatives**: concrete trade-offs (when to pick each instead).
- **Avoid / Defer**: tools that would be premature over-engineering for the current stage.

## Bad vs Good
- **Bad**: Recommending Kubernetes + microservices + Kafka for a 2-person MVP CRUD app.
- **Good**: Recommending a modular monolith (e.g., Hono/Fastify + Postgres + Drizzle) with clear upgrade paths.

## Audit Hints
- Confirm the user's constraints (team size, budget, latency, data sensitivity) were captured before locking in a stack.
