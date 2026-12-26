# Distributed Transactions: Transactional Outbox & Saga Playbook

Load this reference on demand when a service coordinates multi-step distributed mutations (e.g., order + payment + inventory) or reliable event publishing. Applies `REL-005`, `REL-007`, `JOB-001`, and `CONN-003`.

## 1. Transactional Outbox
- Write domain state changes and an `outbox_events` row (`event_id`, `aggregate_id`, `payload`, `created_at`, `published_at`) inside the **same** local DB transaction.
- Poll unpublished rows with `SELECT ... FOR UPDATE SKIP LOCKED` in bounded batches; never hold DB transactions open across broker/HTTP calls (`CONN-003`).
- Downstream consumers must deduplicate by `event_id` (`JOB-001`).

## 2. Saga Orchestration & Failure Playbook
- **Per-step `STEP_TIMEOUTS`**: define an explicit timeout per step (never one global timeout covering the whole workflow).
- **Strict reverse-order compensation**: on failure at `failed_step`, compensate from `failed_step - 1` down to `0` in reverse execution order.
- **Idempotent compensation handlers**:
  - Gracefully succeed (no-op) if the resource was never created or was already released.
  - **Always** emit a completion/transition event so the Saga state machine never deadlocks in `COMPENSATING`.
- **`COMPENSATING` DLQ & Rescue**: alert when any Saga stays in `COMPENSATING` past its SLA; route poison compensations to a DLQ with an idempotent replay runbook.
- **Fault-injection tests**: test failure injection at **each** step (`0..N-1`) and verify reverse compensation + idempotent retry leave zero orphaned state.
