import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request } from "express";
import type { ActorInfo } from "../auth.js";
import { db } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { actorInfoFromUserRow, isManagerRole } from "./accessPolicy.js";
import { isRoleAllowedMcp } from "./digestSchedulerService.js";

const MAX_ACTIVE_TOKENS_PER_USER = 5;
const LAST_USED_THROTTLE_MS = 300_000;
export const ALLOWED_MCP_SCOPES = new Set(["read", "write:drafts"]);

export interface McpAuthContext {
  actorInfo: ActorInfo;
  tokenId: string;
  scopes: Set<string>;
}

export function sha256(val: string): string {
  return createHash("sha256").update(val).digest("hex");
}

export function parseTokenScopes(raw: string | null | undefined): Set<string> {
  try {
    const parsed = JSON.parse(raw ?? '["read"]') as unknown;
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((v): v is string => typeof v === "string" && ALLOWED_MCP_SCOPES.has(v));
      if (valid.length > 0) return new Set(valid);
    }
  } catch { /* fallback */ }
  return new Set(["read"]);
}

export function parseUtcTimestampMs(tsStr: string): number {
  const normalized = tsStr.includes("T") ? tsStr : `${tsStr.replace(" ", "T")}Z`;
  return Date.parse(normalized);
}

export function authenticateMcpBearer(req: Request): McpAuthContext {
  const auth = req.headers.authorization ?? "";
  if (!auth.startsWith("Bearer ")) {
    throw new AppError(401, "unauthorized", "缺少有效的 Authorization: Bearer Token");
  }
  const token = auth.slice(7).trim();
  if (!token) throw new AppError(401, "unauthorized", "空的 MCP Token");

  const tokenHash = sha256(token);
  const row = db
    .prepare(
      `SELECT id, user_id, expires_at, revoked_at, last_used_at, scopes_json
       FROM mcp_api_tokens WHERE token_hash = ?`,
    )
    .get(tokenHash) as
    | { id: string; user_id: string; expires_at: string | null; revoked_at: string | null; last_used_at: string | null; scopes_json: string | null }
    | undefined;

  if (!row || row.revoked_at) {
    throw new AppError(401, "invalid_token", "MCP Token 無效或已撤銷");
  }
  if (row.expires_at && parseUtcTimestampMs(row.expires_at) <= Date.now()) {
    throw new AppError(401, "token_expired", "MCP Token 已過期");
  }

  const user = db
    .prepare("SELECT id, role, ui_profile, display_name, status FROM users WHERE id = ?")
    .get(row.user_id) as { id: string; role: string; ui_profile: string | null; display_name: string | null; status: string } | undefined;
  if (!user || user.status !== "active") {
    throw new AppError(401, "unauthorized", "Token 對應的使用者已停用");
  }

  const actorInfo = actorInfoFromUserRow(user);
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
  }

  if (!row.last_used_at || Date.now() - parseUtcTimestampMs(row.last_used_at) > LAST_USED_THROTTLE_MS) {
    db.prepare("UPDATE mcp_api_tokens SET last_used_at = ? WHERE id = ?").run(ts(), row.id);
  }
  return {
    actorInfo,
    tokenId: row.id,
    scopes: parseTokenScopes(row.scopes_json),
  };
}

export function listMcpTokens(
  actorInfo: ActorInfo,
  options: { limit?: number; offset?: number; includeRevoked?: boolean } = {},
) {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP Token");
  }
  const limit = Math.min(Math.max(Number(options.limit ?? 10) || 10, 1), 50);
  const offset = Math.max(0, Number(options.offset ?? 0) || 0);
  const includeRevoked = Boolean(options.includeRevoked);

  const conds: string[] = [];
  const params: Array<string | number> = [];

  if (!(isManagerRole(actorInfo) && actorInfo.role === "admin")) {
    conds.push("t.user_id = ?");
    params.push(actorInfo.actor);
  }
  if (!includeRevoked) {
    conds.push("t.revoked_at IS NULL");
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const total = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM mcp_api_tokens t ${where}`).get(...params) as { cnt: number }
  ).cnt;
  const rows = db
    .prepare(
      `SELECT t.id, t.user_id, u.display_name AS user_name, t.name, t.scopes_json, t.last_used_at, t.expires_at, t.revoked_at, t.created_at
       FROM mcp_api_tokens t
       LEFT JOIN users u ON u.id = t.user_id
       ${where}
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;
  const data = rows.map((r) => ({
    ...r,
    scopes: [...parseTokenScopes(typeof r.scopes_json === "string" ? r.scopes_json : null)],
  }));

  return { data, total, limit, offset };
}

