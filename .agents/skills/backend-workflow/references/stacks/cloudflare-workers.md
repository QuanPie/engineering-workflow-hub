# Stack Pack: Cloudflare Workers

- **Typical Frameworks**: Hono on Cloudflare Workers,itty-router, or raw `fetch` handler.
- **Validation**: Zod / Valibot (keep bundle lean for fast cold starts).
- **Error Middleware**: Hono `app.onError(...)` returning structured JSON with `requestId` (`cf-ray`).
- **DB / Pooling**:
  - No long-lived TCP connection pools inside isolates: use **Cloudflare D1**, **Hyperdrive** (for Postgres/MySQL), or HTTP-based DB drivers.
  - Use `ctx.waitUntil(...)` for non-blocking logging/analytics after sending the response.
  - Use **Cloudflare Queues** for async jobs and **Durable Objects** for strongly consistent per-entity/realtime state.
- **Common Pitfalls**:
  - Exceeding Worker CPU time limits with heavy sync work.
  - Relying on in-memory globals for rate limiting or state across requests (isolates are ephemeral; use KV/DO/Rate Limiting binding).
  - Forgetting `AbortSignal.timeout()` on outbound `fetch`.
  - Importing Node-only packages without `nodejs_compat` or checking bundle size.
- **Audit Grep Hints**: `new Pool\(`, `fs\.`, `fetch\(` without `signal`, missing `waitUntil` on background promises.
- **Runtime Profiling & Source Maps**: capture live CPU & Heap `pprof` profiles on deployed Workers/Durable Objects via `cf` / Wrangler, ensure Source Maps are enabled so function names resolve, and optimize only measured hotspots.
- **Recommended Tools**: `wrangler types`, `tsc --noEmit`, `vitest` (`@cloudflare/vitest-pool-workers`), `npm audit --omit=dev`.
