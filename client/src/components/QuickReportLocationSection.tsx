import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { LocationItem } from "../types";
import { StitchSelect } from "./StitchSelect";
import { EntityIdBadge } from "./entity/EntityIdBadge";
import { EntityRow } from "./entity/EntityRow";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";
import {
  PREFIX_LABELS,
  getLocationPrefix,
  loadRecentLocationIds,
  saveRecentLocationId,
} from "../utils/locationHelpers";

export interface QuickReportLocationSectionProps {
  existingLocations: LocationItem[];
  locationsLoading: boolean;
  locationsError: string | null;
  onRetryLoadLocations: () => void;
  selectedLocation: LocationItem | undefined;
  selectedLocationId: string;
  onSelectLocationId: (id: string) => void;
  locationMode: "select" | "unknown";
  onLocationModeChange: (mode: "select" | "unknown") => void;
  locationQuery: string;
  onLocationQueryChange: (q: string) => void;
  locationDetailNote: string;
  onLocationDetailNoteChange: (note: string) => void;
  unknownLocationDesc: string;
  onUnknownLocationDescChange: (desc: string) => void;
}

export function QuickReportLocationSection({
  existingLocations,
  locationsLoading,
  locationsError,
  onRetryLoadLocations,
  selectedLocation,
  onSelectLocationId,
  locationMode,
  onLocationModeChange,
  locationQuery,
  onLocationQueryChange,
  locationDetailNote,
  onLocationDetailNoteChange,
  unknownLocationDesc,
  onUnknownLocationDescChange,
}: QuickReportLocationSectionProps) {
  const deferredLocationQuery = useDeferredValue(locationQuery);
  const locationSearchPending = deferredLocationQuery !== locationQuery;
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedPrefix, setSelectedPrefix] = useState<string>("ALL");
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentLocationIds());
  const comboboxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  const recentLocations = useMemo(
    () =>
      recentIds
        .map((id) => existingLocations.find((l) => l.id === id))
        .filter((l): l is LocationItem => Boolean(l)),
    [recentIds, existingLocations]
  );

  const prefixGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const loc of existingLocations) {
      const p = getLocationPrefix(loc);
      if (p === "OTHER") continue;
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    const order = ["A", "C", "M", "P"];
    const keys = Array.from(counts.keys()).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return keys.map((key) => ({
      key,
      label: PREFIX_LABELS[key] ?? `${key} 區`,
      count: counts.get(key) ?? 0,
    }));
  }, [existingLocations]);

  const filteredLocations = useMemo(() => {
    return existingLocations.filter((loc) => {
      if (selectedPrefix !== "ALL" && getLocationPrefix(loc) !== selectedPrefix) {
        return false;
      }
      return matchesFuzzyQuery(deferredLocationQuery, [loc.drawing_code, loc.name, loc.aliases]);
    });
  }, [existingLocations, selectedPrefix, deferredLocationQuery]);

  const visibleOptions = useMemo(() => filteredLocations.slice(0, 50), [filteredLocations]);

  useEffect(() => {
    setActiveIndex(0);
  }, [locationQuery, selectedPrefix]);

  const handleSelectLocation = (loc: LocationItem) => {
    onSelectLocationId(loc.id);
    onLocationModeChange("select");
    onLocationQueryChange("");
    setIsDropdownOpen(false);
    setRecentIds(saveRecentLocationId(loc.id));
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
      setIsDropdownOpen(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, Math.max(visibleOptions.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      if (isDropdownOpen && visibleOptions[activeIndex]) {
        e.preventDefault();
        handleSelectLocation(visibleOptions[activeIndex]);
      }
    } else if (e.key === "Escape") {
      setIsDropdownOpen(false);
    }
  };

  return (
    <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-sm font-semibold text-ink">
          位置 <span className="text-danger">*</span>
        </label>
        <div className="inline-flex rounded-2xl p-1 bg-surface-muted text-xs">
          <button
            type="button"
            onClick={() => onLocationModeChange("select")}
            className={`px-2.5 py-1 rounded-xl transition-[background-color,color,transform] apple-ease ${
              locationMode === "select"
                ? "bg-surface text-ink font-semibold apple-shadow-card"
                : "text-ink-muted font-medium hover:text-ink"
            }`}
          >
            搜尋區域
          </button>
          <button
            type="button"
            onClick={() => onLocationModeChange("unknown")}
            className={`px-2.5 py-1 rounded-xl transition-[background-color,color,transform] apple-ease ${
              locationMode === "unknown"
                ? "bg-surface text-ink font-semibold apple-shadow-card"
                : "text-ink-muted font-medium hover:text-ink"
            }`}
          >
            不知道編號
          </button>
        </div>
      </div>

      {locationMode === "select" ? (
        selectedLocation ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-primary-light/60 border border-primary/30">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-xl bg-primary text-white">
                    {selectedLocation.drawing_code || selectedLocation.id}
                  </span>
                  <span className="text-base font-semibold text-ink truncate">
                    {selectedLocation.name}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectLocationId("")}
                className="shrink-0 text-xs font-semibold text-primary hover:underline px-2 py-1"
              >
                更換
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-ink-muted">
                細部位置補充（選填）
              </label>
              <input
                type="text"
                value={locationDetailNote}
                onChange={(e) => onLocationDetailNoteChange(e.target.value)}
                placeholder="例如：北側牆面、入口右側天花板"
                className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* 最近使用 */}
            {recentLocations.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-ink-muted">最近使用</div>
                <div className="flex flex-wrap gap-1.5">
                  {recentLocations.map((loc) => (
                    <EntityRow
                      key={loc.id}
                      variant="chip"
                      ariaLabel={`${loc.drawing_code || loc.id} ${loc.name}`}
                      onClick={() => handleSelectLocation(loc)}
                      leadingSlot={<EntityIdBadge>{loc.drawing_code || loc.id}</EntityIdBadge>}
                      titleSlot={<span className="text-ink font-medium">{loc.name}</span>}
                      className="px-2.5 py-1.5 rounded-xl text-xs"
                    />
                  ))}
                </div>
              </div>
            )}

      {/* 樓層 / 區段快速篩選 */}
      {prefixGroups.length > 1 && (
        <div className="flex items-center gap-2">
          <StitchSelect
            ariaLabel="區域樓層篩選"
            value={selectedPrefix}
            onChange={(v) => { setSelectedPrefix(v); setIsDropdownOpen(true); }}
            options={[
              { value: "ALL", label: `全部區域 (${existingLocations.length})` },
              ...prefixGroups
                .filter((g) => !/^unknow(n)?$/i.test(g.key))
                .map((g) => ({ value: g.key, label: `${g.label} (${g.count})` })),
            ]}
          />
        </div>
      )}

            {/* 名稱 + 編號自動建議下拉選單（Autocomplete Combobox） */}
            <div ref={comboboxRef} className="relative">
              <input
                type="text"
                role="combobox"
                aria-expanded={isDropdownOpen}
                aria-autocomplete="list"
                value={locationQuery}
                onFocus={() => setIsDropdownOpen(true)}
                onClick={() => setIsDropdownOpen(true)}
                onKeyDown={handleSearchKeyDown}
                onChange={(e) => {
                  onLocationQueryChange(e.target.value);
                  setIsDropdownOpen(true);
                }}
                placeholder="點此選擇，或輸入名稱／編號搜尋（例：發電機房、泵浦、P018）"
                className="w-full min-h-[48px] rounded-xl border border-border bg-surface px-3 pr-14 text-base text-ink focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
              />
              {locationSearchPending && (
                <span role="status" className="sr-only">搜尋中…</span>
              )}
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {locationQuery && (
                  <button
                    type="button"
                    onClick={() => { onLocationQueryChange(""); setIsDropdownOpen(true); }}
                    aria-label="清除搜尋"
                    className="text-ink-muted hover:text-ink px-1 inline-flex items-center"
                  >
                    <span className="material-symbols-outlined !text-[18px]">close</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsDropdownOpen((prev) => !prev)}
                  aria-label="展開區域選單"
                  className="text-ink-muted hover:text-primary px-1 inline-flex items-center"
                >
                  <span className="material-symbols-outlined !text-[20px]">
                    {isDropdownOpen ? "expand_less" : "expand_more"}
                  </span>
                </button>
              </div>

              {/* 自動彈出的建議選項列表 */}
              {isDropdownOpen && (
                <div
                  role="listbox"
                  className="absolute left-0 right-0 top-full mt-1 z-40 apple-material apple-hairline rounded-2xl apple-shadow-float max-h-64 overflow-y-auto divide-y divide-border/50"
                >
                  {locationsLoading ? (
                    <div className="p-4 text-center text-sm text-ink-muted">
                      載入區域清單中...
                    </div>
                  ) : locationsError ? (
                    <div className="p-4 text-center space-y-2">
                      <div className="text-xs text-danger">{locationsError}</div>
                      <button
                        type="button"
                        onClick={onRetryLoadLocations}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        重新載入
                      </button>
                    </div>
                  ) : visibleOptions.length > 0 ? (
                    <>
                      {visibleOptions.map((loc, idx) => (
                        <button
                          key={loc.id}
                          type="button"
                          role="option"
                          aria-selected={idx === activeIndex}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectLocation(loc);
                          }}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition ${
                            idx === activeIndex
                              ? "bg-primary-light/70"
                              : "hover:bg-surface-muted/60"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-ink truncate">
                              {loc.name}
                            </div>
                            {loc.aliases && (
                              <div className="text-xs text-ink-muted truncate">
                                別稱：{loc.aliases}
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold px-2 py-0.5 rounded-xl bg-surface-muted text-primary">
                            {loc.drawing_code || loc.id}
                          </span>
                        </button>
                      ))}
                      {filteredLocations.length > 50 && (
                        <div className="px-3 py-2 text-xs text-center text-ink-muted bg-canvas">
                          顯示前 50 筆（共 {filteredLocations.length} 筆），請繼續輸入關鍵字縮小範圍
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-4 text-center space-y-2">
                      <div className="text-sm text-ink-muted">
                        {locationQuery
                          ? `找不到符合「${locationQuery}」的區域`
                          : "目前沒有可選區域"}
                      </div>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onUnknownLocationDescChange(locationQuery.trim());
                          onLocationModeChange("unknown");
                          setIsDropdownOpen(false);
                        }}
                        className="text-xs font-semibold text-primary hover:underline"
                      >改用文字描述位置（標記為位置待確認）→</button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onLocationModeChange("unknown")}
              className="w-full text-left text-xs text-primary hover:underline pt-0.5"
            >
              找不到或不確定區域編號？點此先填位置描述，後續由工程主管補編號 →
            </button>
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          <div className="text-xs bg-warning-bg border border-warning-border text-warning rounded-2xl px-3 py-2">
            若圖面上有此區域但系統尚未建檔，或現場不確定編號，請直接輸入位置描述（可附上圖面編號）。案件將標記「位置待確認」，由工程主管於後台補建正式區域並綁定。
          </div>
          <textarea
            rows={3}
            value={unknownLocationDesc}
            onChange={(e) => onUnknownLocationDescChange(e.target.value)}
            placeholder="請描述現場位置（例：AA101 北側出入口、道班房外走廊轉角）"
            className="w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
          />
        </div>
      )}
    </section>
  );
}
