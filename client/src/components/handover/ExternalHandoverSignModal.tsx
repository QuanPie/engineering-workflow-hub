import { useEffect, useRef, useState } from "react";
import { completeHandoverBatch, getHandover, saveHandoverDraft } from "../../api";
import { REWORK_REASONS, STATUS_LABEL, STATUS_STYLE } from "../../constants/caseDetail";
import type { HandoverCaseRow, HandoverResultInput } from "../../types";
import { ConfirmDialog } from "../ConfirmDialog";
import { Dialog } from "../Dialog";
import { StitchSelect } from "../StitchSelect";

interface ExternalHandoverSignModalProps {
  handoverId: string | null;
  onClose: () => void;
  onSuccess: (message: string) => Promise<void> | void;
}

interface RowDraft {
  decision: "" | "pass" | "fail";
  rework_reason: string;
  note: string;
}

export function ExternalHandoverSignModal({
  handoverId,
  onClose,
  onSuccess,
}: ExternalHandoverSignModalProps) {
  const [batchName, setBatchName] = useState("");
  const [cases, setCases] = useState<HandoverCaseRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const initialDraftsJsonRef = useRef<string | null>(null);

  useEffect(() => {
    if (!handoverId) {
      setConfirmCompleteOpen(false);
      return;
    }
    setLoading(true);
    setError(null);
    getHandover(handoverId)
      .then((result) => {
        setBatchName(result.data.name);
        const rows = result.data.cases ?? [];
        setCases(rows);
        const initial: Record<string, RowDraft> = {};
        for (const row of rows) {
          initial[row.case_id] = {
            decision: row.result ?? "",
            note: row.note ?? "",
            rework_reason: row.rework_reason ?? REWORK_REASONS[0],
          };
        }
        setDrafts(initial);
        initialDraftsJsonRef.current = JSON.stringify(initial);
      })
      .catch((e) => setError(String((e as Error)?.message ?? e)))
      .finally(() => setLoading(false));
  }, [handoverId]);

  const isDirty =
    Boolean(handoverId) &&
    initialDraftsJsonRef.current !== null &&
    JSON.stringify(drafts) !== initialDraftsJsonRef.current &&
    !busy;

  const inScopeCases = cases.filter((c) => c.in_scope === 1);
  const editableCases = inScopeCases.filter((c) => c.case_status === "internally_closed");
  const payload: HandoverResultInput[] = editableCases.map((c) => {
    const d = drafts[c.case_id];
    return {
      case_id: c.case_id,
      result: d?.decision || null,
      note: d?.note ?? "",
      rework_reason: d?.decision === "fail" ? d.rework_reason : "",
    };
  });

  const allEditableDecided =
    editableCases.length > 0 && editableCases.every((c) => drafts[c.case_id]?.decision === "pass" || drafts[c.case_id]?.decision === "fail");

  const saveDraft = async () => {
    if (!handoverId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await saveHandoverDraft(handoverId, payload);
      await onSuccess(`已儲存「${batchName}」草稿 ${res.data.updated} 筆；尚未推動結案`);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const executeComplete = async () => {
    if (!handoverId) return;
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date());
    setBusy(true);
    setError(null);
    try {
      const res = await completeHandoverBatch(handoverId, {
        signer_contact_id: "",
        handover_date: today,
        results: payload,
      });
      await onSuccess(`已完成「${batchName}」點交簽核 ${res.data.updated} 筆並鎖定`);
      onClose();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog
        open={Boolean(handoverId)}
        onClose={onClose}
        dirty={isDirty}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabel="點交簽核"
        panelClassName="w-full max-w-2xl max-h-[88dvh] flex flex-col bg-surface border border-border/80 rounded-3xl p-5 sm:p-6 apple-shadow-float space-y-4"
      >
        {({ requestClose }) => (
          <>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold tracking-[-0.015em] text-ink">點交簽核 — {batchName}</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              可先暫存草稿；所有「內部結案」案件皆填寫結果後即可提交完成簽核。
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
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
              const d = drafts[c.case_id] ?? {
                decision: "" as const,
                note: "",
                rework_reason: REWORK_REASONS[0],
              };
              const editable = c.case_status === "internally_closed";
              const statusText = STATUS_LABEL[c.case_status] ?? c.case_status;
              const statusCls = STATUS_STYLE[c.case_status] ?? "bg-surface-muted text-ink-muted";
              return (
                <div key={c.case_id} className="p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num font-bold text-primary text-sm">{c.case_no}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusCls}`}>
                      {statusText}
                    </span>
                  </div>
                  <div className="text-sm text-ink">{c.description}</div>
                  {editable ? (
                    <div className="space-y-2 pt-1">
                      <div className="flex gap-2">
                        {(["pass", "fail"] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() =>
                              setDrafts((prev) => ({
                                ...prev,
                                [c.case_id]: { ...d, decision: d.decision === value ? "" : value },
                              }))
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                              d.decision === value
                                ? value === "pass"
                                  ? "bg-success text-white"
                                  : "bg-danger text-white"
                                : "bg-surface-muted text-ink-muted hover:text-ink"
                            }`}
                          >
                            {value === "pass" ? "通過" : "未過退回"}
                          </button>
                        ))}
                      </div>
                      {d.decision === "fail" && (
                        <StitchSelect
                          ariaLabel="未過原因"
                          value={d.rework_reason}
                          onChange={(v) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [c.case_id]: { ...d, rework_reason: v },
                            }))
                          }
                          options={REWORK_REASONS.map((v) => ({ value: v, label: v }))}
                        />
                      )}
                      <textarea
                        rows={2}
                        value={d.note}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [c.case_id]: { ...d, note: e.target.value },
                          }))
                        }
                        placeholder="點交備註（選填）"
                        className="w-full resize-y border border-border rounded-xl px-2.5 py-1.5 text-base focus:border-primary focus:outline-none"
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-ink-muted">此案件尚未內部結案或已外部結案，無法填寫結果。</p>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={requestClose}
            className="h-9 px-4 rounded-xl border border-border text-sm text-ink hover:bg-surface-muted"
          >
            關閉
          </button>
          <button
            type="button"
            disabled={busy || editableCases.length === 0}
            onClick={() => void saveDraft()}
            className="h-9 px-4 rounded-xl border border-primary text-primary text-sm font-semibold hover:bg-primary-light/50 disabled:opacity-50"
          >
            儲存草稿
          </button>
          <button
            type="button"
            disabled={busy || !allEditableDecided}
            onClick={() => setConfirmCompleteOpen(true)}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? "提交中..." : "提交點交結果"}
          </button>
        </div>
          </>
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmCompleteOpen}
        title="確認提交點交簽核"
        description={`確定要提交「${batchName}」的 ${editableCases.length} 筆點交結果並鎖定批次嗎？`}
        confirmLabel="確認提交"
        onCancel={() => setConfirmCompleteOpen(false)}
        onConfirm={() => {
          setConfirmCompleteOpen(false);
          void executeComplete();
        }}
      />
    </>
  );
}
