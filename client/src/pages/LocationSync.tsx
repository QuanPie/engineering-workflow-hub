import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { attachCaseLocation, createLocation, deleteLocation, listCases, listLocations, updateLocation } from "../api";
import type { Case, LocationItem } from "../types";
import { AlertToast } from "../components/AlertToast";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Dialog } from "../components/Dialog";
import { StitchSelect } from "../components/StitchSelect";
import { EntityIdBadge } from "../components/entity/EntityIdBadge";
import { EntityRow } from "../components/entity/EntityRow";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";
import { SortableTh } from "../components/SortableTh";
import { sortRows, useTableSort } from "../hooks/useTableSort";

type UnmappedSortKey = "case_no" | "location_detail" | "description";
type LocationSortKey = "drawing_code" | "name" | "aliases" | "location_type";

export default function LocationSync() {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [unmappedCases, setUnmappedCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ title: string; message: string; tone: "success" | "error" } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // PM 新增正式區域表單
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [newType, setNewType] = useState<"space" | "area">("space");
  const [creating, setCreating] = useState(false);
  const hasUnsavedCreateForm = Boolean(newCode.trim() || newName.trim() || newAliases.trim());
  useDirtyExitGuard(hasUnsavedCreateForm && !creating);
  const [pendingCreate, setPendingCreate] = useState<{
    code: string;
    name: string;
    aliases: string;
    location_type: "space" | "area";
  } | null>(null);

  // 編輯正式區域 Modal
  const [editLoc, setEditLoc] = useState<LocationItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editAliases, setEditAliases] = useState("");
  const [editType, setEditType] = useState<"space" | "area">("space");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // 刪除正式區域確認 Modal
  const [deleteTarget, setDeleteTarget] = useState<LocationItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // 綁定確認目標（兩段式防呆）
  const [pendingBindLoc, setPendingBindLoc] = useState<LocationItem | null>(null);

  // 搜尋主檔
  const [search, setSearch] = useState("");

  // 待確認案件綁定 Modal（避免每列渲染 202 個 <option> 造成 DOM 卡頓）
  const [bindModalCase, setBindModalCase] = useState<Case | null>(null);
  const [bindModalQuery, setBindModalQuery] = useState("");
  const deferredBindModalQuery = useDeferredValue(bindModalQuery);
  const deferredSearch = useDeferredValue(search);
  const [bindingCaseId, setBindingCaseId] = useState<string | null>(null);
  const unmappedSort = useTableSort<UnmappedSortKey>();
  const locSort = useTableSort<LocationSortKey>();


  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [locs, casesRes] = await Promise.all([listLocations(), listCases({})]);
      setLocations(locs);
      const pending = (casesRes.data ?? []).filter((c) => !c.primary_location_name);
      setUnmappedCases(pending);
    } catch (e) {
      setError(`載入失敗：${(e as Error)?.message ?? e}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    const code = newCode.trim().toUpperCase();
    const name = newName.trim();
    if (!code || !name) {
      setError("請填寫區域編號與區域名稱");
      return;
    }
    setError(null);
    setPendingCreate({
      code,
      name,
      aliases: newAliases.trim(),
      location_type: newType,
    });
  };

  const executeCreate = async () => {
    if (!pendingCreate || creating) return;
    const target = pendingCreate;
    setCreating(true);
    setError(null);
    try {
      await createLocation({
        project_id: "t_demo",
        drawing_code: target.code,
        name: target.name,
        aliases: target.aliases,
        location_type: target.location_type,
      });
      setToast({ title: "新增區域成功", message: `已新增正式區域：${target.code} ${target.name}`, tone: "success" });
      setNewCode("");
      setNewName("");
      setNewAliases("");
      setPendingCreate(null);
      await loadAll();
    } catch (err) {
      const m = (err as Error)?.message ?? String(err);
      setError(m);
      setToast({ title: "新增區域失敗", message: m, tone: "error" });
      setPendingCreate(null);
    } finally {
      setCreating(false);
    }
  };

  const handleBindCase = async (caseItem: Case, locId: string) => {
    if (bindingCaseId) return;
    setBindingCaseId(caseItem.id);
    setError(null);
    try {
      await attachCaseLocation(caseItem.id, { location_id: locId, is_primary: true });
      const loc = locations.find((l) => l.id === locId);
      setToast({
        title: "補綁位置成功",
        message: `已將 #${caseItem.case_no} 綁定至 ${loc?.drawing_code ?? ""} ${loc?.name ?? ""}`.trim(),
        tone: "success",
      });
      setPendingBindLoc(null);
      setBindModalCase(null);
      setBindModalQuery("");
      await loadAll();
    } catch (err) {
      const m = (err as Error)?.message ?? String(err);
      setError(m);
      setToast({ title: "補綁位置失敗", message: m, tone: "error" });
    } finally {
      setBindingCaseId(null);
    }
  };

  const openEditLocation = (loc: LocationItem) => {
    setEditLoc(loc);
    setEditName(loc.name ?? "");
    setEditAliases(loc.aliases ?? "");
    setEditType((loc.location_type === "area" ? "area" : "space"));
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLoc || savingEdit) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError("區域名稱不可為空");
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    setError(null);
    try {
      const cleanedAliases = editAliases.trim();
      const res = await updateLocation(editLoc.id, {
        name: trimmedName,
        aliases: cleanedAliases,
        location_type: editType,
      });
      setLocations((prev) =>
        prev.map((item) => (item.id === editLoc.id ? { ...item, ...res.data } : item))
      );
      setToast({
        title: "更新區域成功",
        message: `已更新 ${editLoc.drawing_code ?? trimmedName}（${trimmedName}）`,
        tone: "success",
      });
      setEditLoc(null);
    } catch (err) {
      const m = (err as Error)?.message ?? String(err);
      setEditError(m);
      setToast({ title: "更新區域失敗", message: m, tone: "error" });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteLocation(deleteTarget.id);
      setLocations((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setToast({
        title: "刪除區域成功",
        message: `已刪除正式區域：${deleteTarget.drawing_code ?? ""} ${deleteTarget.name}`.trim(),
        tone: "success",
      });
      setDeleteTarget(null);
    } catch (err) {
      const m = (err as Error)?.message ?? String(err);
      setError(m);
      setToast({ title: "刪除區域失敗", message: m, tone: "error" });
    } finally {
      setDeleting(false);
    }
  };

  const modalLocations = useMemo(() => {
    if (!deferredBindModalQuery.trim()) return locations.slice(0, 40);
    return locations
      .filter((l) => matchesFuzzyQuery(deferredBindModalQuery, [l.drawing_code, l.name, l.aliases]))
      .slice(0, 40);
  }, [locations, deferredBindModalQuery]);

  const filteredLocations = useMemo(() => {
    if (!deferredSearch.trim()) return locations;
    return locations.filter((l) => matchesFuzzyQuery(deferredSearch, [l.drawing_code, l.name, l.aliases]));
  }, [locations, deferredSearch]);

  const sortedUnmappedCases = useMemo(() => {
    return sortRows(unmappedCases, unmappedSort.sortKey, unmappedSort.sortDir, (c, key) => {
      switch (key) {
        case "case_no": return c.case_no ?? "";
        case "location_detail": return c.location_detail ?? "";
        case "description": return c.description ?? "";
      }
    });
  }, [unmappedCases, unmappedSort.sortKey, unmappedSort.sortDir]);

  const sortedLocations = useMemo(() => {
    return sortRows(filteredLocations, locSort.sortKey, locSort.sortDir, (l, key) => {
      switch (key) {
        case "drawing_code": return l.drawing_code ?? "";
        case "name": return l.name ?? "";
        case "aliases": return l.aliases ?? "";
        case "location_type": return l.location_type ?? "";
      }
    });
  }, [filteredLocations, locSort.sortKey, locSort.sortDir]);

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-ink-muted mb-1">
            <Link to="/admin" className="text-primary hover:underline">管理員設定</Link>
            <span>/</span>
            <span>區域主檔與位置管理</span>
          </div>
          <h1 className="text-[22px] leading-[30px] font-bold tracking-[-0.022em] text-ink">區域編號主檔管理（工程主管／管理員）</h1>
          <p className="text-xs text-ink-muted mt-0.5">
            僅工程主管與系統管理員可新增正式區域；現場未建檔位置可於下方補建並改綁至正式區域。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled
            title="平面圖總覽功能製作中"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-border bg-surface-muted text-sm font-medium text-ink-muted opacity-60 cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[18px]">map</span>
            <span>平面圖總覽（製作中）</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-ink text-sm font-semibold transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            <span>重新整理</span>
          </button>
        </div>
      </div>

      <AlertToast
        open={Boolean(toast)}
        title={toast?.title ?? ""}
        message={toast?.message ?? ""}
        tone={toast?.tone ?? "success"}
        position="top-right"
        onClose={() => setToast(null)}
      />
      {error && (
        <div className="bg-danger-bg border border-danger-border text-danger rounded-2xl px-4 py-2.5 text-sm">
          {error}
        </div>
      )}

      {/* 1. PM 新增正式區域表單 */}
      <form
        onSubmit={handleCreate}
        className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold tracking-[-0.015em] text-ink">新增正式區域（圖面有、系統尚未建檔）</h2>
          <span className="text-xs text-ink-muted">限工程主管 / 管理員</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-ink-muted mb-1">區域編號 *</label>
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="例：P031、AA101"
              className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm font-mono uppercase focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-ink-muted mb-1">區域名稱 *</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例：雨水處理設施機房(二)、北側出入口"
              className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-ink-muted mb-1">別稱（選填，逗號分隔）</label>
            <input
              type="text"
              value={newAliases}
              onChange={(e) => setNewAliases(e.target.value)}
              placeholder="例：南側泵浦房, 抽水機房, 泵室2"
              className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-4 flex flex-wrap lg:flex-nowrap items-end gap-2">
            <div className="flex-1 min-w-[130px]">
              <label className="block text-xs font-medium text-ink-muted mb-1">類型</label>
              <StitchSelect
                ariaLabel="類型"
                value={newType}
                onChange={(v) => setNewType(v as "space" | "area")}
                buttonClassName="h-10 px-2.5 text-sm"
                options={[
                  { value: "space", label: "空間 (space)" },
                  { value: "area", label: "區域 (area)" },
                ]}
              />
            </div>
            <button
              type="submit"
              disabled={creating || !newCode.trim() || !newName.trim()}
              className="inline-flex items-center justify-center gap-1 min-h-[40px] px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {!creating && <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>}
              <span>{creating ? "建立中..." : "新增區域"}</span>
            </button>
          </div>
        </div>
      </form>

      {/* 2. 尚未綁定正式區域的案件（待 PM 補綁） */}
      <div className="bg-surface border border-border/80 apple-shadow-card rounded-3xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-warning-bg">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-ink">
              待補綁正式區域的案件（<span className="font-mono-num">{unmappedCases.length}</span> 件）
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              包含現場以「不知道編號」回報或匯入時查無編號的案件；請先於上方補建區域後直接綁定。
            </p>
          </div>
        </div>
        {loading && unmappedCases.length === 0 ? (
          <div className="p-6 text-center text-sm text-ink-muted">載入中...</div>
        ) : unmappedCases.length === 0 ? (
          <div className="p-6 text-center text-sm text-ink-muted">目前所有案件皆已綁定正式區域</div>
        ) : (
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-surface-muted border-b border-border text-xs font-semibold text-ink-muted">
                <tr>
                  <SortableTh sortKey="case_no" activeKey={unmappedSort.sortKey} sortDir={unmappedSort.sortDir} onToggle={unmappedSort.toggleSort} label="案號" className="py-2.5 px-4 whitespace-nowrap" />
                  <SortableTh sortKey="location_detail" activeKey={unmappedSort.sortKey} sortDir={unmappedSort.sortDir} onToggle={unmappedSort.toggleSort} label="現場位置描述" className="py-2.5 px-4 whitespace-nowrap" />
                  <SortableTh sortKey="description" activeKey={unmappedSort.sortKey} sortDir={unmappedSort.sortDir} onToggle={unmappedSort.toggleSort} label="缺失描述" className="py-2.5 px-4 whitespace-nowrap" />
                  <th className="py-2.5 px-4 min-w-[260px]">綁定正式區域</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedUnmappedCases.map((c) => (
                  <tr key={c.id} className="hover:bg-surface-muted/40">
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      <Link to={`/cases/${c.id}`} className="hover:underline">
                        <EntityIdBadge>{c.case_no}</EntityIdBadge>
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-warning text-xs font-medium">
                      {c.location_detail || "（未填位置）"}
                    </td>
                    <td className="py-2.5 px-4 text-ink max-w-[240px] truncate" title={c.description}>
                      {c.description}
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        disabled={bindingCaseId === c.id}
                        onClick={() => {
                          setBindModalCase(c);
                          setBindModalQuery("");
                        }}
                        className="px-3 py-1.5 rounded-xl border border-primary/40 bg-primary-light hover:bg-primary text-primary hover:text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap transition-colors"
                      >
                        {bindingCaseId === c.id ? "綁定中..." : "選擇區域綁定"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. 現有區域主檔清單 */}
      <div className="bg-surface border border-border/80 apple-shadow-card rounded-3xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold tracking-tight text-ink">
            現有正式區域主檔（共 <span className="font-mono-num">{locations.length}</span> 筆）
          </h2>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋編號、區域名稱或別稱..."
            className="w-64 min-h-[36px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="overflow-x-auto max-h-[1000px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-surface-muted border-b border-border text-xs font-semibold text-ink-muted">
              <tr>
                <SortableTh sortKey="drawing_code" activeKey={locSort.sortKey} sortDir={locSort.sortDir} onToggle={locSort.toggleSort} label="區域編號" className="py-3 px-4 whitespace-nowrap" />
                <SortableTh sortKey="name" activeKey={locSort.sortKey} sortDir={locSort.sortDir} onToggle={locSort.toggleSort} label="區域名稱" className="py-3 px-4 whitespace-nowrap" />
                <SortableTh sortKey="aliases" activeKey={locSort.sortKey} sortDir={locSort.sortDir} onToggle={locSort.toggleSort} label="別稱（模糊搜尋用）" className="py-3 px-4 min-w-[220px] whitespace-nowrap" />
                <SortableTh sortKey="location_type" activeKey={locSort.sortKey} sortDir={locSort.sortDir} onToggle={locSort.toggleSort} label="類型" className="py-3 px-4 whitespace-nowrap" />
                <th className="py-3 px-4 text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {sortedLocations.map((r) => (
                <tr key={r.id} className="hover:bg-surface-muted/40">
                  <td className="py-2.5 px-4 font-mono-num font-semibold text-primary whitespace-nowrap">
                    {r.drawing_code || "—"}
                  </td>
                  <td className="py-2.5 px-4 text-ink font-medium">{r.name}</td>
                  <td className="py-2.5 px-4 text-xs">
                    <span className={r.aliases ? "text-ink" : "text-ink-muted italic"}>
                      {r.aliases || "（未設定別稱）"}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-ink-muted whitespace-nowrap">{r.location_type}</td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditLocation(r)}
                        className="px-2.5 py-1 rounded-xl border border-border bg-surface hover:border-primary text-xs text-ink hover:text-primary transition-colors"
                      >
                        編輯
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="px-2.5 py-1 rounded-xl border border-danger-border bg-surface hover:bg-danger-bg text-xs text-danger transition-colors"
                      >
                        刪除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && filteredLocations.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-sm text-ink-muted">
                    找不到符合條件的區域
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* 綁定正式區域共用搜尋彈窗 */}
      <Dialog
        open={Boolean(bindModalCase)}
        onClose={() => setBindModalCase(null)}
        ariaLabelledBy="bind-location-title"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="bg-surface border border-border/80 rounded-3xl apple-shadow-float w-full max-w-lg max-h-[85dvh] flex flex-col overflow-hidden"
      >
        {bindModalCase && (
          <>
            <div className="shrink-0 px-5 py-3.5 border-b border-border/60">
              <h3 id="bind-location-title" className="text-base font-bold tracking-[-0.015em] text-ink">
                綁定正式區域 — <span className="font-mono-num">#{bindModalCase.case_no}</span>
              </h3>
              <p className="text-xs text-warning mt-0.5">
                現場描述：{bindModalCase.location_detail || "（未填位置）"}
              </p>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
              <input
                type="text"
                autoFocus
                value={bindModalQuery}
                onChange={(e) => setBindModalQuery(e.target.value)}
                placeholder="輸入區域編號或名稱搜尋（例：P018、泵浦）..."
                className="w-full min-h-[42px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
              />
              <div className="border border-border rounded-2xl max-h-64 overflow-y-auto divide-y divide-border">
                {modalLocations.map((l) => (
                  <EntityRow
                    key={l.id}
                    ariaLabel={`綁定 ${l.name}（${l.drawing_code || l.id}）`}
                    disabled={bindingCaseId === bindModalCase.id}
                    onClick={() => setPendingBindLoc(l)}
                    titleSlot={<span className="font-medium text-ink truncate block">{l.name}</span>}
                    metaSlot={l.aliases ? <span className="text-xs text-ink-muted truncate block">別稱：{l.aliases}</span> : null}
                    badgeSlot={
                      <span className="shrink-0 rounded-xl bg-primary-light px-2 py-0.5 text-xs font-semibold">
                        <EntityIdBadge>{l.drawing_code || l.id}</EntityIdBadge>
                      </span>
                    }
                    className="px-3.5 py-2.5 text-sm"
                  />
                ))}
                {modalLocations.length === 0 && (
                  <div className="p-4 text-center text-xs text-ink-muted">
                    找不到符合的區域，請先於上方「新增正式區域」建立後再綁定
                  </div>
                )}
              </div>
            </div>
            <div className="shrink-0 px-4 py-3 border-t border-border/60 flex justify-end">
              <button
                type="button"
                onClick={() => setBindModalCase(null)}
                className="px-4 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-sm text-ink transition-colors"
              >
                取消
              </button>
            </div>
          </>
        )}
      </Dialog>

      {/* 補綁位置確認彈窗（防呆） */}
      <ConfirmDialog
        open={Boolean(bindModalCase && pendingBindLoc)}
        title="確認補綁正式區域"
        description={
          bindModalCase && pendingBindLoc
            ? `確定要將案件 #${bindModalCase.case_no} 綁定至 ${pendingBindLoc.drawing_code ? `${pendingBindLoc.drawing_code} ` : ""}${pendingBindLoc.name}？`
            : ""
        }
        confirmLabel={bindingCaseId ? "綁定中..." : "確認綁定"}
        onCancel={() => !bindingCaseId && setPendingBindLoc(null)}
        onConfirm={() => {
          if (bindModalCase && pendingBindLoc) {
            void handleBindCase(bindModalCase, pendingBindLoc.id);
          }
        }}
      />

      {/* 編輯正式區域 Modal */}
      <Dialog
        open={Boolean(editLoc)}
        onClose={() => !savingEdit && setEditLoc(null)}
        ariaLabelledBy="edit-location-title"
        dirty={Boolean(
          editLoc &&
            (editName !== (editLoc.name ?? "") ||
              editAliases !== (editLoc.aliases ?? "") ||
              editType !== (editLoc.location_type === "area" ? "area" : "space")),
        ) && !savingEdit}
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="bg-surface border border-border/80 rounded-3xl apple-shadow-float w-full max-w-md"
      >
        {({ requestClose }) => editLoc && (
          <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
            <div>
              <h3 id="edit-location-title" className="text-base font-bold tracking-[-0.015em] text-ink">編輯正式區域</h3>
              <p className="text-xs text-ink-muted mt-0.5 font-mono-num">編號：{editLoc.drawing_code || editLoc.id}</p>
            </div>
            {editError && (
              <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-3 py-2 text-xs font-medium">
                {editError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">區域名稱 *</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">別稱（逗號分隔）</label>
                <input
                  type="text"
                  value={editAliases}
                  onChange={(e) => setEditAliases(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">類型</label>
                <StitchSelect
                  ariaLabel="編輯區域類型"
                  value={editType}
                  onChange={(v) => setEditType(v as "space" | "area")}
                  buttonClassName="h-10 px-2.5 text-sm"
                  options={[
                    { value: "space", label: "空間 (space)" },
                    { value: "area", label: "區域 (area)" },
                  ]}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingEdit}
                onClick={requestClose}
                className="px-4 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-sm text-ink transition-colors disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50"
              >
                {savingEdit ? "儲存中..." : "儲存變更"}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      {/* 刪除正式區域確認 Modal */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除正式區域"
        description={
          deleteTarget
            ? `確定要刪除「${deleteTarget.drawing_code ? `${deleteTarget.drawing_code} ` : ""}${deleteTarget.name}」？若仍有案件綁定此區域，系統將拒絕刪除。`
            : ""
        }
        confirmLabel={deleting ? "刪除中..." : "確認刪除"}
        danger
        onCancel={() => !deleting && setDeleteTarget(null)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingCreate)}
        title="確認新增正式區域"
        description={
          pendingCreate
            ? `確定要新增正式區域「${pendingCreate.code} ${pendingCreate.name}」嗎？`
            : ""
        }
        confirmLabel={creating ? "建立中..." : "確認新增"}
        onCancel={() => !creating && setPendingCreate(null)}
        onConfirm={() => {
          void executeCreate();
        }}
      />
    </div>
  );
}
