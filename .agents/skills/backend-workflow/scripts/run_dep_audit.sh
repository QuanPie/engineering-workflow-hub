#!/usr/bin/env bash
set -euo pipefail

ROOT="${1:-.}"
if [ ! -d "$ROOT" ]; then
  echo "Usage: $0 [project_root]" >&2
  exit 2
fi

echo "=== Dependency & Secret Audit: $ROOT ==="

if [ -f "$ROOT/package-lock.json" ]; then
  if command -v npm >/dev/null 2>&1; then
    (cd "$ROOT" && npm audit --omit=dev --json 2>/dev/null | python3 -c "
import sys, json
try:
  d = json.load(sys.stdin)
  v = d.get('metadata', {}).get('vulnerabilities', {})
  print('npm_audit:', v)
except Exception:
  print('npm_audit: completed (no summary)')
") || echo "npm_audit: failed or offline"
  else
    echo "skipped: npm not installed"
  fi
fi

if [ -f "$ROOT/pnpm-lock.yaml" ]; then
  if command -v pnpm >/dev/null 2>&1; then
    (cd "$ROOT" && pnpm audit --prod 2>/dev/null | tail -n 10) || echo "pnpm_audit: failed or offline"
  else
    echo "skipped: pnpm not installed"
  fi
fi

if [ -f "$ROOT/pyproject.toml" ] || [ -f "$ROOT/requirements.txt" ]; then
  if command -v pip-audit >/dev/null 2>&1; then
    (cd "$ROOT" && pip-audit 2>/dev/null | tail -n 15) || echo "pip_audit: findings or offline"
  else
    echo "skipped: pip-audit not installed"
  fi
fi

if command -v osv-scanner >/dev/null 2>&1; then
  osv-scanner -r "$ROOT" 2>/dev/null | tail -n 15 || echo "osv-scanner: findings or offline"
else
  echo "skipped: osv-scanner not installed"
fi

if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --no-git --source "$ROOT" 2>/dev/null | tail -n 10 || echo "gitleaks: findings detected"
else
  echo "skipped: gitleaks not installed"
fi
