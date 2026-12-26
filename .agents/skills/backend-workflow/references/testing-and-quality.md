# Testing & Quality Gates

Match test depth to project stage: prototypes need critical-path smoke checks; production services need automated coverage on business rules, authZ, and edge cases.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `TEST-001` | HIGH | Cover authN/authZ (`401`/`403` IDOR), input validation (`400`/`422`), idempotent retries, and concurrent mutations. |
| `TEST-002` | HIGH | Test repositories and migrations against a real DB engine (avoid mocking SQL in integration tests). |
| `TEST-003` | MEDIUM | Keep tests deterministic (fixed clocks/seeds, no live 3rd-party calls) and gate merges on lint, typecheck, and tests in CI. |

## 1. Test Pyramid (Backend Focus)
- **Unit tests**: pure domain logic, calculations, state transitions, validation schemas, reusable helpers.
- **Integration tests**: real DB (test container or local/in-memory equivalent), repositories, migrations, transactions, HTTP handlers with middleware.
- **Contract / API tests**: verify response shapes, status codes, error formats, and backward compatibility.
- **Smoke tests**: minimal post-deploy check verifying `/healthz`, auth flow, and one core read/write path.

## 2. High-Value Edge Cases to Test
- Unauthorized (`401`) and forbidden/wrong-owner (`403`) access attempts (IDOR checks).
- Invalid/missing/oversized inputs (`400`/`422`).
- Duplicate/retried requests (idempotency & unique constraints).
- Concurrent mutations on shared resources (balances, inventory, status transitions).
- External dependency timeouts and `5xx` responses.
- Pagination boundaries (empty list, first page, last page, invalid cursor).

## 3. Hygiene & CI Gates
- Keep tests deterministic (fixed clocks/seeds, isolated DB state, no live third-party API calls).
- Run fast checks (lint, typecheck, unit tests) on every change; run integration/migration tests in CI before merge.
- Do not mock the exact thing you are trying to verify (e.g., avoid mocking SQL queries in a repository integration test).

## Bad vs Good
```ts
// Bad: only tests happy path with mocked DB
it('creates order', async () => { /* mock db.insert */ });

// Good: integration test covering authZ (403) and idempotent retry
it('rejects reading another user order with 403', async () => {
  const res = await request(app).get(`/orders/${otherUserOrderId}`).set('Authorization', userAToken);
  expect(res.status).toBe(403);
});
```

## Audit Hints
- Check if authZ (`401`/`403`), validation (`400`/`422`), and idempotency/concurrency paths have tests.
