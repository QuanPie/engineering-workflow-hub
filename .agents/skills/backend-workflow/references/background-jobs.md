# Background Jobs & Scheduled Tasks

Use queues and cron locks whenever work is slow, retryable, or scheduled.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `JOB-001` | HIGH | Make background jobs idempotent via job/event ID deduplication or unique DB constraints. |
| `JOB-002` | HIGH | Acknowledge queue messages only after completion, configure visibility timeouts > max duration, and route poison messages to a DLQ. |
| `JOB-003` | HIGH | Protect cron jobs from overlapping runs using distributed locks or `SELECT ... FOR UPDATE SKIP LOCKED`, scheduled in UTC. |

## Checklist
- **Idempotency**: jobs may be delivered more than once (at-least-once); deduplicate by job/event ID or unique DB constraint.
- **Ack after completion**: acknowledge/delete queue messages only after work succeeds; configure visibility timeouts longer than max job duration.
- **Retries & DLQ**: use exponential backoff + max retry count, then route poison messages to a Dead-Letter Queue (DLQ) with alerting.
- **Cron overlap protection**: prevent concurrent runs of the same cron using a distributed lock (Redis) or DB row lock (`SELECT ... FOR UPDATE SKIP LOCKED`).
- **Timezones**: schedule crons in UTC and convert user-facing schedules explicitly.
- **Observability**: monitor queue depth, job duration, failure rate, and DLQ count.

## Bad vs Good
```ts
// Bad: cron runs every minute with no lock; slow run causes double billing
cron.schedule('* * * * *', () => billAllDueSubscriptions());

// Good: claim rows atomically so concurrent workers never double-process
const rows = await db.query(
  `UPDATE subscriptions SET locked_at = NOW()
   WHERE id IN (
     SELECT id FROM subscriptions
     WHERE due_at <= NOW() AND locked_at IS NULL
     LIMIT 50 FOR UPDATE SKIP LOCKED
   ) RETURNING *`
);
```

## Audit Hints
- Grep for `cron.schedule`, `setInterval`, `bull`, `celery`, `queue` without lock/idempotency/DLQ config.
- Check if handlers send emails/webhooks synchronously inside HTTP requests instead of queueing.
