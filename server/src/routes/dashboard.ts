import { Router } from "express";
import { db } from "../db.js";
import { requireActor, requireRoles } from "../auth.js";
import {
  STALE_PROCESSING_DAYS,
  STALE_SUBMITTED_DAYS,
  daysOverdue,
  getActiveBlockerCountMap,
  getLastActivityMap,
  getPrimaryLocationMap,
  isEmergencyOrUrgent,
  isOverdueCase,
  isStaleNeedingReview,
  taipeiToday,
} from "../lib/activity.js";
import { isClosedCaseStatus, isInternalSelfCloseCase, isOpenCaseStatus } from "../lib/caseStatuses.js";

export const router = Router();

// GET /api/dashboard/stats
// Spec PM 首頁: 待我處理 / 緊急與急件 / 逾期 / 總覽(工程師負載、全場狀態分布、區域點交準備度)
router.get("/stats", requireActor, requireRoles("pm", "admin"), (_req, res) => {
  const today = taipeiToday();
  const blockerCountMap = getActiveBlockerCountMap();

interface DashboardCaseRow {
  id: string;
  case_no: string;
  description: string | null;
  status: string;
  priority: string | null;
  is_emergency: number;
  responsible_engineer_id: string | null;
  responsible_engineer_name?: string | null;
  contractor_party_id: string | null;
  reporter_party_id?: string | null;
  visibility: string | null;
  created_at: string;
  due_date: string | null;
  internally_closed_at: string | null;
  externally_closed_at: string | null;
}

interface DashboardHandoverRow {
  id: string;
  name: string;
  status: string;
  planned_date: string | null;
}

interface DashboardHandoverCaseRow {
  id: string;
  handover_id: string;
  case_id: string;
  in_scope: number;
  result: string;
  status: string;
  due_date?: string | null;
}

  const allCases = db
    .prepare(
      `SELECT c.id, c.case_no, c.description, c.status, c.priority, c.is_emergency, c.responsible_engineer_id,
              u.display_name AS responsible_engineer_name,
              c.contractor_party_id, c.reporter_party_id, c.visibility, c.created_at, c.due_date,
              c.internally_closed_at, c.externally_closed_at
       FROM cases c
       LEFT JOIN users u ON u.id = c.responsible_engineer_id
       ORDER BY c.updated_at DESC`,
    )
    .all() as unknown as DashboardCaseRow[];
  const selfPartyIds = new Set(
    (db.prepare("SELECT id FROM project_parties WHERE is_self = 1").all() as Array<{ id: string }>).map((r) => r.id),
  );
  const caseIdsWithHandover = new Set(
    (
      db
        .prepare(
          `SELECT DISTINCT hc.case_id
           FROM handover_cases hc
           JOIN handovers h ON h.id = hc.handover_id
           WHERE hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status != 'cancelled'`,
        )
        .all() as Array<{ case_id: string }>
    ).map((r) => r.case_id),
  );
  const openRows = allCases.filter(
    (c) => isOpenCaseStatus(c.status) && !isInternalSelfCloseCase(c, selfPartyIds, caseIdsWithHandover.has(c.id)),
  );

  const byStatus: Record<string, number> = {};
  for (const c of openRows) {
    byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
  }

  const allByStatus: Record<string, number> = {};
  for (const c of allCases) {
    allByStatus[c.status] = (allByStatus[c.status] ?? 0) + 1;
  }

  const pendingTriage = openRows.filter((c) => c.status === "pending_triage");
  const awaitingInternal = openRows.filter((c) => c.status === "submitted");
  const staleCandidateIds = openRows
    .filter((c) => c.status === "processing" || c.status === "submitted")
    .map((c) => c.id);
  const activity = getLastActivityMap(staleCandidateIds);
  const needsBlockerReview = openRows.filter((c) => isStaleNeedingReview(c, activity.get(c.id)));

  // 待我處理 = 待確認 ∪ Submitted 待內部驗證 ∪ 卡關需檢視（去重）
  const pendingIds = new Set<string>();
  const pendingMe: DashboardCaseRow[] = [];
  for (const c of [...pendingTriage, ...awaitingInternal, ...needsBlockerReview]) {
    if (pendingIds.has(c.id)) continue;
    pendingIds.add(c.id);
    pendingMe.push(c);
  }

  // 預定點交待登記結果 (handovers status = 'planned' and planned_date <= today)
  const plannedHandovers = db
    .prepare("SELECT id, name, status, planned_date FROM handovers WHERE status = 'planned' ORDER BY planned_date ASC")
    .all() as unknown as DashboardHandoverRow[];
  const pendingHandoverList = plannedHandovers.filter(
    (h) => h.planned_date && String(h.planned_date).slice(0, 10) <= today,
  );

  // 緊急與急件（被標為緊急者、優先級「急」者，及其中逾期者）
  const emergencies = openRows
    .filter((c) => isEmergencyOrUrgent(c))
    .sort((a, b) => {
      // 緊急 > 逾期 > 急件
      if (a.is_emergency !== b.is_emergency) return b.is_emergency - a.is_emergency;
      const ao = isOverdueCase(a, today) ? 1 : 0;
      const bo = isOverdueCase(b, today) ? 1 : 0;
      if (ao !== bo) return bo - ao;
      return String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999"));
    });
  const emergencyOverdue = emergencies.filter((c) => isOverdueCase(c, today));

  // 逾期（僅 new / processing 且已過預計改善日）
  const overdueAll = openRows
    .filter((c) => isOverdueCase(c, today))
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));

  // 工程師負載（每人未結案件數、逾期數）
  const engineerLoadMap = new Map<string, { open: number; overdue: number }>();
  for (const c of openRows) {
    const eng = c.responsible_engineer_id ?? "unassigned";
    const cur = engineerLoadMap.get(eng) ?? { open: 0, overdue: 0 };
    cur.open += 1;
    if (isOverdueCase(c, today)) cur.overdue += 1;
    engineerLoadMap.set(eng, cur);
  }

  const openBlockers = (
    db.prepare("SELECT COUNT(*) AS n FROM case_blockers WHERE ended_at IS NULL").get() as { n: number } | undefined
  )?.n;

  // F-12 (D2=C): 外部點交等待天數對齊實際點交日 handover_date（externally_closed_at 保留為登記時間）
  const handoverDateMap = new Map<string, string>(
    (
      db
        .prepare(
          `SELECT hc.case_id, MAX(h.handover_date) AS handover_date
           FROM handover_cases hc
           JOIN handovers h ON h.id = hc.handover_id
           WHERE hc.in_scope = 1 AND hc.removed_at IS NULL AND hc.result = 'pass'
             AND h.status = 'completed' AND h.handover_date IS NOT NULL
           GROUP BY hc.case_id`,
        )
        .all() as Array<{ case_id: string; handover_date: string }>
    ).map((r) => [r.case_id, String(r.handover_date).slice(0, 10)]),
  );
  const waitDaysList: number[] = [];
  for (const c of allCases) {
    if (c.status !== "externally_closed" || !c.internally_closed_at) continue;
    const endDate = handoverDateMap.get(c.id) ?? (c.externally_closed_at ? String(c.externally_closed_at).slice(0, 10) : null);
    if (!endDate) continue;
    const startMs = Date.parse(`${String(c.internally_closed_at).slice(0, 10)}T00:00:00Z`);
    const endMs = Date.parse(`${endDate}T00:00:00Z`);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;
    waitDaysList.push(Math.max(0, Math.round((endMs - startMs) / 86400000)));
  }
  const externalWaitStats = {
    sample_count: waitDaysList.length,
    avg_days:
      waitDaysList.length > 0
        ? Math.round((waitDaysList.reduce((sum, d) => sum + d, 0) / waitDaysList.length) * 10) / 10
        : 0,
    max_days: waitDaysList.length > 0 ? Math.max(...waitDaysList) : 0,
  };

  // 區域點交準備度（真實資料，無資料時回空陣列）
  const plannedIds = plannedHandovers.map((h) => h.id);
  const handoverCasesMap = new Map<string, DashboardHandoverCaseRow[]>();
  if (plannedIds.length > 0) {
    const placeholders = plannedIds.map(() => "?").join(",");
    const hcRows = db
      .prepare(
        `SELECT hc.handover_id, c.status, c.due_date, c.id
         FROM handover_cases hc JOIN cases c ON c.id = hc.case_id
         WHERE hc.handover_id IN (${placeholders}) AND hc.in_scope = 1 AND hc.removed_at IS NULL`,
      )
      .all(...plannedIds) as unknown as DashboardHandoverCaseRow[];
    for (const row of hcRows) {
      const list = handoverCasesMap.get(row.handover_id) ?? [];
      list.push(row);
      handoverCasesMap.set(row.handover_id, list);
    }
  }

  const handoverReadiness = plannedHandovers.map((h) => {
    const hCases = handoverCasesMap.get(h.id) ?? [];
    const statusCounts: Record<string, number> = {};
    let openCount = 0;
    let readyCount = 0;
    let overdueCount = 0;
    let blockedCount = 0;
    for (const hc of hCases) {
      statusCounts[hc.status] = (statusCounts[hc.status] ?? 0) + 1;
      if (!isClosedCaseStatus(hc.status)) openCount += 1;
      if (hc.status === "internally_closed" || hc.status === "externally_closed") readyCount += 1;
      if (isOverdueCase(hc, today)) overdueCount += 1;
      if ((blockerCountMap.get(hc.id) ?? 0) > 0) blockedCount += 1;
    }
    const planned = h.planned_date ? String(h.planned_date).slice(0, 10) : null;
    const daysUntil = planned
      ? Math.ceil((new Date(`${planned}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000)
      : null;
    return {
      id: h.id,
      name: h.name,
      planned_date: planned,
      days_until: daysUntil,
      total_cases: hCases.length,
      ready_count: readyCount,
      open_count: openCount,
      overdue_count: overdueCount,
      blocked_count: blockedCount,
      status_counts: statusCounts,
    };
  });

  const summarizedIds = Array.from(
    new Set([
      ...pendingTriage.slice(0, 50).map((c) => c.id),
      ...pendingMe.slice(0, 50).map((c) => c.id),
      ...awaitingInternal.slice(0, 50).map((c) => c.id),
      ...needsBlockerReview.slice(0, 50).map((c) => c.id),
      ...emergencies.slice(0, 50).map((c) => c.id),
      ...overdueAll.slice(0, 50).map((c) => c.id),
    ]),
  );
  const locationMap = getPrimaryLocationMap(summarizedIds);

  const summarizeCase = (c: DashboardCaseRow) => ({
    id: c.id,
    case_no: c.case_no,
    description: c.description,
    status: c.status,
    priority: c.priority,
    is_emergency: c.is_emergency,
    due_date: c.due_date,
    days_overdue: isOverdueCase(c, today) ? daysOverdue(c.due_date, today) : 0,
    responsible_engineer_id: c.responsible_engineer_id,
    responsible_engineer_name: c.responsible_engineer_name?.trim() || null,
    contractor_party_id: c.contractor_party_id,
    location_name: locationMap.get(c.id) ?? null,
    active_blocker_count: blockerCountMap.get(c.id) ?? 0,
    last_activity_at: activity.get(c.id) ?? c.created_at,
    visibility: c.visibility,
  });

  const stats = {
    today,
    thresholds: {
      stale_processing_days: STALE_PROCESSING_DAYS,
      stale_submitted_days: STALE_SUBMITTED_DAYS,
    },
    pending_me: {
      total: pendingMe.length,
      pending_triage: pendingTriage.length,
      awaiting_internal_verify: awaitingInternal.length,
      needs_blocker_review: needsBlockerReview.length,
      pending_handover_results: pendingHandoverList.length,
    },
    emergencies: {
      total: emergencies.length,
      overdue: emergencyOverdue.length,
    },
    overdue: {
      total: overdueAll.length,
    },
    open: {
      total: openRows.length,
      total_all: allCases.length,
      by_status: byStatus,
      all_by_status: allByStatus,
      open_blockers: Number(openBlockers ?? 0),
    },
    external_wait_stats: externalWaitStats,
    lists: {
      pending_triage: pendingTriage.slice(0, 50).map(summarizeCase),
      pending_me: pendingMe.slice(0, 50).map(summarizeCase),
      awaiting_internal_verify: awaitingInternal.slice(0, 50).map(summarizeCase),
      needs_blocker_review: needsBlockerReview.slice(0, 50).map(summarizeCase),
      emergencies: emergencies.slice(0, 50).map(summarizeCase),
      overdue: overdueAll.slice(0, 50).map(summarizeCase),
    },
    engineer_load: [...engineerLoadMap.entries()]
      .map(([engineer_id, v]) => ({
        engineer_id,
        open_count: v.open,
        overdue_count: v.overdue,
      }))
      .sort((a, b) => b.open_count - a.open_count),
    handovers: handoverReadiness,
  };

  res.json({ data: stats });
});
