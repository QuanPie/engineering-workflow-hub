import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { useEscapeKey } from "../hooks/useEscapeKey";

export type DialogVariant = "center" | "drawer-right" | "sheet-bottom" | "responsive-bottom";

export interface DialogRenderContext {
  requestClose: () => void;
}

export interface DialogProps {
  open: boolean;
  onClose?: () => void;
  children: ReactNode | ((ctx: DialogRenderContext) => ReactNode);
  variant?: DialogVariant;
  zIndexClass?: string;
  backdropClassName?: string;
  containerClassName?: string;
  panelClassName?: string;
  role?: "dialog" | "alertdialog";
  ariaLabel?: string;
  ariaLabelledBy?: string;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  dirty?: boolean;
  dirtyConfirmMessage?: string;
  durationMs?: number;
  exitDurationMs?: number;
}

const DEFAULT_ENTER_DURATION_MS = 180;
const DEFAULT_EXIT_DURATION_MS = 500;

export function useDialogTransition(
  open: boolean,
  exitDurationMs = DEFAULT_EXIT_DURATION_MS,
) {
  const [rendered, setRendered] = useState(open);
  const [active, setActive] = useState(false);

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

  return { rendered, active };
}

function getContainerLayout(variant: DialogVariant): string {
  switch (variant) {
    case "drawer-right":
      return "flex justify-end";
    case "sheet-bottom":
      return "flex items-end";
    case "responsive-bottom":
      return "flex items-end sm:items-center justify-center sm:p-4";
    case "center":
    default:
      return "flex items-center justify-center p-4";
  }
}

function getPanelTransition(variant: DialogVariant, active: boolean): string {
  switch (variant) {
    case "drawer-right":
      return active ? "opacity-100 translate-x-0" : "opacity-0 translate-x-6";
    case "sheet-bottom":
      return active ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8";
    case "responsive-bottom":
      return active
        ? "opacity-100 translate-y-0 sm:scale-100"
        : "opacity-0 translate-y-4 sm:translate-y-0 sm:scale-95";
    case "center":
    default:
      return active ? "opacity-100 scale-100" : "opacity-0 scale-95";
  }
}

export function Dialog({
  open,
  onClose,
  children,
  variant = "center",
  zIndexClass = "z-50",
  backdropClassName = "bg-black/35 dark:bg-black/60 backdrop-blur-[4px]",
  containerClassName = "",
  panelClassName,
  role = "dialog",
  ariaLabel,
  ariaLabelledBy,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  dirty = false,
  dirtyConfirmMessage = "確定要放棄目前的輸入並關閉視窗嗎？",
  durationMs = DEFAULT_ENTER_DURATION_MS,
  exitDurationMs = DEFAULT_EXIT_DURATION_MS,
}: DialogProps) {
  const { rendered, active } = useDialogTransition(open, exitDurationMs);
  const transitionMs = open ? durationMs : exitDurationMs;
  const lastChildrenRef = useRef<ReactNode>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  useDirtyExitGuard(open && Boolean(dirty));

  useEffect(() => {
    if (!open || !dirty) {
      setConfirmDiscardOpen(false);
    }
  }, [open, dirty]);

  const requestClose = () => {
    if (dirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose?.();
  };

  const resolvedChildren =
    typeof children === "function" ? children({ requestClose }) : children;

  if (
    open &&
    resolvedChildren !== null &&
    resolvedChildren !== undefined &&
    resolvedChildren !== false
  ) {
    lastChildrenRef.current = resolvedChildren;
  }

  useEscapeKey(open && closeOnEscape && Boolean(onClose) && !confirmDiscardOpen, () => {
    requestClose();
  });

  useEscapeKey(open && confirmDiscardOpen, () => {
    setConfirmDiscardOpen(false);
  });

  if (!rendered) return null;

  const content = open ? resolvedChildren : lastChildrenRef.current;

  // Default viewport cap for panels; callers may opt out with their own
  // max-h-* / h-dvh / overflow-* utilities (e.g. full-screen annotator).
  const panelHasHeight = /\b(?:max-h-|h-dvh|h-screen|h-full|h-\[[^\]]*d?vh\])/.test(panelClassName ?? "");
  const panelHasOverflow = /\boverflow-(?:y-auto|auto|hidden|scroll|y-scroll)\b/.test(panelClassName ?? "");
  const heightClass = panelClassName && !panelHasHeight && variant !== "drawer-right" ? "max-h-[85dvh]" : "";
  const overflowClass = panelClassName && !panelHasOverflow ? "overflow-y-auto" : "";

  const dialogNode = (
    <div
      className={`fixed inset-0 ${zIndexClass} ${getContainerLayout(variant)} ${backdropClassName} transition-opacity apple-ease motion-reduce:transition-none ${
        active ? "opacity-100" : "opacity-0 pointer-events-none"
      } ${containerClassName}`}
      style={{ transitionDuration: `${transitionMs}ms` }}
      aria-hidden={!open}
      onClick={closeOnBackdropClick && onClose ? requestClose : undefined}
    >
      <dialog
        open
        className={`${panelClassName ? `relative m-0 border-0 text-inherit ${heightClass} ${overflowClass} ${panelClassName}` : "contents"} ${
          panelClassName
            ? `transition-[opacity,transform] apple-ease motion-reduce:transition-none ${getPanelTransition(variant, active)}`
            : ""
        }`}
        style={panelClassName ? { transitionDuration: `${transitionMs}ms` } : undefined}
        role={role === "alertdialog" ? "alertdialog" : undefined}
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={panelClassName ? (e) => e.stopPropagation() : undefined}
      >
        {content}
      </dialog>
      {confirmDiscardOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="尚有未送出的變更"
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-[4px] p-4"
        >
          <div className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-3xl bg-surface border border-border/80 p-5 apple-shadow-float space-y-4">
            <div className="space-y-1">
              <h4 className="text-base font-bold tracking-[-0.015em] text-ink">尚有未送出的變更</h4>
              <p className="text-sm text-ink-muted leading-relaxed">{dirtyConfirmMessage}</p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="px-4 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-sm font-medium text-ink transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98]"
              >
                繼續編輯
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardOpen(false);
                  onClose?.();
                }}
                className="px-4 py-2 rounded-2xl bg-danger hover:opacity-90 text-white text-sm font-semibold transition-[opacity,transform] duration-150 apple-ease active:scale-[0.98]"
              >
                放棄並關閉
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(dialogNode, document.body) : dialogNode;
}
