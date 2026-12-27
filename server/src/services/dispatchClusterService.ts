import type { ActorInfo } from "../auth.js";
import { db } from "../db.js";
import { taipeiToday } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { OPEN_STATUSES_SQL, isOverdueEligibleStatus } from "../lib/caseStatuses.js";
import { assertCanViewCase, buildCaseVisibilityWhere, isManagerRole, type CaseAccessSubject } from "./accessPolicy.js";

export interface DuplicateCandidate {
  case_id: string;
  case_no: string;
  score: number;
  band: "high" | "review" | "low";
  reasons: string[];
  status: string;
  location_detail: string | null;
  trade_id: string | null;
  description: string;
}

interface CaseClusterRow {
  id: string;
  case_no: string;
  status: string;
  priority: string;
  is_emergency: number;
  due_date: string | null;
  trade_id: string | null;
  symptom_id: string | null;
  asset_tag: string | null;
  contractor_party_id: string | null;
  contractor_name: string | null;
  location_detail: string | null;
  description: string;
  created_at: string;
  primary_location_id: string | null;
  primary_location_name: string | null;
  primary_parent_id: string | null;
}

const STOP_TOKENS = new Set(["的", "了", "有", "在", "是", "及", "與", "或", "請", "需", "處", "區", "the", "and", "for", "with"]);

function extractKeywords(text: string): Set<string> {
  const cleaned = text.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ");
  const out = new Set<string>();
  for (const tok of cleaned.split(/\s+/)) {
    if (tok.length >= 2 && !STOP_TOKENS.has(tok)) out.add(tok);
  }
  const cjk = text.replace(/[^\p{Script=Han}]/gu, "");
  for (let i = 0; i < cjk.length - 1; i += 1) {
    const bg = cjk.slice(i, i + 2);
    if (!STOP_TOKENS.has(bg)) out.add(bg);
  }
  return out;
}

export function scoreDuplicatePair(
  a: { location_id?: string | null; parent_id?: string | null; asset_tag?: string | null; trade_id?: string | null; description?: string | null },
  b: { location_id?: string | null; parent_id?: string | null; asset_tag?: string | null; trade_id?: string | null; description?: string | null },
): { score: number; band: "high" | "review" | "low"; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (a.location_id && b.location_id && a.location_id === b.location_id) {
    score += 45;
    reasons.push("同區域");
  } else if (a.parent_id && b.parent_id && a.parent_id === b.parent_id) {
    score += 20;
    reasons.push("同樓層");
  }

  if (a.asset_tag && b.asset_tag && a.asset_tag.trim().toLowerCase() === b.asset_tag.trim().toLowerCase()) {
    score += 40;
    reasons.push("同設備標籤");
  }

  if (a.trade_id && b.trade_id && a.trade_id === b.trade_id) {
    score += 20;
    reasons.push("同工種");
  }

  if (a.description && b.description) {
    const ka = extractKeywords(a.description);
    const kb = extractKeywords(b.description);
    let overlap = 0;
    for (const k of ka) {
      if (kb.has(k)) overlap += 1;
      if (overlap >= 2) break;
    }
    if (overlap >= 2 || (ka.size > 0 && kb.size > 0 && overlap >= 1 && Math.min(ka.size, kb.size) <= 2)) {
      score += 15;
      reasons.push("描述關鍵字重疊");
    }
  }

  const band: "high" | "review" | "low" = score >= 85 ? "high" : score >= 60 ? "review" : "low";
  return { score, band, reasons };
}

