# Dependencies & Supply Chain

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `SUP-001` | HIGH | Commit lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `uv.lock`, `go.sum`, `Cargo.lock`) and pin dependency/Docker base image versions. |
| `SUP-002` | HIGH | Run automated vulnerability (`npm audit`, `pip-audit`, `osv-scanner`) and secret scanning (`gitleaks`) in CI. |
| `SUP-003` | MEDIUM | Keep dependencies minimal, verify exact package names (prevent typosquatting), and enable automated dependency updates. |

## Checklist
- **Commit lockfiles**: always commit `package-lock.json`, `pnpm-lock.yaml`, `poetry.lock`, `uv.lock`, `go.sum`, or `Cargo.lock` for reproducible builds.
- **Pin versions**: avoid unpinned `*` or `latest` tags in dependencies and Docker base images.
- **Vulnerability scanning**: run `npm audit --omit=dev` / `pnpm audit` / `pip-audit` / `osv-scanner` in CI.
- **Secret scanning**: run `gitleaks` (or equivalent) in pre-commit or CI to catch leaked keys.
- **Minimal dependencies**: prefer standard library or well-maintained packages; verify exact package names to avoid typosquatting.
- **Automated updates**: enable Dependabot or Renovate with CI test gates.

## Bad vs Good
```dockerfile
# Bad: unpinned floating base image
FROM node:latest

# Good: pinned major/slim digest
FROM node:22-alpine3.20
```

## Audit Hints
- Check for missing lockfiles, `latest` Docker tags, or unaddressed high/critical CVEs from `scripts/run_dep_audit.sh`.
