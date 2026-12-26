# Security & Auth

## 1. Rule IDs & OWASP API Security Top 10 (2023) Mapping

| Rule ID | Impact | OWASP | Requirement |
| :--- | :--- | :--- | :--- |
| `SEC-001` | CRITICAL | API1 (BOLA/IDOR) | Check object-level ownership/tenant permission on every resource access, not just login. |
| `SEC-002` | CRITICAL | API2 (Auth) | Hash passwords with `Argon2id`/`bcrypt`/`scrypt`; use secure cookies (`HttpOnly`, `Secure`, `SameSite`) or short-lived verified JWTs (allowlist `alg`, check `exp`/`iss`/`aud`). |
| `SEC-003` | HIGH | API3 (BOPLA) | Enforce explicit DTO allowlists on **input** (prevent mass assignment) and **output** (prevent over-exposing internal/PII fields). |
| `SEC-004` | HIGH | API4 (Resources) | Enforce rate limits, payload size caps, and pagination `limit` caps (especially auth & expensive endpoints). |
| `SEC-005` | CRITICAL | API5 (BFLA) | Default-deny authorization; verify role/admin/function-level permissions server-side on every route. |
| `SEC-006` | HIGH | API6 (Business Flows) | Protect sensitive flows (signup, coupon/refund, booking, OTP, scalping) with quotas, CAPTCHA/bot defenses, cooldowns, or idempotency. |
| `SEC-007` | HIGH | API7 (SSRF) | Allowlist outbound URLs built from user input; block private/metadata IP ranges (`127.0.0.0/8`, `169.254.169.254`, `10.0.0.0/8`). |
| `SEC-008` | HIGH | API8 (Misconfig) | Strict CORS allowlist (never `*` with credentials), security headers (`CSP`, `X-Content-Type-Options`, HSTS), CSRF defense for cookie auth. |
| `SEC-009` | MEDIUM | API9 (Inventory) | Track active/deprecated API versions; disable unused debug/admin/test routes in production; prevent shadow endpoints. |
| `SEC-010` | HIGH | API10 (3rd-Party APIs) | Validate and bound responses from third-party APIs/webhooks (do not blindly trust external JSON, redirects, or webhook payloads). |
| `SEC-011` | CRITICAL | Injection | Use parameterized queries/prepared statements everywhere; never concatenate user input into SQL, NoSQL, or shell commands. |
| `SEC-012` | CRITICAL | Secrets | Load secrets from env/secret manager; fail fast on boot if missing; never hardcode or log secrets, tokens, or raw PII. |

## 2. Fail-Open & Dangerous Defaults (Sharp Edges)
Reject configurations or APIs where the easy/default path is insecure:
- **Fail-open auth**: missing env/feature flag or caught auth error must **deny** (`401`/`403`), never fall back to `allow = true` or a dev bypass.
- **Dangerous zero/empty values**: reject `timeout: 0` (infinite wait), `JWT_SECRET || 'dev-secret'`, or empty CORS/redirect allowlists that silently match all.
- **Crypto/algorithm footguns**: never let untrusted input pick signing/hashing algorithms (e.g., JWT `alg: none` or HMAC/RSA confusion). Use constant-time comparison (`timingSafeEqual`) for secrets/signatures.
- **Primitive vs. semantic types**: validate IDs, roles, and currencies with strict types instead of loose untyped strings/bytes.

## 3. Lightweight STRIDE Threat Model (Mode A — PII / Payments / Multi-Tenant)
Before finalizing security controls in Mode A, write 1 bullet per applicable threat:
- **S**poofing: how are users/services/webhooks authenticated?
- **T**ampering: can requests, prices, IDs, or webhook payloads be altered in flight?
- **R**epudiation: are sensitive mutations (admin, PII export, refunds) audit-logged?
- **I**nformation Disclosure: can tenant A read tenant B's data, or do logs/responses leak PII?
- **D**enial of Service: can unthrottled endpoints, huge payloads, or slow external calls exhaust capacity?
- **E**levation of Privilege: can a normal user invoke admin routes or modify protected fields (`role`, `balance`)?

## 4. Anti-Patterns
| Anti-pattern | Consequence | Preferred pattern |
| :--- | :--- | :--- |
| `crypto.createHash('sha256')` for passwords | Fast offline brute-force | `Argon2id` or `bcrypt` |
| `db.query(\`SELECT ... ${id}\`)` | SQL injection | Parameterized query (`$1`) |
| `JWT_SECRET = process.env.JWT_SECRET \|\| 'dev'` | Forged tokens in prod | Fail fast at boot via schema validation |
| `return res.json(userRow)` | Leaks `password_hash`/PII (API3) | Explicit DTO field projection |
| `catch (e) { return next(); }` in auth middleware | Fail-open bypass | Deny with `401`/`403` on error |

## 5. Bad vs Good
```ts
// Bad: IDOR + SHA-256 + over-exposure (SEC-001, SEC-002, SEC-003)
app.get('/orders/:id', requireAuth, (req, res) =>
  db.query('SELECT * FROM orders WHERE id = $1', [req.params.id])
);
const hash = crypto.createHash('sha256').update(password).digest('hex');

// Good: owner/tenant scoped + explicit columns + Argon2id
app.get('/orders/:id', requireAuth, (req, res) =>
  db.query('SELECT id, status, total_cents FROM orders WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])
);
const hash = await argon2.hash(password);
```

## 6. Audit Hints
- Grep for `md5|sha1|sha256` near `password`, `SELECT .*\$\{`, `cors\(\)`, `\|\| ['"]dev`, `alg.*none`, `verify:\s*false`, and routes missing `user_id`/`org_id` ownership checks.
- Verify no internal fields (`password_hash`, `api_key`, `internal_notes`) are returned in API responses (API3).
