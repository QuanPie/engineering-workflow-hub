import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { attachCaseLocation, createLocation, listCases, listLocations, updateLocation } from "../api";
import type { Case, LocationItem } from "../types";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { StitchSelect } from "../components/StitchSelect";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";

export default function LocationSync() {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [unmappedCases, setUnmappedCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // PM 新增正式區域表單
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [newType, setNewType] = useState<"space" | "area">("space");
  const [creating, setCreating] = useState(false);

  // 別稱行內編輯
  const [editingAliasesId, setEditingAliasesId] = useState<string | null>(null);
  const [editingAliasesVal, setEditingAliasesVal] = useState("");
  const [savingAliasesId, setSavingAliasesId] = useState<string | null>(null);

  // 搜尋主檔
  const [search, setSearch] = useState("");

  // 待確認案件綁定 Modal（避免每列渲染 202 個 <option> 造成 DOM 卡頓）
  const [bindModalCase, setBindModalCase] = useState<Case | null>(null);
  const [bindModalQuery, setBindModalQuery] = useState("");
  const [bindingCaseId, setBindingCaseId] = useState<string | null>(null);

  useEscapeKey(Boolean(bindModalCase), () => setBindModalCase(null));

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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = newCode.trim().toUpperCase();
    const name = newName.trim();
    if (!code || !name) {
      setError("請填寫區域編號與區域名稱");
      return;
    }
    setCreating(true);
    setError(null);
    setMsg(null);
    try {
      await createLocation({
        project_id: "t_demo",
        drawing_code: code,
        name,
        aliases: newAliases.trim(),
        location_type: newType,
      });
      setMsg(`已新增正式區域：${code} ${name}`);
      setNewCode("");
      setNewName("");
      setNewAliases("");
      await loadAll();
    } catch (err) {
      setError((err as Error)?.message ?? String(err));
    } finally {
      setCreating(false);
    }
  };

  const handleBindCase = async (caseItem: Case, locId: string) => {
    setBindingCaseId(caseItem.id);
    setError(null);
    setMsg(null);
    try {
      await attachCaseLocation(caseItem.id, { location_id: locId, is_primary: true });
      const loc = locations.find((l) => l.id === locId);
      setMsg(`已將 #${caseItem.case_no} 綁定至 ${loc?.drawing_code ?? ""} ${loc?.name ?? ""}`.trim());
      setBindModalCase(null);
      setBindModalQuery("");
      await loadAll();
    } catch (err) {
      setError((err as Error)?.message ?? String(err));
    } finally {
      setBindingCaseId(null);
    }
  };

  const handleSaveAliases = async (loc: LocationItem) => {
    setSavingAliasesId(loc.id);
    setError(null);
    setMsg(null);
    try {
      const cleaned = editingAliasesVal.trim();
      const res = await updateLocation(loc.id, { aliases: cleaned });
      setLocations((prev) =>
        prev.map((item) => (item.id === loc.id ? { ...item, aliases: res.data.aliases ?? cleaned } : item))
      );
      setMsg(`已更新 ${loc.drawing_code ?? loc.name} 的別稱`);
      setEditingAliasesId(null);
    } catch (err) {
      setError((err as Error)?.message ?? String(err));
    } finally {
      setSavingAliasesId(null);
    }
  };

  const modalLocations = useMemo(() => {
    if (!bindModalQuery.trim()) return locations.slice(0, 40);
    return locations
      .filter((l) => matchesFuzzyQuery(bindModalQuery, [l.drawing_code, l.name, l.aliases]))
      .slice(0, 40);
  }, [locations, bindModalQuery]);

  const filteredLocations = useMemo(() => {
    if (!search.trim()) return locations;
    return locations.filter((l) => matchesFuzzyQuery(search, [l.drawing_code, l.name, l.aliases]));
  }, [locations, search]);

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
          <Link
            to="/map"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-sm font-medium text-ink transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">map</span>
            <span>查看平面圖總覽</span>
          </Link>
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

      {msg && (
        <div className="bg-success-bg border border-success/30 text-success rounded-lg px-4 py-2.5 text-sm">
          {msg}
        </div>
      )}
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
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">區域編號 *</label>
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="例：P031、AA101"
              className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-sm font-mono uppercase focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-ink-muted mb-1">區域名稱 *</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例：雨水處理設施機房(二)、北側出入口"
              className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-ink-muted mb-1">別稱（選填，逗號分隔）</label>
            <input
              type="text"
              value={newAliases}
              onChange={(e) => setNewAliases(e.target.value)}
              placeholder="例：南側泵浦房, 抽水機房, 泵室2"
              className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[140px]">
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
              className="min-h-[40px] px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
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
                      <Link to={`/cases/${c.id}`} className="text-primary font-semibold hover:underline">
                        {c.case_no}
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
            className="w-64 min-h-[36px] rounded-lg border border-border bg-surface px-3 text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-surface-muted border-b border-border text-xs font-semibold text-ink-muted">
              <tr>
                <th className="py-3 px-4">區域編號</th>
                <th className="py-3 px-4">區域名稱</th>
                <th className="py-3 px-4 min-w-[260px]">別稱（模糊搜尋用）</th>
                <th className="py-3 px-4">類型</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              {filteredLocations.map((r) => {
                const isEditing = editingAliasesId === r.id;
                return (
                  <tr key={r.id} className="hover:bg-surface-muted/40">
                    <td className="py-2.5 px-4 font-mono-num font-semibold text-primary whitespace-nowrap">
                      {r.drawing_code || "—"}
                    </td>
                    <td className="py-2.5 px-4 text-ink font-medium">{r.name}</td>
                    <td className="py-2 px-4 text-xs">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={editingAliasesVal}
                            onChange={(e) => setEditingAliasesVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleSaveAliases(r);
                              } else if (e.key === "Escape") {
                                setEditingAliasesId(null);
                              }
                            }}
                            placeholder="逗號分隔多個別稱"
                            className="flex-1 min-h-[30px] rounded border border-primary bg-surface px-2 text-xs focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingAliasesId === r.id}
                            onClick={() => handleSaveAliases(r)}
                            className="px-2 py-1 rounded bg-primary text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            儲存
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAliasesId(null)}
                            className="px-2 py-1 rounded border border-border text-[11px] text-ink-muted hover:text-ink"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 group">
                          <span className={r.aliases ? "text-ink" : "text-ink-muted/60"}>
                            {r.aliases || "（未設定別稱）"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAliasesId(r.id);
                              setEditingAliasesVal(r.aliases ?? "");
                            }}
                            className="px-2 py-0.5 rounded border border-border bg-surface hover:border-primary text-[11px] text-ink-muted hover:text-primary transition-colors shrink-0"
                          >
                            編輯別稱
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-ink-muted whitespace-nowrap">{r.location_type}</td>
                  </tr>
                );
              })}
              {!loading && filteredLocations.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-sm text-ink-muted">
                    找不到符合條件的區域
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* 綁定正式區域共用搜尋彈窗 */}
      {bindModalCase && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setBindModalCase(null)}
        >
          <div
            className="bg-white/90 backdrop-blur-md rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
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
                className="w-full min-h-[42px] rounded-lg border border-border bg-surface px-3 text-sm focus:border-primary focus:outline-none"
              />
              <div className="border border-border rounded-lg max-h-64 overflow-y-auto divide-y divide-border">
                {modalLocations.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    disabled={bindingCaseId === bindModalCase.id}
                    onClick={() => handleBindCase(bindModalCase, l.id)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-surface-muted flex items-center justify-between gap-2 text-sm transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate">{l.name}</div>
                      {l.aliases && (
                        <div className="text-[11px] text-ink-muted truncate">別稱：{l.aliases}</div>
                      )}
                    </div>
                    <span className="shrink-0 font-mono-num text-xs font-semibold px-2 py-0.5 rounded bg-primary-light text-primary">
                      {l.drawing_code || l.id}
                    </span>
                  </button>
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
          </div>
        </div>
      )}
    </div>
  );
}
