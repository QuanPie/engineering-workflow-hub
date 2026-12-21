import type { ReactNode } from "react";

/** Shared sub-primitive for case numbers / drawing codes across card and row densities (R1). */
export function EntityIdBadge({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`font-mono-num font-semibold text-primary ${className}`}>
      {children}
    </span>
  );
}
