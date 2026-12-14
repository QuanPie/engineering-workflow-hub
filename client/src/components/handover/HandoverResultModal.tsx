import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { completeHandoverBatch, getHandover, getRole, listHandoverSigners, saveHandoverDraft } from "../../api";
import type { HandoverCaseRow, HandoverResultInput, HandoverSigner } from "../../types";
import { StitchSelect } from "../StitchSelect";

const REWORK_REASONS = ["施工不良", "材料問題", "二次破壞", "圖說變更", "其他"];
interface HandoverResultModalProps { handoverId: string | null; onClose: () => void; onSuccess: (message: string) => Promise<void> | void }
interface RowDraft { decision: "" | "pass" | "fail"; rework_reason: string; note: string }

export function HandoverResultModal({ handoverId, onClose, onSuccess }: HandoverResultModalProps) {
  const [batchName, setBatchName] = useState("");
  const [cases, setCases] = useState<HandoverCaseRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [signers, setSigners] = useState<HandoverSigner[]>([]);
  const [signer, setSigner] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [onBehalf, setOnBehalf] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canComplete = ["pm", "admin"].includes(getRole() ?? "");

  useEffect(() => {
    if (!handoverId) return;
    setLoading(true); setError(null);
    Promise.all([getHandover(handoverId), listHandoverSigners()]).then(([result, signerResult]) => {
      setBatchName(result.data.name); setCases(result.data.cases ?? []); setSigners(signerResult.data);
      const initial: Record<string, RowDraft> = {};
      for (const row of result.data.cases ?? []) initial[row.case_id] = { decision: row.result ?? "", note: row.note ?? "", rework_reason: row.rework_reason ?? REWORK_REASONS[0] };
      setDrafts(initial);
    }).catch((e) => setError(String(e?.message ?? e))).finally(() => setLoading(false));
  }, [handoverId]);
  if (!handoverId) return null;
  const editableCases = cases.filter((c) => c.in_scope === 1 && c.case_status === "internally_closed");
  const payload: HandoverResultInput[] = editableCases.map((c) => {
    const d = drafts[c.case_id];
    return { case_id: c.case_id, result: d?.decision || null, note: d?.note ?? "", rework_reason: d?.decision === "fail" ? d.rework_reason : "" };
  });
  const saveDraft = async () => {
    setBusy(true); setError(null);
    try { const res = await saveHandoverDraft(handoverId, payload); await onSuccess(`已儲存「${batchName}」草稿 ${res.data.updated} 筆；尚未推動結案`); }
    catch (e) { setError(String((e as Error)?.message ?? e)); } finally { setBusy(false); }
  };
  const complete = async () => {
    if (!signer || !date) { setError("完成點交必須選擇簽署人並填寫日期"); return; }
    setBusy(true); setError(null);
    try { const res = await completeHandoverBatch(handoverId, { signer_contact_id: signer, handover_date: date, on_behalf_of: onBehalf.trim() || undefined, results: payload }); await onSuccess(`已完成「${batchName}」點交 ${res.data.updated} 筆並鎖定`); onClose(); }
    catch (e) { setError(String((e as Error)?.message ?? e)); } finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
    <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-white rounded-2xl p-6 shadow-2xl space-y-4">
      <div className="flex items-center justify-between"><div><h3 className="text-lg font-bold text-ink">點交結果 — {batchName}</h3><p className="text-xs text-ink-muted">儲存草稿僅暫存結果，尚未推動案件結案。</p></div><button type="button" onClick={onClose} className="text-sm text-ink-muted">關閉</button></div>
      {error && <div className="bg-danger-bg border border-danger/30 text-danger rounded-lg px-3 py-2 text-xs">{error}</div>}
      {canComplete && <div className="grid grid-cols-1 sm:grid-cols-3 gap-2"><select value={signer} onChange={(e) => setSigner(e.target.value)} className="h-10 border border-border rounded-lg px-2 text-sm"><option value="">選擇簽署人 *</option>{signers.map((s) => <option key={s.signer_contact_id} value={s.signer_contact_id}>{s.name ?? "未命名"}{s.title ? `（${s.title}）` : ""}</option>)}</select><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 border border-border rounded-lg px-2 text-sm"/><input value={onBehalf} onChange={(e) => setOnBehalf(e.target.value)} placeholder="代登記備註（選填）" className="h-10 border border-border rounded-lg px-2 text-sm"/></div>}
      <div className="flex-1 overflow-y-auto border border-border rounded-xl divide-y divide-border">{loading ? <div className="p-6 text-center">載入中…</div> : cases.filter((c) => c.in_scope === 1).length === 0 ? <div className="p-6 text-center text-sm text-ink-muted">此批次尚無納入案件。</div> : cases.filter((c) => c.in_scope === 1).map((c) => { const d = drafts[c.case_id] ?? { decision: "" as const, note: "", rework_reason: REWORK_REASONS[0] }; const editable = c.case_status === "internally_closed"; return <div key={c.case_id} className="p-3.5 space-y-2"><div><Link to={`/cases/${c.case_id}`} onClick={onClose} className="font-mono-num font-bold text-primary text-sm mr-2">{c.case_no}</Link><span className="text-sm">{c.description}</span>{!editable && <span className="ml-2 rounded bg-surface px-2 py-1 text-xs text-ink-muted">{c.case_status === "externally_closed" ? "已外部結案" : "尚未內結"}</span>}</div>{editable ? <><div className="flex gap-2">{(["pass", "fail"] as const).map((value) => <button type="button" key={value} onClick={() => setDrafts((p) => ({ ...p, [c.case_id]: { ...d, decision: d.decision === value ? "" : value } }))} className={`px-3 py-1.5 rounded-lg text-xs ${d.decision === value ? value === "pass" ? "bg-success text-white" : "bg-danger text-white" : "bg-surface text-ink-muted"}`}>{value === "pass" ? "通過" : "未過退回"}</button>)}</div>{d.decision === "fail" && <StitchSelect ariaLabel="未過原因" value={d.rework_reason} onChange={(v) => setDrafts((p) => ({ ...p, [c.case_id]: { ...d, rework_reason: v } }))} options={REWORK_REASONS.map((v) => ({ value: v, label: v }))}/>}<input value={d.note} onChange={(e) => setDrafts((p) => ({ ...p, [c.case_id]: { ...d, note: e.target.value } }))} placeholder="點交備註（選填）" className="w-full h-9 border border-border rounded-lg px-2 text-sm"/></> : <p className="text-xs text-ink-muted">此案件目前不可編輯點交結果。</p>}</div>; })}</div>
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-border text-sm">關閉</button><button type="button" disabled={busy || editableCases.length === 0} onClick={saveDraft} className="px-4 py-2 rounded-lg border border-primary text-primary text-sm font-semibold">儲存草稿</button>{canComplete && <button type="button" disabled={busy || !signer || !date} onClick={complete} className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold">完成點交</button>}</div>
    </div>
  </div>;
}
