import type { ReactNode } from "react";

export interface EntityCardProps {
  idSlot?: ReactNode;
  badgeSlot?: ReactNode;
  statusSlot?: ReactNode;
  titleSlot?: ReactNode;
  metaSlot?: ReactNode;
  mediaSlot?: ReactNode;
  actionSlot?: ReactNode;
  tone?: "default" | "blocked";
  gap?: "tight" | "normal" | "relaxed";
  layout?: "stack" | "inline";
  padding?: "default" | "compact" | "none";
  className?: string;
}

const GAP_CLASS: Record<NonNullable<EntityCardProps["gap"]>, string> = {
  tight: "space-y-1.5",
  normal: "space-y-2.5",
  relaxed: "space-y-3",
};

const PADDING_CLASS: Record<NonNullable<EntityCardProps["padding"]>, string> = {
  default: "p-4",
  compact: "p-2",
  none: "p-0",
};

/**
 * Canonical medium-density entity card shell (R1).
 * Views with the same card anatomy share this shell; visual differences are
 * expressed through slots instead of duplicated card markup.
 */
export function EntityCard({
  idSlot,
  badgeSlot,
  statusSlot,
  titleSlot,
  metaSlot,
  mediaSlot,
  actionSlot,
  tone = "default",
  gap = "normal",
  layout = "stack",
  padding = "default",
  className = "",
}: EntityCardProps) {
  const hasHeader = Boolean(idSlot || badgeSlot || statusSlot);
  const header = hasHeader ? (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {idSlot}
        {badgeSlot}
      </div>
      {statusSlot}
    </div>
  ) : null;

  if (layout === "inline") {
    return (
      <article
        className={`rounded-2xl border border-border bg-surface ${PADDING_CLASS[padding]} flex flex-wrap items-center gap-3 ${
          tone === "blocked" ? "border-l-4 border-l-[#FE5E2F] dark:border-l-[#B86A4B]" : ""
        } ${className}`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          {titleSlot}
          {metaSlot}
        </div>
        {actionSlot}
      </article>
    );
  }

  return (
    <article
      className={`rounded-2xl border border-border bg-surface ${PADDING_CLASS[padding]} ${
        tone === "blocked" ? "border-l-4 border-l-[#FE5E2F] dark:border-l-[#B86A4B]" : ""
      } ${GAP_CLASS[gap]} ${className}`}
    >
      {header}
      {mediaSlot}
      {titleSlot}
      {metaSlot}
      {actionSlot}
    </article>
  );
}