function loadRecentClusterRows(actorInfo: ActorInfo, days = 30): CaseClusterRow[] {
  const vis = buildCaseVisibilityWhere(actorInfo, "c");
  const cutoffIso = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace("T", " ");
  return db
    .prepare(
      `SELECT
         c.id, c.case_no, c.status, c.priority, c.is_emergency, c.due_date,
         c.trade_id, c.symptom_id, c.asset_tag, c.contractor_party_id,
         o.name AS contractor_name,
         c.location_detail, c.description, c.created_at,
         l.id AS primary_location_id, l.name AS primary_location_name, l.parent_id AS primary_parent_id
       FROM cases c
       LEFT JOIN project_parties pp ON pp.id = c.contractor_party_id
       LEFT JOIN organizations o ON o.id = pp.organization_id
       LEFT JOIN case_locations cl ON cl.case_id = c.id AND cl.is_primary = 1
       LEFT JOIN locations l ON l.id = cl.location_id
       WHERE (${vis.sql})
         AND c.status NOT IN ('merged', 'voided')
         AND c.created_at >= ?
       ORDER BY c.created_at DESC
       LIMIT 300`,
    )
    .all(...vis.params, cutoffIso) as unknown as CaseClusterRow[];
}

export function findSimilarCases(
  actorInfo: ActorInfo,
  input: { case_id?: string; location_id?: string | null; asset_tag?: string | null; trade_id?: string | null; description?: string | null; limit?: number },
): { candidates: DuplicateCandidate[]; volume_escalation: boolean } {
  const limit = Math.min(Math.max(Number(input.limit ?? 10) || 10, 1), 25);
  let target = {
    location_id: input.location_id ?? null,
    parent_id: null as string | null,
    asset_tag: input.asset_tag ?? null,
    trade_id: input.trade_id ?? null,
    description: input.description ?? null,
  };

  let resolvedCaseId: string | null = null;
  if (input.case_id) {
    const row = db
      .prepare(
        `SELECT c.id, c.status, c.visibility, c.responsible_engineer_id, c.contractor_user_id, c.entered_by,
                c.asset_tag, c.trade_id, c.description, l.id AS location_id, l.parent_id
         FROM cases c
         LEFT JOIN case_locations cl ON cl.case_id = c.id AND cl.is_primary = 1
         LEFT JOIN locations l ON l.id = cl.location_id
         WHERE c.id = ? OR c.case_no = ?`,
      )
      .get(input.case_id, input.case_id) as
      | (CaseAccessSubject & { asset_tag: string | null; trade_id: string | null; description: string; location_id: string | null; parent_id: string | null })
      | undefined;
    if (!row) throw new AppError(404, "not_found", "找不到指定案件");
    assertCanViewCase(actorInfo, row);
    resolvedCaseId = row.id;
    target = {
      location_id: target.location_id ?? row.location_id,
      parent_id: row.parent_id,
      asset_tag: target.asset_tag ?? row.asset_tag,
      trade_id: target.trade_id ?? row.trade_id,
      description: target.description ?? row.description,
    };
  } else if (target.location_id) {
    const loc = db.prepare("SELECT parent_id FROM locations WHERE id = ?").get(target.location_id) as { parent_id: string | null } | undefined;
    target.parent_id = loc?.parent_id ?? null;
  }

  const recent = loadRecentClusterRows(actorInfo, 30);
  const candidates: DuplicateCandidate[] = [];
  for (const r of recent) {
    if (resolvedCaseId && r.id === resolvedCaseId) continue;
    const scored = scoreDuplicatePair(target, {
      location_id: r.primary_location_id,
      parent_id: r.primary_parent_id,
      asset_tag: r.asset_tag,
      trade_id: r.trade_id,
      description: r.description,
    });
    if (scored.score >= 60) {
      candidates.push({
        case_id: r.id,
        case_no: r.case_no,
        score: scored.score,
        band: scored.band,
        reasons: scored.reasons,
        status: r.status,
        location_detail: r.primary_location_name ?? r.location_detail,
        trade_id: r.trade_id,
        description: r.description.slice(0, 140),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return { candidates: candidates.slice(0, limit), volume_escalation: candidates.length >= 3 };
}

export function getDispatchClusters(actorInfo: ActorInfo) {
  if (!isManagerRole(actorInfo)) {
    throw new AppError(403, "forbidden", "僅主管或管理員可檢視派工聚類");
  }

  const today = taipeiToday();
  const pending = db
    .prepare(
      `SELECT
         c.id, c.case_no, c.status, c.priority, c.is_emergency, c.due_date,
         c.trade_id, c.symptom_id, c.asset_tag, c.contractor_party_id,
         o.name AS contractor_name,
         c.location_detail, c.description, c.created_at,
         l.id AS primary_location_id, l.name AS primary_location_name, l.parent_id AS primary_parent_id
       FROM cases c
       LEFT JOIN project_parties pp ON pp.id = c.contractor_party_id
       LEFT JOIN organizations o ON o.id = pp.organization_id
       LEFT JOIN case_locations cl ON cl.case_id = c.id AND cl.is_primary = 1
       LEFT JOIN locations l ON l.id = cl.location_id
       WHERE c.status IN ('new', 'pending_triage', 'returned_triage')
       ORDER BY c.is_emergency DESC, c.created_at DESC
       LIMIT 150`,
    )
    .all() as unknown as CaseClusterRow[];

  const byLocMap = new Map<string, { location: string; count: number; case_ids: string[] }>();
  const byTradeMap = new Map<string, { trade: string; contractor: string; count: number; case_ids: string[] }>();

  for (const r of pending) {
    const locKey = r.primary_location_name ?? r.location_detail ?? "未指定區域";
    const locEntry = byLocMap.get(locKey) ?? { location: locKey, count: 0, case_ids: [] };
    locEntry.count += 1;
    if (locEntry.case_ids.length < 10) locEntry.case_ids.push(r.case_no);
    byLocMap.set(locKey, locEntry);

    const trade = r.trade_id ?? "未分類";
    const contractor = r.contractor_name ?? "未指派承攬商";
    const tKey = `${trade}::${contractor}`;
    const tEntry = byTradeMap.get(tKey) ?? { trade, contractor, count: 0, case_ids: [] };
    tEntry.count += 1;
    if (tEntry.case_ids.length < 10) tEntry.case_ids.push(r.case_no);
    byTradeMap.set(tKey, tEntry);
  }

  const duplicateSuspects: Array<{ pair: [string, string]; score: number; band: "high" | "review" | "low"; reasons: string[] }> = [];
  for (let i = 0; i < pending.length && duplicateSuspects.length < 20; i += 1) {
    for (let j = i + 1; j < pending.length && duplicateSuspects.length < 20; j += 1) {
      const a = pending[i];
      const b = pending[j];
      const scored = scoreDuplicatePair(
        { location_id: a.primary_location_id, parent_id: a.primary_parent_id, asset_tag: a.asset_tag, trade_id: a.trade_id, description: a.description },
        { location_id: b.primary_location_id, parent_id: b.primary_parent_id, asset_tag: b.asset_tag, trade_id: b.trade_id, description: b.description },
      );
      if (scored.score >= 60) duplicateSuspects.push({ pair: [a.case_no, b.case_no], ...scored });
    }
  }
  duplicateSuspects.sort((a, b) => b.score - a.score);

  const urgentHandover = db
    .prepare(
      `SELECT h.id, h.name, h.planned_date,
              COUNT(hc.case_id) AS open_cases,
              SUM(CASE WHEN c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) < ? THEN 1 ELSE 0 END) AS overdue_cases
       FROM handovers h
       JOIN handover_cases hc ON hc.handover_id = h.id AND hc.removed_at IS NULL
       JOIN cases c ON c.id = hc.case_id AND c.status IN (${OPEN_STATUSES_SQL})
       WHERE h.status NOT IN ('completed', 'cancelled')
       GROUP BY h.id
       ORDER BY h.planned_date ASC
       LIMIT 10`,
    )
    .all(today) as Array<{ id: string; name: string; planned_date: string | null; open_cases: number; overdue_cases: number }>;

  return {
    pending_total: pending.length,
    emergency_count: pending.filter((r) => Boolean(r.is_emergency)).length,
    overdue_count: pending.filter((r) => r.due_date && isOverdueEligibleStatus(r.status) && r.due_date.slice(0, 10) < today).length,
    by_location: [...byLocMap.values()].sort((a, b) => b.count - a.count).slice(0, 15),
    by_contractor_trade: [...byTradeMap.values()].sort((a, b) => b.count - a.count).slice(0, 15),
    duplicate_suspects: duplicateSuspects,
    urgent_handover: urgentHandover,
  };
}
