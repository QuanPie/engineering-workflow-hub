import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { completeHandoverBatch, getHandover, getRole } from "../../api";
import { STATUS_LABEL, STATUS_STYLE } from "../../constants/caseDetail";
import type { HandoverCaseRow } from "../../types";
import { Dialog } from "../Dialog";
import { taipeiToday } from "../../utils/date";

interface HandoverResultModalProps {
  handoverId: string | null;
  onClose: () => void;
  onSuccess: (message: string) => Promise<void> | void;
}

export function HandoverResultModal({ handoverId, onClose, onSuccess }: HandoverResultModalProps) {
  const [batchName, setBatchName] = useState("");
  const [cases, setCases] = useState<HandoverCaseRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canComplete = ["pm", "admin"].includes(getRole() ?? "");

  useEffect(() => {
    if (!handoverId) return;
    setLoading(true);
    setError(null);
    getHandover(handoverId)
      .then((result) => {
        setBatchName(result.data.name);
        setCases(result.data.cases ?? []);
      })
      .catch((e) => setError(String(e?.message ?? e)))
      .finally(() => setLoading(false));
  }, [handoverId]);

  const inScopeCases = cases.filter((c) => c.in_scope === 1);

  const complete = async () => {
    if (!handoverId) return;
    const today = taipeiToday();
    setBusy(true);
    setError(null);
    try {
      const res = await completeHandoverBatch(handoverId, {
        signer_contact_id: "",
        handover_date: today,
        results: [],
      });
      await onSuccess(`已完成「${batchName}」點交 ${res.data.updated} 筆並鎖定`);
      onClose();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={Boolean(handoverId)}
      onClose={onClose}
      ariaLabelledBy="handover-result-title"
      panelClassName="w-full max-w-2xl max-h-[88dvh] flex flex-col bg-surface border border-border/80 rounded-3xl p-5 sm:p-6 apple-shadow-float space-y-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 id="handover-result-title" className="text-lg font-bold tracking-tight text-ink">點交結果 — {batchName}</h3>
          <p className="text-xs text-ink-muted mt-0.5">請點擊案件進入明細頁進行點交。</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉"
          className="p-1 rounded-xl hover:bg-surface-muted text-ink-muted"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>

      {error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-3 py-2 text-xs">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto border border-border rounded-2xl divide-y divide-border">
        {loading ? (
          <div className="p-6 text-center text-sm text-ink-muted">載入中…</div>
        ) : inScopeCases.length === 0 ? (
          <div className="p-6 text-center text-sm text-ink-muted">此批次尚無納入案件。</div>
        ) : (
          inScopeCases.map((c) => {
            const statusText = STATUS_LABEL[c.case_status] ?? c.case_status;
            const statusCls = STATUS_STYLE[c.case_status] ?? "bg-surface-muted text-ink-muted";
            return (
              <Link
                key={c.case_id}
                to={`/cases/${c.case_id}`}
                onClick={onClose}
                className="flex items-center justify-between gap-3 p-3.5 hover:bg-surface-muted/70 transition-colors group"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num font-bold text-primary text-sm group-hover:underline">
                      {c.case_no}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusCls}`}>
                      {statusText}
                    </span>
                    {c.case_status === "internally_closed" && c.result === "pass" && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-success-bg text-success">
                        通過
                      </span>
                    )}
                    {c.case_status === "internally_closed" && c.result === "fail" && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger-bg text-danger">
                        未過退回
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-ink truncate">{c.description}</div>
                  {c.note && <div className="text-xs text-ink-muted truncate">備註：{c.note}</div>}
                </div>
                <span className="material-symbols-outlined text-[18px] text-ink-muted group-hover:text-primary shrink-0 transition-colors">
                  chevron_right
                </span>
              </Link>
            );
          })
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 rounded-xl border border-border text-sm text-ink hover:bg-surface-muted"
        >
          關閉
        </button>
        {canComplete && (
          <button
            type="button"
            disabled={busy || inScopeCases.length === 0}
            onClick={() => void complete()}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-50"
          >
            {busy ? "處理中..." : "完成點交"}
          </button>
        )}
      </div>
    </Dialog>
  );
}
