import { useState } from "react";
import type { LocationItem } from "../../types";

export interface OtherBatchLocationInfo {
  handoverName: string;
  hasCases: boolean;
}

interface HandoverLocationDropdownProps {
  locations: LocationItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  lockedSelectedIds?: Set<string>;
  otherBatchMap?: Map<string, OtherBatchLocationInfo>;
}

export function HandoverLocationDropdown({
  locations,
  selectedIds,
  onChange,
  lockedSelectedIds,
  otherBatchMap,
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

  const isLockedSelected = (id: string) => Boolean(lockedSelectedIds?.has(id) && selectedIds.includes(id));
  const isBlockedConflict = (id: string) => {
    const info = otherBatchMap?.get(id);
    return Boolean(info && info.hasCases && !selectedIds.includes(id));
  };

  const toggle = (id: string) => {
    if (isLockedSelected(id) || isBlockedConflict(id)) return;
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id],
    );
  };

  const selectableFiltered = filtered.filter((l) => !isBlockedConflict(l.id));

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-10 px-3 rounded-2xl border border-border bg-surface text-sm text-ink flex items-center justify-between gap-2 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
      >
        <span className={`truncate ${selectedIds.length === 0 ? "text-ink-muted" : ""}`}>{label}</span>
        <span className="material-symbols-outlined text-[18px] text-ink-muted shrink-0">
          {open ? "expand_less" : "expand_more"}
        </span>
      </button>
      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-2xl apple-material apple-hairline apple-shadow-float overflow-hidden">
          <div className="p-2 border-b border-border/60 space-y-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋區域名稱或編號…"
              className="w-full h-8 px-2.5 rounded-xl border border-border bg-canvas text-base md:text-xs focus:border-primary focus:outline-none"
            />
            <div className="flex items-center justify-between px-0.5 text-[11px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink font-medium select-none">
                <input
                  type="checkbox"
                  checked={selectableFiltered.length > 0 && selectableFiltered.every((l) => selectedIds.includes(l.id))}
                  ref={(el) => {
                    if (!el) return;
                    const someSelected = selectableFiltered.some((l) => selectedIds.includes(l.id));
                    const allSelected = selectableFiltered.length > 0 && selectableFiltered.every((l) => selectedIds.includes(l.id));
                    el.indeterminate = someSelected && !allSelected;
                  }}
                  onChange={(e) => {
                    const filteredIds = selectableFiltered.map((l) => l.id);
                    if (e.target.checked) {
                      onChange(Array.from(new Set([...selectedIds, ...filteredIds])));
                    } else {
                      const filteredSet = new Set(filteredIds);
                      onChange(selectedIds.filter((id) => !filteredSet.has(id) || isLockedSelected(id)));
                    }
                  }}
                  className="rounded-xl border-border text-primary"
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
                const lockedHere = isLockedSelected(l.id);
                const otherInfo = otherBatchMap?.get(l.id);
                const blockedOther = isBlockedConflict(l.id);
                const disabled = lockedHere || blockedOther;
                return (
                  <label
                    key={l.id}
                    className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl text-xs ${
                      disabled
                        ? "opacity-60 cursor-not-allowed bg-surface-muted/40 text-ink-muted"
                        : checked
                          ? "cursor-pointer bg-primary-light/50 font-semibold text-primary hover:bg-primary-light/70"
                          : "cursor-pointer text-ink hover:bg-surface-muted"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggle(l.id)}
                        className="rounded-xl border-border text-primary shrink-0"
                      />
                      <span className="truncate">{l.name}{l.drawing_code ? `（${l.drawing_code}）` : ""}</span>
                    </span>
                    {lockedHere && (
                      <span className="px-1.5 py-0.5 rounded-xl bg-surface-muted border border-border text-[10px] text-ink-muted shrink-0">
                        本批有案
                      </span>
                    )}
                    {!lockedHere && otherInfo && (
                      <span
                        className={`px-1.5 py-0.5 rounded-xl text-[10px] shrink-0 ${
                          otherInfo.hasCases
                            ? "bg-danger-bg text-danger"
                            : "bg-warning-bg text-warning"
                        }`}
                      >
                        {otherInfo.hasCases
                          ? `「${otherInfo.handoverName}」有案`
                          : `在「${otherInfo.handoverName}」可改排`}
                      </span>
                    )}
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
