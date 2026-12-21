import React, { useEffect, useRef, useState } from "react";
import {
  createContractor,
  deleteContractor,
  listContractors,
  updateContractor,
  type ContractorItem,
} from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";

const WORK_TYPE_OPTIONS = [
  "水",
  "配電",
  "電通訊",
  "空調",
  "消防",
  "土水",
  "裝修",
  "清潔",
  "設備",
  "其他",
];

function toggleSelection(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

function WorkTypeMultiSelect({
  value,
  onChange,
  placeholder = "請選擇工種（可複選）",
  buttonClassName = "h-9 px-3 text-sm",
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const label =
    value.length === 0
      ? placeholder
      : value.length <= 2
        ? value.join("、")
        : `已選 ${value.length} 項（${value.slice(0, 2).join("、")}…）`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`w-full rounded-lg border border-[#C3C6D1] bg-white hover:border-[#1E4F8A]/60 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${buttonClassName}`}
      >
        <span className={`truncate ${value.length === 0 ? "text-[#424750]" : "text-[#121C2A] font-medium"}`}>
          {label}
        </span>
        <span className="material-symbols-outlined !text-[18px] text-[#424750] shrink-0">
          {open ? "expand_less" : "expand_more"}
        </span>
      </button>

      {open && (
        <div className="absolute left-0 mt-1 w-56 rounded-xl border border-[#C3C6D1] bg-white shadow-lg py-1.5 z-50 max-h-60 overflow-y-auto">
          {WORK_TYPE_OPTIONS.map((wt) => {
            const checked = value.includes(wt);
            return (
              <label
                key={wt}
                className="flex items-center gap-2.5 px-3 py-1.5 text-xs text-[#121C2A] hover:bg-[#F8F9FF] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onChange(toggleSelection(value, wt))}
                  className="h-4 w-4 rounded border-[#C3C6D1] accent-[#1E4F8A]"
                />
                <span className={checked ? "font-semibold text-[#1E4F8A]" : ""}>{wt}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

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

  useDirtyExitGuard(
    Boolean(newName.trim() || newContactName.trim() || newContactPhone.trim() || newWorkTypes.length > 0 || editingId) &&
      !saving,
  );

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
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      (item.contact_name ?? "").toLowerCase().includes(q) ||
      (item.work_types ?? []).some((w) => w.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#121C2A]">承包商管理與維護</h1>
        <p className="text-xs text-[#424750] mt-1">
          維護專案合作承攬商名單、負責窗口與工種，供派工指派與案件追蹤使用。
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
        className="bg-white rounded-xl border border-[#C3C6D1] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-semibold text-[#121C2A] mb-1">
              承包商名稱 <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例如：大成機電工程股份有限公司"
              className="w-full h-9 px-3 rounded-lg border border-[#C3C6D1] text-base md:text-sm text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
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
              className="w-full h-9 px-3 rounded-lg border border-[#C3C6D1] text-base md:text-sm text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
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
              className="w-full h-9 px-3 rounded-lg border border-[#C3C6D1] text-base md:text-sm font-mono-num text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
            />
          </div>
          <div className="w-52">
            <label className="block text-xs font-semibold text-[#121C2A] mb-1">
              工種（可複選）
            </label>
            <WorkTypeMultiSelect value={newWorkTypes} onChange={setNewWorkTypes} />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-lg bg-[#1E4F8A] hover:bg-[#163C6B] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            新增承包商
          </button>
        </div>
      </form>

      {/* 清單 */}
      <div className="bg-white rounded-xl border border-[#C3C6D1]">
        <div className="px-4 py-3 border-b border-[#C3C6D1] bg-[#F8F9FF] rounded-t-xl flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-[#121C2A]">
            承攬商清單（共 {filtered.length} 家）
          </span>
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜尋名稱、負責人或工種..."
            className="h-8 px-3 rounded-lg border border-[#C3C6D1] bg-white text-base md:text-xs text-[#121C2A] w-56 focus:outline-none focus:border-[#1E4F8A]"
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
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-[#C3C6D1] text-xs text-[#424750]">
                <tr>
                  <th className="px-4 py-3">承包商名稱</th>
                  <th className="px-4 py-3 w-32">負責人</th>
                  <th className="px-4 py-3 w-40">聯繫方式</th>
                  <th className="px-4 py-3">工種</th>
                  <th className="px-4 py-3 w-40 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const isEditing = editingId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-[#F8F9FF]">
                      <td className="px-4 py-3 font-semibold text-[#121C2A]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full min-w-[140px] h-8 px-2.5 rounded border border-[#1E4F8A] text-base md:text-xs font-normal"
                          />
                        ) : (
                          item.name
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#424750]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editContactName}
                            onChange={(e) => setEditContactName(e.target.value)}
                            className="w-full min-w-[96px] h-8 px-2.5 rounded border border-[#1E4F8A] text-base md:text-xs text-[#121C2A]"
                          />
                        ) : (
                          item.contact_name || "—"
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[#424750]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editContactPhone}
                            onChange={(e) => setEditContactPhone(e.target.value)}
                            className="w-full min-w-[116px] h-8 px-2.5 rounded border border-[#1E4F8A] text-base md:text-xs font-mono-num text-[#121C2A]"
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
                                className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#EFF4FF] text-[#1E4F8A] border border-blue-200"
                              >
                                {wt}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[#424750]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleUpdate(item.id)}
                              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#1E4F8A] hover:bg-[#163C6B] text-white cursor-pointer"
                            >
                              儲存
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 rounded-md text-xs font-semibold border border-[#C3C6D1] bg-white hover:bg-slate-50 text-[#424750] cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="px-3 py-1.5 rounded-md text-xs font-semibold border border-[#C3C6D1] bg-white hover:bg-slate-50 text-[#121C2A] cursor-pointer"
                            >
                              編輯
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="px-3 py-1.5 rounded-md text-xs font-semibold border border-red-300 text-[#BA1A1A] hover:bg-red-50 cursor-pointer"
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
