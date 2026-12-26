# Database & Data Model

## 1. Rule IDs & Impact Levels

| Rule ID | Impact | Area | Requirement |
| :--- | :--- | :--- | :--- |
| `DB-001` | CRITICAL | Integrity | Use explicit PKs, FKs, `NOT NULL`, and DB-level `UNIQUE` constraints (never rely only on app-level checks). |
| `DB-002` | CRITICAL | Concurrency | Wrap multi-step state mutations in transactions; use atomic conditional updates or optimistic/pessimistic locks to prevent race conditions. |
| `DB-003` | HIGH | Schema | Store timestamps in UTC (`TIMESTAMPTZ`) and money in integer minor units or exact decimal (never `FLOAT`/`DOUBLE`). |
| `DB-004` | HIGH | Indexing | Index FKs, frequent `WHERE`/`JOIN` filters, and `ORDER BY` columns; match composite index order (equality first, range/sort last). |
| `DB-005` | HIGH | Queries | Avoid `SELECT *` and unbounded queries (always apply `LIMIT`/pagination); inspect `EXPLAIN (ANALYZE, BUFFERS)` safely for slow queries. |
| `DB-006` | HIGH | Migrations | Use versioned, expand-and-contract zero-downtime migrations; never edit production schemas manually. |
| `DB-007` | HIGH | Backups | Enable automated backups and **test restore procedures**; define retention/deletion policies for PII. |
| `DB-008` | HIGH | RLS & Views | In Postgres RLS, never authorize via user-mutable JWT `user_metadata`; set `security_invoker = true` on views (PG15+), pair `UPDATE` `USING` with `WITH CHECK`, and lock `search_path` + `EXECUTE` grants on `SECURITY DEFINER` functions. |
| `CONN-001` | CRITICAL | Connection Mgmt | Bound connection pools (`max`, `idleTimeout`, `connectionTimeout`) and reuse pools per process—never open a new connection per request. |
| `CONN-002` | CRITICAL | Serverless/Edge | In serverless/edge runtimes, use a pooler/proxy (PgBouncer, RDS Proxy, Hyperdrive) or HTTP DB driver to prevent connection exhaustion. |
| `CONN-003` | HIGH | Transactions | Never hold a DB transaction or connection open across slow external HTTP calls or file uploads. |

## 2. Schema & Migration Practices
- Store large binaries/files in object storage (S3/R2), storing only metadata and object keys in the DB.
- Decide soft-delete vs. hard-delete intentionally; centralize the filter and update partial `UNIQUE` indexes (`WHERE deleted_at IS NULL`).
- Expand-and-contract sequence: (1) add nullable column/new table → (2) dual-write/backfill in batches → (3) switch reads → (4) drop old column in a later deploy.
- Enable `pool_pre_ping` (or equivalent stale-connection check) in long-running services behind NAT/proxies.

## 3. Anti-Patterns
| Anti-pattern | Consequence | Preferred pattern |
| :--- | :--- | :--- |
| Check-then-update balance outside atomic SQL | Double-spending race condition | `UPDATE ... SET balance = balance - $1 WHERE id = $2 AND balance >= $1` |
| `new Client()` per request in serverless | Exhausts DB `max_connections` | Reuse pool or use PgBouncer/Hyperdrive |
| Transaction wrapping `fetch('https://...')` | Locks rows during network latency | Mark `pending` in TX, call API, finalize in TX |
| `FLOAT` for prices/balances | Rounding drift | Integer cents or `NUMERIC(12,2)` |

## 4. Bad vs Good
```ts
// Bad: check-then-update race condition (DB-002)
const acct = await db.query('SELECT balance FROM accounts WHERE id = $1', [id]);
if (acct.balance >= amount) {
  await db.query('UPDATE accounts SET balance = $1 WHERE id = $2', [acct.balance - amount, id]);
}

// Good: atomic conditional update inside a transaction
const res = await db.query(
  'UPDATE accounts SET balance = balance - $1 WHERE id = $2 AND balance >= $1 RETURNING balance',
  [amount, id]
);
if (res.rowCount === 0) throw new AppError('INSUFFICIENT_FUNDS', 409);
```

## 5. Runtime Query Plan & Migration Verification Gate
- **DML Safety**: `EXPLAIN ANALYZE` actually executes `INSERT`/`UPDATE`/`DELETE`. Always wrap DML plans in `BEGIN; EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ...; ROLLBACK;` or run against a read/staging copy.
- **Plan Signals & Small-Data Guardrail**: target nodes with the highest `actual_time × loops` and `Rows Removed by Filter`; re-measure shared buffer hits after `CREATE INDEX CONCURRENTLY`. **Never drop existing indexes based on local dev `Seq Scan` plans** when local row volume differs from production—list as a Staging verification item.
- **Migration Trial Gate**: iterate raw SQL locally and check lock safety (`SET lock_timeout = '2s'`, expand-and-contract compatibility, DB advisors if available) before generating the final committed migration file.

## 6. Audit Hints
- Grep for `SELECT *`, `FLOAT`/`DOUBLE` on money columns, `OFFSET` without `LIMIT` cap, `new Client(`/`new Pool(` inside route handlers, and `UPDATE` without balance/version guards.