export function createMcpToken(
  actorInfo: ActorInfo,
  input: { name?: string; expires_in_days?: number | null; scopes?: string[] },
) {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放自助建立 MCP Token");
  }
  const name = String(input.name ?? "").trim();
  if (!name || name.length > 80) throw new AppError(422, "validation_failed", "Token 名稱須為 1–80 字元");

  if (input.expires_in_days === null) {
    throw new AppError(422, "validation_failed", "禁止建立永不過期的 MCP Token");
  }
  const rawDays = input.expires_in_days === undefined ? 90 : input.expires_in_days;
  if (typeof rawDays !== "number" || !Number.isInteger(rawDays) || rawDays < 1 || rawDays > 180) {
    throw new AppError(422, "validation_failed", "expires_in_days 須為 1–180 的整數");
  }

  let scopes = ["read"];
  if (input.scopes !== undefined) {
    if (
      !Array.isArray(input.scopes) ||
      input.scopes.some((s) => typeof s !== "string" || !ALLOWED_MCP_SCOPES.has(s)) ||
      !input.scopes.includes("read")
    ) {
      throw new AppError(422, "validation_failed", "Token scopes 格式錯誤，必須包含 read");
    }
    scopes = [...new Set(input.scopes)];
  }

  const activeRows = db
    .prepare("SELECT expires_at FROM mcp_api_tokens WHERE user_id = ? AND revoked_at IS NULL")
    .all(actorInfo.actor) as Array<{ expires_at: string | null }>;
  const nowMs = Date.now();
  const activeCount = activeRows.filter((r) => !r.expires_at || parseUtcTimestampMs(r.expires_at) > nowMs).length;
  if (activeCount >= MAX_ACTIVE_TOKENS_PER_USER) {
    throw new AppError(
      422,
      "token_limit_reached",
      `每位使用者最多同時啟用 ${MAX_ACTIVE_TOKENS_PER_USER} 組 MCP Token，請先撤銷不再使用的 Token`,
    );
  }

  const plaintext = `mcp_pat_${randomBytes(24).toString("hex")}`;
  const id = `mcpt_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const now = ts();
  const expiresAt = new Date(nowMs + rawDays * 86_400_000).toISOString();
  const scopesJson = JSON.stringify(scopes);
  db.prepare(
    `INSERT INTO mcp_api_tokens (id, user_id, tenant_id, name, token_hash, scopes_json, last_used_at, expires_at, revoked_at, created_at)
     VALUES (?, ?, 't_demo', ?, ?, ?, NULL, ?, NULL, ?)`,
  ).run(id, actorInfo.actor, name, sha256(plaintext), scopesJson, expiresAt, now);
  audit(actorInfo.actor, "mcp_api_token", id, "created", null, name, null);
  return {
    token: plaintext,
    meta: { id, user_id: actorInfo.actor, name, scopes, last_used_at: null, expires_at: expiresAt, revoked_at: null, created_at: now },
  };
}

export function revokeMcpToken(actorInfo: ActorInfo, id: string) {
  const row = db.prepare("SELECT id, user_id, revoked_at FROM mcp_api_tokens WHERE id = ?").get(id) as
    | { id: string; user_id: string; revoked_at: string | null }
    | undefined;
  if (!row) throw new AppError(404, "not_found", "找不到指定 Token");
  if (row.user_id !== actorInfo.actor && actorInfo.role !== "admin") {
    throw new AppError(403, "forbidden", "無權限撤銷他人的 Token");
  }
  db.prepare("UPDATE mcp_api_tokens SET revoked_at = ? WHERE id = ?").run(ts(), id);
  audit(actorInfo.actor, "mcp_api_token", id, "revoked", null, "revoked", null);
  return { ok: true, id };
}

export function listAiCallLogs(filters: { feature?: string; status?: string; provider?: string; limit?: number; offset?: number }) {
  const conds: string[] = ["1 = 1"];
  const params: Array<string | number> = [];
  if (filters.feature) { conds.push("l.feature = ?"); params.push(filters.feature); }
  if (filters.status) { conds.push("l.status = ?"); params.push(filters.status); }
  if (filters.provider) { conds.push("l.provider = ?"); params.push(filters.provider); }
  const where = conds.join(" AND ");
  const limit = Math.min(Math.max(Number(filters.limit ?? 25) || 25, 1), 100);
  const offset = Math.max(0, Number(filters.offset ?? 0) || 0);
  const total = (db.prepare(`SELECT COUNT(*) AS cnt FROM ai_call_logs l WHERE ${where}`).get(...params) as { cnt: number }).cnt;
  const data = db
    .prepare(
      `SELECT l.id, l.actor_id, u.display_name AS actor_name, l.feature, l.provider, l.model,
              l.tool_name, l.token_id, l.args_hash, l.result_bytes, l.truncated, l.status, l.latency_ms,
              l.prompt_tokens, l.completion_tokens, l.error_message, l.created_at
       FROM ai_call_logs l
       LEFT JOIN users u ON u.id = l.actor_id
       WHERE ${where}
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);
  return { data, total };
}

