# Mode C: Single Feature / Endpoint Checklist (Test-First)

Use this when adding or modifying one endpoint, webhook, or background job in an existing backend.

1. **Reuse Check First**: search the codebase for existing validators, auth middleware, error mappers, pagination helpers, and DB/HTTP clients before writing new ones.
2. **API Contract & Errors**: define method, path, request/response shapes, status codes, and reuse the project's standard error format (or RFC 9457 Problem Details if none exists).
3. **Write Failing Tests First (TDD)**: before implementing endpoint code, define and write tests covering:
   - Happy path
   - `401` unauthenticated
   - `403` wrong owner/tenant (IDOR)
   - `422`/`400` invalid input
   - Duplicate/idempotent retry
   - Concurrent mutation / invalid state transition
   *(Align with `test-driven-development` when implementing.)*
4. **Input Validation**: validate body, query, and path params with a schema; enforce length/range/enum limits.
5. **AuthN & Object-Level AuthZ**: verify authentication AND that the caller owns or has permission for the specific target resource (IDOR check) and tenant.
6. **Idempotency** *(for mutations)*: support `Idempotency-Key` or unique business constraints so retries do not duplicate side effects.
7. **State-Transition Guards**: verify current state allows the transition (e.g., only `paid` -> `refunded`).
8. **Database & Migrations**: use expand-and-contract migrations; add indexes for new query filters.
9. **Transactions**: wrap multi-step DB writes in a transaction; never hold a transaction open across external HTTP calls.
10. **Pagination & Bounds**: cap `limit` (e.g., max 100) on any list query.
11. **Timeouts & Retries**: set explicit timeouts on any outbound HTTP/SDK call; retry only idempotent calls.
12. **Observability**: log structured events with `requestId` (no secrets/PII); emit metrics if configured.
13. **Docs**: update OpenAPI/shared types if the project maintains them.
