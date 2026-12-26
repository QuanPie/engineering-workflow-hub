#!/usr/bin/env python3
"""Cross-platform stack & project stage detector (stdlib only)."""
import os
import pathlib
import sys

SKIP_DIRS = {"node_modules", ".git", "dist", "build", ".venv", "__pycache__", ".next"}
SRC_EXTS = {".ts", ".js", ".py", ".go", ".rs"}


def main() -> int:
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    if not root.is_dir():
        print(f"Usage: {sys.argv[0]} [project_root]", file=sys.stderr)
        return 2

    print(f"=== Stack Detection: {root} ===")

    pkg_json = root / "package.json"
    if pkg_json.is_file():
        print("manifest: package.json")
        txt = pkg_json.read_text(encoding="utf-8", errors="ignore")
        for pkg in ("express", "fastify", "hono", "@nestjs/core", "next", "drizzle-orm", "prisma", "@prisma/client", "pg", "mongoose"):
            if f'"{pkg}"' in txt:
                print(f"node_dep: {pkg}")

    if (root / "tsconfig.json").is_file():
        print("lang: TypeScript")

    for py_name in ("pyproject.toml", "requirements.txt"):
        pyf = root / py_name
        if pyf.is_file():
            print(f"manifest: {py_name} (Python)")
            txt = pyf.read_text(encoding="utf-8", errors="ignore").lower()
            for pkg in ("fastapi", "django", "flask", "sqlalchemy", "pydantic"):
                if pkg in txt:
                    print(f"python_dep: {pkg}")

    gomod = root / "go.mod"
    if gomod.is_file():
        print("manifest: go.mod (Go)")
        txt = gomod.read_text(encoding="utf-8", errors="ignore").lower()
        for pkg in ("gin-gonic/gin", "labstack/echo", "go-chi/chi", "gofiber/fiber"):
            if pkg in txt:
                print(f"go_dep: {pkg}")

    if (root / "Cargo.toml").is_file():
        print("manifest: Cargo.toml (Rust)")
    if (root / "wrangler.toml").is_file() or (root / "wrangler.jsonc").is_file():
        print("hosting: cloudflare-workers")
    if (root / "Dockerfile").is_file():
        print("infra: Dockerfile")
    if (root / "docker-compose.yml").is_file() or (root / "compose.yaml").is_file():
        print("infra: docker-compose")
    if (root / ".github" / "workflows").is_dir():
        print("ci: github-actions")
    if (root / "migrations").is_dir() or (root / "alembic").is_dir() or (root / "prisma" / "schema.prisma").is_file():
        print("db: migrations-present")
    if (root / ".env.example").is_file():
        print("config: .env.example")

    src_count = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            if pathlib.Path(fn).suffix in SRC_EXTS:
                src_count += 1
    print(f"source_files: {src_count}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