export interface AiCallLogSummary {
  window_days: number;
  total_calls: number;
  p95_latency_ms: number;
  truncation_rate: number;
  blocked_rate: number;
  error_rate: number;
  top_tools: Array<{ tool_name: string; count: number }>;
}

export function getAiCallLogSummary(days = 7): AiCallLogSummary {
  const safeDays = Math.min(Math.max(Math.floor(days) || 7, 1), 90);
  const cutoffIso = new Date(Date.now() - safeDays * 86_400_000).toISOString().slice(0, 19).replace("T", " ");

  const rows = db
    .prepare(
      `SELECT latency_ms, truncated, status
       FROM ai_call_logs
       WHERE created_at >= ?`,
    )
    .all(cutoffIso) as Array<{ latency_ms: number; truncated: number; status: string }>;

  const totalCalls = rows.length;
  let truncatedCount = 0;
  let blockedCount = 0;
  let errorCount = 0;
  const latencies: number[] = [];

  for (const r of rows) {
    latencies.push(Number(r.latency_ms ?? 0));
    if (r.truncated) truncatedCount += 1;
    if (r.status === "blocked") blockedCount += 1;
    if (r.status === "error") errorCount += 1;
  }

  latencies.sort((a, b) => a - b);
  const p95LatencyMs =
    latencies.length > 0
      ? latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)]
      : 0;

  const round4 = (n: number) => (totalCalls > 0 ? Math.round((n / totalCalls) * 10000) / 10000 : 0);

  const topTools = db
    .prepare(
      `SELECT tool_name, COUNT(*) AS count
       FROM ai_call_logs
       WHERE created_at >= ? AND tool_name IS NOT NULL AND tool_name != ''
       GROUP BY tool_name
       ORDER BY count DESC, tool_name ASC
       LIMIT 5`,
    )
    .all(cutoffIso) as Array<{ tool_name: string; count: number }>;

  return {
    window_days: safeDays,
    total_calls: totalCalls,
    p95_latency_ms: p95LatencyMs,
    truncation_rate: round4(truncatedCount),
    blocked_rate: round4(blockedCount),
    error_rate: round4(errorCount),
    top_tools: topTools.map((t) => ({ tool_name: t.tool_name, count: Number(t.count) })),
  };
}
