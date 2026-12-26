# Privacy & Compliance

*Note: This is engineering guidance, not legal advice. Confirm regulatory requirements with legal counsel.*

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `PRIV-001` | CRITICAL | Minimize PII collected/returned, never log raw PII, and encrypt data in transit (TLS) and at rest. |
| `PRIV-002` | HIGH | Record explicit user consent with timestamp/version and support data access/export/deletion (Taiwan PDPA / GDPR). |
| `PRIV-003` | HIGH | Maintain immutable audit logs for sensitive actions (auth changes, admin ops, PII exports/deletions) and enforce retention cleanup jobs. |
| `PRIV-004` | HIGH | Trace sensitive fields end-to-end across ORM/DB schema → API DTO/GraphQL/Proto serializers → structured logs, error trackers (Sentry), and OTel spans to prevent implicit leaks. |

## Checklist
- **Data inventory & minimization**: collect only necessary PII; project/omit sensitive fields from API responses and logs.
- **Consent & purpose**: record explicit user consent with timestamp/version when collecting PII (Taiwan PDPA / 個資法 & GDPR).
- **User rights**: support data access/export and deletion/anonymization requests (GDPR / PDPA).
- **Retention & cleanup**: define retention windows per table/bucket and run scheduled deletion/anonymization jobs.
- **Immutable audit log**: record who did what, to which resource, and when (auth changes, admin actions, PII exports, deletions).
- **Encryption**: enforce TLS in transit and encryption at rest (DB/backups/object storage); note cross-border transfer restrictions if applicable.

## Sensitive Data Blast-Radius Trace
1. **Schema inventory**: list PII/secret columns in ORM models, migrations, and event schemas.
2. **Transport boundary**: verify explicit DTO/serializer allowlists (no raw model return) across REST, GraphQL, and gRPC.
3. **Telemetry sinks**: audit structured loggers, Sentry/error trackers, and OpenTelemetry span attributes/breadcrumbs for accidental PII serialization.

## Bad vs Good
```ts
// Bad: logs full request body containing phone, birthday, or tokens
logger.info('User updated', { body: req.body });

// Good: log only non-sensitive identifiers and write an audit entry
logger.info('User updated', { userId: req.user.id, requestId: req.id });
await auditLog.record({ actorId: req.user.id, action: 'user.update', targetId: user.id });
```

## Audit Hints
- Grep for `console.log`/`logger.*` printing `req.body`, `password`, `phone`, `email`, `token`.
- Check if `DELETE /users/me` or retention jobs exist when PII is stored.
