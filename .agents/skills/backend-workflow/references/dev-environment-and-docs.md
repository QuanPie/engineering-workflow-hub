# Dev Environment & Documentation

Make the backend reproducible in one command and easy for any engineer to operate.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `DEV-001` | HIGH | Commit `.env.example` (no real secrets) and validate all required env vars at boot (fail fast). |
| `DEV-002` | MEDIUM | Provide `docker-compose.yml` for local backing services, idempotent seed scripts, and one-command setup in `README.md`. |
| `DEV-003` | LOW | Record major architecture choices as ADRs and maintain operational runbooks (deploy, rollback, secret rotation, restore). |

## Checklist
- **`.env.example` & boot validation**: commit `.env.example` with all required keys (no real secrets) and validate env vars on startup (fail fast).
- **Local services**: provide `docker-compose.yml` for DB/Redis/queues so local dev matches production engines.
- **Seed & one-command setup**: include idempotent seed scripts and a single setup/dev command in `README.md`.
- **Architecture Decision Records (ADRs)**: record major choices (DB, auth, queue) in `docs/adr/0001-<topic>.md` (`Context`, `Decision`, `Consequences`).
- **Runbooks**: document deploy, rollback, secret rotation, and backup restore steps.

## Bad vs Good
```ts
// Bad: silent fallback to undefined or hardcoded dev secret in production
const jwtSecret = process.env.JWT_SECRET || 'dev-secret';

// Good: fail fast at boot if required env vars are missing
const EnvSchema = z.object({ JWT_SECRET: z.string().min(32), DATABASE_URL: z.string().url() });
export const env = EnvSchema.parse(process.env);
```

## Audit Hints
- Check for missing `.env.example` or `process.env.*` / `os.environ.get` with insecure default secrets.
- Check if `README.md` documents how to run migrations, seeds, and tests locally.
