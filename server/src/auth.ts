import { createHash, randomBytes } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { db } from "./db.js";
import { parseAvatarConfigJson, type AvatarConfig } from "./lib/avatarCatalog.js";
import { effectiveRole, findUserById, isExternalEngineer } from "./services/userService.js";

export type Role = "admin" | "pm" | "engineer" | "third_party" | "contractor";

export interface ActorInfo {
  actor: string;
  role: Role;
  external: boolean;
  display_name: string | null;
  avatar_config: AvatarConfig | null;
}

const SESSION_TTL_MS = Math.max(60_000, Number(process.env.SESSION_TTL_HOURS ?? 24) * 3600 * 1000);
const MAX_CACHE_ENTRIES = 2000;
const PRUNE_INTERVAL_MS = 5 * 60_000;

interface CachedSession {
  actorId: string;
  expiresAtMs: number;
}

const sessionCache = new Map<string, CachedSession>(); // tokenHash -> CachedSession
let lastPrunedAt = 0;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function maybePruneExpiredSessions(nowMs: number): void {
  if (nowMs - lastPrunedAt < PRUNE_INTERVAL_MS) return;
  lastPrunedAt = nowMs;
  const nowIso = new Date(nowMs).toISOString();
  db.prepare("DELETE FROM user_sessions WHERE expires_at <= ?").run(nowIso);
  for (const [k, v] of sessionCache) {
    if (v.expiresAtMs <= nowMs) sessionCache.delete(k);
  }
}

function setCacheEntry(tokenHash: string, entry: CachedSession): void {
  if (sessionCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = sessionCache.keys().next().value;
    if (firstKey !== undefined) sessionCache.delete(firstKey);
  }
  sessionCache.set(tokenHash, entry);
}

export function issueToken(actorId: string): string {
  const token = `tok_${randomBytes(24).toString("hex")}`;
  const tokenHash = hashToken(token);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + SESSION_TTL_MS;
  const expiresAtIso = new Date(expiresAtMs).toISOString();
  maybePruneExpiredSessions(nowMs);
  db.prepare(
    `INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
  ).run(tokenHash, actorId, expiresAtIso, new Date(nowMs).toISOString());
  setCacheEntry(tokenHash, { actorId, expiresAtMs });
  return token;
}

export function resolveActor(token?: string): string | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const nowMs = Date.now();
  const cached = sessionCache.get(tokenHash);
  if (cached) {
    if (cached.expiresAtMs > nowMs) return cached.actorId;
    sessionCache.delete(tokenHash);
  }
  const row = db
    .prepare("SELECT user_id, expires_at FROM user_sessions WHERE token_hash = ?")
    .get(tokenHash) as { user_id: string; expires_at: string } | undefined;
  if (!row) return null;
  const expiresAtMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    db.prepare("DELETE FROM user_sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }
  setCacheEntry(tokenHash, { actorId: row.user_id, expiresAtMs });
  return row.user_id;
}

export function revokeToken(token?: string): void {
  if (!token) return;
  const tokenHash = hashToken(token);
  sessionCache.delete(tokenHash);
  db.prepare("DELETE FROM user_sessions WHERE token_hash = ?").run(tokenHash);
}

export function revokeUserTokens(userId: string): void {
  for (const [k, v] of sessionCache) {
    if (v.actorId === userId) sessionCache.delete(k);
  }
  db.prepare("DELETE FROM user_sessions WHERE user_id = ?").run(userId);
}

declare global {
  namespace Express {
    interface Request {
      actor?: string;
      actorInfo?: ActorInfo;
    }
  }
}

export function tokenFromRequest(req: Request): string | undefined {
  const h = req.headers?.authorization ?? "";
  if (h.startsWith("Bearer ")) return h.slice(7);
  return (req.headers?.["x-token"] as string) ?? undefined;
}

export function actorFromRequest(req: Request): ActorInfo | null {
  if (req.actorInfo) return req.actorInfo;
  const token = tokenFromRequest(req);
  const actorId = resolveActor(token);
  if (!actorId) return null;
  const user = findUserById(actorId);
  if (!user || user.status !== "active") return null;
  const info: ActorInfo = {
    actor: user.id,
    role: effectiveRole(user),
    external: isExternalEngineer(user),
    display_name: user.display_name,
    avatar_config: parseAvatarConfigJson(user.avatar_config_json),
  };
  req.actor = info.actor;
  req.actorInfo = info;
  return info;
}

export function requireActor(req: Request, res: Response, next: NextFunction) {
  const info = actorFromRequest(req);
  if (!info) {
    return res.status(401).json({ error: "unauthorized", message: "需登入後使用此操作" });
  }
  req.actor = info.actor;
  req.actorInfo = info;
  next();
}

export function requireRoles(...allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const info: ActorInfo | null = req.actorInfo ?? actorFromRequest(req);
    if (!info) {
      return res.status(401).json({ error: "unauthorized", message: "需登入後使用此操作" });
    }
    if (!allowed.includes(info.role)) {
      return res.status(403).json({
        error: "forbidden",
        message: `權限不足：目前角色（${info.role}）無法執行此操作`,
      });
    }
    req.actor = info.actor;
    req.actorInfo = info;
    next();
  };
}
