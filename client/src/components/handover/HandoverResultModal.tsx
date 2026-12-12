import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getHandover, submitHandoverResult } from "../../api";
import type { HandoverCaseRow, HandoverResultInput } from "../../types";
import { StitchSelect } from "../StitchSelect";

const REWORK_REASONS = ["施工不良", "材料問題", "二次破壞", "圖說變更", "其他"];

interface HandoverResultModalProps {
  handoverId: string | null;
  onClose: () => void;
  onSuccess: (message: string) => Promise<void> | void;
}

interface RowDraft {
  decision: "" | "pass" | "fail";
  rework_reason: string;
  note: string;
}

export function HandoverResultModal({ handoverId, onClose, onSuccess }: HandoverResultModalProps) {
  const [batchName, setBatchName] = useState("");
  const [eligibleCases, setEligibleCases] = useState<HandoverCaseRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [signer, setSigner] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!handoverId) return;
    setLoading(true);
    setError(null);
    setSigner("");
    getHandover(handoverId)
      .then((res) => {
        setBatchName(res.data.name);
        const rows = (res.data.cases ?? []).filter(
          (c) => c.in_scope === 1 && !c.result && c.case_status === "internally_closed",
        );
        setEligibleCases(rows);
        const initial: Record<string, RowDraft> = {};
        for (const r of rows) {
          initial[r.case_id] = { decision: "", rework_reason: REWORK_REASONS[0], note: "" };
        }
        setDrafts(initial);
      })
      .catch((err) => setError(String((err as Error)?.message ?? err)))
      .finally(() => setLoading(false));
  }, [handoverId]);

  if (!handoverId) return null;

  const selectedEntries = eligibleCases
    .map((c) => ({ c, d: drafts[c.case_id] }))
    .filter((item): item is { c: HandoverCaseRow; d: RowDraft & { decision: "pass" | "fail" } } =>
      item.d?.decision === "pass" || item.d?.decision === "fail",
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signer.trim()) {
      setError("點交登記必填：簽署人姓名");
      return;
    }
    if (selectedEntries.length === 0) {
      setError("請至少選擇一筆案件的點交結果");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload: HandoverResultInput[] = selectedEntries.map(({ c, d }) => ({
        case_id: c.case_id,
        result: d.decision,
        rework_reason: d.decision === "fail" ? d.rework_reason : undefined,
        note: d.note.trim() || undefined,
      }));
      const res = await submitHandoverResult(handoverId, payload, signer.trim());
      await onSuccess(
        res.data.completed
          ? `已完成「${batchName}」全部 ${res.data.updated} 筆點交登記，批次已結案`
          : `已登記 ${res.data.updated} 筆點交結果`,
      );
      onClose();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-white rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-ink">登記點交結果 — {batchName}</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              僅列出「已內部結案」且尚未登記結果的案件，可分批登記。
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink text-sm">
            關閉
          </button>
        </div>

        {error && (
          <div className="bg-danger-bg border border-danger/30 text-danger rounded-lg px-3 py-2 text-xs">{error}</div>
        )}

        <div>
          <label className="block text-xs font-semibold text-ink mb-1">外部簽署人 *</label>
          <input
            type="text"
            required
            value={signer}
            onChange={(e) => setSigner(e.target.value)}
            placeholder="例：王監造、陳主任（自由填入）"
            className="w-full h-10 px-3 rounded-lg border border-border bg-white text-sm text-ink"
          />
        </div>

        <div className={`flex-1 overflow-y-auto border border-border rounded-xl divide-y divide-border ${selectedEntries.some((e) => e.d.decision === "fail") ? "pb-44" : ""}`}>
          {loading ? (
            <div className="p-6 text-center text-sm text-ink-muted">載入中...</div>
          ) : eligibleCases.length === 0 ? (
            <div className="p-6 text-center text-sm text-ink-muted">
              目前沒有可登記的案件（須為「已內部結案」且尚未登記結果）。
            </div>
          ) : (
            eligibleCases.map((c) => {
              const d = drafts[c.case_id] ?? { decision: "", rework_reason: REWORK_REASONS[0], note: "" };
              return (
                <div key={c.case_id} className="p-3.5 space-y-2">
                  <div className="space-y-2">
                    <div className="min-w-0">
                      <Link
                        to={`/cases/${c.case_id}`}
                        onClick={onClose}
                        className="font-mono-num font-bold text-primary text-sm mr-2 hover:underline"
                      >
                        {c.case_no}
                      </Link>
                      <span className="text-sm text-ink">{c.description}</span>
                    </div>
                    <div className="flex justify-end">
                      <div className="inline-flex rounded-lg border border-border divide-x divide-border overflow-hidden text-xs shrink-0">
                      {(["pass", "fail"] as const).map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          onClick={() =>
                            setDrafts((prev) => ({
                              ...prev,
                              [c.case_id]: { ...d, decision: d.decision === choice ? "" : choice },
                            }))
                          }
                          className={`px-3 py-1.5 font-semibold ${
                            d.decision === choice
                              ? choice === "pass"
                                ? "bg-success text-white"
                                : "bg-danger text-white"
                              : "bg-surface text-ink-muted hover:bg-surface-muted"
                          }`}
                        >
                          {choice === "pass" ? "通過" : "未過退回"}
                        </button>
                      ))}
                      </div>
                    </div>
                  </div>
                  {d.decision && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {d.decision === "fail" && (
                        <StitchSelect
                          ariaLabel="未過原因類別"
                          value={d.rework_reason}
                          onChange={(val) =>
                            setDrafts((prev) => ({ ...prev, [c.case_id]: { ...d, rework_reason: val } }))
                          }
                          options={REWORK_REASONS.map((r) => ({ value: r, label: r }))}
                        />
                      )}
                      <input
                        type="text"
                        value={d.note}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [c.case_id]: { ...d, note: e.target.value } }))
                        }
                        placeholder="備註說明（選填）"
                        className={`h-9 px-3 rounded-lg border border-border bg-white text-xs text-ink ${
                          d.decision === "pass" ? "sm:col-span-2" : ""
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy || !signer.trim() || selectedEntries.length === 0}
            className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
          >
            {busy ? "送出中..." : `確認送出（${selectedEntries.length} 筆）`}
          </button>
        </div>
      </form>
    </div>
  );
}
