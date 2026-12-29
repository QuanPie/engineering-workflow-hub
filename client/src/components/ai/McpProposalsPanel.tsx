import { useCallback, useEffect, useRef, useState } from "react";
import {
  approveMcpProposal,
  getMcpProposal,
  listMcpProposals,
  rejectMcpProposal,
  type McpProposalRow,
} from "../../api";
import { Dialog } from "../Dialog";
import { StitchSelect } from "../StitchSelect";

const TYPE_LABELS: Record<McpProposalRow["proposal_type"], string> = {
  case_draft: "案件草稿",
  dispatch_plan: "派工建議",
  internal_note: "內部備註",
};

const STATUS_STYLE: Record<McpProposalRow["status"], string> = {
  pending: "bg-warning-bg text-warning",
  approved: "bg-success-bg text-success",
  rejected: "bg-surface-muted text-ink-muted",
  expired: "bg-danger-bg text-danger",
};

const STATUS_LABELS: Record<McpProposalRow["status"], string> = {
  pending: "待審核",
  approved: "已套用",
  rejected: "已駁回",
  expired: "已過期",
};

interface McpProposalsPanelProps {
  initialProposalId?: string;
  onToast?: (toast: { tone: "success" | "error"; title: string; message: string }) => void;
}

export function McpProposalsPanel({ initialProposalId, onToast }: McpProposalsPanelProps) {
  const [rows, setRows] = useState<McpProposalRow[]>([]);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(false);

  const [active, setActive] = useState<McpProposalRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editDesc, setEditDesc] = useState("");
  const [editPriority, setEditPriority] = useState("general");
  const [editDueDate, setEditDueDate] = useState("");
  const [editBody, setEditBody] = useState("");
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [reviewNote, setReviewNote] = useState("");

  const initialEditorRef = useRef({
    editDesc: "",
    editPriority: "general",
    editDueDate: "",
    editBody: "",
    selectedIndices: "[]",
  });

  const syncEditor = (p: McpProposalRow) => {
    const payload = p.payload ?? {};
    const desc = typeof payload.description === "string" ? payload.description : "";
    const priority = typeof payload.priority === "string" ? payload.priority : "general";
    const dueDate = typeof payload.due_date === "string" ? payload.due_date : "";
    const body = typeof payload.body === "string" ? payload.body : "";
    const items = Array.isArray(payload.items) ? payload.items : [];
    const indices = items.map((_, i) => i);
    setEditDesc(desc);
    setEditPriority(priority);
    setEditDueDate(dueDate);
    setEditBody(body);
    setSelectedIndices(indices);
    setReviewNote("");
    setError(null);
    initialEditorRef.current = {
      editDesc: desc,
      editPriority: priority,
      editDueDate: dueDate,
      editBody: body,
      selectedIndices: JSON.stringify(indices),
    };
  };

  const isProposalDirty =
    Boolean(active && active.status === "pending") &&
    !busy &&
    (editDesc !== initialEditorRef.current.editDesc ||
      editPriority !== initialEditorRef.current.editPriority ||
      editDueDate !== initialEditorRef.current.editDueDate ||
      editBody !== initialEditorRef.current.editBody ||
      JSON.stringify(selectedIndices) !== initialEditorRef.current.selectedIndices ||
      Boolean(reviewNote.trim()));

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listMcpProposals({ status: statusFilter || undefined, limit: 25, offset: 0 });
      setRows(res.data);
      setTotal(res.total);
    } catch {
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openProposal = useCallback(async (id: string) => {
    setError(null);
    try {
      const detail = await getMcpProposal(id);
      setActive(detail);
      syncEditor(detail);
    } catch (err) {
      onToast?.({ tone: "error", title: "載入提案失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    }
  }, [onToast]);

  useEffect(() => {
    if (initialProposalId) {
      void openProposal(initialProposalId);
    }
  }, [initialProposalId, openProposal]);

  const handleApprove = async () => {
    if (!active || busy) return;
    setBusy(true);
    setError(null);
    try {
      const overrides: Record<string, unknown> = { review_note: reviewNote.trim() || undefined };
      if (active.proposal_type === "case_draft") {
        overrides.description = editDesc.trim();
        overrides.priority = editPriority;
        overrides.due_date = editDueDate.trim() || undefined;
      } else if (active.proposal_type === "dispatch_plan") {
        overrides.selected_indices = selectedIndices;
      } else if (active.proposal_type === "internal_note") {
        overrides.body = editBody.trim();
      }
      await approveMcpProposal(active.id, overrides);
      onToast?.({ tone: "success", title: "已核准並套用提案", message: active.title });
      setActive(null);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "核准失敗");
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!active || busy) return;
    setBusy(true);
    setError(null);
    try {
      await rejectMcpProposal(active.id, reviewNote.trim() || undefined);
      onToast?.({ tone: "success", title: "已駁回提案", message: active.title });
      setActive(null);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "駁回失敗");
    } finally {
      setBusy(false);
    }
  };

  const dispatchItems =
    active?.proposal_type === "dispatch_plan" && Array.isArray(active.payload.items)
      ? (active.payload.items as Array<Record<string, unknown>>)
      : [];

  return (
    <section className="bg-surface border border-border/80 apple-shadow-card rounded-3xl flex flex-col">
      <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3 bg-canvas rounded-t-3xl">
        <div>
          <h2 className="text-sm font-bold tracking-[-0.015em] text-ink">AI 提案審核（mcp_action_proposals）</h2>
          <p className="text-xs text-ink-muted">共 <span className="font-mono-num">{total}</span> 筆提案；AI 寫入工具僅寫入此暫存表，須經人工確認後才套用至正式資料表。</p>
        </div>
        <div className="w-36">
          <StitchSelect
            ariaLabel="篩選提案狀態"
            value={statusFilter}
            onChange={(v) => setStatusFilter(v)}
            options={[
              { value: "", label: "所有狀態" },
              { value: "pending", label: "待審核" },
              { value: "approved", label: "已套用" },
              { value: "rejected", label: "已駁回" },
              { value: "expired", label: "已過期" },
            ]}
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-surface-muted/60 border-b border-border text-ink-muted">
            <tr>
              <th className="px-4 py-2.5 whitespace-nowrap">類型</th>
              <th className="px-4 py-2.5">標題</th>
              <th className="px-4 py-2.5 whitespace-nowrap">建立者</th>
              <th className="px-4 py-2.5 whitespace-nowrap">效期</th>
              <th className="px-4 py-2.5 whitespace-nowrap">狀態</th>
              <th className="px-4 py-2.5 text-right whitespace-nowrap">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {loading && rows.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-ink-muted">載入中...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-ink-muted">目前尚無 AI 提案</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="hover:bg-surface-muted/40">
                  <td className="px-4 py-2.5 whitespace-nowrap font-semibold text-ink">{TYPE_LABELS[row.proposal_type]}</td>
                  <td className="px-4 py-2.5 text-ink max-w-[300px] truncate">{row.title}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-ink-muted">{row.created_by_name || row.created_by_user_id}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap font-mono-num text-ink-muted">{row.expires_at.slice(0, 10)}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${STATUS_STYLE[row.status]}`}>{STATUS_LABELS[row.status]}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => void openProposal(row.id)}
                      className="px-2.5 py-1 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted font-semibold transition-colors"
                    >
                      {row.status === "pending" ? "審核" : "檢視"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog
        open={Boolean(active)}
        onClose={() => setActive(null)}
        dirty={isProposalDirty}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabelledBy="mcp-proposal-dialog-title"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-full max-w-2xl rounded-3xl bg-surface border border-border/80 p-5 apple-shadow-float space-y-4 max-h-[85dvh] overflow-y-auto"
      >
        {({ requestClose }) =>
        active && (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[active.status]}`}>
                    {STATUS_LABELS[active.status]}
                  </span>
                  <span className="text-xs font-semibold text-ink-muted">{TYPE_LABELS[active.proposal_type]}</span>
                </div>
                <h3 id="mcp-proposal-dialog-title" className="text-base font-bold tracking-[-0.015em] text-ink mt-1">{active.title}</h3>
                <div className="text-xs font-mono-num text-ink-muted mt-0.5">
                  ID: {active.id} ・ 建立者: {active.created_by_name || active.created_by_user_id} ・ 到期: {active.expires_at.slice(0, 10)}
                </div>
              </div>
              <button type="button" onClick={requestClose} aria-label="關閉" className="text-ink-muted hover:text-ink">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {error && (
              <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">{error}</div>
            )}

            {active.proposal_type === "case_draft" && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-ink mb-1">缺失描述</label>
                  <textarea rows={3} value={editDesc} disabled={active.status !== "pending"} onChange={(e) => setEditDesc(e.target.value)} className="w-full resize-y rounded-xl border border-border bg-canvas p-2.5 text-base md:text-sm text-ink" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-ink mb-1">優先級</label>
                    <select value={editPriority} disabled={active.status !== "pending"} onChange={(e) => setEditPriority(e.target.value)} className="w-full h-9 rounded-xl border border-border bg-canvas px-2.5 text-base md:text-sm text-ink">
                      <option value="urgent">urgent</option>
                      <option value="general">general</option>
                      <option value="low">low</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-ink mb-1">預計到期日</label>
                    <input type="date" value={editDueDate} disabled={active.status !== "pending"} onChange={(e) => setEditDueDate(e.target.value)} className="w-full h-9 rounded-xl border border-border bg-canvas px-2.5 text-base md:text-sm text-ink font-mono-num" />
                  </div>
                </div>
              </div>
            )}

            {active.proposal_type === "dispatch_plan" && (
              <div className="space-y-2 text-xs">
                <div className="font-semibold text-ink">派工清單（勾選要套用的項目）</div>
                <div className="border border-border rounded-2xl divide-y divide-border/60 bg-canvas">
                  {dispatchItems.map((item, idx) => (
                    <label key={idx} className="flex items-start gap-2.5 p-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={active.status !== "pending"}
                        checked={selectedIndices.includes(idx)}
                        onChange={(e) => {
                          setSelectedIndices((prev) =>
                            e.target.checked ? [...prev, idx] : prev.filter((i) => i !== idx),
                          );
                        }}
                        className="mt-0.5 accent-primary"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono-num font-semibold text-ink">{String(item.case_no ?? item.case_id)}</div>
                        <div className="text-ink-muted">
                          承攬商：{String(item.contractor_name ?? item.contractor_party_id ?? "不變")} ・ 工程師：{String(item.responsible_engineer_name ?? item.responsible_engineer_id ?? "不變")} ・ 期限：{String(item.due_date ?? "不變")}
                        </div>
                        {typeof item.rationale === "string" && item.rationale && (
                          <div className="text-ink-muted mt-0.5">理由：{item.rationale}</div>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {active.proposal_type === "internal_note" && (
              <div className="space-y-1.5 text-xs">
                <label className="block font-semibold text-ink">內部備註內容（強制 visibility = internal）</label>
                <textarea rows={4} value={editBody} disabled={active.status !== "pending"} onChange={(e) => setEditBody(e.target.value)} className="w-full resize-y rounded-xl border border-border bg-canvas p-2.5 text-base md:text-sm text-ink" />
              </div>
            )}

            {active.status === "pending" && (
              <div className="space-y-1.5 text-xs">
                <label className="block font-semibold text-ink">審核備註（選填）</label>
                <input type="text" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="填寫核准或駁回說明" className="w-full h-9 rounded-xl border border-border bg-canvas px-2.5 text-base md:text-sm text-ink" />
              </div>
            )}

            {active.applied_result && (
              <pre className="rounded-xl border border-border bg-canvas p-2.5 text-xs font-mono-num text-ink overflow-auto">
                {JSON.stringify(active.applied_result, null, 2)}
              </pre>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button type="button" onClick={requestClose} className="h-9 px-3.5 rounded-xl border border-border bg-surface text-xs font-semibold text-ink hover:bg-surface-muted transition-colors">
                關閉
              </button>
              {active.status === "pending" && (
                <>
                  <button type="button" disabled={busy} onClick={() => void handleReject()} className="h-9 px-3.5 rounded-xl border border-danger-border bg-danger-bg text-xs font-semibold text-danger hover:opacity-90 transition-opacity disabled:opacity-50">
                    駁回
                  </button>
                  <button
                    type="button"
                    disabled={busy || (active.proposal_type === "dispatch_plan" && selectedIndices.length === 0)}
                    onClick={() => void handleApprove()}
                    className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-xs font-semibold text-white transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50"
                  >
                    {busy ? "處理中..." : "核准並套用"}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </Dialog>
    </section>
  );
}
