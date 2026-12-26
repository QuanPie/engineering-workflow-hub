import { useState } from "react";

export type SortDir = "asc" | "desc";

export function compareSortValues(
  a: string | number,
  b: string | number,
  dir: SortDir,
): number {
  const mult = dir === "asc" ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return (a - b) * mult;
  const sa = String(a);
  const sb = String(b);
  if (!sa && sb) return 1;
  if (sa && !sb) return -1;
  return sa.localeCompare(sb, "zh-Hant") * mult;
}

export function sortRows<T, K extends string>(
  rows: T[],
  sortKey: K | null,
  sortDir: SortDir,
  getValue: (row: T, key: K) => string | number,
): T[] {
  if (!sortKey) return rows;
  return [...rows].sort((a, b) =>
    compareSortValues(getValue(a, sortKey), getValue(b, sortKey), sortDir),
  );
}

export function useTableSort<K extends string>(onSortChange?: () => void) {
  const [sortKey, setSortKey] = useState<K | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const toggleSort = (key: K) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
    onSortChange?.();
  };

  return { sortKey, sortDir, toggleSort };
}
