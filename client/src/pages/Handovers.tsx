import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  assignHandoverEngineers,
  createHandover,
  getHandover,
  listHandovers,
  submitHandoverResult,
} from "../api";

const ENGINEERS = [
  { id: "eng_1", label: "eng_1（黃俊堅）" },
  { id: "eng_2", label: "eng_2（黃慶文）" },
  { id: "eng_3", label: "eng_3（張豪顯）" },
  { id: "eng_4", label: "eng_4（林志明）" },
  { id: "eng_5", label: "eng_5（陳冠宇）" },
];

export default function Handovers() {
  const [batches, setBatches] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [resultsMap, setResultsMap] = useState<Record<string, { result: "pass" | "fail"; note: string }>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newAssignees, setNewAssignees] = useState<string[]>([]);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editAssignees, setEditAssignees] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBatches = async (keepSelected?: string | null) => {
    try {
      const r = await listHandovers();
      const list = r.data ?? [];
      setBatches(list);
      const target = keepSelected ?? selectedId ?? list[0]?.id ?? null;
      if (target) {
        setSelectedId(target);
        loadDetail(target);
      }
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  const loadDetail = async (id: string) => {
    try {
      const r = await getHandover(id);
      setDetail(r.data);
      const map: Record<string, { result: "pass" | "fail"; note: string }> = {};
      for (const c of r.data.cases ?? []) {
        map[c.case_id] = {
          result: c.result === "fail" ? "fail" : "pass",
          note: c.note ?? "",
        };
      }
      setResultsMap(map);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const toggleInList = (list: string[], id: string, setList: (v: string[]) => void) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await createHandover({
        name: newName.trim(),
        planned_date: newDate || undefined,
        assignee_ids: newAssignees,
      });
      setNewName("");
      setNewDate("");
      setNewAssignees([]);
      setShowCreate(false);
      setMsg(`已建立點交批次「${r.data.name}」`);
      await loadBatches(r.data.id);
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAssignees = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await assignHandoverEngineers(detail.id, editAssignees);
      setShowAssignModal(false);
      setMsg("已更新點交批次指派工程師");
      await loadBatches(detail.id);
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitResults = async () => {
    if (!detail || !detail.cases?.length) return;
    setBusy(true);
    setError(null);
    try {
      const payload = detail.cases.map((c: any) => ({
        case_id: c.case_id,
        result: resultsMap[c.case_id]?.result ?? "pass",
        note: resultsMap[c.case_id]?.note || undefined,
      }));
      await submitHandoverResult(detail.id, payload);
      setMsg("已登記點交結果（通過案件已轉為外部結案）");
      await loadBatches(detail.id);
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-ink">點交批次管理（D6 / D7）</h1>
          <p className="text-xs text-ink-muted mt-0.5">
            建立點交批次、指派複數負責工程師，並登記外部點交結果
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold flex items-center gap-1.5 transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]">add</span>
          <span>建立點交批次</span>
        </button>
      </div>

      {msg && (
        <div className="bg-success-bg border border-success/30 text-success rounded-xl px-4 py-2.5 text-sm flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="text-xs underline">關閉</button>
        </div>
      )}
      {error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-xl px-4 py-2.5 text-sm">
          {error}
        </div>
      )}

      {/* 批次卡片列 */}
      {batches.length === 0 ? (
        <div className="bg-surface border border-border rounded-xl p-8 text-center text-sm text-ink-muted">
          目前尚無點交批次，可點擊右上角「建立點交批次」或從「Case 清單」勾選案件加入。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {batches.map((b) => {
            const active = b.id === selectedId;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelectedId(b.id);
                  loadDetail(b.id);
                }}
                className={`text-left bg-surface border rounded-xl p-4 shadow-sm space-y-3 transition-all ${
                  active ? "border-primary ring-2 ring-primary/20" : "border-border hover:border-primary/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-ink text-sm">{b.name}</div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                      b.status === "completed"
                        ? "bg-success-bg text-success"
                        : "bg-primary-light text-primary"
                    }`}
                  >
                    {b.status === "completed" ? "已完成" : "預定中"}
                  </span>
                </div>
                <div className="text-xs text-ink-muted font-mono-num">
                  預定點交日：{b.planned_date ?? "未設定"}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-muted">準備度</span>
                    <span className="font-mono-num font-semibold text-ink">
                      {b.readiness_pct}%（{b.ready_cases}/{b.total_cases} 件）
                    </span>
                  </div>
                  <div className="h-2 bg-surface-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: `${b.readiness_pct}%` }}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {(b.assignees ?? []).length === 0 ? (
                    <span className="text-[11px] text-ink-muted">尚未指派工程師</span>
                  ) : (
                    b.assignees.map((eid: string) => (
                      <span
                        key={eid}
                        className="px-2 py-0.5 rounded bg-surface-muted border border-border text-[11px] font-mono-num text-ink"
                      >
                        {eid}
                      </span>
                    ))
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 選定批次明細與結果登記 */}
      {detail && (
        <section className="bg-surface border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">{detail.name} — 點交範圍明細</h2>
              <div className="text-xs text-ink-muted mt-0.5">
                指派工程師：
                {(detail.assignees ?? []).length > 0 ? detail.assignees.join("、") : "尚未指派"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditAssignees(detail.assignees ?? []);
                setShowAssignModal(true);
              }}
              className="h-9 px-3.5 rounded-lg border border-primary/40 bg-primary-light/50 hover:bg-primary-light text-primary text-xs font-semibold flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[16px]">group_add</span>
              <span>指派工程師（可複選）</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-surface-muted/60 border-b border-border text-xs font-semibold text-ink-muted">
                  <th className="py-3 px-4">案號</th>
                  <th className="py-3 px-4">缺失描述</th>
                  <th className="py-3 px-4">目前狀態</th>
                  <th className="py-3 px-4">點交結果</th>
                  <th className="py-3 px-4">備註</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(detail.cases ?? []).map((c: any) => {
                  const cur = resultsMap[c.case_id] ?? { result: "pass", note: "" };
                  return (
                    <tr key={c.case_id} className="hover:bg-surface-muted/30">
                      <td className="py-3 px-4 font-mono-num font-semibold text-primary whitespace-nowrap">
                        <Link to={`/cases/${c.case_id}`} className="hover:underline">
                          {c.case_no}
                        </Link>
                      </td>
                      <td className="py-3 px-4 text-ink max-w-xs truncate">{c.description}</td>
                      <td className="py-3 px-4 text-xs text-ink-muted whitespace-nowrap">
                        {c.case_status}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex rounded-lg border border-border overflow-hidden text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setResultsMap((m) => ({
                                ...m,
                                [c.case_id]: { ...cur, result: "pass" },
                              }))
                            }
                            className={`px-3 py-1.5 font-semibold ${
                              cur.result === "pass"
                                ? "bg-success text-white"
                                : "bg-surface text-ink-muted"
                            }`}
                          >
                            通過
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setResultsMap((m) => ({
                                ...m,
                                [c.case_id]: { ...cur, result: "fail" },
                              }))
                            }
                            className={`px-3 py-1.5 font-semibold ${
                              cur.result === "fail"
                                ? "bg-danger text-white"
                                : "bg-surface text-ink-muted"
                            }`}
                          >
                            未通過
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={cur.note}
                          onChange={(e) =>
                            setResultsMap((m) => ({
                              ...m,
                              [c.case_id]: { ...cur, note: e.target.value },
                            }))
                          }
                          placeholder="點交備註..."
                          className="h-8 px-2.5 border border-border rounded text-xs w-44 bg-surface text-ink"
                        />
                      </td>
                    </tr>
                  );
                })}
                {(!detail.cases || detail.cases.length === 0) && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-ink-muted">
                      此批次尚無案件，請至「Case 清單」勾選案件後點擊「加入點交批次」。
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {detail.cases?.length > 0 && (
            <div className="px-5 py-3.5 border-t border-border bg-canvas/50 flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={handleSubmitResults}
                className="h-10 px-5 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                確認登記點交結果（外部結案）
              </button>
            </div>
          )}
        </section>
      )}

      {/* Modal 1: 建立點交批次 */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md bg-surface border border-border rounded-xl p-6 shadow-lg space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">建立點交批次</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">批次名稱 *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="例如：B1F 月台層第一階段點交"
                  className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">預定點交日</label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  指派負責工程師（可複選）
                </label>
                <div className="grid grid-cols-1 gap-1.5 max-h-40 overflow-y-auto border border-border rounded-lg p-2.5 bg-canvas/40">
                  {ENGINEERS.map((eng) => (
                    <label key={eng.id} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newAssignees.includes(eng.id)}
                        onChange={() => toggleInList(newAssignees, eng.id, setNewAssignees)}
                      />
                      <span className="text-ink">{eng.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold"
              >
                確認建立
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: 指派複數工程師 */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveAssignees}
            className="w-full max-w-sm bg-surface border border-border rounded-xl p-6 shadow-lg space-y-4"
          >
            <h3 className="text-base font-bold text-ink">指派點交負責工程師（可複選）</h3>
            <div className="space-y-2 border border-border rounded-lg p-3 bg-canvas/40">
              {ENGINEERS.map((eng) => (
                <label key={eng.id} className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editAssignees.includes(eng.id)}
                    onChange={() => toggleInList(editAssignees, eng.id, setEditAssignees)}
                  />
                  <span className="text-ink">{eng.label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold"
              >
                儲存指派
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
