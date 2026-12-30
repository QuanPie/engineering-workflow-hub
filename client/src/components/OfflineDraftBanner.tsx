import { useCallback, useEffect, useState } from "react";
import {
  deleteOfflineDraft,
  listOfflineDrafts,
  subscribeOfflineDrafts,
  syncOfflineDraft,
  type OfflineDraft,
} from "../lib/offlineDrafts";
import { AlertToast } from "./AlertToast";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";

export function OfflineDraftBanner() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [drafts, setDrafts] = useState<OfflineDraft[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<OfflineDraft | null>(null);
  const [toast, setToast] = useState<{ title: string; message: string; tone: "success" | "error" } | null>(null);

  const refreshDrafts = useCallback(async () => {
    const list = await listOfflineDrafts();
    setDrafts(list);
  }, []);

  useEffect(() => {
    void refreshDrafts();
    const unsub = subscribeOfflineDrafts(() => {
      void refreshDrafts();
    });
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      unsub();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshDrafts]);

  const handleSyncOne = async (draft: OfflineDraft) => {
    if (!isOnline || syncingId || syncingAll) return;
    setSyncingId(draft.id);
    try {
      await syncOfflineDraft(draft, (msg) =>
        setProgressMap((prev) => ({ ...prev, [draft.id]: msg })),
      );
      setToast({ title: "草稿已上傳", message: "離線草稿已成功同步至伺服器", tone: "success" });
    } catch (err) {
      setToast({
        title: "上傳失敗",
        message: err instanceof Error ? err.message : "請確認網路與登入狀態後重試",
        tone: "error",
      });
    } finally {
      setProgressMap((prev) => {
        const next = { ...prev };
        delete next[draft.id];
        return next;
      });
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (!isOnline || syncingAll || syncingId || drafts.length === 0) return;
    setSyncingAll(true);
    let okCount = 0;
    let failCount = 0;
    for (const draft of drafts) {
      try {
        await syncOfflineDraft(draft, (msg) =>
          setProgressMap((prev) => ({ ...prev, [draft.id]: msg })),
        );
        okCount += 1;
      } catch {
        failCount += 1;
      } finally {
        setProgressMap((prev) => {
          const next = { ...prev };
          delete next[draft.id];
          return next;
        });
      }
    }
    setSyncingAll(false);
    if (failCount === 0) {
      setToast({ title: "全部上傳完成", message: `已成功上傳 ${okCount} 筆離線草稿`, tone: "success" });
    } else {
      setToast({
        title: "部分草稿上傳失敗",
        message: `成功 ${okCount} 筆、失敗 ${failCount} 筆，失敗項目已保留於草稿箱`,
        tone: "error",
      });
    }
  };

  if (isOnline && drafts.length === 0 && !toast) {
    return null;
  }

  return (
    <>
      <AlertToast
        open={Boolean(toast)}
        title={toast?.title}
        message={toast?.message ?? ""}
        tone={toast?.tone ?? "success"}
        position="top-right"
        onClose={() => setToast(null)}
      />

      {(!isOnline || drafts.length > 0) && (
        <div
          role="status"
          className={`mb-4 rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            !isOnline
              ? "bg-warning-bg border-warning-border text-warning"
              : "bg-primary-light border-primary/30 text-primary"
          }`}
        >
          <div className="flex items-center gap-2 font-medium min-w-0">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">
              {!isOnline ? "cloud_off" : "cloud_upload"}
            </span>
            <span className="truncate">
              {!isOnline
                ? `目前處於離線狀態${drafts.length > 0 ? `（本機尚有 ${drafts.length} 筆待上傳草稿）` : "，回報與照片可先暫存為本機草稿"}`
                : `本機尚有 ${drafts.length} 筆離線草稿待上傳`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {drafts.length > 0 && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className={`px-3 py-1.5 rounded-xl border ${!isOnline ? "border-warning-border" : "border-primary/40"} bg-surface hover:bg-surface-muted text-xs font-semibold transition-colors`}
              >
                查看草稿 ({drafts.length})
              </button>
            )}
            {isOnline && drafts.length > 0 && (
              <button
                type="button"
                disabled={syncingAll || Boolean(syncingId)}
                onClick={() => void handleSyncAll()}
                className="px-3 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-50 transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98]"
              >
                {syncingAll ? "上傳中..." : "立即全部上傳"}
              </button>
            )}
          </div>
        </div>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        ariaLabel="本機離線草稿箱"
        panelClassName="w-full max-w-lg bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-float space-y-4 max-h-[85dvh] flex flex-col overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between border-b border-border pb-3">
          <div>
            <h3 className="text-base font-bold tracking-tight text-ink">本機離線草稿箱</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              {isOnline ? "目前網路已連線，可隨時接續上傳。" : "目前無網路連線，草稿將安全保留於本機。"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            aria-label="關閉"
            className="min-w-9 min-h-9 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {drafts.length === 0 ? (
          <div className="py-8 text-center text-sm text-ink-muted">目前沒有待上傳的離線草稿</div>
        ) : (
          <div className="space-y-2.5 flex-1 min-h-0 overflow-y-auto pr-1">
            {drafts.map((d) => {
              const isBusy = syncingAll || syncingId === d.id;
              const progress = progressMap[d.id];
              return (
                <div key={d.id} className="rounded-2xl border border-border bg-surface-muted/40 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-xl bg-primary-light text-primary text-xs font-semibold">
                          {d.kind === "quick_report" ? "快速回報" : "補傳照片"}
                        </span>
                        <span className="text-xs font-mono-num text-ink-muted">
                          {d.createdAt.slice(0, 16).replace("T", " ")}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-ink truncate">
                        {d.kind === "quick_report"
                          ? d.payload.description
                          : `${d.caseNo} · ${d.fileName}`}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {d.kind === "quick_report"
                          ? `照片 ${d.photos.filter((p) => p.uploaded).length}/${d.photos.length} 張已傳${d.payload.locationLabel ? ` · ${d.payload.locationLabel}` : ""}`
                          : `階段：${d.phase === "before" ? "改善前" : d.phase === "during" ? "施作中" : "改善後"}`}
                      </div>
                      {progress && <div className="text-xs text-primary font-medium">{progress}</div>}
                      {d.lastError && !progress && (
                        <div className="text-xs text-danger">上次失敗：{d.lastError}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!isOnline || isBusy}
                        onClick={() => void handleSyncOne(d)}
                        className="px-3 py-1.5 rounded-xl border border-primary/40 bg-surface hover:bg-primary-light text-primary text-xs font-semibold disabled:opacity-40 transition-colors"
                      >
                        {isBusy ? "上傳中" : "上傳"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(d)}
                        className="px-2.5 py-1.5 rounded-xl border border-danger/40 text-danger hover:bg-danger-bg text-xs font-semibold disabled:opacity-40 transition-colors"
                      >
                        刪除
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="shrink-0 flex justify-end gap-2 pt-1 border-t border-border">
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            關閉
          </button>
          {isOnline && drafts.length > 0 && (
            <button
              type="button"
              disabled={syncingAll || Boolean(syncingId)}
              onClick={() => void handleSyncAll()}
              className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50 transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98]"
            >
              {syncingAll ? "全部上傳中..." : "全部上傳"}
            </button>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除離線草稿？"
        description="刪除後本機暫存的資料與照片將無法復原。"
        confirmLabel="確認刪除"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void deleteOfflineDraft(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </>
  );
}
