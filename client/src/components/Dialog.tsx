import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEscapeKey } from "../hooks/useEscapeKey";

export type DialogVariant = "center" | "drawer-right" | "sheet-bottom" | "responsive-bottom";

export interface DialogProps {
  open: boolean;
  onClose?: () => void;
  children: ReactNode;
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
  backdropClassName = "bg-ink/40 backdrop-blur-sm",
  containerClassName = "",
  panelClassName,
  role = "dialog",
  ariaLabel,
  ariaLabelledBy,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  durationMs = DEFAULT_ENTER_DURATION_MS,
  exitDurationMs = DEFAULT_EXIT_DURATION_MS,
}: DialogProps) {
  const { rendered, active } = useDialogTransition(open, exitDurationMs);
  const transitionMs = open ? durationMs : exitDurationMs;
  const lastChildrenRef = useRef<ReactNode>(null);

  if (open && children !== null && children !== undefined && children !== false) {
    lastChildrenRef.current = children;
  }

  useEscapeKey(open && closeOnEscape && Boolean(onClose), () => {
    onClose?.();
  });

  if (!rendered) return null;

  const content = open ? children : lastChildrenRef.current;

  // Default viewport cap for panels; callers may opt out with their own
  // max-h-* / h-dvh / overflow-* utilities (e.g. full-screen annotator).
  const panelHasHeight = /\b(?:max-h-|h-dvh|h-screen|h-\[[^\]]*d?vh\])/.test(panelClassName ?? "");
  const panelHasOverflow = /\boverflow-(?:y-auto|auto|hidden|scroll|y-scroll)\b/.test(panelClassName ?? "");
  const heightClass = panelClassName && !panelHasHeight ? "max-h-[85dvh]" : "";
  const overflowClass = panelClassName && !panelHasOverflow ? "overflow-y-auto" : "";

  const dialogNode = (
    <div
      className={`fixed inset-0 ${zIndexClass} ${getContainerLayout(variant)} ${backdropClassName} transition-opacity ease-out motion-reduce:transition-none ${
        active ? "opacity-100" : "opacity-0 pointer-events-none"
      } ${containerClassName}`}
      style={{ transitionDuration: `${transitionMs}ms` }}
      aria-hidden={!open}
      onClick={closeOnBackdropClick && onClose ? onClose : undefined}
    >
      <dialog
        open
        className={`${panelClassName ? `relative m-0 border-0 text-inherit ${heightClass} ${overflowClass} ${panelClassName}` : "contents"} ${
          panelClassName
            ? `transition-[opacity,transform] ease-out motion-reduce:transition-none ${getPanelTransition(variant, active)}`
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
    </div>
  );

  return typeof document !== "undefined" ? createPortal(dialogNode, document.body) : dialogNode;
}
