# Architecture & Function Reuse

Keep backend code modular, predictable, and DRY without premature abstraction.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `ARCH-001` | MEDIUM | Centralize shared concerns (error mapping, auth/permission checks, tenant scoping, validation, config) instead of duplicating across handlers. |
| `ARCH-002` | MEDIUM | Separate transport/handler, service/domain, and repository/data-access layers so business logic is reusable across HTTP, jobs, and CLI. |
| `ARCH-003` | LOW | Extract shared helpers at Rule of Three (or immediately for security/money/authZ) while avoiding premature abstraction for single-use logic. |
| `ARCH-004` | MEDIUM | Maintain a pure business `GLOSSARY.md` (or `GLOSSARY-MAP.md` across bounded contexts) free of implementation details, and write ADRs only when passing the 3-Gate Filter (hard to reverse, surprising without context, real trade-offs). |

## 1. Layered Boundaries

Separate concerns so business logic can be tested and reused across HTTP handlers, CLI scripts, webhooks, and background jobs:

- **Transport / Handler layer**: parse & validate input, invoke a service, map result to HTTP status/response. No raw DB queries or complex business rules here.
- **Service / Domain layer**: enforce business rules, orchestrate repositories and external calls, manage transaction boundaries. Framework-agnostic where practical.
- **Repository / Data Access layer**: encapsulate DB queries, transactions, and persistence mapping.
- **Shared / Core layer**: config loader, typed errors & error mapper, logger, validation helpers, auth/permission helpers, HTTP client wrapper (with timeouts/retries).

For tiny services or prototypes, keep layers lightweight (e.g., route file + service helper + db helper) instead of forcing deep boilerplate folders.

## 2. Ensuring Function Reuse (Mode A & Mode B)

- **Single Source of Truth**: centralize validation schemas, error codes, status enums, permission checks, pagination parsing, and config/env parsing so routes and jobs never drift apart.
- **Rule of Three**: extract a shared helper when logic appears in 3+ places, OR immediately when consistency is critical (authZ checks, money calculations, signature verification, error formatting).
- **Avoid Premature Abstraction**: do not build generic base classes or plugin systems for a single use case. Two similar 5-line snippets with different lifecycles are cheaper than a wrong abstraction.
- **Pure Functions First**: extract calculations, transformations, and formatting into small pure functions with explicit inputs and outputs.

## 3. Mode B Duplication Audit Checklist

Scan for:
- Repeated try/catch + status/error JSON construction across handlers (centralize in error middleware/mapper).
- Copy-pasted query filters, soft-delete clauses (`deleted_at IS NULL`), or tenant scoping (`WHERE org_id = ?`).
- Duplicated auth/role/ownership checks inline in multiple routes.
- Repeated date/timezone formatting, currency math, or URL/slug generation.
- Multiple ad-hoc HTTP `fetch`/`axios` calls without shared timeout, retry, or error normalization.
- Magic strings/numbers (roles, statuses, TTLs, limits) scattered across files.
- Functions doing too many things (parse + validate + query + notify + format) that should be split into reusable units.

## 4. Ubiquitous Language & 3-Gate ADR Filter
- **Ubiquitous Language**: for `MVP`+ services, maintain `<project>/docs/backend/GLOSSARY.md` (or `GLOSSARY-MAP.md` linking per-context glossaries in multi-service repos). Keep it strictly business terms and invariants—no table names, HTTP codes, or framework classes—to prevent naming drift and save cross-session tokens.
- **3-Gate ADR Filter**: create `<project>/docs/adr/NNNN-<slug>.md` **only** when ALL three hold: (1) expensive/hard to reverse, (2) future engineers would be surprised without historical context, and (3) genuine trade-off between viable alternatives.

## Bad vs Good
```ts
// Bad: duplicated try/catch + error JSON in every route
app.get('/users/:id', async (req, res) => {
  try { /* ... */ } catch (err) { res.status(500).json({ error: err.message }); }
});

// Good: search for existing helpers first (Mode C rule), then throw typed AppError to central middleware
app.get('/users/:id', asyncHandler(async (req, res) => {
  const user = await userService.getById(req.params.id);
  res.json(user);
}));
```

## Audit Hints
- Search for repeated `try { ... } catch` blocks returning `res.status(500)`.
- Check if `deleted_at IS NULL` or `org_id = ?` is repeated inline instead of centralized.
