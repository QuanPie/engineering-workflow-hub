#!/usr/bin/env python3
"""Cross-platform backend smell scanner: runs semgrep if available, plus regex heuristics (stdlib only)."""
import os
import pathlib
import re
import shutil
import subprocess
import sys

SKIP_DIRS = {"node_modules", ".git", "dist", "build", ".venv", "__pycache__"}
SCAN_EXTS = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".rs", ".sql", ".yml", ".yaml", ".env"}

PATTERNS = [
    ("select_star (heuristic)", re.compile(r"SELECT\s+\*")),
    ("sql_template_or_concat (heuristic)", re.compile(r"(SELECT|INSERT|UPDATE|DELETE).*(\$\{|'\s*\+|f[\"'])")),
    ("hardcoded_secret (heuristic)", re.compile(r"(api[_-]?key|secret|password|token)\s*[:=]\s*['\"][^'\"]{8,}", re.IGNORECASE)),
    ("weak_password_hash (heuristic)", re.compile(r"(md5|sha1|sha256).*password|password.*(md5|sha1|sha256)", re.IGNORECASE)),
    ("eval_usage (heuristic)", re.compile(r"\beval\(")),
    ("wildcard_cors (heuristic)", re.compile(r"cors\(\)|origin:\s*['\"]\*['\"]")),
    ("sensitive_log (heuristic)", re.compile(r"console\.log\(.*(req\.body|password|token|secret)")),
    ("todo_fixme (heuristic)", re.compile(r"\b(TODO|FIXME)\b")),
]

HTTP_CALL_RE = re.compile(r"\b(fetch|axios\.\w+|requests\.\w+|httpx\.\w+)\(")
TIMEOUT_RE = re.compile(r"\b(timeout|signal|AbortSignal)\b")


def run_semgrep(root: pathlib.Path) -> None:
    if not shutil.which("semgrep"):
        print("skipped: semgrep not installed (grep heuristics only)")
        return
    try:
        res = subprocess.run(
            ["semgrep", "scan", "--config", "p/owasp-top-ten", "--config", "p/secrets", "--quiet", str(root)],
            capture_output=True, text=True, timeout=60,
        )
        print("semgrep: ran")
        if res.stdout.strip():
            for line in res.stdout.strip().splitlines()[:40]:
                print(f"semgrep | {line}")
    except Exception:
        print("semgrep: failed (offline?)")

    custom_dir = root / ".semgrep"
    if custom_dir.is_dir():
        custom_rules = [
            p for p in custom_dir.rglob("*")
            if p.suffix in {".yml", ".yaml"} and ".test." not in p.name
        ]
        if custom_rules:
            try:
                res = subprocess.run(
                    ["semgrep", "scan", "--config", str(custom_dir), "--quiet", str(root)],
                    capture_output=True, text=True, timeout=60,
                )
                print(f"semgrep_custom (.semgrep/): ran ({len(custom_rules)} rule files)")
                if res.stdout.strip():
                    for line in res.stdout.strip().splitlines()[:40]:
                        print(f"semgrep_custom | {line}")
            except Exception:
                print("semgrep_custom (.semgrep/): failed")


def main() -> int:
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    if not root.is_dir():
        print(f"Usage: {sys.argv[0]} [project_root]", file=sys.stderr)
        return 2

    run_semgrep(root)

    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in sorted(filenames):
            fp = pathlib.Path(dirpath) / fn
            if "lock" in fn.lower() or ".min." in fn.lower():
                continue
            if fp.suffix not in SCAN_EXTS:
                continue
            try:
                lines = fp.read_text(encoding="utf-8", errors="ignore").splitlines()
            except Exception:
                continue
            rel = fp.relative_to(root).as_posix()
            for idx, line in enumerate(lines, start=1):
                for label, pat in PATTERNS:
                    if pat.search(line):
                        print(f"{label} | {rel}:{idx}: {line.strip()}")
                m = HTTP_CALL_RE.search(line)
                if m:
                    window = "\n".join(lines[idx - 1 : idx + 5])
                    if not TIMEOUT_RE.search(window):
                        if "httpx" in m.group(1):
                            print(f"httpx_default_5s_timeout (info) | {rel}:{idx}: {line.strip()}")
                        else:
                            print(f"suspected_no_timeout (heuristic) | {rel}:{idx}: {line.strip()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
