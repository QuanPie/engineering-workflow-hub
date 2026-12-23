import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { db } from "../db.js";
import { actorFromRequest } from "../auth.js";

const SKIP_PATHS = new Set(["/auth/login", "/auth/logout"]);
const PRUNE_INTERVAL_MS = 5 * 60_000;
let lastPrunedAt = 0;

function toUtcIso(ms: number): string {
  return new Date(ms).toISOString();
}

export function idempotencyGuard() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "POST" || SKIP_PATHS.has(req.path)) return next();
    const rawKey = req.headers["idempotency-key"];
    if (typeof rawKey !== "string" || !rawKey.trim()) return next();

    const key = rawKey.trim();
    if (key.length > 128) {
      return res.status(422).json({
        error: "invalid_idempotency_key",
        message: "Idempotency-Key 長度不可超過 128 字元",
      });
    }

    const actor = actorFromRequest(req)?.actor ?? "anonymous";
    const requestHash = createHash("sha256")
      .update(JSON.stringify(req.body ?? null))
      .digest("hex");

    const routePath = req.path;
    const nowMs = Date.now();
    const nowIso = toUtcIso(nowMs);
    if (nowMs - lastPrunedAt >= PRUNE_INTERVAL_MS) {
      lastPrunedAt = nowMs;
      db.prepare("DELETE FROM idempotency_keys WHERE expires_at <= ?").run(nowIso);
    }

    const existing = db
      .prepare(
        `SELECT request_hash, status_code, response_body
         FROM idempotency_keys
         WHERE actor = ? AND method = ? AND path = ? AND key = ? AND expires_at > ?`,
      )
      .get(actor, req.method, routePath, key, nowIso) as
      | { request_hash: string; status_code: number; response_body: string }
      | undefined;

    if (existing) {
      if (existing.request_hash !== requestHash) {
        return res.status(409).json({
          error: "idempotency_key_reused",
          message: "Idempotency-Key 已被不同請求內容使用",
        });
      }
      res.setHeader("X-Idempotency-Replayed", "true");
      return res.status(existing.status_code).type("application/json").send(existing.response_body);
    }

    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const now = toUtcIso(Date.now());
        const expiresAt = toUtcIso(Date.now() + 24 * 3600 * 1000);
        db.prepare(
          `INSERT INTO idempotency_keys (actor, method, path, key, request_hash, status_code, response_body, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(actor, method, path, key) DO UPDATE SET
             request_hash = excluded.request_hash,
             status_code = excluded.status_code,
             response_body = excluded.response_body,
             created_at = excluded.created_at,
             expires_at = excluded.expires_at`,
        ).run(actor, req.method, routePath, key, requestHash, res.statusCode, JSON.stringify(body), now, expiresAt);
      }
      return origJson(body);
    }) as Response["json"];

    return next();
  };
}
