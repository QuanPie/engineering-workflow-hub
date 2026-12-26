# Stack Pack: Node.js / TypeScript

- **Typical Frameworks**: Hono, Fastify, Express, NestJS.
- **Validation**: Zod or Valibot (parse `body`, `query`, `params`, and `env` at startup).
- **Error Middleware**: centralize `AppError` handling in one 4-arg Express/Fastify/Hono error handler; never repeat `try/catch -> res.status(500)` in every route.
- **DB / Pooling**: use `pg.Pool` / Drizzle / Prisma with explicit `max` connections and `idleTimeoutMillis`.
- **Common Pitfalls**:
  - Unhandled promise rejections in Express 4 (wrap async handlers or use Express 5 / Fastify / Hono).
  - `fetch()` without `AbortSignal.timeout(ms)`.
  - Blocking the event loop with sync `fs.*Sync`, `crypto.*Sync`, or large `JSON.parse` on hot paths.
  - `cors({ origin: '*', credentials: true })`.
- **Audit Grep Hints**: `SELECT \*`, `` `SELECT .*\$\{ ``, `fetch\(`, `eval\(`, `req\.body` in `console.log`.
- **Recommended Tools**: `eslint`, `tsc --noEmit`, `vitest` / `node --test`, `npm audit --omit=dev`.
