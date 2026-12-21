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
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLoc || savingEdit) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setError("區域名稱不可為空");
      return;
    }
    setSavingEdit(true);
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
      setError(m);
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

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-ink-muted mb-1">
            <Link to="/admin" className="text-primary hover:underline">管理員設定</Link>
            <span>/</span>
            <span>區域主檔與位置管理</span>
          </div>
          <h1 className="text-[22px] leading-[30px] font-bold text-ink">區域編號主檔管理（工程主管／管理員）</h1>
          <p className="text-xs text-ink-muted mt-0.5">
            僅工程主管與系統管理員可新增正式區域；現場未建檔位置可於下方補建並改綁至正式區域。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled
            title="平面圖總覽功能製作中"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-surface-muted text-sm font-medium text-ink-muted opacity-60 cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[18px]">map</span>
            <span>平面圖總覽（製作中）</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors"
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
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-2.5 text-sm">
          {error}
        </div>
      )}

      {/* 1. PM 新增正式區域表單 */}
      <form
        onSubmit={handleCreate}
        className="bg-surface border border-border rounded-[10px] shadow-sm p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">新增正式區域（圖面有、系統尚未建檔）</h2>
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
              className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm font-mono uppercase focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-ink-muted mb-1">區域名稱 *</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例：雨水處理設施機房(二)、北側出入口"
              className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-ink-muted mb-1">別稱（選填，逗號分隔）</label>
            <input
              type="text"
              value={newAliases}
              onChange={(e) => setNewAliases(e.target.value)}
              placeholder="例：南側泵浦房, 抽水機房, 泵室2"
              className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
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
              disabled={creating}
              className="min-h-[40px] px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {creating ? "建立中..." : "＋ 新增區域"}
            </button>
          </div>
        </div>
      </form>

      {/* 2. 尚未綁定正式區域的案件（待 PM 補綁） */}
      <div className="bg-surface border border-border rounded-[10px] shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-amber-50/60">
          <div>
            <h2 className="text-sm font-bold text-ink">
              待補綁正式區域的案件（{unmappedCases.length} 件）
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              包含現場以「不知道編號」回報或匯入時查無編號的案件；請先於上方補建區域後直接綁定。
            </p>
          </div>
        </div>
        {loading ? (
          <div className="p-6 text-center text-sm text-ink-muted">載入中...</div>
        ) : unmappedCases.length === 0 ? (
          <div className="p-6 text-center text-sm text-ink-muted">目前所有案件皆已綁定正式區域</div>
        ) : (
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 bg-surface-muted border-b border-border text-xs font-semibold text-ink-muted">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap">案號</th>
                  <th className="py-2.5 px-4">現場位置描述</th>
                  <th className="py-2.5 px-4">缺失描述</th>
                  <th className="py-2.5 px-4 min-w-[260px]">綁定正式區域</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {unmappedCases.map((c) => (
                  <tr key={c.id} className="hover:bg-surface-muted/40">
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      <Link to={`/cases/${c.id}`} className="hover:underline">
                        <EntityIdBadge>{c.case_no}</EntityIdBadge>
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-amber-800 text-xs font-medium">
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
                        className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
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
      <div className="bg-surface border border-border rounded-[10px] shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-ink">
            現有正式區域主檔（共 {locations.length} 筆）
          </h2>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋編號、區域名稱或別稱..."
            className="w-64 min-h-[36px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-surface-muted border-b border-border text-xs font-semibold text-ink-muted">
              <tr>
                <th className="py-3 px-4">區域編號</th>
                <th className="py-3 px-4">區域名稱</th>
                <th className="py-3 px-4 min-w-[220px]">別稱（模糊搜尋用）</th>
                <th className="py-3 px-4">類型</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {filteredLocations.map((r) => (
                <tr key={r.id} className="hover:bg-surface-muted/40">
                  <td className="py-2.5 px-4 font-mono-num font-semibold text-primary whitespace-nowrap">
                    {r.drawing_code || "—"}
                  </td>
                  <td className="py-2.5 px-4 text-ink font-medium">{r.name}</td>
                  <td className="py-2.5 px-4 text-xs">
                    <span className={r.aliases ? "text-ink" : "text-ink-muted/60"}>
                      {r.aliases || "（未設定別稱）"}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-ink-muted whitespace-nowrap">{r.location_type}</td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditLocation(r)}
                        className="px-2.5 py-1 rounded border border-border bg-surface hover:border-primary text-xs text-ink hover:text-primary transition-colors"
                      >
                        編輯
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="px-2.5 py-1 rounded border border-red-200 bg-surface hover:bg-red-50 text-xs text-red-600 transition-colors"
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
        backdropClassName="bg-black/40 backdrop-blur-sm"
        panelClassName="bg-white/90 backdrop-blur-md rounded-2xl shadow-lg w-full max-w-lg overflow-hidden"
      >
        {bindModalCase && (
          <>
            <div className="px-5 py-3.5 border-b border-border/60">
              <h3 className="text-base font-bold text-ink">
                綁定正式區域 — #{bindModalCase.case_no}
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                現場描述：{bindModalCase.location_detail || "（未填位置）"}
              </p>
            </div>
            <div className="p-4 space-y-3">
              <input
                type="text"
                autoFocus
                value={bindModalQuery}
                onChange={(e) => setBindModalQuery(e.target.value)}
                placeholder="輸入區域編號或名稱搜尋（例：P018、泵浦）..."
                className="w-full min-h-[42px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
              />
              <div className="border border-border rounded-lg max-h-64 overflow-y-auto divide-y divide-border">
                {modalLocations.map((l) => (
                  <EntityRow
                    key={l.id}
                    ariaLabel={`綁定 ${l.name}（${l.drawing_code || l.id}）`}
                    disabled={bindingCaseId === bindModalCase.id}
                    onClick={() => setPendingBindLoc(l)}
                    titleSlot={<span className="font-medium text-ink truncate block">{l.name}</span>}
                    metaSlot={l.aliases ? <span className="text-xs text-ink-muted truncate block">別稱：{l.aliases}</span> : null}
                    badgeSlot={
                      <span className="shrink-0 rounded bg-primary-light px-2 py-0.5 text-xs font-semibold">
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
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setBindModalCase(null)}
                  className="px-4 py-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-sm text-ink"
                >
                  取消
                </button>
              </div>
            </div>
          </>
        )}
      </Dialog>

      {/* 補綁位置確認彈窗（防呆） */}
      <Dialog
        open={Boolean(bindModalCase && pendingBindLoc)}
        onClose={() => !bindingCaseId && setPendingBindLoc(null)}
        backdropClassName="bg-black/40 backdrop-blur-sm"
        panelClassName="bg-white rounded-2xl shadow-lg w-full max-w-md overflow-hidden p-5 space-y-4"
      >
        {bindModalCase && pendingBindLoc && (
          <>
            <h3 className="text-base font-bold text-ink">確認補綁正式區域</h3>
            <p className="text-sm text-ink-muted">
              確定要將案件 <span className="font-mono font-semibold text-ink">#{bindModalCase.case_no}</span> 綁定至{" "}
              <span className="font-semibold text-primary">
                {pendingBindLoc.drawing_code ? `${pendingBindLoc.drawing_code} ` : ""}
                {pendingBindLoc.name}
              </span>
              ？
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(bindingCaseId)}
                onClick={() => setPendingBindLoc(null)}
                className="px-4 py-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-sm text-ink disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(bindingCaseId)}
                onClick={() => handleBindCase(bindModalCase, pendingBindLoc.id)}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                {bindingCaseId ? "綁定中..." : "確認綁定"}
              </button>
            </div>
          </>
        )}
      </Dialog>

      {/* 編輯正式區域 Modal */}
      <Dialog
        open={Boolean(editLoc)}
        onClose={() => !savingEdit && setEditLoc(null)}
        dirty={Boolean(
          editLoc &&
            (editName !== (editLoc.name ?? "") ||
              editAliases !== (editLoc.aliases ?? "") ||
              editType !== (editLoc.location_type === "area" ? "area" : "space")),
        ) && !savingEdit}
        backdropClassName="bg-black/40 backdrop-blur-sm"
        panelClassName="bg-white rounded-2xl shadow-lg w-full max-w-md overflow-hidden"
      >
        {editLoc && (
          <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-ink">編輯正式區域</h3>
              <p className="text-xs text-ink-muted mt-0.5 font-mono">編號：{editLoc.drawing_code || editLoc.id}</p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">區域名稱 *</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">別稱（逗號分隔）</label>
                <input
                  type="text"
                  value={editAliases}
                  onChange={(e) => setEditAliases(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm focus:border-primary focus:outline-none"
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
                onClick={() => setEditLoc(null)}
                className="px-4 py-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-sm text-ink disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                {savingEdit ? "儲存中..." : "儲存變更"}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      {/* 刪除正式區域確認 Modal */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        backdropClassName="bg-black/40 backdrop-blur-sm"
        panelClassName="bg-white rounded-2xl shadow-lg w-full max-w-md overflow-hidden p-5 space-y-4"
      >
        {deleteTarget && (
          <>
            <h3 className="text-base font-bold text-ink">確認刪除正式區域</h3>
            <p className="text-sm text-ink-muted">
              確定要刪除{" "}
              <span className="font-semibold text-red-600">
                {deleteTarget.drawing_code ? `${deleteTarget.drawing_code} ` : ""}
                {deleteTarget.name}
              </span>
              ？若仍有案件綁定此區域，系統將拒絕刪除。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-sm text-ink disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {deleting ? "刪除中..." : "確認刪除"}
              </button>
            </div>
          </>
        )}
      </Dialog>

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
