import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import type { ActorInfo } from "../auth.js";
import { db } from "../db.js";
import { audit, taipeiToday, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { hashArgs, sanitizeErrorMessage } from "../lib/aiSafety.js";
import { OPEN_STATUSES_SQL, isOverdueEligibleStatus } from "../lib/caseStatuses.js";
import { getActiveTaxonomy } from "../lib/taxonomy.js";
import { actorInfoFromUserRow, assertCanViewCase, buildCaseVisibilityWhere, canViewInternalNotes, isManagerRole, type CaseAccessSubject } from "./accessPolicy.js";
import { getSiteRulesText, isRoleAllowedMcp } from "./digestSchedulerService.js";
import { findSimilarCases, getDispatchClusters } from "./dispatchClusterService.js";
import { logAiCall } from "./llmRouterService.js";

const MAX_OUTPUT_BYTES = 24 * 1024;
const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

function sha256(val: string): string {
  return createHash("sha256").update(val).digest("hex");
}

function getAllowedHosts(): Set<string> {
  const hosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  const extra = (process.env.MCP_ALLOWED_HOSTS ?? "").split(",");
  for (const h of extra) {
    const cleaned = h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
    if (cleaned) hosts.add(cleaned);
  }
  return hosts;
}

function extractHostname(rawHost: string): string {
  const v = rawHost.trim().toLowerCase();
  if (v.startsWith("[")) {
    const end = v.indexOf("]");
    return end >= 0 ? v.slice(0, end + 1) : v;
  }
  return v.split(":")[0] ?? "";
}

export function isHostOriginAllowed(req: Request): boolean {
  const allowed = getAllowedHosts();
  const hostHeader = String(req.headers.host ?? "");
  if (hostHeader && !allowed.has(extractHostname(hostHeader))) return false;
  const originHeader = req.headers.origin;
  if (typeof originHeader === "string" && originHeader.trim()) {
    try {
      const originHost = new URL(originHeader).hostname.toLowerCase();
      if (!allowed.has(originHost)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export function authenticateMcpBearer(req: Request): ActorInfo {
  const auth = req.headers.authorization ?? "";
  if (!auth.startsWith("Bearer ")) {
    throw new AppError(401, "unauthorized", "缺少有效的 Authorization: Bearer Token");
  }
  const token = auth.slice(7).trim();
  if (!token) throw new AppError(401, "unauthorized", "空的 MCP Token");

  const tokenHash = sha256(token);
  const row = db
    .prepare(
      `SELECT id, user_id, expires_at, revoked_at FROM mcp_api_tokens WHERE token_hash = ?`,
    )
    .get(tokenHash) as { id: string; user_id: string; expires_at: string | null; revoked_at: string | null } | undefined;

  if (!row || row.revoked_at) {
    throw new AppError(401, "invalid_token", "MCP Token 無效或已撤銷");
  }
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    throw new AppError(401, "token_expired", "MCP Token 已過期");
  }

  const user = db
    .prepare("SELECT id, role, ui_profile, display_name, status FROM users WHERE id = ?")
    .get(row.user_id) as { id: string; role: string; ui_profile: string | null; display_name: string | null; status: string } | undefined;
  if (!user || user.status !== "active") {
    throw new AppError(401, "unauthorized", "Token 對應的使用者已停用");
  }

  db.prepare("UPDATE mcp_api_tokens SET last_used_at = ? WHERE id = ?").run(ts(), row.id);
  const actorInfo = actorInfoFromUserRow(user);
  if (!isRoleAllowedMcp(actorInfo.role)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
  }
  return actorInfo;
}

export function capToolPayload<T extends Record<string, unknown>>(
  payload: T,
  itemsKey?: keyof T,
): { payload: Record<string, unknown>; resultBytes: number; truncated: boolean } {
  const cloned: Record<string, unknown> = { ...payload };
  let serialized = JSON.stringify(cloned);
  let bytes = Buffer.byteLength(serialized, "utf8");
  if (bytes <= MAX_OUTPUT_BYTES) {
    return { payload: cloned, resultBytes: bytes, truncated: false };
  }

  if (itemsKey && Array.isArray(cloned[String(itemsKey)])) {
    const items = [...(cloned[String(itemsKey)] as unknown[])];
    while (items.length > 0) {
      items.pop();
      cloned[String(itemsKey)] = items;
      cloned.truncated = true;
      cloned.truncation_hint = "Use cursor or narrower filters";
      serialized = JSON.stringify(cloned);
      bytes = Buffer.byteLength(serialized, "utf8");
      if (bytes <= MAX_OUTPUT_BYTES) {
        return { payload: cloned, resultBytes: bytes, truncated: true };
      }
    }
  }

  const fallback = {
    truncated: true,
    truncation_hint: "Output exceeded 24 KB limit. Use cursor or narrower filters.",
  };
  return { payload: fallback, resultBytes: Buffer.byteLength(JSON.stringify(fallback), "utf8"), truncated: true };
}

function executeToolLogic(
  actorInfo: ActorInfo,
  toolName: string,
  args: Record<string, unknown>,
): { payload: Record<string, unknown>; resultBytes: number; truncated: boolean } {
  const today = taipeiToday();

  if (toolName === "list_cases") {
    const vis = buildCaseVisibilityWhere(actorInfo, "c");
    const limit = Math.min(Math.max(Number(args.limit ?? 25) || 25, 1), 50);
    const offset = Math.max(0, Number(args.cursor ? Number(Buffer.from(String(args.cursor), "base64").toString("utf8")) : 0) || 0);
    const conds: string[] = [`(${vis.sql})`];
    const params: Array<string | number> = [...vis.params];

    if (typeof args.status === "string" && args.status.trim()) {
      conds.push("c.status = ?");
      params.push(args.status.trim());
    }
    if (typeof args.trade_id === "string" && args.trade_id.trim()) {
      conds.push("c.trade_id = ?");
      params.push(args.trade_id.trim());
    }
    if (typeof args.contractor_party_id === "string" && args.contractor_party_id.trim()) {
      conds.push("c.contractor_party_id = ?");
      params.push(args.contractor_party_id.trim());
    }
    if (typeof args.priority === "string" && args.priority.trim()) {
      conds.push("c.priority = ?");
      params.push(args.priority.trim());
    }
    if (typeof args.location_id === "string" && args.location_id.trim()) {
      conds.push("EXISTS (SELECT 1 FROM case_locations cl2 WHERE cl2.case_id = c.id AND cl2.location_id = ?)");
      params.push(args.location_id.trim());
    }
    if (args.overdue_only === true) {
      conds.push(`c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? AND c.status IN (${OPEN_STATUSES_SQL})`);
      params.push(today);
    }
    if (typeof args.keyword === "string" && args.keyword.trim()) {
      const kw = `%${args.keyword.trim()}%`;
      conds.push("(c.case_no LIKE ? OR c.description LIKE ? OR COALESCE(c.location_detail, '') LIKE ?)");
      params.push(kw, kw, kw);
    }

    const rows = db
      .prepare(
        `SELECT c.id, c.case_no, c.status, c.priority, c.is_emergency, c.trade_id, c.symptom_id,
                c.due_date, c.responsible_engineer_id, u_eng.display_name AS responsible_engineer_name,
                c.entered_by, u_ent.display_name AS entered_by_name,
                c.contractor_party_id, c.location_detail, c.description, c.updated_at
         FROM cases c
         LEFT JOIN users u_ent ON u_ent.id = c.entered_by
         LEFT JOIN users u_eng ON u_eng.id = c.responsible_engineer_id
         WHERE ${conds.join(" AND ")}
         ORDER BY c.is_emergency DESC, c.updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit + 1, offset) as Array<Record<string, unknown>>;

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? Buffer.from(String(offset + limit)).toString("base64") : null;
    return capToolPayload({ items, next_cursor: nextCursor, count: items.length }, "items");
  }

  if (toolName === "get_case_detail") {
    const caseId = String(args.case_id ?? "").trim();
    if (!caseId) throw new AppError(422, "validation_failed", "case_id required");
    const c = db
      .prepare(
        `SELECT c.*, u_ent.display_name AS entered_by_name, u_eng.display_name AS responsible_engineer_name
         FROM cases c
         LEFT JOIN users u_ent ON u_ent.id = c.entered_by
         LEFT JOIN users u_eng ON u_eng.id = c.responsible_engineer_id
         WHERE c.id = ? OR c.case_no = ?`,
      )
      .get(caseId, caseId) as
      | (CaseAccessSubject & Record<string, unknown>)
      | undefined;
    if (!c) throw new AppError(404, "not_found", "找不到指定案件");
    assertCanViewCase(actorInfo, c);

    const internalOk = canViewInternalNotes(actorInfo);
    const updates = db
      .prepare(
        internalOk
          ? "SELECT id, body, visibility, entered_by, created_at FROM case_updates WHERE case_id = ? ORDER BY created_at DESC LIMIT 20"
          : "SELECT id, body, visibility, entered_by, created_at FROM case_updates WHERE case_id = ? AND visibility != 'internal' ORDER BY created_at DESC LIMIT 20",
      )
      .all(c.id);
    const reviews = internalOk
      ? db.prepare("SELECT id, reviewer_id, opinion, comment, visibility, created_at FROM case_reviews WHERE case_id = ? ORDER BY created_at DESC LIMIT 20").all(c.id)
      : [];
    const blockers = db
      .prepare("SELECT id, reason_category, blocked_by_party_id, expected_resume_date, ended_at, note FROM case_blockers WHERE case_id = ? ORDER BY started_at DESC LIMIT 10")
      .all(c.id);

    return capToolPayload({ case: c, updates, reviews, blockers });
  }

  if (toolName === "get_dispatch_clusters") {
    return capToolPayload(getDispatchClusters(actorInfo));
  }

  if (toolName === "find_similar_cases") {
    const res = findSimilarCases(actorInfo, {
      case_id: typeof args.case_id === "string" ? args.case_id : undefined,
      location_id: typeof args.location_id === "string" ? args.location_id : undefined,
      asset_tag: typeof args.asset_tag === "string" ? args.asset_tag : undefined,
      trade_id: typeof args.trade_id === "string" ? args.trade_id : undefined,
      description: typeof args.description === "string" ? args.description : undefined,
      limit: typeof args.limit === "number" ? args.limit : undefined,
    });
    return capToolPayload(res, "candidates");
  }

  if (toolName === "get_workload_summary") {
    if (actorInfo.role === "third_party" || actorInfo.role === "contractor") {
      throw new AppError(403, "forbidden", "此角色無權限查詢工作量統計");
    }
    const engWhere = isManagerRole(actorInfo) ? "1 = 1" : "c.responsible_engineer_id = ?";
    const engParams = isManagerRole(actorInfo) ? [] : [actorInfo.actor];
    const engineers = db
      .prepare(
        `SELECT c.responsible_engineer_id AS engineer_id, u.display_name,
                COUNT(*) AS open_cases,
                SUM(CASE WHEN c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? THEN 1 ELSE 0 END) AS overdue_cases,
                SUM(CASE WHEN c.is_emergency = 1 THEN 1 ELSE 0 END) AS emergency_cases
         FROM cases c
         LEFT JOIN users u ON u.id = c.responsible_engineer_id
         WHERE c.status IN (${OPEN_STATUSES_SQL}) AND c.responsible_engineer_id IS NOT NULL AND (${engWhere})
         GROUP BY c.responsible_engineer_id
         ORDER BY open_cases DESC`,
      )
      .all(today, ...engParams);

    const contractors = isManagerRole(actorInfo)
      ? db
          .prepare(
            `SELECT c.contractor_party_id, o.name AS contractor_name, c.trade_id,
                    COUNT(*) AS open_cases,
                    SUM(CASE WHEN c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? THEN 1 ELSE 0 END) AS overdue_cases
             FROM cases c
             LEFT JOIN project_parties pp ON pp.id = c.contractor_party_id
             LEFT JOIN organizations o ON o.id = pp.organization_id
             WHERE c.status IN (${OPEN_STATUSES_SQL}) AND c.contractor_party_id IS NOT NULL
             GROUP BY c.contractor_party_id, c.trade_id
             ORDER BY open_cases DESC`,
          )
          .all(today)
      : [];

    return capToolPayload({ engineers, contractors });
  }

  if (toolName === "search_locations") {
    const keyword = typeof args.keyword === "string" ? args.keyword.trim() : "";
    const limit = Math.min(Math.max(Number(args.limit ?? 25) || 25, 1), 50);
    const items = keyword
      ? db
          .prepare(
            `SELECT id, parent_id, drawing_code, name, aliases, location_type
             FROM locations
             WHERE name LIKE ? OR COALESCE(drawing_code, '') LIKE ? OR COALESCE(aliases, '') LIKE ?
             ORDER BY name LIMIT ?`,
          )
          .all(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, limit)
      : db
          .prepare("SELECT id, parent_id, drawing_code, name, aliases, location_type FROM locations ORDER BY name LIMIT ?")
          .all(limit);
    return capToolPayload({ items, count: items.length }, "items");
  }

  if (toolName === "list_handovers") {
    const isMgr = isManagerRole(actorInfo);
    const whereSql = isMgr
      ? "1 = 1"
      : "EXISTS (SELECT 1 FROM handover_assignees ha WHERE ha.handover_id = h.id AND ha.engineer_id = ?)";
    const params = isMgr ? [today, today] : [today, today, actorInfo.actor];
    const rows = db
      .prepare(
        `SELECT h.id, h.name, h.status, h.planned_date,
                COUNT(hc.case_id) AS total_cases,
                SUM(CASE WHEN c.status IN ('internally_closed', 'externally_closed') THEN 1 ELSE 0 END) AS closed_cases,
                SUM(CASE WHEN c.status IN (${OPEN_STATUSES_SQL}) THEN 1 ELSE 0 END) AS open_cases,
                SUM(CASE WHEN c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? AND c.status IN (${OPEN_STATUSES_SQL}) THEN 1 ELSE 0 END) AS overdue_cases,
                SUM(CASE WHEN EXISTS (SELECT 1 FROM case_blockers b WHERE b.case_id = c.id AND b.ended_at IS NULL) THEN 1 ELSE 0 END) AS blocked_cases,
                CAST(julianday(h.planned_date) - julianday(?) AS INTEGER) AS days_until_planned
         FROM handovers h
         LEFT JOIN handover_cases hc ON hc.handover_id = h.id AND hc.removed_at IS NULL
         LEFT JOIN cases c ON c.id = hc.case_id
         WHERE (${whereSql})
         GROUP BY h.id
         ORDER BY h.planned_date ASC
         LIMIT 50`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    const items = rows.map((r) => {
      const total = Number(r.total_cases ?? 0);
      const closed = Number(r.closed_cases ?? 0);
      return { ...r, readiness_pct: total > 0 ? Math.round((closed / total) * 100) : 100 };
    });
    return capToolPayload({ items, count: items.length }, "items");
  }

  if (toolName === "get_site_context_rules") {
    const tax = getActiveTaxonomy();
    return capToolPayload({
      site_rules_text: getSiteRulesText(),
      taxonomy: { trades: tax.trades, symptoms: tax.symptoms, causes: tax.causes },
    });
  }

  throw new AppError(404, "unknown_tool", `未知的 MCP 工具：${toolName}`);
}

export function runMcpToolPreview(
  actorInfo: ActorInfo,
  toolName: string,
  args: Record<string, unknown>,
) {
  const startMs = Date.now();
  try {
    const res = executeToolLogic(actorInfo, toolName, args);
    const latencyMs = Date.now() - startMs;
    logAiCall({
      actorId: actorInfo.actor,
      feature: "mcp_tool",
      provider: "mcp",
      toolName,
      argsHash: hashArgs(args),
      resultBytes: res.resultBytes,
      truncated: res.truncated,
      status: "ok",
      latencyMs,
    });
    return { ...res, latencyMs };
  } catch (err) {
    logAiCall({
      actorId: actorInfo.actor,
      feature: "mcp_tool",
      provider: "mcp",
      toolName,
      argsHash: hashArgs(args),
      status: err instanceof AppError && err.status === 403 ? "blocked" : "error",
      latencyMs: Date.now() - startMs,
      errorMessage: sanitizeErrorMessage(err),
    });
    throw err;
  }
}

export function getMcpCatalog() {
  return {
    endpoint: "/api/mcp",
    tools: [
      { name: "list_cases", description: "列出目前角色權限可見之案件（支援篩選與 cursor 分頁，硬上限 24 KB）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { status: "string?", trade_id: "string?", contractor_party_id: "string?", priority: "string?", location_id: "string?", overdue_only: "boolean?", keyword: "string?", limit: "number (1-50)", cursor: "string?" } },
      { name: "get_case_detail", description: "取得單一案件完整細節（依權限自動遮罩內部備註與審核紀錄）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { case_id: "string" } },
      { name: "get_dispatch_clusters", description: "主管限定：回傳待派工案件之區域、工種承攬商、疑似重複與急迫點交 4 組聚類", annotations: READ_ONLY_ANNOTATIONS, inputSchema: {} },
      { name: "find_similar_cases", description: "搜尋近 30 天內相似案件（OxMaint 分段相似度評分）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { case_id: "string?", location_id: "string?", asset_tag: "string?", trade_id: "string?", description: "string?", limit: "number?" } },
      { name: "get_workload_summary", description: "查詢工程師與承攬商未結案工作量摘要（依角色範圍隔離）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: {} },
      { name: "search_locations", description: "搜尋專案樓層／區域階層主檔與圖號別名", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { keyword: "string?", limit: "number?" } },
      { name: "list_handovers", description: "列出可見之點交批次就緒率、未結案／逾期／卡關數量與剩餘天數", annotations: READ_ONLY_ANNOTATIONS, inputSchema: {} },
      { name: "get_site_context_rules", description: "取得工地規則（ai_site_rules_text）與現行分類白名單（工種／現象／原因）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: {} },
    ],
    prompts: [
      {
        name: "triage_by_contractor_window",
        description: "依承攬商／工種與進場時段彙整所有未派工與未結案缺失，避免重複進場",
        arguments: [
          { name: "contractor_or_trade", description: "承攬商名稱或工種", required: true },
          { name: "date_window", description: "預計進場日期區間", required: true },
          { name: "target_floor", description: "目標樓層（選填）", required: false },
        ],
      },
      {
        name: "spatial_dispatch_plan",
        description: "依樓層／區域與巡檢動線規劃派工，並檢查工程師負荷",
        arguments: [{ name: "floor_or_area", description: "樓層或區域名稱", required: true }],
      },
      {
        name: "duplicate_and_risk_audit",
        description: "檢查高信心重複案件（>=85）與急迫點交卡關風險",
        arguments: [],
      },
    ],
  };
}

function buildMcpServerForActor(actorInfo: ActorInfo): McpServer {
  const server = new McpServer({ name: "engineering-workflow-mcp", version: "1.0.0" });

  const registerReadTool = (name: string, description: string, inputSchema: Record<string, z.ZodTypeAny>) => {
    server.registerTool(
      name,
      { description, inputSchema, annotations: { ...READ_ONLY_ANNOTATIONS } },
      async (rawArgs: Record<string, unknown>) => {
        try {
          const { payload } = runMcpToolPreview(actorInfo, name, rawArgs ?? {});
          return { content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
        } catch (err) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: JSON.stringify({ error: err instanceof AppError ? err.code : "tool_error", message: sanitizeErrorMessage(err) }) }],
          };
        }
      },
    );
  };

  registerReadTool("list_cases", "List visible engineering cases with filters, cursor pagination, and 24 KB cap", {
    status: z.string().optional(),
    trade_id: z.string().optional(),
    contractor_party_id: z.string().optional(),
    priority: z.string().optional(),
    location_id: z.string().optional(),
    overdue_only: z.boolean().optional(),
    keyword: z.string().optional(),
    limit: z.number().int().min(1).max(50).optional(),
    cursor: z.string().optional(),
  });
  registerReadTool("get_case_detail", "Get detailed view of a single visible case (internal notes stripped for restricted roles)", {
    case_id: z.string(),
  });
  registerReadTool("get_dispatch_clusters", "Manager-only: pending dispatch clusters by location, contractor/trade, duplicate suspects, and urgent handover", {});
  registerReadTool("find_similar_cases", "Find similar cases in the last 30 days using OxMaint confidence bands", {
    case_id: z.string().optional(),
    location_id: z.string().optional(),
    asset_tag: z.string().optional(),
    trade_id: z.string().optional(),
    description: z.string().optional(),
    limit: z.number().int().min(1).max(25).optional(),
  });
  registerReadTool("get_workload_summary", "Get open and overdue workload summary for engineers and contractors (RBAC scoped)", {});
  registerReadTool("search_locations", "Search project floor/zone locations, drawing codes, and aliases", {
    keyword: z.string().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  });
  registerReadTool("list_handovers", "List visible handover batches with readiness %, open/overdue/blocked counts, and days remaining", {});
  registerReadTool("get_site_context_rules", "Get active site context rules (ai_site_rules_text) and active taxonomy labels", {});

  server.registerPrompt(
    "triage_by_contractor_window",
    {
      description: "Group open/unassigned defects for a contractor or trade within a mobilization window.",
      argsSchema: {
        contractor_or_trade: z.string(),
        date_window: z.string(),
        target_floor: z.string().optional(),
      },
    },
    ({ contractor_or_trade, date_window, target_floor }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Call get_site_context_rules, get_dispatch_clusters, and list_cases to group all open/unassigned defects for "${contractor_or_trade}" during "${date_window}"${target_floor ? ` on floor "${target_floor}"` : ""} so we avoid repeat mobilization.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "spatial_dispatch_plan",
    {
      description: "Plan spatial dispatch order for a floor/area considering engineer workload.",
      argsSchema: { floor_or_area: z.string() },
    },
    ({ floor_or_area }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Call search_locations for "${floor_or_area}", get_dispatch_clusters, and get_workload_summary to propose a walking-order dispatch plan balanced by engineer workload.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "duplicate_and_risk_audit",
    { description: "Audit high-confidence duplicate suspects (>=85) and urgent handover blockers." },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "Call get_dispatch_clusters and list_handovers to highlight high-confidence duplicate suspects (score >= 85) and urgent handover blockers or overdue items.",
          },
        },
      ],
    }),
  );

  return server;
}

export async function handleStatelessMcpRequest(req: Request, res: Response, actorInfo: ActorInfo): Promise<void> {
  const server = buildMcpServerForActor(actorInfo);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

export function listMcpTokens(actorInfo: ActorInfo) {
  if (!isRoleAllowedMcp(actorInfo.role)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP Token");
  }
  const sql = isManagerRole(actorInfo) && actorInfo.role === "admin"
    ? `SELECT t.id, t.user_id, u.display_name AS user_name, t.name, t.last_used_at, t.expires_at, t.revoked_at, t.created_at
       FROM mcp_api_tokens t LEFT JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC`
    : `SELECT t.id, t.user_id, u.display_name AS user_name, t.name, t.last_used_at, t.expires_at, t.revoked_at, t.created_at
       FROM mcp_api_tokens t LEFT JOIN users u ON u.id = t.user_id WHERE t.user_id = ? ORDER BY t.created_at DESC`;
  return isManagerRole(actorInfo) && actorInfo.role === "admin"
    ? db.prepare(sql).all()
    : db.prepare(sql).all(actorInfo.actor);
}

export function createMcpToken(actorInfo: ActorInfo, input: { name?: string; expires_in_days?: number }) {
  if (!isRoleAllowedMcp(actorInfo.role)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放自助建立 MCP Token");
  }
  const name = String(input.name ?? "").trim();
  if (!name || name.length > 80) throw new AppError(422, "validation_failed", "Token 名稱須為 1–80 字元");
  const plaintext = `mcp_pat_${randomBytes(24).toString("hex")}`;
  const id = `mcpt_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const now = ts();
  let expiresAt: string | null = null;
  if (input.expires_in_days !== undefined && input.expires_in_days > 0) {
    const days = Math.min(Math.floor(input.expires_in_days), 365);
    expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  }
  db.prepare(
    `INSERT INTO mcp_api_tokens (id, user_id, name, token_hash, last_used_at, expires_at, revoked_at, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, NULL, ?)`,
  ).run(id, actorInfo.actor, name, sha256(plaintext), expiresAt, now);
  audit(actorInfo.actor, "mcp_api_token", id, "created", null, name, null);
  return {
    token: plaintext,
    meta: { id, user_id: actorInfo.actor, name, last_used_at: null, expires_at: expiresAt, revoked_at: null, created_at: now },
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
              l.tool_name, l.args_hash, l.result_bytes, l.truncated, l.status, l.latency_ms,
              l.prompt_tokens, l.completion_tokens, l.error_message, l.created_at
       FROM ai_call_logs l
       LEFT JOIN users u ON u.id = l.actor_id
       WHERE ${where}
       ORDER BY l.created_at DESC, l.rowid DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);
  return { data, total };
}

export function isOverdueHelper(status: string, dueDate: string | null): boolean {
  return Boolean(dueDate && isOverdueEligibleStatus(status) && dueDate.slice(0, 10) < taipeiToday());
}
