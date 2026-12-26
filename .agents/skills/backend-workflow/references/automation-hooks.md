# Automation Hooks (Optional)

Deterministic hard rules belong in harness hooks rather than prompts. These examples are optional and depend on your agent harness supporting `PreToolUse` / `PostToolUse` / `Stop` hooks.

## 1. PostToolUse: Auto-Lint / Test Migrations
Run migration validation whenever a migration file is edited:
```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "edit_file|write_file",
        "command": "bash -c 'if git diff --name-only | grep -qE \"migrations/|alembic/\"; then npm run db:lint; fi'"
      }
    ]
  }
}
```

## 2. Stop Hook: Mandatory Verification Gate
Ensure lint, typecheck, and unit tests pass before finishing a coding session:
```json
{
  "hooks": {
    "Stop": [
      {
        "command": "npm run lint && npm run typecheck && npm test"
      }
    ]
  }
}
```

## 3. PreToolUse: Protect Applied Production Migrations
Block edits to already-applied migration files (prefer creating a new forward migration):
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "edit_file|write_file",
        "denyPaths": ["migrations/applied/**"]
      }
    ]
  }
}
```

## 4. PreToolUse: Block Destructive SQL & Unscoped Commands
Guard against accidental data loss from bare `DROP TABLE`, `TRUNCATE`, `DELETE FROM` without `WHERE`, or force-pushing `main`:
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "run_command",
        "denyCommandRegex": "(?i)(DROP\\s+TABLE|TRUNCATE\\s+TABLE|DELETE\\s+FROM\\s+\\w+\\s*;|git\\s+push\\s+--force\\s+(origin\\s+)?main)"
      }
    ]
  }
}
```

## 5. Test-Cache Hygiene
Never treat cached test results as post-edit verification. Configure verification commands to bypass test caches:
- Go: `go test -count=1 ./...`
- Python: `pytest --cache-clear`
- Node/Vitest: `vitest run` (non-watch)
