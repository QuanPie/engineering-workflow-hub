# Performance & Scaling

Optimize where measurements or obvious bottlenecks justify it; avoid premature tuning on cold paths.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `PERF-001` | HIGH | Eliminate N+1 queries on hot paths using joins, batching (`WHERE id IN`), or DataLoader. |
| `PERF-002` | HIGH | Use cursor-based pagination for large/fast-changing feeds and stream large exports instead of buffering in memory. |
| `PERF-003` | MEDIUM | Cache read-heavy, slowly changing data with explicit TTLs, stampede protection, and never cache per-user PII in shared caches. |
| `PERF-004` | HIGH | Offload slow work (emails, media, reports, AI) to background queues and bound concurrency on batch external calls. |
| `PERF-005` | MEDIUM | Enable compression, set payload/query budgets, and keep serverless dependency graphs lean. |

## 1. Query & Data Access Efficiency
- Eliminate **N+1 queries** using joins, batching (`WHERE id IN (...)`), or DataLoader patterns.
- Use **cursor-based pagination** for large or fast-changing feeds; avoid deep `OFFSET` scans.
- Stream large exports/files instead of buffering entire datasets in memory.
- Reuse DB connections with proper connection pooling (or serverless-compatible HTTP/pooler proxies).

## 2. Caching Strategy
- Cache read-heavy, slowly changing data with explicit TTLs and clear invalidation rules.
- Protect against cache stampedes (single-flight/coalescing or jittered TTLs) on hot keys.
- Use HTTP caching headers (`ETag`, `Cache-Control`) for public or cacheable responses.
- Never cache sensitive per-user responses in shared/public caches.

## 3. Concurrency & Offloading
- Offload slow or non-blocking work (emails, image/video processing, report generation, webhooks, AI calls) to background jobs/queues.
- Avoid blocking the event loop/request thread with heavy synchronous CPU work or sync file I/O.
- Bound concurrency when calling external APIs or batch-processing items (`Promise.all` with a concurrency cap).

## 4. Payload & Runtime Limits
- Enable response compression (`gzip`/`brotli`) where not handled by the edge/proxy.
- Set sensible payload size limits, query timeouts, and memory/CPU budgets.
- Watch serverless cold starts (keep dependency graph lean, lazy-load heavy SDKs).

For detailed queue, cron locking, and DLQ patterns, see [references/background-jobs.md](background-jobs.md).

## Bad vs Good
```ts
// Bad: N+1 query inside a loop
for (const order of orders) {
  order.items = await db.query('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
}

// Good: batch fetch with IN / ANY
const items = await db.query('SELECT * FROM order_items WHERE order_id = ANY($1)', [orders.map(o => o.id)]);
```

## Audit Hints
- Look for `await db.` or `await prisma.` inside `for` / `map` loops.
- Check list endpoints for missing `LIMIT` or cursor pagination.
