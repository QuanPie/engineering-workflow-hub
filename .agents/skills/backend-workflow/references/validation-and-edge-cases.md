# Foolproofing, Validation & Edge Cases

Design APIs and services so invalid inputs, retries, and unexpected states fail safely and predictably.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `VAL-001` | CRITICAL | Validate all external inputs (body, query, params, headers, webhooks, startup env) with strict schemas, size caps, and unknown-field stripping. |
| `VAL-002` | HIGH | Make mutating operations retry-safe/idempotent via `Idempotency-Key` or unique business constraints. |
| `VAL-003` | HIGH | Enforce valid state-machine transitions and business invariants in the service/domain layer and DB constraints. |
| `VAL-004` | MEDIUM | Handle `null`, empty strings, Unicode, timezones/DST, and capped pagination bounds explicitly. |
| `VAL-005` | HIGH | Never swallow errors or return `200 OK` on failure; use a single error format (default: RFC 9457 Problem Details) without leaking internals. |

## 1. Input Validation (Trust Nothing)
- Validate all external inputs at the boundary: body, query params, path params, headers, cookies, webhook payloads, and env vars on startup.
- Use schema-based validation with strict types, length/size limits, numeric ranges, allowed enums, and unknown-field stripping/rejection.
- Reject oversized payloads early (body size limits, file upload size & MIME/magic-byte checks).
- Never rely on frontend validation for security or data integrity.

## 2. Idempotency & Duplicate Requests
- Design mutating operations that users or networks might retry (payments, order creation, webhook handlers, emails) to be idempotent.
- Accept an `Idempotency-Key` header or enforce unique business keys in the database.
- Deduplicate webhook deliveries by provider event ID.

## 3. State Machines & Business Invariants
- Explicitly define valid state transitions (e.g., `pending -> paid -> refunded`, disallow `refunded -> paid`).
- Enforce invariants inside the service/domain layer and reinforce with DB constraints where possible.
- Check concurrency edge cases: double-click submit, simultaneous edits, expired token mid-flow, deleted parent resource.

## 4. Data & Boundary Edge Cases
- Handle `null`, `undefined`, empty string `""`, empty array `[]`, zero `0`, and missing optional fields distinctly.
- Handle Unicode/emoji, trimming, case normalization (e.g., emails), and CSV/HTML escaping where relevant.
- Handle timezones, DST transitions, leap years, and clock skew explicitly.
- Cap pagination `limit` (e.g., max 100) and handle out-of-range page/cursor values gracefully.

## 5. Consistent Error Handling
- Never swallow errors silently or return `200 OK` for failures.
- Use a single error format across the service—default to **RFC 9457 Problem Details** (see [references/api-contract.md](api-contract.md)) if the project has no existing format.
- Map known domain errors to accurate HTTP status codes (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `5xx`).
- Never leak stack traces, SQL errors, or internal hostnames to clients; log full details server-side with a correlation/request ID.

## Bad vs Good
```ts
// Bad: trusts raw req.body and swallows error
app.post('/orders', async (req, res) => {
  const order = await db.orders.create(req.body);
  res.json(order);
});

// Good: strict schema validation + idempotency key + typed error
const body = CreateOrderSchema.parse(req.body);
const order = await orderService.create(body, req.headers['idempotency-key']);
res.status(201).json(order);
```

## Audit Hints
- Grep for `req.body` passed directly to `.create()`/`.update()` without schema parsing.
- Check state-changing endpoints (`POST`/`PATCH`) for missing idempotency or state-transition checks.
