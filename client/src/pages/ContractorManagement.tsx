import React, { useEffect, useState } from "react";
import {
  createContractor,
  deleteContractor,
  listContractors,
  updateContractor,
  type ContractorItem,
} from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";

export default function ContractorManagement() {
  const [items, setItems] = useState<ContractorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [newName, setNewName] = useState("");
  const [newTaxId, setNewTaxId] = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editTaxId, setEditTaxId] = useState("");
  const [editContactName, setEditContactName] = useState("");
  const [editContactPhone, setEditContactPhone] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ContractorItem | null>(null);

  const load = async () => {
    setLoading(true);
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
        tax_id: newTaxId.trim() || null,
        contact_name: newContactName.trim() || null,
        contact_phone: newContactPhone.trim() || null,
      });
      setNewName("");
      setNewTaxId("");
      setNewContactName("");
      setNewContactPhone("");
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
    setEditTaxId(item.tax_id ?? "");
    setEditContactName(item.contact_name ?? "");
    setEditContactPhone(item.contact_phone ?? "");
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
        tax_id: editTaxId.trim() || null,
        contact_name: editContactName.trim() || null,
        contact_phone: editContactPhone.trim() || null,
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
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      (item.tax_id ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#121C2A]">承包商管理與維護</h1>
        <p className="text-xs text-[#424750] mt-1">
          維護專案合作承攬商名單與統一編號，供派工指派與案件追蹤使用。
        </p>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* 新增承包商表單 */}
      <form
        onSubmit={handleCreate}
        className="bg-white rounded-xl border border-[#C3C6D1] p-4 flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-semibold text-[#121C2A] mb-1">
            承包商名稱 <span className="text-red-600">*</span>
          </label>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="例如：大成機電工程股份有限公司"
            className="w-full h-9 px-3 rounded-lg border border-[#C3C6D1] text-sm text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
          />
        </div>
        <div className="w-40">
          <label className="block text-xs font-semibold text-[#121C2A] mb-1">
            負責人名稱
          </label>
          <input
            type="text"
            value={newContactName}
            onChange={(e) => setNewContactName(e.target.value)}
            placeholder="例如：陳經理"
            className="w-full h-9 px-3 rounded-lg border border-[#C3C6D1] text-sm text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
          />
        </div>
        <div className="w-44">
          <label className="block text-xs font-semibold text-[#121C2A] mb-1">
            聯繫方式
          </label>
          <input
            type="text"
            value={newContactPhone}
            onChange={(e) => setNewContactPhone(e.target.value)}
            placeholder="手機或市話"
            className="w-full h-9 px-3 rounded-lg border border-[#C3C6D1] text-sm font-mono-num text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
          />
        </div>
        <div className="w-36">
          <label className="block text-xs font-semibold text-[#121C2A] mb-1">
            統一編號
          </label>
          <input
            type="text"
            value={newTaxId}
            onChange={(e) => setNewTaxId(e.target.value)}
            placeholder="8 碼統編（選填）"
            className="w-full h-9 px-3 rounded-lg border border-[#C3C6D1] text-sm font-mono-num text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 rounded-lg bg-[#1E4F8A] hover:bg-[#163C6B] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
        >
          新增承包商
        </button>
      </form>

      {/* 清單 */}
      <div className="bg-white rounded-xl border border-[#C3C6D1] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#C3C6D1] bg-[#F8F9FF] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-[#121C2A]">
            承攬商清單（共 {filtered.length} 家）
          </span>
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜尋名稱或統編..."
            className="h-8 px-3 rounded-lg border border-[#C3C6D1] bg-white text-xs text-[#121C2A] w-52 focus:outline-none focus:border-[#1E4F8A]"
          />
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-[#424750]">載入中...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#424750]">
            尚無符合條件的承包商資料
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#C3C6D1] text-[#424750] bg-slate-50/60">
                  <th className="py-2.5 px-4 font-semibold">承包商名稱</th>
                  <th className="py-2.5 px-4 font-semibold w-32">負責人</th>
                  <th className="py-2.5 px-4 font-semibold w-36">聯繫方式</th>
                  <th className="py-2.5 px-4 font-semibold w-28">統一編號</th>
                  <th className="py-2.5 px-4 font-semibold w-32 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3C6D1]/50">
                {filtered.map((item) => {
                  const isEditing = editingId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-[#F8F9FF]">
                      <td className="py-2.5 px-4 font-medium text-[#121C2A]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full h-8 px-2.5 rounded border border-[#1E4F8A] text-xs"
                          />
                        ) : (
                          item.name
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[#121C2A]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editContactName}
                            onChange={(e) => setEditContactName(e.target.value)}
                            className="w-full h-8 px-2.5 rounded border border-[#1E4F8A] text-xs"
                          />
                        ) : (
                          item.contact_name || "—"
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-[#424750]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editContactPhone}
                            onChange={(e) => setEditContactPhone(e.target.value)}
                            className="w-full h-8 px-2.5 rounded border border-[#1E4F8A] text-xs font-mono-num"
                          />
                        ) : (
                          item.contact_phone || "—"
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-[#424750]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editTaxId}
                            onChange={(e) => setEditTaxId(e.target.value)}
                            className="w-full h-8 px-2.5 rounded border border-[#1E4F8A] text-xs font-mono-num"
                          />
                        ) : (
                          item.tax_id || "—"
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleUpdate(item.id)}
                              className="px-2.5 py-1 rounded bg-[#1E4F8A] text-white font-semibold cursor-pointer"
                            >
                              儲存
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 rounded border border-[#C3C6D1] bg-white text-[#424750] cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="px-2.5 py-1 rounded border border-[#C3C6D1] bg-white hover:bg-slate-50 text-[#121C2A] cursor-pointer"
                            >
                              編輯
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="px-2.5 py-1 rounded border border-red-200 bg-white hover:bg-red-50 text-red-700 cursor-pointer"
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
        message={`確定要刪除「${deleteTarget?.name ?? ""}」嗎？此操作無法復原。`}
        confirmLabel="確認刪除"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
