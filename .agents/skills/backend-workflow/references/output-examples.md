# Output Examples

Follow these structures when delivering Mode A, Mode B/D, and Mode C outputs.

---

## Example 1: Mode A Blueprint (Multi-Tenant Booking SaaS)

### Adaptive Profile
- **Stage**: MVP (2-person team, real customer PII: phone & email)
- **Required**: Architecture & Reuse, Database & Connection Mgmt, Validation, Security & Auth, API Contract, Privacy (PDPA), Frontend Integration, Dev Env & Docs, Supply Chain
- **Recommended**: Performance, Reliability, Observability, Testing
- **N/A / Deferred**: High-scale distributed tracing, Kubernetes

### Stack Decision
- **Persist**: `<project>/docs/backend/GLOSSARY.md` (pure business terms) + ADR only if passing the 3-Gate Filter.
  - *Why*: Shared TS types with frontend, fast iteration, low ops overhead for 2 devs.
- **Alternative 1**: Python + FastAPI + PostgreSQL + SQLAlchemy (if team prefers Python).
- **Alternative 2**: Next.js Full-Stack (if UI and API live in one repo).

### Lightweight STRIDE Snapshot
- **Spoofing**: Session cookies (`HttpOnly`, `Secure`, `SameSite=Lax`) or short-lived JWTs; HMAC verification on webhooks.
- **Tampering**: Server recalculates prices/slots inside DB transaction; reject client-supplied `tenant_id` or `role`.
- **Repudiation**: Append-only audit log for bookings cancellations, refunds, and PII exports.
- **Info Disclosure**: Centralized tenant scoping (`org_id`) + PII masked in logs.
- **DoS**: Rate limits on login/booking creation; pagination caps; `AbortSignal.timeout()` on outbound calls.
- **Elevation**: Default-deny RBAC; explicit input/output DTO allowlists.

### Module & Reuse Plan
- `src/core/errors.ts` — typed `AppError` + RFC 9457 Problem Details middleware
- `src/core/validate.ts` — shared Zod request parser
- `src/db/scope.ts` — centralized `withTenant(orgId)` query helper
- `src/middleware/auth.ts` — session/JWT verification + role guard

### Implementation Order
1. Project setup, `.env.example`, DB + migrations, `AppError` & logger.
2. Auth + tenant-scoped repository helpers.
3. Core resource endpoints with Zod validation & idempotency.
4. Privacy controls (PDPA consent, PII masking in logs, deletion endpoint) & tests.

---

## Example 2: Mode B Audit Report

### Adaptive Profile
- **Detected**: Node.js + Express + raw `pg` (`sample-api`), ~6 source files, MVP/Pre-launch
- **Scope**: Full Mode B audit

### Coverage Table
| Area / Endpoint / File | Domain(s) Checked | Status | Notes |
| :--- | :--- | :--- | :--- |
| `src/routes/orders.js` | Security, DB, Perf, Reuse | Reviewed | Full file read |
| `src/routes/users.js` | Security, Validation, Reuse | Reviewed | Full file read |
| `src/routes/webhooks.js` | API, Security, Reuse | Reviewed | Full file read |
| `src/services/payment.js` | Security, Reliability | Reviewed | Full file read |
| `tests/` | Testing | Not present | Flagged as gap |

### Findings Table
| ID | Rule ID | Severity | Effort | Confidence | Location | Issue & Impact | Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `SEC-011` | Blocker | S | confirmed | `src/routes/orders.js:22` | SQL injection via template literal | Use parameterized `$1` query |
| 2 | `SEC-001` | Blocker | S | confirmed | `src/routes/orders.js:20` | Missing ownership check (IDOR) | Scope query by `req.user.id` |
| 3 | `REL-001` | High | S | confirmed | `src/services/payment.js:4` | `fetch` without timeout | Add `AbortSignal.timeout(5000)` |
| 4 | `SEC-004` | Medium | S | needs_validation | `src/app.js:12` | Trusts `X-Forwarded-For` (`holds_if`: edge proxy does not strip/overwrite header) | Confirm proxy header stripping; set `trust proxy` |

### Quick Wins (Blocker/High + S Effort)
- `#1` Parameterize SQL in `orders.js:22` (`SEC-011`)
- `#2` Add `user_id` filter in `orders.js:20` (`SEC-001`)
- `#3` Add `AbortSignal.timeout(5000)` in `payment.js:4` (`REL-001`)

### Reuse & Refactoring Plan
- Extract duplicated `try/catch -> res.status(500).json(...)` across `users.js`, `orders.js`, `webhooks.js` into `src/middleware/errorHandler.js` (RFC 9457 Problem Details).

### Fix Order
1. Fix Blockers (`#1`, `#2`) + add authZ/SQLi tests.
2. Fix High (`#3`, ...) + extract shared error handler.
3. Run full re-verification round (`npm test`, `scan_smells.sh`, `audit_json.py diff`).

---

## Example 3: Mode C Feature Plan (`POST /orders/:id/refund`)

- **Reuse Check**: Reuse `requireAuth` (`src/middleware/auth.js`), `AppError` (`src/core/errors.js`), and `paymentClient` (`src/services/payment.js`).
- **Contract**: `POST /v1/orders/:id/refund` with `Idempotency-Key` header; returns `200` `{ orderId, status: "refunded", refundId }` or RFC 9457 Problem Details.
- **Test-First Cases**: happy path, `401`, `403` wrong owner, `409` already refunded, duplicate `Idempotency-Key`, gateway timeout.
- **Guards**:
  - AuthZ (`SEC-001`): verify `order.userId === req.user.id` (or admin role) → `403`.
  - State (`VAL-003`): only `paid` -> `refunded` allowed → `409` otherwise.
  - Idempotency (`VAL-002`): unique `idempotency_key` on `refunds` table; return cached result on retry.
  - Transaction (`CONN-003`): lock/mark order `refund_pending` in TX, call payment gateway with `5s` timeout outside long lock, then finalize in TX.
