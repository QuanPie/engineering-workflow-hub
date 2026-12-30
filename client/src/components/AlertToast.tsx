import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getToastStackContainer, type ToastStackPosition } from "../lib/toastStack";

export type AlertTone = "success" | "info" | "error";

export interface AlertToastAction {
  label: string;
  onClick: () => void;
}

export interface AlertToastProps {
  open: boolean;
  title?: string;
  message: string;
  tone?: AlertTone;
  position?: ToastStackPosition;
  autoDismissMs?: number;
  exitDurationMs?: number;
  action?: AlertToastAction;
  onClose: () => void;
}

const TONE_STYLES: Record<AlertTone, { icon: string; container: string; iconColor: string; role: "status" | "alert" }> = {
  success: {
    icon: "check_circle",
    container: "apple-material apple-hairline apple-shadow-float border-success/40 text-ink",
    iconColor: "text-success",
    role: "status",
  },
  info: {
    icon: "info",
    container: "apple-material apple-hairline apple-shadow-float border-primary/40 text-ink",
    iconColor: "text-primary",
    role: "status",
  },
  error: {
    icon: "error",
    container: "apple-material apple-hairline apple-shadow-float border-danger/40 text-ink",
    iconColor: "text-danger",
    role: "alert",
  },
};

export function AlertToast({
  open,
  title,
  message,
  tone = "success",
  position = "top-center",
  autoDismissMs = 2800,
  exitDurationMs = 500,
  action,
  onClose,
}: AlertToastProps) {
  const [rendered, setRendered] = useState(open);
  const [active, setActive] = useState(false);
  const lastContentRef = useRef({ title, message, tone, action });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  if (open) {
    lastContentRef.current = { title, message, tone, action };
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

  const content = open ? { title, message, tone, action } : lastContentRef.current;
  const styles = TONE_STYLES[content.tone ?? "success"];
  const transitionMs = open ? 180 : exitDurationMs;

  const node = (
    <div
      role={styles.role}
      aria-live={styles.role === "alert" ? "assertive" : "polite"}
      className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3.5 transition-[opacity,transform] apple-ease motion-reduce:transition-none ${styles.container} ${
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
        {content.action && (
          <button
            type="button"
            onClick={() => {
              const fn = content.action?.onClick;
              onClose();
              fn?.();
            }}
            className="mt-2 inline-flex items-center gap-1 rounded-xl bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20 transition-colors"
          >
            <span>{content.action.label}</span>
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="關閉提示"
        className="text-ink-muted hover:text-ink p-0.5 rounded-full hover:bg-surface-muted transition-colors shrink-0"
      >
        <span className="material-symbols-outlined text-[18px]">close</span>
      </button>
    </div>
  );

  const stack = getToastStackContainer(position);
  return stack ? createPortal(node, stack) : node;
}
