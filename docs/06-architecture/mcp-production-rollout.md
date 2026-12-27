# MCP Production Rollout Guide (Cloudflare Tunnel / Reverse Proxy)

## Required Environment Variables

| Variable | Example | Purpose |
| :--- | :--- | :--- |
| `MCP_ALLOWED_HOSTS` | `pm.example.com` | Comma-separated hostnames allowed by DNS-rebinding Host/Origin validation on `POST /api/mcp`. Requests without a matching `Host` header fail closed with `403 invalid_host_origin`. |
| `TRUST_PROXY` | `1` | Express `trust proxy` setting (`1`, `true`, `false`, or subnet string) so `req.ip` reflects the real client IP behind Nginx or `cloudflared`. |
| `TRUST_CF_HEADER` | `true` | Prefer `CF-Connecting-IP` when computing client IP for auth-failure rate limiting behind Cloudflare Tunnel. |
| `MCP_TOKEN_RATE_LIMIT` | `60` | Per-token steady-state requests per minute on `POST /api/mcp`. |
| `MCP_TOKEN_BURST` | `15` | Per-token burst capacity on `POST /api/mcp`. |
| `MCP_AUTH_FAIL_LIMIT` | `30` | Failed `401` attempts per IP per 15 minutes before returning `429 too_many_auth_failures`. |

## Reverse Proxy (Nginx)

Preserve `Host`, `Authorization`, and `Accept`, and disable response buffering for Streamable HTTP:

```nginx
location /api/mcp {
  proxy_pass http://127.0.0.1:3001;
  proxy_http_version 1.1;
  proxy_buffering off;
  proxy_cache off;
  proxy_set_header Host $host;
  proxy_set_header Authorization $http_authorization;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header Accept $http_accept;
}
```

## Cloudflare Tunnel & Zero Trust Access

1. Route `https://pm.example.com` via `cloudflared` to the local reverse proxy or Express (`http://127.0.0.1:3001`).
2. Set `MCP_ALLOWED_HOSTS=pm.example.com`, `TRUST_PROXY=1`, and `TRUST_CF_HEADER=true`.
3. If Cloudflare Zero Trust Access protects `pm.example.com`, add a **Bypass** policy specifically for path `/api/mcp` (or require Cloudflare Service Token headers). Otherwise Access login HTML redirects will break MCP JSON-RPC clients.
4. Keep TLS enabled end-to-end; never expose `/api/mcp` over plain HTTP on a public interface.
