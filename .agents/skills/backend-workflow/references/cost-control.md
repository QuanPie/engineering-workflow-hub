# Cost Control

Prevent surprise cloud, database, and third-party API bills.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `COST-001` | MEDIUM | Set cloud billing alerts and hard spend caps on third-party/AI APIs. |
| `COST-002` | HIGH | Bound serverless duration, concurrency, and retry counts to prevent runaway invocation loops. |
| `COST-003` | MEDIUM | Use CDN/zero-egress storage, set log/upload retention expiry, and cache expensive external reads. |

## Checklist
- **Budgets & billing alerts**: set cloud billing alerts (e.g., 50%, 80%, 100%) and hard spend caps on third-party/AI APIs.
- **Serverless & CPU**: bound max execution duration, concurrency, and retry counts so loops cannot trigger runaway invocations.
- **Egress & storage**: serve static/media assets through a CDN or zero-egress object storage (e.g., R2); set lifecycle expiry on old logs/uploads.
- **Database & logs**: eliminate N+1 queries and unbounded `SELECT *` (saves DB CPU/IOPS); sample debug logs in production.
- **Caching**: cache expensive reads and third-party API responses with explicit TTLs.

## Bad vs Good
```ts
// Bad: unbounded retries + no cache on paid third-party API
const data = await retryForever(() => paidEnrichmentApi(req.query.domain));

// Good: cache result + cap retries and per-tenant quota
const cached = await cache.get(`enrich:${domain}`);
if (cached) return cached;
await rateLimiter.consume(tenantId, 1);
```

## Audit Hints
- Look for uncached third-party/LLM calls on public or unthrottled routes.
- Check for verbose `debug` logging in hot paths or missing S3/log retention policies.
