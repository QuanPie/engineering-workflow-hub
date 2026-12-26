# Reliability & Resilience

Build backends that handle slow dependencies, partial outages, and restarts without cascading failures.

For queue/worker ack, retry, and DLQ rules, see [references/background-jobs.md](background-jobs.md). For multi-step Saga & Transactional Outbox playbooks, see [references/distributed-transactions.md](distributed-transactions.md).

## 1. Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `REL-001` | CRITICAL | Set explicit non-zero timeouts on every outbound HTTP request, DB query, and lock wait. |
| `REL-002` | HIGH | Retry only safe/idempotent operations with exponential backoff + jitter and a strict max retry count; never retry `4xx` errors. |
| `REL-003` | HIGH | Handle `SIGTERM`/`SIGINT` cleanly: stop accepting new requests, drain in-flight requests within a deadline, flush logs, close DB/queue pools. |
| `REL-004` | HIGH | Bound queues, worker pools, and DB connections so traffic spikes degrade predictably (load shedding/backpressure). |
| `REL-005` | HIGH | Use transactional outbox or idempotent retry jobs for DB write + external event/email consistency (avoid fire-and-forget). |
| `REL-006` | MEDIUM | Use circuit breakers or fast-fail flags for flaky critical dependencies on higher-scale services. |
| `REL-007` | HIGH | For multi-step distributed mutations (Sagas), enforce per-step `STEP_TIMEOUTS`, strict reverse-order compensation (`step - 1` down to `0`), idempotent compensation handlers emitting completion events, and DLQ rescue. |

## 2. Anti-Patterns
| Anti-pattern | Consequence | Preferred pattern |
| :--- | :--- | :--- |
| `fetch(url)` with no `signal` | Hanging requests exhaust workers | `signal: AbortSignal.timeout(5000)` |
| Retrying non-idempotent `POST` without key | Double charges / duplicate records | Require `Idempotency-Key` before retrying |
| Retrying `400`/`401`/`403` errors | Amplifies load unnecessarily | Retry only transient `429`/`5xx`/network errors |
| `timeout: 0` | Disables timeout silently (infinite wait) | Positive bounded millisecond timeout |

## 3. Bad vs Good
```ts
// Bad: outbound fetch with no timeout (REL-001)
const res = await fetch('https://api.stripe.com/v1/refunds', { method: 'POST', body });

// Good: explicit timeout + idempotency key
const res = await fetch('https://api.stripe.com/v1/refunds', {
  method: 'POST',
  body,
  headers: { 'Idempotency-Key': key },
  signal: AbortSignal.timeout(5000),
});
```

## 4. Audit Hints
- Grep for `fetch(`, `axios.`, `httpx.`, `requests.` without `timeout` or `signal`.
- Check for missing `SIGTERM` / `SIGINT` graceful shutdown handlers on long-running servers.
