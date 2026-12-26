# Stack Pack: Go

- **Typical Frameworks**: `net/http` (Go 1.22+ method/path routing), `chi`, `gin`, `echo`, `fiber`.
- **Validation**: `go-playground/validator/v10` on request structs; decode JSON with `json.NewDecoder(r.Body)` + `DisallowUnknownFields()` and `http.MaxBytesReader`.
- **Error Middleware**: wrap handlers returning `error` (`type appHandler func(w, r) error`) into a single central mapper emitting RFC 9457 Problem Details.
- **DB / Pooling**: `pgx/v5` (`pgxpool`) or `database/sql` + `sqlc`. Always configure `SetMaxOpenConns`, `SetMaxIdleConns`, and `SetConnMaxLifetime` on `sql.DB`.
- **Context & Timeouts**: propagate `r.Context()` into every DB query and outbound HTTP call; set `http.Server{ReadHeaderTimeout, ReadTimeout, WriteTimeout, IdleTimeout}` and `http.Client{Timeout: 5 * time.Second}` (never use `http.DefaultClient`).
- **Common Pitfalls**:
  - Ignored `err` returns (`_ = ...`) or missing `defer rows.Close()` + `rows.Err()` check.
  - Goroutine leaks (spawning `go fn()` without `context` cancellation or `errgroup`).
  - `http.Client{}` with zero `Timeout` (infinite wait).
  - Unbounded `io.ReadAll(r.Body)` without `MaxBytesReader`.
- **Audit Grep Hints**: `http\.Get\(`, `http\.Post\(`, `http\.DefaultClient`, `fmt\.Sprintf\(.*SELECT`, `_\s*=`, `rows\.Close`.
- **Runtime Profiling (`pprof`)**: expose `net/http/pprof` on localhost/internal admin port only; capture CPU & heap `allocs` profiles under realistic load before optimizing hot paths, and verify with before/after profile evidence.
- **Recommended Tools**: `go vet ./...`, `staticcheck ./...`, `golangci-lint run`, `govulncheck ./...`, `go test -race -count=1 ./...`.
