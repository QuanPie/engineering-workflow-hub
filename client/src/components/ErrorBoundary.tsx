import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/** Top-level render guard so one broken view cannot blank the whole app. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI render error", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div role="alert" className="min-h-[100dvh] flex items-center justify-center bg-canvas p-6">
        <div className="w-full max-w-md rounded-3xl border border-border/80 bg-surface apple-shadow-card p-6 space-y-3 text-center">
          <span className="material-symbols-outlined text-danger text-4xl" aria-hidden="true">
            error_outline
          </span>
          <h1 className="text-lg font-bold tracking-tight text-ink">頁面發生錯誤</h1>
          <p className="text-sm text-ink-muted">
            請重載頁面後重試；若問題持續，請聯繫系統管理員。
          </p>
          <pre className="max-h-32 overflow-auto rounded-2xl bg-surface-muted p-2 text-left text-xs font-mono-num text-ink-muted whitespace-pre-wrap">
            {error.message}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-10 w-full rounded-2xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98]"
          >
            重載頁面
          </button>
        </div>
      </div>
    );
  }
}
