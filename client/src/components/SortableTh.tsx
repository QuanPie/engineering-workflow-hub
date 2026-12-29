import type { SortDir } from "../hooks/useTableSort";

interface SortableThProps<K extends string> {
  sortKey: K;
  activeKey: K | null;
  sortDir: SortDir;
  onToggle: (key: K) => void;
  label: string;
  className?: string;
  align?: "left" | "center" | "right";
}

export function SortableTh<K extends string>({
  sortKey,
  activeKey,
  sortDir,
  onToggle,
  label,
  className = "",
  align = "left",
}: SortableThProps<K>) {
  const active = activeKey === sortKey;
  const ariaSort = active
    ? sortDir === "asc"
      ? "ascending"
      : "descending"
    : "none";
  const icon = active
    ? sortDir === "asc"
      ? "keyboard_arrow_up"
      : "keyboard_arrow_down"
    : "unfold_more";
  const alignClass =
    align === "center"
      ? "justify-center"
      : align === "right"
        ? "justify-end"
        : "";

  return (
    <th aria-sort={ariaSort} className={className}>
      <button
        type="button"
        onClick={() => onToggle(sortKey)}
        className={`inline-flex items-center gap-0.5 font-semibold transition-colors hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-xl cursor-pointer ${alignClass} ${
          active ? "text-primary" : "text-ink-muted"
        }`}
      >
        <span>{label}</span>
        <span
          className={`material-symbols-outlined text-[13px] leading-none ${
            active ? "text-primary" : "text-slate-300 dark:text-slate-600"
          }`}
          aria-hidden="true"
        >
          {icon}
        </span>
      </button>
    </th>
  );
}
