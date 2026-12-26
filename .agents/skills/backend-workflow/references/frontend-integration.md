# Frontend Integration

Keep the backend-frontend boundary typed, secure, and predictable.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `FE-001` | MEDIUM | Generate shared types/SDKs from OpenAPI, Zod, or GraphQL schemas so frontend and backend stay in sync. |
| `FE-002` | HIGH | Use `HttpOnly`, `Secure`, `SameSite=Lax` cookies for SPA auth where possible, with explicit CORS origin allowlists (never `*` with credentials). |
| `FE-003` | MEDIUM | Return stable `error.code` values (in RFC 9457 Problem Details or existing project format) and consistent pagination/version fields. |

## Checklist
- **Shared types / contract**: generate TypeScript types or SDKs from OpenAPI/Zod/GraphQL schemas so frontend and backend never drift.
- **SPA auth & CORS**: prefer `HttpOnly`, `Secure`, `SameSite=Lax` cookies over `localStorage` tokens; allowlist exact frontend origins in CORS (never `*` with credentials).
- **Error-code mapping**: return stable machine-readable `error.code` values so the UI can localize messages instead of parsing English strings.
- **Pagination & optimistic UI**: return consistent `items` + `nextCursor` and updated resource state (including `version`/timestamps) after mutations.
- **File uploads & realtime**: use presigned upload URLs and document WebSocket/SSE reconnect & auth-refresh behavior.

## Bad vs Good
```ts
// Bad: wildcard CORS with credentials + raw string error
app.use(cors({ origin: '*', credentials: true }));
res.status(400).json({ error: 'Email already exists' });

// Good: explicit origin allowlist + RFC 9457 Problem Details with stable code
app.use(cors({ origin: [process.env.WEB_ORIGIN!], credentials: true }));
res.status(409).type('application/problem+json').json({
  type: 'https://api.example.com/errors/email-exists',
  title: 'Email already registered',
  status: 409,
  code: 'EMAIL_EXISTS',
  requestId: req.id,
});
```

## Audit Hints
- Grep for `origin: '*'` or `Access-Control-Allow-Origin: *` alongside `credentials: true`.
- Check if error responses vary in shape across routes.
