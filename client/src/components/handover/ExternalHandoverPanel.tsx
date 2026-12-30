import { useEffect, useState } from "react";
import { listHandovers } from "../../api";
import type { HandoverSummary } from "../../types";
import { ExternalHandoverSignModal } from "./ExternalHandoverSignModal";
import { EntityCard } from "../entity/EntityCard";

export function ExternalHandoverPanel() {
  const [batches, setBatches] = useState<HandoverSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reload = async () => {
    try {
      const res = await listHandovers();
      setBatches(res.data.filter((h) => h.status === "planned"));
      setError(null);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  return (
    <div className="bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-card space-y-3">
      <h2 className="text-base font-semibold tracking-[-0.015em] text-ink border-b border-border/60 pb-2.5">我的點交簽核</h2>
      {message && (
        <div className="bg-success-bg border border-success/30 text-success rounded-2xl px-3 py-2 text-sm">{message}</div>
      )}
      {error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-3 py-2 text-sm">{error}</div>
      )}
      {loading ? (
        <div className="text-sm text-ink-muted py-6 text-center">載入中…</div>
      ) : batches.length === 0 ? (
        <div className="text-sm text-ink-muted py-6 text-center">目前沒有指派給您的待簽核點交批次</div>
      ) : (
        <div className="space-y-2.5">
          {batches.map((h) => (
            <EntityCard
              key={h.id}
              layout="inline"
              padding="none"
              className="p-3.5"
              titleSlot={<div className="text-sm font-semibold text-ink truncate">{h.name}</div>}
              metaSlot={
                <div className="text-xs text-ink-muted">
                  預定日：{h.planned_date ?? "未定"} · 可簽核 {h.ready_cases}/{h.total_cases} 件
                </div>
              }
              actionSlot={
                <button
                  type="button"
                  onClick={() => setActiveId(h.id)}
                  className="min-h-[40px] px-4 rounded-xl border border-primary/40 bg-primary-light hover:bg-primary text-primary hover:text-white text-xs font-semibold transition-colors"
                >
                  登記簽核
                </button>
              }
            />
          ))}
        </div>
      )}
      <ExternalHandoverSignModal
        handoverId={activeId}
        onClose={() => setActiveId(null)}
        onSuccess={async (msg) => {
          setMessage(msg);
          setActiveId(null);
          await reload();
        }}
      />
    </div>
  );
}
