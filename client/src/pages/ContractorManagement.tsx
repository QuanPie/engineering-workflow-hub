import React, { useDeferredValue, useEffect, useState } from "react";
import {
  createContractor,
  deleteContractor,
  listContractors,
  updateContractor,
  type ContractorItem,
} from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { WorkTypeMultiSelect } from "../components/WorkTypeMultiSelect";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { SortableTh } from "../components/SortableTh";
import { sortRows, useTableSort } from "../hooks/useTableSort";

type ContractorSortKey = "name" | "contact_name" | "contact_phone" | "work_types";

export default function ContractorManagement() {
  const [items, setItems] = useState<ContractorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [newName, setNewName] = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newWorkTypes, setNewWorkTypes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editContactName, setEditContactName] = useState("");
  const [editContactPhone, setEditContactPhone] = useState("");
  const [editWorkTypes, setEditWorkTypes] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<ContractorItem | null>(null);
  const deferredKeyword = useDeferredValue(keyword);
  const { sortKey, sortDir, toggleSort } = useTableSort<ContractorSortKey>();

  const editingItem = editingId ? items.find((i) => i.id === editingId) : null;
  const isEditDirty = Boolean(
    editingItem &&
      (editName !== editingItem.name ||
        editContactName !== (editingItem.contact_name ?? "") ||
        editContactPhone !== (editingItem.contact_phone ?? "") ||
        JSON.stringify(editWorkTypes) !== JSON.stringify(editingItem.work_types ?? [])),
  );

  useDirtyExitGuard(
    Boolean(newName.trim() || newContactName.trim() || newContactPhone.trim() || newWorkTypes.length > 0 || isEditDirty) &&
      !saving,
  );

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await listContractors();
      setItems(res.data ?? []);
    } catch {
      setError("載入承包商資料失敗");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setError("請輸入承包商名稱");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await createContractor({
        name,
        contact_name: newContactName.trim() || null,
        contact_phone: newContactPhone.trim() || null,
        work_types: newWorkTypes,
      });
      setNewName("");
      setNewContactName("");
      setNewContactPhone("");
      setNewWorkTypes([]);
      await load();
    } catch {
      setError("新增承包商失敗");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: ContractorItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditContactName(item.contact_name ?? "");
    setEditContactPhone(item.contact_phone ?? "");
    setEditWorkTypes(item.work_types ?? []);
  };

  const handleUpdate = async (id: string) => {
    const name = editName.trim();
    if (!name) {
      setError("承包商名稱不可為空");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await updateContractor(id, {
        name,
        contact_name: editContactName.trim() || null,
        contact_phone: editContactPhone.trim() || null,
        work_types: editWorkTypes,
      });
      setEditingId(null);
      await load();
    } catch {
      setError("更新承包商失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setError("");
    try {
      await deleteContractor(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch {
      setError("刪除承包商失敗");
    } finally {
      setSaving(false);
    }
  };

  const filtered = items.filter((item) => {
    const q = deferredKeyword.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      (item.contact_name ?? "").toLowerCase().includes(q) ||
      (item.work_types ?? []).some((w) => w.toLowerCase().includes(q))
    );
  });

  const sortedFiltered = sortRows(filtered, sortKey, sortDir, (item, key) => {
    switch (key) {
      case "name": return item.name ?? "";
      case "contact_name": return item.contact_name ?? "";
      case "contact_phone": return item.contact_phone ?? "";
      case "work_types": return (item.work_types ?? []).join("、");
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-[-0.022em] text-ink">承包商管理與維護</h1>
        <p className="text-xs text-ink-muted mt-1">
          維護專案合作承攬商名單、負責窗口與工種，供派工指派與案件追蹤使用。
        </p>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-2xl bg-danger-bg border border-danger-border text-xs text-danger">
          {error}
        </div>
      )}

      {/* 新增承包商表單 */}
      <form
        onSubmit={handleCreate}
        className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-semibold text-ink mb-1">
              承包商名稱 <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例如：大成機電工程股份有限公司"
              className="w-full h-9 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink focus:outline-none focus:border-primary"
            />
          </div>
          <div className="w-40">
            <label className="block text-xs font-semibold text-ink mb-1">
              負責人名稱
            </label>
            <input
              type="text"
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
              placeholder="例如：陳經理"
              className="w-full h-9 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink focus:outline-none focus:border-primary"
            />
          </div>
          <div className="w-44">
            <label className="block text-xs font-semibold text-ink mb-1">
              聯繫方式
            </label>
            <input
              type="text"
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
              placeholder="手機或市話"
              className="w-full h-9 px-3 rounded-xl border border-border bg-surface text-base md:text-sm font-mono-num text-ink focus:outline-none focus:border-primary"
            />
          </div>
          <div className="w-52">
            <label className="block text-xs font-semibold text-ink mb-1">
              工種（可複選）
            </label>
            <WorkTypeMultiSelect value={newWorkTypes} onChange={setNewWorkTypes} />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            新增承包商
          </button>
        </div>
      </form>

      {/* 清單 */}
      <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card">
        <div className="px-4 py-3 border-b border-border bg-canvas rounded-t-3xl flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-ink">
            承攬商清單（共 <span className="font-mono-num">{filtered.length}</span> 家）
          </span>
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜尋名稱、負責人或工種..."
            className="h-8 px-3 rounded-xl border border-border bg-surface text-base md:text-xs text-ink w-56 focus:outline-none focus:border-primary"
          />
        </div>

        {loading && items.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-muted">載入中...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-muted">
            尚無符合條件的承包商資料
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-muted/60 border-b border-border text-xs text-ink-muted">
                <tr>
                  <SortableTh sortKey="name" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="承包商名稱" className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh sortKey="contact_name" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="負責人" className="px-4 py-3 w-32 whitespace-nowrap" />
                  <SortableTh sortKey="contact_phone" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="聯繫方式" className="px-4 py-3 w-40 whitespace-nowrap" />
                  <SortableTh sortKey="work_types" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="工種" className="px-4 py-3 whitespace-nowrap" />
                  <th className="px-4 py-3 w-40 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {sortedFiltered.map((item) => {
                  const isEditing = editingId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-surface-muted/40">
                      <td className="px-4 py-3 font-semibold text-ink">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full min-w-[140px] h-8 px-2.5 rounded-xl border border-primary bg-surface text-ink text-base md:text-xs font-normal"
                          />
                        ) : (
                          item.name
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editContactName}
                            onChange={(e) => setEditContactName(e.target.value)}
                            className="w-full min-w-[96px] h-8 px-2.5 rounded-xl border border-primary bg-surface text-base md:text-xs text-ink"
                          />
                        ) : (
                          item.contact_name || "—"
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-ink-muted">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editContactPhone}
                            onChange={(e) => setEditContactPhone(e.target.value)}
                            className="w-full min-w-[116px] h-8 px-2.5 rounded-xl border border-primary bg-surface text-base md:text-xs font-mono-num text-ink"
                          />
                        ) : (
                          item.contact_phone || "—"
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <div className="min-w-[160px]">
                            <WorkTypeMultiSelect
                              value={editWorkTypes}
                              onChange={setEditWorkTypes}
                              placeholder="選擇工種"
                              buttonClassName="h-8 px-2.5 text-xs"
                            />
                          </div>
                        ) : item.work_types && item.work_types.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {item.work_types.map((wt) => (
                              <span
                                key={wt}
                                className="inline-flex items-center px-2.5 py-0.5 rounded-xl text-xs font-semibold bg-primary-light text-primary border border-primary/20"
                              >
                                {wt}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleUpdate(item.id)}
                              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary hover:bg-primary-hover text-white transition-colors cursor-pointer"
                            >
                              儲存
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-surface hover:bg-surface-muted text-ink-muted transition-colors cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-surface hover:bg-surface-muted text-ink transition-colors cursor-pointer"
                            >
                              編輯
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-danger-border text-danger hover:bg-danger-bg transition-colors cursor-pointer"
                            >
                              刪除
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除承包商"
        description={`確定要刪除「${deleteTarget?.name ?? ""}」嗎？此操作無法復原。`}
        confirmLabel="確認刪除"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
