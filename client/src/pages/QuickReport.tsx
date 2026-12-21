import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { attachCaseLocation, createCase, getRole, listLocations, uploadEvidence } from "../api";
import type { LocationItem } from "../types";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PhotoAnnotator, type PhotoAnnotationData } from "../components/PhotoAnnotator";
import { StitchSelect } from "../components/StitchSelect";
import { EntityIdBadge } from "../components/entity/EntityIdBadge";
import { EntityRow } from "../components/entity/EntityRow";
import { useI18n } from "../i18n";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";

const SYMPTOMS = ["漏水", "功能異常", "破損", "收尾整理不良", "未施作／遺漏", "其他"];
const TRADES = ["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"];
const URGENCY_OPTIONS = ["一般", "緊急", "立即停工"];
const RECENT_LOC_STORAGE_KEY = "recent_location_ids";

const PREFIX_LABELS: Record<string, string> = {
  A: "A 區（地面層）",
  C: "C 區（穿堂／設備）",
  M: "M 區（夾層）",
  P: "P 區（月台層）",
  OTHER: "其他",
};

function getLocationPrefix(loc: LocationItem): string {
  const code = loc.drawing_code?.trim() ?? "";
  const m = code.match(/^([A-Za-z]+)/);
  return m ? m[1].toUpperCase() : "OTHER";
}

function loadRecentLocationIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_LOC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveRecentLocationId(id: string): string[] {
  const next = [id, ...loadRecentLocationIds().filter((x) => x !== id)].slice(0, 5);
  try {
    localStorage.setItem(RECENT_LOC_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

interface PhotoItem {
  file: File;
  previewUrl: string;
  phase: string;
  annotationData?: PhotoAnnotationData;
}

export default function QuickReport() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [existingLocations, setExistingLocations] = useState<LocationItem[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [locationMode, setLocationMode] = useState<"select" | "unknown">("select");
  const [locationQuery, setLocationQuery] = useState("");
  const deferredLocationQuery = useDeferredValue(locationQuery);
  const locationSearchPending = deferredLocationQuery !== locationQuery;
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedPrefix, setSelectedPrefix] = useState<string>("ALL");
  const [locationDetailNote, setLocationDetailNote] = useState("");
  const [unknownLocationDesc, setUnknownLocationDesc] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentLocationIds());
  const comboboxRef = useRef<HTMLDivElement | null>(null);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [reporterParty, setReporterParty] = useState("乙方");
  const [symptom, setSymptom] = useState("漏水");
  const [trade, setTrade] = useState("");
  const [priority, setPriority] = useState("一般");
  const [showMore, setShowMore] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [triedSubmit, setTriedSubmit] = useState(false);

  const isDirty =
    photos.length > 0 ||
    Boolean(selectedLocationId || locationQuery.trim() || locationDetailNote.trim() || unknownLocationDesc.trim()) ||
    Boolean(description.trim()) ||
    reporterParty !== "乙方" ||
    symptom !== "漏水" ||
    Boolean(trade) ||
    priority !== "一般";
  useDirtyExitGuard(isDirty);

  const fetchLocations = () => {
    setLocationsLoading(true);
    setLocationsError(null);
    listLocations()
      .then((locs) => {
        setExistingLocations(locs);
        const paramLoc = searchParams.get("loc")?.trim();
        if (paramLoc) {
          const match = locs.find(
            (l) =>
              l.id === paramLoc ||
              (l.drawing_code && l.drawing_code.toLowerCase() === paramLoc.toLowerCase())
          );
          if (match) {
            setSelectedLocationId(match.id);
            setLocationMode("select");
          }
        }
      })
      .catch((e) => {
        setLocationsError(`區域清單載入失敗（${(e as Error)?.message ?? e}）`);
      })
      .finally(() => {
        setLocationsLoading(false);
      });
  };

  useEffect(() => {
    fetchLocations();
  }, [searchParams]);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  const selectedLocation = useMemo(
    () => existingLocations.find((l) => l.id === selectedLocationId),
    [existingLocations, selectedLocationId]
  );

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
    setSelectedLocationId(loc.id);
    setLocationMode("select");
    setLocationQuery("");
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

  const onPickFiles = (files: FileList | null) => {
    if (!files) return;
    const next = [...photos];
    for (const f of Array.from(files)) {
      next.push({
        file: f,
        previewUrl: URL.createObjectURL(f),
        phase: "before",
      });
    }
    setPhotos(next);
  };

  const isGuest = !getRole();
  const hasLocation =
    locationMode === "select"
      ? Boolean(selectedLocationId)
      : Boolean(unknownLocationDesc.trim());
  const missing: string[] = [];
  if (photos.length === 0) missing.push("現場照片");
  if (!hasLocation) missing.push(locationMode === "select" ? "位置（區域名稱／編號）" : "位置描述");
  if (!description.trim()) missing.push("缺失描述");

  const submit = async () => {
    setTriedSubmit(true);
    if (missing.length > 0) {
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const locationDetail =
        locationMode === "unknown"
          ? `${unknownLocationDesc.trim()}（位置待確認）`
          : locationDetailNote.trim() || null;

      const r = await createCase({
        description: description.trim(),
        trade_id: trade || null,
        symptom_id: symptom || null,
        priority,
        reporter_party_id: reporterParty,
        location_id: locationMode === "select" ? selectedLocationId : undefined,
        location_code:
          locationMode === "select"
            ? selectedLocation?.drawing_code || undefined
            : undefined,
        location_detail: locationDetail,
        status: "new",
      });
      const caseId = r.data.id;

      if (locationMode === "select" && selectedLocationId) {
        setRecentIds(saveRecentLocationId(selectedLocationId));
        await attachCaseLocation(caseId, { location_id: selectedLocationId, is_primary: true });
      }

      for (const p of photos) {
        await uploadEvidence({
          caseId,
          file: p.file,
          phase: p.phase,
        });
      }

      navigate(isGuest ? "/portal" : `/cases/${caseId}`);
    } catch (e) {
      setMsg(`建立失敗：${(e as Error)?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-28 max-w-xl lg:max-w-6xl mx-auto space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to={isGuest ? "/portal" : getRole() === "pm" || getRole() === "admin" ? "/" : "/tasks"}
            className="min-h-[48px] px-2 inline-flex items-center text-[#1E4F8A] font-medium"
          >
            ← {t("report.back")}
          </Link>
          <h1 className="text-xl font-bold text-[#121C2A]">{t("report.title")}</h1>
        </div>
      </div>

      {msg && (
        <div className="bg-[#FFDAD6] border border-red-300 text-[#BA1A1A] rounded-lg px-4 py-3 text-sm font-medium">
          {msg}
        </div>
      )}

      {/* 1. 照片區（必填，合併拍照與相簿 + 非破壞性標註） */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="block text-sm font-semibold text-[#121C2A]">
            現場照片 <span className="text-[#BA1A1A]">*</span>
          </label>
          <span className="text-xs text-[#424750]">
            {photos.length > 0 ? `已附 ${photos.length} 張` : "至少需上傳 1 張"}
          </span>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => onPickFiles(e.target.files)}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[52px] rounded-xl bg-[#1E4F8A] hover:bg-[#163C6B] text-white font-semibold text-base flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition"
        >
          <span>📷</span>
          <span>{t("report.pickPhoto")}</span>
        </button>

        {photos.length > 0 && (
          <div className="grid grid-cols-3 gap-2.5">
            {photos.map((p, idx) => (
              <div
                key={idx}
                className="relative rounded-lg overflow-hidden border border-[#C3C6D1] bg-white"
              >
                <img
                  src={p.previewUrl}
                  alt={`現場照片 ${idx + 1}`}
                  className="w-full h-24 object-cover"
                  loading="lazy"
                  decoding="async"
                />
                <div className="p-1.5 flex items-center justify-between gap-1 bg-white">
                  <span className="text-xs font-medium text-[#424750]">
                    {p.annotationData?.annotations.length ? "已標註" : "改善前"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingIdx(idx)}
                    className="text-xs font-semibold text-[#1E4F8A] px-1.5 py-0.5 rounded bg-[#EFF4FF]"
                  >
                    標註
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. 位置（名稱／編號雙向搜尋 + 樓層分區篩選 + 不知道編號可先填描述） */}
      <section className="bg-white rounded-xl border border-[#C3C6D1] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="block text-sm font-semibold text-[#121C2A]">
            位置 <span className="text-[#BA1A1A]">*</span>
          </label>
          <div className="inline-flex rounded-lg border border-[#C3C6D1] p-0.5 bg-slate-50 text-xs">
            <button
              type="button"
              onClick={() => setLocationMode("select")}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                locationMode === "select"
                  ? "bg-[#1E4F8A] text-white shadow-sm"
                  : "text-[#424750] hover:text-[#121C2A]"
              }`}
            >
              搜尋區域
            </button>
            <button
              type="button"
              onClick={() => setLocationMode("unknown")}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                locationMode === "unknown"
                  ? "bg-[#1E4F8A] text-white shadow-sm"
                  : "text-[#424750] hover:text-[#121C2A]"
              }`}
            >
              不知道編號
            </button>
          </div>
        </div>

        {locationMode === "select" ? (
          selectedLocation ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg bg-[#EFF4FF] border border-[#1E4F8A]/30">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#1E4F8A] text-white">
                      {selectedLocation.drawing_code || selectedLocation.id}
                    </span>
                    <span className="text-base font-semibold text-[#121C2A] truncate">
                      {selectedLocation.name}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLocationId("")}
                  className="shrink-0 text-xs font-semibold text-[#1E4F8A] hover:underline px-2 py-1"
                >
                  更換
                </button>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#424750]">
                  細部位置補充（選填）
                </label>
                <input
                  type="text"
                  value={locationDetailNote}
                  onChange={(e) => setLocationDetailNote(e.target.value)}
                  placeholder="例如：北側牆面、入口右側天花板"
                  className="w-full min-h-[44px] rounded-lg border border-[#C3C6D1] px-3 text-base md:text-sm text-[#121C2A] focus:border-[#1E4F8A] focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* 最近使用 */}
              {recentLocations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[#424750]">最近使用</div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentLocations.map((loc) => (
                      <EntityRow
                        key={loc.id}
                        variant="chip"
                        ariaLabel={`${loc.drawing_code || loc.id} ${loc.name}`}
                        onClick={() => handleSelectLocation(loc)}
                        leadingSlot={<EntityIdBadge>{loc.drawing_code || loc.id}</EntityIdBadge>}
                        titleSlot={<span className="text-ink font-medium">{loc.name}</span>}
                        className="px-2.5 py-1.5 rounded-lg text-xs"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* 樓層 / 區段快速篩選（下拉選單，排除 UNKNOW/UNKNOWN 避免與「不知道編號」重疊） */}
              {prefixGroups.length > 1 && (
                <div className="flex items-center gap-2">
                  <StitchSelect
                    ariaLabel="區域樓層篩選"
                    value={selectedPrefix}
                    onChange={(v) => {
                      setSelectedPrefix(v);
                      setIsDropdownOpen(true);
                    }}
                    options={[
                      { value: "ALL", label: `全部區域 (${existingLocations.length})` },
                      ...prefixGroups
                        .filter((g) => !/^unknow(n)?$/i.test(g.key))
                        .map((g) => ({
                          value: g.key,
                          label: `${g.label} (${g.count})`,
                        })),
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
                    setLocationQuery(e.target.value);
                    setIsDropdownOpen(true);
                  }}
                  placeholder="點此選擇，或輸入名稱／編號搜尋（例：發電機房、泵浦、P018）"
                  className="w-full min-h-[48px] rounded-lg border border-[#C3C6D1] bg-white px-3 pr-14 text-base text-[#121C2A] focus:border-[#1E4F8A] focus:ring-2 focus:ring-[#1E4F8A]/15 focus:outline-none"
                />
                {locationSearchPending && (
                  <span role="status" className="sr-only">搜尋中…</span>
                )}
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {locationQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocationQuery("");
                        setIsDropdownOpen(true);
                      }}
                      aria-label="清除搜尋"
                      className="text-ink-muted hover:text-ink px-1 text-sm"
                    >
                      ✕
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsDropdownOpen((prev) => !prev)}
                    aria-label="展開區域選單"
                    className="text-slate-500 hover:text-[#1E4F8A] px-1 text-sm"
                  >
                    {isDropdownOpen ? "▲" : "▼"}
                  </button>
                </div>

                {/* 自動彈出的建議選項列表 */}
                {isDropdownOpen && (
                  <div
                    role="listbox"
                    className="absolute left-0 right-0 top-full mt-1 z-40 bg-white border border-[#1E4F8A]/30 rounded-xl shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100"
                  >
                    {locationsLoading ? (
                      <div className="p-4 text-center text-sm text-slate-500">
                        載入區域清單中...
                      </div>
                    ) : locationsError ? (
                      <div className="p-4 text-center space-y-2">
                        <div className="text-xs text-[#BA1A1A]">{locationsError}</div>
                        <button
                          type="button"
                          onClick={fetchLocations}
                          className="text-xs font-semibold text-[#1E4F8A] hover:underline"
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
                                ? "bg-[#EFF4FF]"
                                : "hover:bg-slate-50"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#121C2A] truncate">
                                {loc.name}
                              </div>
                              {loc.aliases && (
                                <div className="text-xs text-slate-500 truncate">
                                  別稱：{loc.aliases}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-[#1E4F8A]">
                              {loc.drawing_code || loc.id}
                            </span>
                          </button>
                        ))}
                        {filteredLocations.length > 50 && (
                          <div className="px-3 py-2 text-xs text-center text-slate-500 bg-slate-50">
                            顯示前 50 筆（共 {filteredLocations.length} 筆），請繼續輸入關鍵字縮小範圍
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="p-4 text-center space-y-2">
                        <div className="text-sm text-slate-500">
                          {locationQuery
                            ? `找不到符合「${locationQuery}」的區域`
                            : "目前沒有可選區域"}
                        </div>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setUnknownLocationDesc(locationQuery.trim());
                            setLocationMode("unknown");
                            setIsDropdownOpen(false);
                          }}
                          className="text-xs font-semibold text-[#1E4F8A] hover:underline"
                        >
                          改用文字描述位置（標記為位置待確認）→
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setLocationMode("unknown")}
                className="w-full text-left text-xs text-[#1E4F8A] hover:underline pt-0.5"
              >
                找不到或不確定區域編號？點此先填位置描述，後續由工程主管補編號 →
              </button>
            </div>
          )
        ) : (
          <div className="space-y-2.5">
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              若圖面上有此區域但系統尚未建檔，或現場不確定編號，請直接輸入位置描述（可附上圖面編號）。案件將標記「位置待確認」，由工程主管於後台補建正式區域並綁定。
            </div>
            <textarea
              rows={3}
              value={unknownLocationDesc}
              onChange={(e) => setUnknownLocationDesc(e.target.value)}
              placeholder="請描述現場位置（例：AA101 北側出入口、道班房外走廊轉角）"
              className="w-full resize-y rounded-lg border border-[#C3C6D1] px-3 py-2 text-base text-[#121C2A] focus:border-[#1E4F8A] focus:outline-none"
            />
          </div>
        )}
      </section>

      {/* 3. 核心必填：缺失描述 & 提出方 */}
      <section className="bg-white rounded-xl border border-[#C3C6D1] p-4 space-y-4">
        <div className="space-y-1.5">
          <label className="block text-sm font-semibold text-[#121C2A]">
            缺失描述 <span className="text-[#BA1A1A]">*</span>
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="一句話說明問題（可描述多句細節）"
            className="w-full resize-y rounded-lg border border-[#C3C6D1] px-3 py-2 text-base text-[#121C2A] focus:border-[#1E4F8A] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-semibold text-[#121C2A]">
            提出方
          </label>
          <StitchSelect
            ariaLabel="提出方"
            value={reporterParty}
            onChange={setReporterParty}
            buttonClassName="h-12 px-3 text-base"
            options={[
              { value: "乙方", label: "乙方" },
              { value: "甲方", label: "甲方" },
              { value: "監造", label: "監造" },
              { value: "平行包", label: "平行包" },
            ]}
          />
        </div>
      </section>

      {/* 4. 折疊區「事後再補」 */}
      <section className="bg-white rounded-xl border border-[#C3C6D1]">
        <button
          type="button"
          onClick={() => setShowMore(!showMore)}
          className="w-full min-h-[48px] px-4 rounded-xl flex items-center justify-between text-sm font-semibold text-[#424750] hover:bg-slate-50"
        >
          <span>事後再補（緊急程度、工種、現象）</span>
          <span className="material-symbols-outlined text-[20px] text-[#424750]">
            {showMore ? "expand_less" : "expand_more"}
          </span>
        </button>

        {showMore && (
          <div className="p-4 pt-0 space-y-3 border-t border-slate-100">
            <div className="space-y-1.5 pt-3">
              <label className="block text-sm font-semibold text-[#121C2A]">
                緊急程度
              </label>
              <StitchSelect
                ariaLabel="緊急程度"
                value={priority}
                onChange={setPriority}
                buttonClassName="h-12 px-3 text-base"
                options={URGENCY_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#121C2A]">
                工種
              </label>
              <StitchSelect
                ariaLabel="工種"
                value={trade}
                onChange={setTrade}
                buttonClassName="h-12 px-3 text-base"
                options={[
                  { value: "", label: "未指定" },
                  ...TRADES.map((t) => ({ value: t, label: t })),
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#121C2A]">
                現象
              </label>
              <StitchSelect
                ariaLabel="現象"
                value={symptom}
                onChange={setSymptom}
                buttonClassName="h-12 px-3 text-base"
                options={SYMPTOMS.map((s) => ({ value: s, label: s }))}
              />
            </div>
          </div>
        )}
      </section>

      {/* 5. 送出按鈕區（置於表單底部，不被手機導覽列遮擋） */}
      <div className="pt-2 pb-24 md:pb-8">
        <div className="max-w-xl lg:max-w-6xl mx-auto space-y-2">
          {triedSubmit && missing.length > 0 && (
            <p className="text-xs font-medium text-[#BA1A1A] text-center">
              還缺：{missing.join(" / ")}
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            className={`w-full min-h-[48px] rounded-xl font-semibold text-base text-white transition ${
              missing.length > 0 || busy
                ? "bg-slate-400 cursor-not-allowed"
                : "bg-[#1E4F8A] hover:bg-[#163C6B]"
            }`}
          >
            {busy ? t("report.submitting") : t("report.submit")}
          </button>
        </div>
      </div>

      {/* 非破壞性照片標註編輯器 */}
      {editingIdx !== null && photos[editingIdx] && (
        <PhotoAnnotator
          open={true}
          imageUrl={photos[editingIdx].previewUrl}
          initialData={photos[editingIdx].annotationData}
          defaultLocationCode={
            selectedLocation?.drawing_code ||
            selectedLocation?.name ||
            unknownLocationDesc.trim() ||
            undefined
          }
          onCancel={() => setEditingIdx(null)}
          onSave={(data) => {
            setPhotos((prev) =>
              prev.map((item, i) =>
                i === editingIdx ? { ...item, annotationData: data } : item
              )
            );
            setEditingIdx(null);
          }}
        />
      )}
    </div>
  );
}
