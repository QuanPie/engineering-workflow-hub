import type { ReactNode } from "react";

export interface EntityRowProps {
  leadingSlot?: ReactNode;
  titleSlot: ReactNode;
  metaSlot?: ReactNode;
  badgeSlot?: ReactNode;
  actionSlot?: ReactNode;
  variant?: "row" | "chip";
  active?: boolean;
  activeTone?: "tint" | "solid";
  disabled?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  ariaPressed?: boolean;
  className?: string;
}

const ROW_BASE = "w-full flex items-center justify-between gap-2 text-left transition-colors";
const ROW_ACTIVE = "bg-primary text-white border-primary";
const ROW_IDLE = "hover:bg-surface-muted";
const CHIP_BASE = "inline-flex items-center gap-1.5 border transition-colors disabled:opacity-50";
const CHIP_ACTIVE = "bg-primary-light border-primary text-primary font-semibold";
const CHIP_IDLE = "border-border bg-surface text-ink-muted hover:bg-surface-muted";

/**
 * Canonical compact entity row / chip shell (R1, R6).
 * Interactive rows always render as a real <button> so keyboard and screen
 * reader users get the same affordance as pointer users.
 */
export function EntityRow({
  leadingSlot,
  titleSlot,
  metaSlot,
  badgeSlot,
  actionSlot,
  variant = "row",
  active = false,
  activeTone = "tint",
  disabled = false,
  onClick,
  ariaLabel,
  ariaPressed,
  className = "",
}: EntityRowProps) {
  const content =
    variant === "chip" ? (
      <>
        {leadingSlot}
        {titleSlot}
        {badgeSlot}
      </>
    ) : (
      <>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {leadingSlot}
          <div className="min-w-0">
            {titleSlot}
            {metaSlot}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {badgeSlot}
          {actionSlot}
        </div>
      </>
    );

  const activeClass =
    activeTone === "solid" ? "bg-primary text-white border-primary" : CHIP_ACTIVE;
  const shared = {
    type: "button" as const,
    onClick,
    disabled,
    "aria-label": ariaLabel,
    "aria-pressed": ariaPressed ?? (onClick ? active : undefined),
    className:
      variant === "chip"
        ? `${CHIP_BASE} ${active ? activeClass : CHIP_IDLE} ${className}`
        : `${ROW_BASE} ${active ? ROW_ACTIVE : ROW_IDLE} ${className}`,
  };

  if (onClick) return <button {...shared}>{content}</button>;
  return (
    <div className={shared.className.replace("hover:bg-surface-muted", "")}>
      {content}
    </div>
  );
}
