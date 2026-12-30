import { useEffect, useMemo, useState } from "react";
import {
  completeHandoverBatch,
  getHandover,
  listHandovers,
  listHandoverSigners,
  logout,
  saveHandoverDraft,
} from "../api";
import type {
  HandoverCaseRow,
  HandoverDetail,
  HandoverResultInput,
  HandoverSigner,
  HandoverSummary,
} from "../types";
import { StitchSelect } from "../components/StitchSelect";
import { EntityRow } from "../components/entity/EntityRow";
import { taipeiToday } from "../utils/date";
const REWORK_REASONS = ["施工品質未達標", "清潔未完成", "二次破壞", "缺件/設備問題", "其他"] as const;

type DraftMap = Record<string, { decision: "" | "pass" | "fail"; note: string; rework_reason: string }>;

export default function SignerWorkbench() {
  const actor = localStorage.getItem("eng_actor");
  const doLogout = async () => {
    await logout();
    window.location.href = "/login";
  };
  const [batches, setBatches] = useState<HandoverSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [cases, setCases] = useState<HandoverDetail["cases"]>([]);
  const [signers, setSigners] = useState<HandoverSigner[]>([]);
  const [signerId, setSignerId] = useState<string>("");
  const [date, setDate] = useState<string>(() => taipeiToday());
  const [drafts, setDrafts] = useState<DraftMap>({});
  const [loading, setLoading] = useState(true);
  const [loadingCases, setLoadingCases] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadBatches = async () => {
    setLoading(true);
    setError(null);
    try {
      const [bRes, sRes] = await Promise.all([listHandovers(), listHandoverSigners()]);
      const planned = bRes.data.filter((b) => b.status === "planned");
      setBatches(planned);
      setSigners(sRes.data);
      const ownSigner = sRes.data.find((s) => s.signer_contact_id === `pc_${actor}`);
      if (ownSigner) setSignerId(ownSigner.signer_contact_id);
      else if (sRes.data[0]) setSignerId(sRes.data[0].signer_contact_id);
      if (planned[0] && !selectedId) setSelectedId(planned[0].id);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBatches();
  }, [actor]);

  useEffect(() => {
    if (!selectedId) {
      setCases([]);
      return;
    }
    setLoadingCases(true);
    setError(null);
    getHandover(selectedId)
      .then((res) => {
        const inScope = res.data.cases.filter((c) => c.in_scope === 1);
        setCases(inScope);
        const next: DraftMap = {};
        for (const c of inScope) {
          next[c.case_id] = {
            decision: c.result === "pass" || c.result === "fail" ? c.result : "",
            note: c.note ?? "",
            rework_reason: c.rework_reason ?? REWORK_REASONS[0],
          };
        }
        setDrafts(next);
      })
      .catch((e) => setError(String((e as Error)?.message ?? e)))
      .finally(() => setLoadingCases(false));
  }, [selectedId]);

  const editableCases = useMemo(() => cases.filter((c: HandoverCaseRow) => c.case_status === "internally_closed"), [cases]);

  const buildPayload = (): HandoverResultInput[] =>
    editableCases.flatMap((c: HandoverCaseRow) => {
      const d = drafts[c.case_id];
      if (!d || !d.decision) return [];
      return [
        {
          case_id: c.case_id,
          result: d.decision,
          note: d.note.trim() || undefined,
          rework_reason: d.decision === "fail" ? d.rework_reason : undefined,
        },
      ];
    });

  const handleSaveDraft = async () => {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveHandoverDraft(selectedId, buildPayload());
      setNotice(`已儲存草稿 ${res.data.updated} 筆；尚未推動結案`);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    if (!selectedId || !signerId || !date) {
      setError("完成點交必須選擇簽署人並填寫日期");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await completeHandoverBatch(selectedId, {
        signer_contact_id: signerId,
        handover_date: date,
        results: buildPayload(),
      });
      setNotice(`已完成點交 ${res.data.updated} 筆並鎖定`);
      setSelectedId("");
      await loadBatches();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink">
      <header className="sticky top-0 z-20 apple-material border-b border-border/70 px-4 sm:px-6 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold tracking-[-0.022em] text-ink">點交簽署工作台</h1>
          <p className="text-xs text-ink-muted">
            登入身份：{actor ?? "點交人員"}（僅顯示待點交批次與簽署作業）
          </p>
        </div>
        <button
          type="button"
          onClick={doLogout}
          className="px-3 py-1.5 rounded-xl text-xs font-medium border border-border bg-surface hover:bg-surface-muted text-ink transition-colors"
        >
          登出
        </button>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-4">
        {error && <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-4 py-2.5 text-sm">{error}</div>}
        {notice && <div className="bg-success-bg border border-success/30 text-success rounded-2xl px-4 py-2.5 text-sm">{notice}</div>}

        <section className="bg-surface border border-border/80 rounded-3xl p-4 apple-shadow-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-[-0.015em] text-ink">待點交批次（<span className="font-mono-num">{batches.length}</span>）</h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-52">
                <StitchSelect
                  ariaLabel="選擇簽署人"
                  value={signerId}
                  onChange={setSignerId}
                  placeholder="選擇簽署人 *"
                  options={signers.map((s) => ({
                    value: s.signer_contact_id,
                    label: `${s.name ?? "未命名"}${s.title ? `（${s.title}）` : ""}`,
                  }))}
                />
              </div>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10 border border-border rounded-xl px-3 text-base md:text-sm bg-surface"
              />
            </div>
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-ink-muted">載入待點交批次中…</div>
          ) : batches.length === 0 ? (
            <div className="py-8 text-center text-sm text-ink-muted">目前沒有待點交的批次。</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {batches.map((b) => (
                <EntityRow
                  key={b.id}
                  variant="chip"
                  ariaLabel={`${b.name}，${b.total_cases ?? 0} 案`}
                  active={selectedId === b.id}
                  activeTone="solid"
                  onClick={() => setSelectedId(b.id)}
                  titleSlot={<>{b.name}（{b.total_cases ?? 0} 案）</>}
                  className="px-3 py-2 rounded-xl text-xs font-semibold"
                />
              ))}
            </div>
          )}
        </section>

        {selectedId && (
          <section className="bg-surface border border-border/80 rounded-3xl p-4 apple-shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold tracking-[-0.015em] text-ink">批次案件簽署明細（可點交：<span className="font-mono-num">{editableCases.length}</span> 筆）</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy || editableCases.length === 0}
                  onClick={handleSaveDraft}
                  className="px-4 py-2 rounded-2xl border border-primary text-primary hover:bg-primary-light/60 text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  儲存草稿
                </button>
                <button
                  type="button"
                  disabled={busy || !signerId || !date || editableCases.length === 0}
                  onClick={handleComplete}
                  className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-50"
                >
                  完成點交
                </button>
              </div>
            </div>

            {loadingCases ? (
              <div className="py-8 text-center text-sm text-ink-muted">載入案件中…</div>
            ) : cases.length === 0 ? (
              <div className="py-8 text-center text-sm text-ink-muted">此批次尚無納入案件。</div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-2xl">
                {cases.map((c) => {
                  const d = drafts[c.case_id] ?? { decision: "" as const, note: "", rework_reason: REWORK_REASONS[0] };
                  const editable = c.case_status === "internally_closed";
                  return (
                    <div key={c.case_id} className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono-num font-bold text-primary text-sm mr-2">{c.case_no}</span>
                          <span className="text-sm text-ink">{c.description}</span>
                        </div>
                        {!editable && (
                          <span className="rounded-xl bg-canvas px-2 py-1 text-xs text-ink-muted">
                            {c.case_status === "externally_closed" ? "已外部結案" : "尚未內結"}
                          </span>
                        )}
                      </div>
                      {editable && (
                        <>
                          <div className="flex gap-2">
                            {(["pass", "fail"] as const).map((value) => (
                              <button
                                key={value}
                                type="button"
                                onClick={() =>
                                  setDrafts((p) => ({
                                    ...p,
                                    [c.case_id]: { ...d, decision: d.decision === value ? "" : value },
                                  }))
                                }
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                                  d.decision === value
                                    ? value === "pass"
                                      ? "bg-success text-white hover:opacity-90"
                                      : "bg-danger text-white hover:opacity-90"
                                    : "bg-canvas text-ink-muted border border-border hover:bg-surface-muted hover:text-ink"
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
                              onChange={(v) => setDrafts((p) => ({ ...p, [c.case_id]: { ...d, rework_reason: v } }))}
                              options={REWORK_REASONS.map((v) => ({ value: v, label: v }))}
                            />
                          )}
                          <textarea
                            rows={2}
                            value={d.note}
                            onChange={(e) => setDrafts((p) => ({ ...p, [c.case_id]: { ...d, note: e.target.value } }))}
                            placeholder="點交備註（選填）"
                            className="w-full resize-y border border-border rounded-xl px-3 py-1.5 text-base bg-canvas"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
