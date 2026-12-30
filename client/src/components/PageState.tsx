import type { ReactNode } from "react";

export function LoadingState({
  label = "載入中...",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={`p-6 flex items-center gap-2.5 text-sm text-ink-muted ${className}`}>
      <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  icon = "inbox",
  title,
  description,
  action,
  className = "",
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`p-8 rounded-3xl border border-border/80 bg-surface apple-shadow-card text-center flex flex-col items-center gap-2 ${className}`}
    >
      <span className="material-symbols-outlined text-[32px] text-ink-muted">{icon}</span>
      <div className="text-sm font-semibold text-ink">{title}</div>
      {description && <p className="text-xs text-ink-muted max-w-md">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  className = "",
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      className={`p-5 rounded-3xl bg-danger-bg border border-danger/30 text-danger flex flex-wrap items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-center gap-2 text-sm">
        <span className="material-symbols-outlined text-[18px]">error</span>
        <span>載入失敗：{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="h-8 px-3 rounded-xl border border-danger/40 bg-surface text-danger text-xs font-semibold hover:bg-danger/10 transition-colors"
        >
          重試
        </button>
      )}
    </div>
  );
}
