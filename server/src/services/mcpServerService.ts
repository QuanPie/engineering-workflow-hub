import type { Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import type { ActorInfo } from "../auth.js";
import { db } from "../db.js";
import { taipeiToday } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { hashArgs, sanitizeErrorMessage } from "../lib/aiSafety.js";
import { OPEN_STATUSES_SQL, isOverdueEligibleStatus } from "../lib/caseStatuses.js";
import { getActiveTaxonomy } from "../lib/taxonomy.js";
import { buildCaseVisibilityWhere, isManagerRole } from "./accessPolicy.js";
import { listSkillsForMcp } from "./aiSkillService.js";
import { isRoleAllowedMcp } from "./digestSchedulerService.js";
import { findSimilarCases, getDispatchClusters } from "./dispatchClusterService.js";
import { logAiCall } from "./llmRouterService.js";
import { loadCaseDetailForMcp, MAX_MCP_OUTPUT_BYTES } from "./mcpCaseCardService.js";
import {
  executeProposalTool,
  getMcpProposalCatalogItems,
  registerMcpProposalTools,
  WRITE_PROPOSAL_TOOL_NAMES,
} from "./mcpProposalService.js";
import type { McpAuthContext } from "./mcpTokenService.js";

export {
  ALLOWED_MCP_SCOPES,
  authenticateMcpBearer,
  createMcpToken,
  getAiCallLogSummary,
  listAiCallLogs,
  listMcpTokens,
  parseTokenScopes,
  parseUtcTimestampMs,
  revokeMcpToken,
  sha256,
  type AiCallLogSummary,
  type McpAuthContext,
} from "./mcpTokenService.js";

const MAX_OUTPUT_BYTES = MAX_MCP_OUTPUT_BYTES;

function computeDaysUntilPlanned(plannedDate: string | null, today: string): number | null {
  if (!plannedDate) return null;
  const target = String(plannedDate).slice(0, 10);
  const diffMs = new Date(`${target}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime();
  return Number.isNaN(diffMs) ? null : Math.round(diffMs / 86_400_000);
}
const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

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
  const hostHeader = String(req.headers.host ?? "").trim();
  if (!hostHeader || !allowed.has(extractHostname(hostHeader))) return false;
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
    const detailLevel = args.detail_level === "standard" ? "standard" : "compact";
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
    if (typeof args.entered_by === "string" && args.entered_by.trim()) {
      conds.push("c.entered_by = ?");
      params.push(args.entered_by.trim());
    }
    if (typeof args.responsible_engineer_id === "string" && args.responsible_engineer_id.trim()) {
      conds.push("c.responsible_engineer_id = ?");
      params.push(args.responsible_engineer_id.trim());
    }
    if (typeof args.updated_since === "string" && args.updated_since.trim()) {
      conds.push("c.updated_at >= ?");
      params.push(args.updated_since.trim());
    }
    if (typeof args.due_before === "string" && args.due_before.trim()) {
      conds.push("c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) <= ?");
      params.push(args.due_before.trim().slice(0, 10));
    }
    if (args.has_active_blocker === true) {
      conds.push("EXISTS (SELECT 1 FROM case_blockers b WHERE b.case_id = c.id AND b.ended_at IS NULL)");
    } else if (args.has_active_blocker === false) {
      conds.push("NOT EXISTS (SELECT 1 FROM case_blockers b WHERE b.case_id = c.id AND b.ended_at IS NULL)");
    }
    if (args.overdue_only === true) {
      conds.push(`c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? AND c.status IN (${OPEN_STATUSES_SQL})`);
      params.push(today);
    }
    if (typeof args.keyword === "string" && args.keyword.trim()) {
      const kw = `%${args.keyword.trim()}%`;
      conds.push("(LOWER(c.case_no) LIKE LOWER(?) OR LOWER(c.description) LIKE LOWER(?) OR LOWER(COALESCE(c.location_detail, '')) LIKE LOWER(?))");
      params.push(kw, kw, kw);
    }

    const whereSql = conds.join(" AND ");
    const totalCount = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM cases c WHERE ${whereSql}`).get(...params) as { cnt: number }
    ).cnt;

    const rows = db
      .prepare(
        `SELECT c.id, c.case_no, c.status, c.priority, c.is_emergency, c.trade_id, c.symptom_id,
                c.due_date, c.responsible_engineer_id, u_eng.display_name AS responsible_engineer_name,
                c.entered_by, u_ent.display_name AS entered_by_name,
                c.contractor_party_id, c.location_detail, c.description, c.updated_at
         FROM cases c
         LEFT JOIN users u_ent ON u_ent.id = c.entered_by
         LEFT JOIN users u_eng ON u_eng.id = c.responsible_engineer_id
         WHERE ${whereSql}
         ORDER BY c.is_emergency DESC, c.updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit + 1, offset) as Array<Record<string, unknown>>;

    const hasMore = rows.length > limit;
    const rawItems = hasMore ? rows.slice(0, limit) : rows;
    const items =
      detailLevel === "compact"
        ? rawItems.map(({ symptom_id: _s, ...rest }) => ({
            ...rest,
            description:
              typeof rest.description === "string" && rest.description.length > 100
                ? `${rest.description.slice(0, 100)}...`
                : rest.description,
          }))
        : rawItems;
    const nextCursor = hasMore ? Buffer.from(String(offset + limit)).toString("base64") : null;
    return capToolPayload(
      { items, total_count: totalCount, detail_level: detailLevel, next_cursor: nextCursor, count: items.length },
      "items",
    );
  }

  if (toolName === "get_case_detail") {
    const caseId = String(args.case_id ?? "").trim();
    if (!caseId) throw new AppError(422, "validation_failed", "case_id required");
    const include = Array.isArray(args.include)
      ? args.include.filter((v): v is string => typeof v === "string")
      : undefined;
    return loadCaseDetailForMcp(actorInfo, caseId, include);
  }

  if (toolName === "list_contractors") {
    const vis = buildCaseVisibilityWhere(actorInfo, "c");
    const limit = Math.min(Math.max(Number(args.limit ?? 25) || 25, 1), 50);
    const conds: string[] = ["pp.party_role = 'contractor'"];
    const whereParams: Array<string | number> = [];

    if (typeof args.keyword === "string" && args.keyword.trim()) {
      conds.push("LOWER(COALESCE(o.name, '')) LIKE LOWER(?)");
      whereParams.push(`%${args.keyword.trim()}%`);
    }
    if (typeof args.trade_id === "string" && args.trade_id.trim()) {
      conds.push("pp.default_trade_id = ?");
      whereParams.push(args.trade_id.trim());
    }

    const items = db
      .prepare(
        `SELECT pp.id AS contractor_party_id, o.name AS organization_name,
                pp.default_trade_id, pp.default_engineer_id,
                SUM(CASE WHEN c.id IS NOT NULL AND c.status IN (${OPEN_STATUSES_SQL}) THEN 1 ELSE 0 END) AS open_cases_count,
                SUM(CASE WHEN c.id IS NOT NULL AND c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? AND c.status IN (${OPEN_STATUSES_SQL}) THEN 1 ELSE 0 END) AS overdue_cases_count
         FROM project_parties pp
         LEFT JOIN organizations o ON o.id = pp.organization_id
         LEFT JOIN cases c ON c.contractor_party_id = pp.id AND (${vis.sql})
         WHERE ${conds.join(" AND ")}
         GROUP BY pp.id, o.name, pp.default_trade_id, pp.default_engineer_id
         ORDER BY open_cases_count DESC, o.name ASC
         LIMIT ?`,
      )
      .all(today, ...vis.params, ...whereParams, limit) as Array<Record<string, unknown>>;
    return capToolPayload({ items, count: items.length }, "items");
  }

  if (toolName === "list_active_blockers") {
    const vis = buildCaseVisibilityWhere(actorInfo, "c");
    const limit = Math.min(Math.max(Number(args.limit ?? 25) || 25, 1), 50);
    const conds: string[] = ["b.ended_at IS NULL", `(${vis.sql})`];
    const params: Array<string | number> = [...vis.params];

    if (typeof args.reason_category === "string" && args.reason_category.trim()) {
      conds.push("b.reason_category = ?");
      params.push(args.reason_category.trim());
    }
    if (typeof args.blocked_by_party_id === "string" && args.blocked_by_party_id.trim()) {
      conds.push("b.blocked_by_party_id = ?");
      params.push(args.blocked_by_party_id.trim());
    }
    if (args.overdue_resume_only === true) {
      conds.push("b.expected_resume_date IS NOT NULL AND substr(b.expected_resume_date, 1, 10) < ?");
      params.push(today);
    }

    const items = db
      .prepare(
        `SELECT b.case_id, c.case_no, c.location_detail, b.reason_category,
                b.blocked_by_party_id, o.name AS blocked_by_org_name,
                b.started_at, b.expected_resume_date, b.note
         FROM case_blockers b
         JOIN cases c ON c.id = b.case_id
         LEFT JOIN project_parties pp ON pp.id = b.blocked_by_party_id
         LEFT JOIN organizations o ON o.id = pp.organization_id
         WHERE ${conds.join(" AND ")}
         ORDER BY b.expected_resume_date ASC, b.started_at DESC
         LIMIT ?`,
      )
      .all(...params, limit) as Array<Record<string, unknown>>;
    return capToolPayload({ items, count: items.length }, "items");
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
         GROUP BY c.responsible_engineer_id, u.display_name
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
             GROUP BY c.contractor_party_id, o.name, c.trade_id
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
             WHERE LOWER(name) LIKE LOWER(?) OR LOWER(COALESCE(drawing_code, '')) LIKE LOWER(?) OR LOWER(COALESCE(aliases, '')) LIKE LOWER(?)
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
    const params = isMgr ? [today] : [today, actorInfo.actor];
    const rows = db
      .prepare(
        `SELECT h.id, h.name, h.status, h.planned_date,
                COUNT(hc.case_id) AS total_cases,
                SUM(CASE WHEN c.status IN ('internally_closed', 'externally_closed') THEN 1 ELSE 0 END) AS closed_cases,
                SUM(CASE WHEN c.status IN (${OPEN_STATUSES_SQL}) THEN 1 ELSE 0 END) AS open_cases,
                SUM(CASE WHEN c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? AND c.status IN (${OPEN_STATUSES_SQL}) THEN 1 ELSE 0 END) AS overdue_cases,
                SUM(CASE WHEN EXISTS (SELECT 1 FROM case_blockers b WHERE b.case_id = c.id AND b.ended_at IS NULL) THEN 1 ELSE 0 END) AS blocked_cases
         FROM handovers h
         LEFT JOIN handover_cases hc ON hc.handover_id = h.id AND hc.removed_at IS NULL
         LEFT JOIN cases c ON c.id = hc.case_id
         WHERE (${whereSql})
         GROUP BY h.id, h.name, h.status, h.planned_date
         ORDER BY h.planned_date ASC
         LIMIT 50`,
      )
      .all(...params) as Array<Record<string, unknown>>;

    const items = rows.map((r) => {
      const total = Number(r.total_cases ?? 0);
      const closed = Number(r.closed_cases ?? 0);
      const daysUntil = computeDaysUntilPlanned(typeof r.planned_date === "string" ? r.planned_date : null, today);
      return { ...r, days_until_planned: daysUntil, readiness_pct: total > 0 ? Math.round((closed / total) * 100) : 100 };
    });
    return capToolPayload({ items, count: items.length }, "items");
  }

  if (toolName === "get_site_context_rules") {
    const tax = getActiveTaxonomy();
    const skillResult = listSkillsForMcp({
      scope: typeof args.scope === "string" ? args.scope : "mcp",
      trade_id: typeof args.trade_id === "string" ? args.trade_id : null,
      skill_ids: Array.isArray(args.skill_ids) ? args.skill_ids.filter((id): id is string => typeof id === "string") : undefined,
      include_content: Boolean(args.include_content),
      limit: args.limit !== undefined ? Number(args.limit) : undefined,
      offset: args.offset !== undefined ? Number(args.offset) : undefined,
    });
    return capToolPayload(
      {
        ...skillResult,
        taxonomy: { trades: tax.trades, symptoms: tax.symptoms, causes: tax.causes },
      },
      "skills",
    );
  }

  throw new AppError(404, "unknown_tool", `未知的 MCP 工具：${toolName}`);
}

export function runMcpToolPreview(
  actorInfo: ActorInfo,
  toolName: string,
  args: Record<string, unknown>,
  opts?: { tokenId?: string | null; scopes?: Set<string> },
) {
  const startMs = Date.now();
  try {
    if (!isRoleAllowedMcp(actorInfo)) {
      throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
    }
    const isWriteTool = WRITE_PROPOSAL_TOOL_NAMES.has(toolName);
    if (isWriteTool) {
      if (opts?.scopes && !opts.scopes.has("write:drafts")) {
        throw new AppError(403, "insufficient_scope", "此 Token 缺少 write:drafts 權限範圍");
      }
    } else if (opts?.scopes && !opts.scopes.has("read")) {
      throw new AppError(403, "insufficient_scope", "此 Token 缺少 read 權限範圍");
    }
    const res = isWriteTool
      ? executeProposalTool(actorInfo, opts?.tokenId ?? null, toolName, args)
      : executeToolLogic(actorInfo, toolName, args);
    const latencyMs = Date.now() - startMs;
    logAiCall({
      actorId: actorInfo.actor,
      feature: "mcp_tool",
      provider: "mcp",
      toolName,
      tokenId: opts?.tokenId ?? null,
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
      tokenId: opts?.tokenId ?? null,
      argsHash: hashArgs(args),
      status: err instanceof AppError && err.status === 403 ? "blocked" : "error",
      latencyMs: Date.now() - startMs,
      errorMessage: sanitizeErrorMessage(err),
    });
    throw err;
  }
}

export function getMcpCatalog(actorInfo?: ActorInfo, scopes?: Set<string>) {
  const isMgr = !actorInfo || isManagerRole(actorInfo);
  const canRead = !scopes || scopes.has("read");
  const allTools = [
    { name: "list_cases", description: "列出目前角色權限可見之案件（支援 compact/standard 模式、total_count 與篩選分頁）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { status: "string?", trade_id: "string?", contractor_party_id: "string?", priority: "string?", location_id: "string?", entered_by: "string?", responsible_engineer_id: "string?", updated_since: "string?", due_before: "string?", has_active_blocker: "boolean?", overdue_only: "boolean?", keyword: "string?", detail_level: "string? ('compact'|'standard')", limit: "number (1-50)", cursor: "string?" } },
    { name: "get_case_detail", description: "依卡片粒度取得單一案件細節（預設 summary；支援 include: updates/reviews/blockers/timeline/evidences/handovers/relations/all）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { case_id: "string", include: "string[]?" } },
    { name: "list_contractors", description: "列出專案承攬商主檔與目前可見之未結案／逾期案件統計", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { keyword: "string?", trade_id: "string?", limit: "number? (1-50)" } },
    { name: "list_active_blockers", description: "列出目前可見案件之進行中卡關項目（ended_at IS NULL）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { reason_category: "string?", blocked_by_party_id: "string?", overdue_resume_only: "boolean?", limit: "number? (1-50)" } },
    { name: "get_dispatch_clusters", description: "主管限定：回傳待派工案件之區域、工種承攬商、疑似重複與急迫點交 4 組聚類", annotations: READ_ONLY_ANNOTATIONS, inputSchema: {}, managerOnly: true },
    { name: "find_similar_cases", description: "搜尋近 30 天內相似案件（OxMaint 分段相似度評分）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { case_id: "string?", location_id: "string?", asset_tag: "string?", trade_id: "string?", description: "string?", limit: "number?" } },
    { name: "get_workload_summary", description: "查詢工程師與承攬商未結案工作量摘要（依角色範圍隔離）", annotations: READ_ONLY_ANNOTATIONS, inputSchema: {} },
    { name: "search_locations", description: "搜尋專案樓層／區域階層主檔與圖號別名", annotations: READ_ONLY_ANNOTATIONS, inputSchema: { keyword: "string?", limit: "number?" } },
    { name: "list_handovers", description: "列出可見之點交批次就緒率、未結案／逾期／卡關數量與剩餘天數", annotations: READ_ONLY_ANNOTATIONS, inputSchema: {} },
    {
      name: "get_site_context_rules",
      description: "取得工地技能目錄／內容（2 層漸進揭露）與現行分類白名單（工種／現象／原因）",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        scope: "string? ('all'|'photo_prefill'|'case_field_assist'|'mcp')",
        trade_id: "string?",
        skill_ids: "string[]?",
        include_content: "boolean?",
        limit: "number? (1-50)",
        offset: "number?",
      },
    },
  ];
  const allPrompts = [
    {
      name: "triage_by_contractor_window",
      description: "依承攬商／工種與進場時段彙整所有未派工與未結案缺失，避免重複進場",
      arguments: [
        { name: "contractor_or_trade", description: "承攬商名稱或工種", required: true },
        { name: "date_window", description: "預計進場日期區間", required: true },
        { name: "target_floor", description: "目標樓層（選填）", required: false },
      ],
    },
    { name: "spatial_dispatch_plan", description: "依樓層／區域與巡檢動線規劃派工，並檢查工程師負荷", arguments: [{ name: "floor_or_area", description: "樓層或區域名稱", required: true }] },
    { name: "duplicate_and_risk_audit", description: "檢查高信心重複案件（>=85）與急迫點交卡關風險", arguments: [], managerOnly: true },
  ];
  const readTools = canRead ? allTools.filter((t) => !t.managerOnly || isMgr).map(({ managerOnly: _m, ...rest }) => rest) : [];
  const writeTools = getMcpProposalCatalogItems(actorInfo, scopes);
  return {
    endpoint: "/api/mcp",
    tools: [...readTools, ...writeTools],
    prompts: allPrompts.filter((p) => !p.managerOnly || isMgr).map(({ managerOnly: _m, ...rest }) => rest),
  };
}

function buildMcpServerForActor(actorInfo: ActorInfo, scopes: Set<string>, tokenId: string | null): McpServer {
  const server = new McpServer({ name: "engineering-workflow-mcp", version: "1.0.0" });
  const isMgr = isManagerRole(actorInfo);
  const canRead = scopes.has("read");

  const registerReadTool = (name: string, description: string, inputSchema: Record<string, z.ZodTypeAny>) => {
    server.registerTool(
      name,
      { description, inputSchema, annotations: { ...READ_ONLY_ANNOTATIONS } },
      async (rawArgs: Record<string, unknown>) => {
        try {
          const { payload } = runMcpToolPreview(actorInfo, name, rawArgs ?? {}, { tokenId, scopes });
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

  if (canRead) {
    registerReadTool("list_cases", "List visible engineering cases with filters, compact/standard projection, total_count, and cursor pagination", {
      status: z.string().optional(),
      trade_id: z.string().optional(),
      contractor_party_id: z.string().optional(),
      priority: z.string().optional(),
      location_id: z.string().optional(),
      entered_by: z.string().optional(),
      responsible_engineer_id: z.string().optional(),
      updated_since: z.string().optional(),
      due_before: z.string().optional(),
      has_active_blocker: z.boolean().optional(),
      overdue_only: z.boolean().optional(),
      keyword: z.string().optional(),
      detail_level: z.enum(["compact", "standard"]).optional(),
      limit: z.number().int().min(1).max(50).optional(),
      cursor: z.string().optional(),
    });
    registerReadTool("get_case_detail", "Get card-granular view of a single visible case (defaults to summary card)", {
      case_id: z.string(),
      include: z.array(z.enum(["summary", "updates", "reviews", "blockers", "timeline", "evidences", "handovers", "relations", "all"])).optional(),
    });
    registerReadTool("list_contractors", "List project contractors with visible open and overdue case counts", {
      keyword: z.string().optional(),
      trade_id: z.string().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    });
    registerReadTool("list_active_blockers", "List active blockers (ended_at IS NULL) across visible cases", {
      reason_category: z.string().optional(),
      blocked_by_party_id: z.string().optional(),
      overdue_resume_only: z.boolean().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    });
    if (isMgr) {
      registerReadTool("get_dispatch_clusters", "Manager-only: pending dispatch clusters by location, contractor/trade, duplicate suspects, and urgent handover", {});
    }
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
    registerReadTool("get_site_context_rules", "Get site AI skills (2-layer: index by default, content on demand) and active taxonomy labels", {
      scope: z.enum(["all", "photo_prefill", "case_field_assist", "mcp"]).optional(),
      trade_id: z.string().optional(),
      skill_ids: z.array(z.string()).optional(),
      include_content: z.boolean().optional(),
      limit: z.number().int().min(1).max(50).optional(),
      offset: z.number().int().min(0).optional(),
    });
  }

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
            text: `Call get_site_context_rules${isMgr ? ", get_dispatch_clusters," : ""} and list_cases to group all open/unassigned defects for "${contractor_or_trade}" during "${date_window}"${target_floor ? ` on floor "${target_floor}"` : ""} so we avoid repeat mobilization.`,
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
            text: `Call search_locations for "${floor_or_area}"${isMgr ? ", get_dispatch_clusters," : ""} and get_workload_summary to propose a walking-order dispatch plan balanced by engineer workload.`,
          },
        },
      ],
    }),
  );

  if (isMgr) {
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
  }

  registerMcpProposalTools(server, actorInfo, scopes, tokenId, (name, rawArgs) =>
    runMcpToolPreview(actorInfo, name, rawArgs, { tokenId, scopes }),
  );

  return server;
}

export async function handleStatelessMcpRequest(req: Request, res: Response, authCtx: McpAuthContext): Promise<void> {
  const server = buildMcpServerForActor(authCtx.actorInfo, authCtx.scopes, authCtx.tokenId);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

export function isOverdueHelper(status: string, dueDate: string | null): boolean {
  return Boolean(dueDate && isOverdueEligibleStatus(status) && dueDate.slice(0, 10) < taipeiToday());
}
