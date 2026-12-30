import { Link } from "react-router-dom";
import type { Case, HandoverSummary } from "../types";
import { STATUS_META, type CaseSortKey, type SortDir } from "../hooks/useCaseList";
import { formatTradeLabel, getWaitingVerificationDays, isCaseOverdue } from "../constants/caseStatuses";
import { SortableTh } from "./SortableTh";
import { UserAvatar } from "./UserAvatar";

interface CaseListTableProps {
  paged: Case[];
  today: string;
  selectedIds: Set<string>;
  contractorNameMap?: Record<string, string>;
  toggleSelectAll: () => void;
  toggleRow: (id: string) => void;
  page: number;
  totalPages: number;
  setPage: (fn: (p: number) => number) => void;
  handoverId: string;
  handovers: HandoverSummary[];
  addingToHandover: boolean;
  onOpenAddToHandover: () => void;
  onOpenRemoveFromHandover: () => void;
  onExportWeeklyPdf: () => void;
  exportingPdf?: boolean;
  onClearSelection: () => void;
  sortKey: CaseSortKey | null;
  sortDir: SortDir;
  onToggleSort: (key: CaseSortKey) => void;
}

export function CaseListTable({
  paged, today, selectedIds, contractorNameMap = {}, toggleSelectAll, toggleRow, page, totalPages, setPage,
  handoverId, handovers, addingToHandover, onOpenAddToHandover, onOpenRemoveFromHandover, onExportWeeklyPdf, exportingPdf = false, onClearSelection,
  sortKey, sortDir, onToggleSort,
}: CaseListTableProps) {
  const renderSortHeader = (key: CaseSortKey, label: string, extraClass = "") => (
    <SortableTh
      sortKey={key}
      activeKey={sortKey}
      sortDir={sortDir}
      onToggle={onToggleSort}
      label={label}
      className={`py-3 px-2 xl:px-3 whitespace-nowrap ${extraClass}`}
    />
  );

  return (
    <>
      <section className="bg-surface border border-border/80 rounded-3xl overflow-hidden apple-shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-surface-muted/70 border-b border-border/60 text-xs font-semibold text-ink-muted">
                <th className="px-3 py-3 w-10 text-center align-middle">
                  <input type="checkbox" checked={paged.length > 0 && paged.every((c) => selectedIds.has(c.id))} onChange={toggleSelectAll} className="block mx-auto w-4 h-4 rounded-xl border-border text-primary focus:ring-primary cursor-pointer" />
                </th>
                {renderSortHeader("case_no", "案號")}
                {renderSortHeader("primary_location_name", "主要區域")}
                {renderSortHeader("description", "描述", "min-w-[160px]")}
                {renderSortHeader("status", "狀態")}
                {renderSortHeader("trade_id", "工種")}
                {renderSortHeader("contractor", "承攬商")}
                {renderSortHeader("priority", "優先級")}
                {renderSortHeader("responsible_engineer_id", "負責工程師")}
                {renderSortHeader("due_date", "預計改善日")}
                {renderSortHeader("handover_names", "點交批次")}
                {renderSortHeader("visibility", "可見範圍", "pr-3 min-w-[72px]")}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {paged.map((c) => {
                const isSelected = selectedIds.has(c.id);
                const statusInfo = STATUS_META[c.status] ?? { label: c.status, icon: "circle", badge: "bg-surface-muted text-ink-muted" };
                const isOverdue = isCaseOverdue(c, today);
                const waitingVerifyDays = getWaitingVerificationDays(c, today);
                const dueDateStr = c.due_date ? String(c.due_date).slice(0, 10) : null;
                const initDueStr = c.initial_due_date ? String(c.initial_due_date).slice(0, 10) : null;
                return (
                  <tr key={c.id} className={`transition-colors ${isSelected ? "bg-primary-light/25" : "hover:bg-surface-muted/60"}`}>
                    <td className="px-3 py-3 w-10 text-center align-middle">
                      <input type="checkbox" checked={isSelected} onChange={() => toggleRow(c.id)} className="block mx-auto w-4 h-4 rounded-xl border-border text-primary focus:ring-primary cursor-pointer" />
                    </td>
                    <td className="py-3 px-2 xl:px-3 font-mono-num whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        {c.is_emergency ? <span className="material-symbols-outlined text-[16px] text-danger" title="緊急">flag</span> : null}
                        <Link className="text-primary font-semibold hover:underline" to={`/cases/${c.id}`}>{c.case_no}</Link>
                      </div>
                    </td>
                    <td className="py-3 px-2 xl:px-3 text-ink-muted whitespace-nowrap max-w-[110px] truncate" title={c.primary_location_name ?? ""}>{c.primary_location_name ?? "—"}</td>
                    <td className="py-3 px-2 xl:px-3 max-w-[220px] truncate text-ink" title={c.description}>{c.description}</td>
                    <td className="py-3 px-2 xl:px-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-xs font-medium ${statusInfo.badge}`}>
                        <span className="material-symbols-outlined text-[14px]">{statusInfo.icon}</span>
                        <span>{statusInfo.label}</span>
                      </span>
                      {(c.active_blocker_count ?? 0) > 0 && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-xl text-xs bg-warning-bg text-warning font-medium">
                          <span className="material-symbols-outlined text-[13px]">block</span>
                          <span>卡關中</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-2 xl:px-3 text-ink-muted whitespace-nowrap">{formatTradeLabel(c.trade_id)}</td>
                    <td className="py-3 px-2 xl:px-3 text-ink-muted whitespace-nowrap max-w-[110px] truncate" title={(() => { const id = c.contractor_party_id?.trim(); return id ? (contractorNameMap[id] ?? id) : "未指定"; })()}>{(() => { const id = c.contractor_party_id?.trim(); return id ? (contractorNameMap[id] ?? id) : "—"; })()}</td>
                    <td className="py-3 px-2 xl:px-3 whitespace-nowrap">{c.priority === "general" ? "一般" : c.priority === "urgent" ? "急" : c.priority === "low" ? "低" : c.priority}</td>
                    <td className="py-3 px-2 xl:px-3 max-w-[116px] whitespace-nowrap text-ink-muted" title={c.responsible_engineer_name || c.responsible_engineer_id || "未指派"}>
                      {c.responsible_engineer_name || c.responsible_engineer_id ? (
                        <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                          <UserAvatar
                            avatarConfig={c.responsible_engineer_avatar}
                            name={c.responsible_engineer_name}
                            actorId={c.responsible_engineer_id}
                            size="xs"
                          />
                          <span className="truncate">{c.responsible_engineer_name || c.responsible_engineer_id}</span>
                        </span>
                      ) : "未指派"}
                    </td>
                    <td className="py-3 px-2 xl:px-3 font-mono-num whitespace-nowrap">
                      <div className={isOverdue ? "text-danger font-semibold" : "text-ink-muted"}>{dueDateStr ?? "—"}</div>
                      {waitingVerifyDays !== null ? (
                        <div className="text-[11px] text-primary font-medium">等待驗證 {waitingVerifyDays} 天</div>
                      ) : initDueStr && dueDateStr && initDueStr !== dueDateStr ? (
                        <div className="text-[11px] text-ink-muted/80">最初 {initDueStr.slice(5)}</div>
                      ) : null}
                    </td>
                    <td className="py-3 px-2 xl:px-3 text-xs text-ink-muted whitespace-nowrap max-w-[120px] truncate">
                      {c.handover_names && c.handover_names.length > 0 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-xl bg-surface-muted text-ink font-medium">{c.handover_names.join("、")}</span>
                      ) : "—"}
                    </td>
                    <td className="py-3 pl-2 pr-3 xl:pl-3 xl:pr-4 text-xs whitespace-nowrap min-w-[72px]">
                      <span className={`inline-flex items-center gap-1 font-medium ${c.visibility === "shared" ? "text-primary" : "text-ink-muted"}`}>
                        <span className="material-symbols-outlined text-[15px]">{c.visibility === "shared" ? "share" : "lock"}</span>
                        <span>{c.visibility === "shared" ? "共享" : "內部"}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
              {paged.length === 0 && (
                <tr><td colSpan={12} className="py-10 text-center text-sm text-ink-muted">沒有符合條件的 Case</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-border/60 flex items-center justify-between text-xs text-ink-muted">
            <span className="font-mono-num">第 {page} / {totalPages} 頁</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-xl border border-border bg-surface hover:bg-surface-muted disabled:opacity-40 transition-colors">上一頁</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="px-3 py-1.5 rounded-xl border border-border bg-surface hover:bg-surface-muted disabled:opacity-40 transition-colors">下一頁</button>
            </div>
          </div>
        )}
      </section>

      {selectedIds.size > 0 && (
        <div className="fixed bottom-[72px] md:bottom-0 left-0 md:left-64 right-0 apple-material border-t border-border/70 apple-shadow-float px-6 py-3 flex flex-wrap items-center justify-between gap-3 z-30 motion-reduce:transition-none">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full bg-primary text-white text-xs font-semibold font-mono-num">{selectedIds.size}</span>
            <span className="text-sm font-semibold text-ink font-mono-num">已選取 {selectedIds.size} 筆</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" disabled={exportingPdf} onClick={onExportWeeklyPdf} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors disabled:opacity-50">
              <span className="material-symbols-outlined text-[15px] text-primary">picture_as_pdf</span>
              <span>{exportingPdf ? "匯出中..." : "匯出週報 PDF"}</span>
            </button>
            <button type="button" onClick={onOpenAddToHandover} className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98]">加入點交批次</button>
            {handoverId && handovers.find((h) => h.id === handoverId)?.status === "planned" && (
              <button type="button" disabled={addingToHandover} onClick={onOpenRemoveFromHandover} className="px-4 py-2 rounded-xl border border-danger/40 text-danger hover:bg-danger-bg text-xs font-semibold transition-colors disabled:opacity-50">移出此批次</button>
            )}
            <button type="button" onClick={onClearSelection} className="px-3 py-2 rounded-xl border border-border text-xs text-ink hover:bg-surface-muted transition-colors">取消選取</button>
          </div>
        </div>
      )}
    </>
  );
}
