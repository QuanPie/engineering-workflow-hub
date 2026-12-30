import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getToastStackContainer } from "../lib/toastStack";
import { Dialog } from "./Dialog";
import { useI18n } from "../i18n";

export function RefreshButton({
  onRefresh,
  minSpinMs = 3000,
  doneMessage = "資料更新完成",
  className = "",
}: {
  onRefresh: () => Promise<boolean>;
  minSpinMs?: number;
  doneMessage?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [refreshing, setRefreshing] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);

  useEffect(() => {
    if (!doneOpen) return;
    const timer = window.setTimeout(() => setDoneOpen(false), 3500);
    return () => window.clearTimeout(timer);
  }, [doneOpen]);

  const handleClick = async () => {
    if (refreshing) return;
    setRefreshing(true);
    let ok = false;
    const minSpin = new Promise<void>((resolve) => window.setTimeout(resolve, minSpinMs));
    try {
      const [result] = await Promise.all([onRefresh(), minSpin]);
      ok = result;
    } catch {
      await minSpin;
      ok = false;
    } finally {
      setRefreshing(false);
      if (ok) setDoneOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={refreshing}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-sm font-medium text-ink transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98] disabled:opacity-60 ${className}`}
      >
        <span className={`material-symbols-outlined text-[18px] ${refreshing ? "animate-spin text-primary" : ""}`}>
          refresh
        </span>
        <span>{refreshing ? t("dash.refreshing") : t("dash.refresh")}</span>
      </button>

      <Dialog
        open={refreshing}
        closeOnBackdropClick={false}
        closeOnEscape={false}
        ariaLabel={t("dash.refreshing")}
        panelClassName="bg-surface border border-border/80 rounded-3xl apple-shadow-float px-6 py-5 flex items-center gap-3"
      >
        <span className="material-symbols-outlined text-[24px] text-primary animate-spin shrink-0">
          refresh
        </span>
        <span className="text-sm font-medium text-ink" aria-live="polite" aria-busy="true">
          {t("dash.refreshing")}
        </span>
      </Dialog>

      {doneOpen &&
        (() => {
          const toast = (
            <div
              role="status"
              className="pointer-events-auto max-w-sm apple-material apple-hairline apple-shadow-float rounded-2xl px-4 py-3 text-sm text-ink flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[18px] text-success shrink-0">
                  check_circle
                </span>
                <span className="truncate">{doneMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setDoneOpen(false)}
                className="p-1 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
                aria-label="關閉"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          );
          const stack = getToastStackContainer("top-right");
          return stack ? createPortal(toast, stack) : toast;
        })()}
    </>
  );
}
