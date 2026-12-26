# Observability & Operations

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `OBS-001` | HIGH | Emit structured JSON logs with `requestId`/`traceId`, `route`, `status`, and `latencyMs`; never log secrets or raw PII. |
| `OBS-002` | MEDIUM | Track RED signals (Rate, Errors, Duration) and expose `/healthz` (liveness) and `/readyz` (dependency readiness) endpoints. |
| `OBS-003` | HIGH | Load config via env vars validated at boot, automate lint/typecheck/test in CI, and maintain a fast rollback & backup-restore runbook. |

## 1. Logging
- Use structured JSON logs in production with consistent fields: `timestamp`, `level`, `message`, `requestId`/`traceId`, `route`, `status`, `latencyMs`, `userId` (if safe).
- Never log secrets, tokens, passwords, cookies, or raw sensitive PII.
- Log errors once at the boundary with stack/context—avoid noisy duplicate logs at every layer.

## 2. Metrics, Tracing & Health Checks
- Track the **RED** signals for key endpoints: **R**ate, **E**rrors, **D**uration (p50/p95/p99).
- Add lightweight health endpoints:
  - Liveness (`/healthz`): process is running.
  - Readiness (`/readyz`): critical dependencies (DB/cache) are reachable.
- Add distributed tracing only when multiple services/queues make request debugging difficult.
- Define actionable alerts tied to user-visible impact (error rate spike, p99 latency, queue backlog, disk/DB saturation).

## 3. Configuration, CI/CD & Rollback
- Separate config from code (12-factor): load environment-specific values via env vars and validate them at boot.
- Automate lint, typecheck, tests, and build in CI before deploy.
- Maintain a documented, fast **rollback** path (previous artifact/image + backward-compatible DB migrations).
- Document minimum operational runbooks for production services (how to deploy, roll back, rotate secrets, restore backups).

## Bad vs Good
```ts
// Bad: unstructured log with sensitive token
console.log('Auth failed for token:', req.headers.authorization);

// Good: structured JSON log with requestId, no secrets
logger.warn({ event: 'auth.failed', requestId: req.id, route: req.path });
```

## Audit Hints
- Grep for `console.log` in production routes, missing `/healthz` or `/readyz`, and missing CI lint/test workflows.
