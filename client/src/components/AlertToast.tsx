import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type AlertTone = "success" | "info" | "error";

export interface AlertToastProps {
  open: boolean;
  title?: string;
  message: string;
  tone?: AlertTone;
  autoDismissMs?: number;
  exitDurationMs?: number;
  onClose: () => void;
}

const TONE_STYLES: Record<AlertTone, { icon: string; container: string; iconColor: string; role: "status" | "alert" }> = {
  success: {
    icon: "check_circle",
    container: "bg-surface border-success/40 text-ink shadow-xl",
    iconColor: "text-success",
    role: "status",
  },
  info: {
    icon: "info",
    container: "bg-surface border-primary/40 text-ink shadow-xl",
    iconColor: "text-primary",
    role: "status",
  },
  error: {
    icon: "error",
    container: "bg-surface border-danger/40 text-ink shadow-xl",
    iconColor: "text-danger",
    role: "alert",
  },
};

export function AlertToast({
  open,
  title,
  message,
  tone = "success",
  autoDismissMs = 2800,
  exitDurationMs = 500,
  onClose,
}: AlertToastProps) {
  const [rendered, setRendered] = useState(open);
  const [active, setActive] = useState(false);
  const lastContentRef = useRef({ title, message, tone });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  if (open) {
    lastContentRef.current = { title, message, tone };
  }

  useEffect(() => {
    if (open) {
      setRendered(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setActive(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setActive(false);
    const timer = window.setTimeout(() => setRendered(false), exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, exitDurationMs]);

  useEffect(() => {
    if (!open || autoDismissMs <= 0) return;
    const timer = window.setTimeout(() => {
      onCloseRef.current();
    }, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [open, message, title, tone, autoDismissMs]);

  if (!rendered) return null;

  const content = open ? { title, message, tone } : lastContentRef.current;
  const styles = TONE_STYLES[content.tone ?? "success"];
  const transitionMs = open ? 180 : exitDurationMs;

  const node = (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-md pointer-events-none"
      aria-live={styles.role === "alert" ? "assertive" : "polite"}
    >
      <div
        role={styles.role}
        className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3.5 backdrop-blur-md transition-[opacity,transform] ease-out motion-reduce:transition-none ${styles.container} ${
          active ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-2 pointer-events-none"
        }`}
        style={{ transitionDuration: `${transitionMs}ms` }}
      >
        <span className={`material-symbols-outlined text-[22px] shrink-0 mt-0.5 ${styles.iconColor}`}>
          {styles.icon}
        </span>
        <div className="flex-1 min-w-0">
          {content.title && <div className="text-sm font-bold leading-snug">{content.title}</div>}
          <div className="text-xs text-ink-muted leading-relaxed break-words">{content.message}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉提示"
          className="text-ink-muted hover:text-ink p-0.5 rounded-lg hover:bg-surface-muted transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(node, document.body) : node;
}
