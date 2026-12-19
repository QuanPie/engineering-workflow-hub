import { useState } from "react";
import type { LocationItem } from "../../types";

interface HandoverLocationDropdownProps {
  locations: LocationItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}

export function HandoverLocationDropdown({
  locations,
  selectedIds,
  onChange,
}: HandoverLocationDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = q
    ? locations.filter((l) =>
        `${l.name} ${l.drawing_code ?? ""}`.toLowerCase().includes(q),
      )
    : locations;
  const label =
    selectedIds.length === 0
      ? "不指定點交區域（選填）"
      : selectedIds.length === 1
        ? (() => {
            const loc = locations.find((l) => l.id === selectedIds[0]);
            return loc ? `${loc.name}${loc.drawing_code ? `（${loc.drawing_code}）` : ""}` : "已選 1 個區域";
          })()
        : `已選 ${selectedIds.length} 個區域`;

  const toggle = (id: string) => {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id],
    );
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink flex items-center justify-between gap-2 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
      >
        <span className={`truncate ${selectedIds.length === 0 ? "text-ink-muted" : ""}`}>{label}</span>
        <span className="material-symbols-outlined text-[18px] text-ink-muted shrink-0">
          {open ? "expand_less" : "expand_more"}
        </span>
      </button>
      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-border bg-surface shadow-lg overflow-hidden">
          <div className="p-2 border-b border-border/60 space-y-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋區域名稱或編號…"
              className="w-full h-8 px-2.5 rounded-lg border border-border bg-canvas text-xs focus:border-primary focus:outline-none"
            />
            <div className="flex items-center justify-between px-0.5 text-[11px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink font-medium select-none">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && filtered.every((l) => selectedIds.includes(l.id))}
                  ref={(el) => {
                    if (!el) return;
                    const someSelected = filtered.some((l) => selectedIds.includes(l.id));
                    const allSelected = filtered.length > 0 && filtered.every((l) => selectedIds.includes(l.id));
                    el.indeterminate = someSelected && !allSelected;
                  }}
                  onChange={(e) => {
                    const filteredIds = filtered.map((l) => l.id);
                    if (e.target.checked) {
                      onChange(Array.from(new Set([...selectedIds, ...filteredIds])));
                    } else {
                      const filteredSet = new Set(filteredIds);
                      onChange(selectedIds.filter((id) => !filteredSet.has(id)));
                    }
                  }}
                  className="rounded border-border text-primary"
                />
                <span>All{q ? "（篩選結果）" : ""}</span>
              </label>
              <span className="text-ink-muted font-mono-num">
                {filtered.length} 筆
              </span>
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-2.5 py-3 text-xs text-ink-muted text-center">找不到符合的區域</div>
            ) : (
              filtered.map((l) => {
                const checked = selectedIds.includes(l.id);
                return (
                  <label
                    key={l.id}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-surface-muted ${
                      checked ? "bg-primary-light/50 font-semibold text-primary" : "text-ink"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(l.id)}
                      className="rounded border-border text-primary"
                    />
                    <span className="truncate">{l.name}{l.drawing_code ? `（${l.drawing_code}）` : ""}</span>
                  </label>
                );
              })
            )}
          </div>
          <div className="px-2.5 py-1.5 border-t border-border/60 flex items-center justify-between text-[11px] bg-surface-muted/40">
            <span className="text-ink-muted">已選 {selectedIds.length} 個</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-primary font-semibold hover:underline"
            >
              完成
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
