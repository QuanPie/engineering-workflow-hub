# API Contract & Integration

## 1. Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `API-001` | HIGH | Use consistent resource naming (plural nouns for REST), accurate HTTP methods (`GET` safe, `POST` create, `PATCH`/`PUT` update, `DELETE` remove), and standard status codes. |
| `API-002` | HIGH | Return uniform error payloads. Default to **RFC 9457 (Problem Details)** unless the project already has a standard error format. |
| `API-003` | HIGH | Standardize list responses (`{ items, nextCursor, total? }`), ISO 8601 UTC timestamps, and consistent ID formats. |
| `API-004` | HIGH | Avoid silent breaking changes; version breaking changes explicitly (`/v1/` → `/v2/`) and keep OpenAPI/schema docs synced with validators. |
| `API-005` | CRITICAL | Verify incoming webhook HMAC signatures (raw body, constant-time compare), check timestamp freshness, deduplicate by event ID, and respond `2xx` quickly. |
| `API-006` | HIGH | For outgoing webhooks, include event ID, timestamp, signature header, retries with backoff, and delivery logs. |

## 2. Default Error Format (RFC 9457 Problem Details)
If the project has no existing error convention, use `application/problem+json`:
```json
{
  "type": "https://api.example.com/errors/validation-failed",
  "title": "Invalid request parameters",
  "status": 422,
  "detail": "The 'email' field must be a valid email address.",
  "instance": "/v1/users",
  "code": "VALIDATION_FAILED",
  "requestId": "req_01J..."
}
```
If the project already uses a consistent custom format (e.g., `{ error: { code, message, requestId } }`), reuse it instead of introducing a second format.

## 3. Non-REST APIs
- **GraphQL**: enforce query depth & complexity limits, disable introspection in prod if not public, use DataLoader for N+1, and enforce field-level authZ.
- **gRPC**: set explicit deadlines/timeouts on every RPC, follow protobuf backward-compatibility rules (never reuse field numbers).
- **WebSocket / SSE**: authenticate on connect (or short-lived ticket), implement heartbeat/ping-pong, document reconnect + exponential backoff, validate message schemas, and rate-limit per connection.

## 4. Anti-Patterns
| Anti-pattern | Consequence | Preferred pattern |
| :--- | :--- | :--- |
| Returning `200 OK` with `{ ok: false }` | Breaks HTTP clients, retries, and metrics | Accurate `4xx`/`5xx` + Problem Details |
| Parsing webhook JSON before HMAC verify | Signature verification fails or can be spoofed | Verify signature against exact raw request body |
| Unversioned breaking field rename | Breaks live frontend/mobile clients | Add optional new field or bump `/v2/` |

## 5. Bad vs Good
```ts
// Bad: webhook trusts payload without signature or dedupe (API-005)
app.post('/webhooks/stripe', async (req, res) => {
  await markPaid(req.body.data.object.id);
  res.sendStatus(200);
});

// Good: verify HMAC signature + deduplicate event ID
const event = verifyWebhookSignature(req.rawBody, req.headers['stripe-signature']);
if (await db.hasProcessedEvent(event.id)) return res.sendStatus(200);
await enqueueWebhookEvent(event);
res.sendStatus(200);
```

## 6. Audit Hints
- Check webhook routes for missing signature verification, raw-body parsing, or event-ID deduplication.
- Check GraphQL servers for missing depth/complexity limits.
- Check for inconsistent error shapes across routes.
