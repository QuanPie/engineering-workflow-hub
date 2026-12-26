# Stack Pack: Python

- **Typical Frameworks**: FastAPI, Django, Flask.
- **Validation**: Pydantic v2 (request/response models and `pydantic-settings` for env vars).
- **Error Middleware**: register global exception handlers (`@app.exception_handler`) mapping domain exceptions to standard JSON errors.
- **DB / Pooling**: SQLAlchemy 2.x (async or sync) with explicit `pool_size`, `max_overflow`, and `pool_pre_ping=True`; Alembic for migrations.
- **Common Pitfalls**:
  - Blocking the `asyncio` event loop in FastAPI with sync `requests.get` or sync DB drivers (use `httpx.AsyncClient` with `timeout=` and `asyncpg`/`psycopg`).
  - Mutable default arguments (`def f(items=[])`).
  - `pickle.loads` on untrusted data or `yaml.load` without `SafeLoader`.
  - Using `hashlib.sha256` instead of `argon2-cffi` / `passlib[bcrypt]` for passwords.
- **Audit Grep Hints**: `f"SELECT `, `requests\.(get|post)` without `timeout=`, `pickle\.loads`, `yaml\.load\(`, `shell=True`.
- **Recommended Tools**: `ruff`, `mypy` / `pyright`, `pytest`, `pip-audit`.
