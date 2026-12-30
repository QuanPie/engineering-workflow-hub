import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  deleteGroupBinding,
  listContractors,
  upsertGroupBinding,
  type AdminGroupBindingRow,
  type BotPlatform,
  type ContractorItem,
} from "../api";
import type { UserRecord } from "../constants/adminSettings";
import { BotPlatformIcon } from "./BotPlatformIcon";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";
import { SortableTh } from "./SortableTh";
import { sortRows, useTableSort } from "../hooks/useTableSort";

type GroupSortKey = "platform" | "group_chat_id" | "group_type" | "contractor" | "default_actor" | "active";

interface AdminGroupBindingsTabProps {
  groups: AdminGroupBindingRow[];
  users: UserRecord[];
  loading: boolean;
  onReload: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function AdminGroupBindingsTab({
  groups,
  users,
  loading,
  onReload,
  onToast,
}: AdminGroupBindingsTabProps) {
  const [contractors, setContractors] = useState<ContractorItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminGroupBindingRow | null>(null);
  const [platform, setPlatform] = useState<BotPlatform>("line");
  const [groupChatId, setGroupChatId] = useState("");
  const [groupType, setGroupType] = useState<"internal" | "external">("internal");
  const [contractorId, setContractorId] = useState("");
  const [defaultActorId, setDefaultActorId] = useState("");
  const [active, setActive] = useState(true);
  const [modalError, setModalError] = useState<string | null>(null);
  const initialModalRef = useRef({
    groupChatId: "",
    groupType: "internal" as "internal" | "external",
    contractorId: "",
    defaultActorId: "",
    active: true,
  });

  const [deleteTarget, setDeleteTarget] = useState<AdminGroupBindingRow | null>(null);
  const { sortKey, sortDir, toggleSort } = useTableSort<GroupSortKey>();

  useEffect(() => {
    listContractors()
      .then((res) => setContractors(res.data ?? []))
      .catch(() => {});
  }, []);

  const openCreateModal = () => {
    setEditing(null);
    setPlatform("line");
    setGroupChatId("");
    setGroupType("internal");
    setContractorId("");
    setDefaultActorId("");
    setActive(true);
    setError(null);
    setModalError(null);
    initialModalRef.current = {
      groupChatId: "",
      groupType: "internal",
      contractorId: "",
      defaultActorId: "",
      active: true,
    };
    setModalOpen(true);
  };

  const openEditModal = (row: AdminGroupBindingRow) => {
    setEditing(row);
    setPlatform(row.platform);
    setGroupChatId(row.group_chat_id);
    setGroupType(row.group_type);
    setContractorId(row.contractor_id ?? "");
    setDefaultActorId(row.default_actor_id ?? "");
    setActive(row.active === 1);
    setError(null);
    setModalError(null);
    initialModalRef.current = {
      groupChatId: row.group_chat_id,
      groupType: row.group_type,
      contractorId: row.contractor_id ?? "",
      defaultActorId: row.default_actor_id ?? "",
      active: row.active === 1,
    };
    setModalOpen(true);
  };

  const isModalDirty =
    modalOpen &&
    !saving &&
    (groupChatId !== initialModalRef.current.groupChatId ||
      groupType !== initialModalRef.current.groupType ||
      contractorId !== initialModalRef.current.contractorId ||
      defaultActorId !== initialModalRef.current.defaultActorId ||
      active !== initialModalRef.current.active);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedId = groupChatId.trim();
    if (!trimmedId) {
      setModalError("請輸入群組 Chat ID");
      return;
    }
    setSaving(true);
    setError(null);
    setModalError(null);
    try {
      await upsertGroupBinding({
        platform,
        group_chat_id: trimmedId,
        group_type: groupType,
        contractor_id: groupType === "external" ? contractorId || null : null,
        default_actor_id: defaultActorId || null,
        active,
      });
      await onReload();
      setModalOpen(false);
      onToast(editing ? `已更新群組綁定「${trimmedId}」` : `已新增群組綁定「${trimmedId}」`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "儲存群組綁定失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row: AdminGroupBindingRow) => {
    setError(null);
    try {
      await upsertGroupBinding({
        platform: row.platform,
        group_chat_id: row.group_chat_id,
        group_type: row.group_type,
        contractor_id: row.contractor_id,
        default_actor_id: row.default_actor_id,
        active: row.active !== 1,
      });
      await onReload();
      onToast(
        row.active === 1
          ? `已停用群組「${row.group_chat_id}」`
          : `已啟用群組「${row.group_chat_id}」`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "切換群組狀態失敗");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setError(null);
    try {
      await deleteGroupBinding(target.id);
      await onReload();
      onToast(`已刪除群組綁定「${target.group_chat_id}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除群組綁定失敗");
    }
  };

  const contractorOptions = [
    { value: "", label: "不指定（僅限共享案件）" },
    ...contractors.map((c) => ({ value: c.id, label: c.name })),
  ];

  const userOptions = [
    { value: "", label: "不指定預設操作者" },
    ...users
      .filter((u) => u.active)
      .map((u) => ({ value: u.id, label: `${u.name}（${u.account}）` })),
  ];

  const sortedGroups = sortRows(groups, sortKey, sortDir, (row, key) => {
    switch (key) {
      case "platform": return row.platform === "telegram" ? "Telegram" : "LINE";
      case "group_chat_id": return row.group_chat_id;
      case "group_type": return row.group_type === "external" ? "外部承攬商" : "內部群組";
      case "contractor":
        return row.group_type === "external"
          ? row.contractor_name || row.contractor_id || "僅限共享案件"
          : "";
      case "default_actor": return row.default_actor_name || row.default_actor_id || "";
      case "active": return row.active === 1 ? 1 : 0;
    }
  });

  return (
    <div className="space-y-4">
      <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-canvas">
          <div className="text-xs text-ink-muted">
            共 <span className="font-mono-num font-semibold text-ink">{groups.length}</span> 組綁定，其中{" "}
            <span className="font-mono-num font-semibold text-success">
              {groups.filter((g) => g.active === 1).length}
            </span>{" "}
            組啟用中。外部承攬商群組僅能存取已派工之對應承攬商案件。
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1 min-h-[38px] rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold px-3.5 whitespace-nowrap transition-[background-color,transform] apple-ease active:scale-[0.98]"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
            <span>新增群組綁定</span>
          </button>
        </div>

        {error && (
          <div className="mx-4 mt-3 rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-surface-muted/60 border-b border-border text-xs text-ink-muted">
              <tr>
                <SortableTh sortKey="platform" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="平台" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="group_chat_id" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="群組 Chat ID" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="group_type" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="群組類型" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="contractor" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="對應承攬商" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="default_actor" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="預設操作者" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="active" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="狀態" className="px-4 py-3 whitespace-nowrap" />
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading && groups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-muted">
                    載入中...
                  </td>
                </tr>
              ) : groups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-muted">
                    尚未建立任何群組綁定，點擊右上方「新增群組綁定」開始設定。
                  </td>
                </tr>
              ) : (
                sortedGroups.map((row) => (
                  <tr key={row.id} className="hover:bg-surface-muted/40">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                        <BotPlatformIcon platform={row.platform} size={18} />
                        <span>{row.platform === "telegram" ? "Telegram" : "LINE"}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono-num text-ink">
                      {row.group_chat_id}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-xl text-xs font-semibold border ${
                          row.group_type === "external"
                            ? "bg-warning-bg text-warning border-warning-border"
                            : "bg-surface-muted text-ink-muted border-border"
                        }`}
                      >
                        {row.group_type === "external" ? "外部承攬商" : "內部群組"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {row.group_type === "external"
                        ? row.contractor_name || row.contractor_id || "僅限共享案件"
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {row.default_actor_name || row.default_actor_id || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(row)}
                        title={row.active === 1 ? "點擊停用" : "點擊啟用"}
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${
                          row.active === 1
                            ? "bg-success-bg text-success border-success/25 hover:opacity-85"
                            : "bg-surface-muted text-ink-muted border-border hover:bg-surface-muted/80"
                        }`}
                      >
                        {row.active === 1 ? "啟用中" : "已停用"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(row)}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-surface hover:bg-surface-muted text-ink transition-colors"
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(row)}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-danger-border text-danger hover:bg-danger-bg transition-colors"
                        >
                          刪除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        dirty={isModalDirty}
        closeOnBackdropClick={!saving}
        closeOnEscape={!saving}
        ariaLabel={editing ? "編輯群組綁定" : "新增群組綁定"}
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float"
      >
        {({ requestClose }) => (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <h3 className="text-lg font-bold tracking-[-0.015em] text-ink">
            {editing ? "編輯群組綁定" : "新增群組綁定"}
          </h3>
          {modalError && (
            <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">
              {modalError}
            </div>
          )}

          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">平台 *</label>
              <StitchSelect
                ariaLabel="平台"
                value={platform}
                disabled={Boolean(editing)}
                onChange={(v) => setPlatform(v as BotPlatform)}
                options={[
                  { value: "line", label: "LINE" },
                  { value: "telegram", label: "Telegram" },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                群組 Chat ID *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={groupChatId}
                onChange={(e) => setGroupChatId(e.target.value)}
                placeholder={platform === "telegram" ? "例如：-1001234567890" : "例如：C1234567890abcdef"}
                className="w-full h-10 rounded-xl border border-border bg-surface text-ink placeholder:text-ink-muted/70 px-3 text-base md:text-sm font-mono-num disabled:bg-surface-muted disabled:text-ink-muted"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">群組類型 *</label>
              <StitchSelect
                ariaLabel="群組類型"
                value={groupType}
                onChange={(v) => setGroupType(v as "internal" | "external")}
                options={[
                  { value: "internal", label: "內部群組 (internal)" },
                  { value: "external", label: "外部承攬商群組 (external)" },
                ]}
              />
            </div>

            {groupType === "external" && (
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  對應承攬商
                </label>
                <StitchSelect
                  ariaLabel="對應承攬商"
                  value={contractorId}
                  onChange={setContractorId}
                  options={contractorOptions}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                預設操作者
              </label>
              <StitchSelect
                ariaLabel="預設操作者"
                value={defaultActorId}
                onChange={setDefaultActorId}
                options={userOptions}
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-ink pt-1">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="rounded-xl border-border accent-primary" />
              <span>啟用此群組綁定</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={requestClose} className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors">取消</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50">{saving ? "儲存中..." : "儲存"}</button>
          </div>
        </form>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除此群組綁定？"
        description={
          deleteTarget
            ? `刪除「${deleteTarget.platform === "telegram" ? "Telegram" : "LINE"} — ${deleteTarget.group_chat_id}」後，該群組將停止 Bot 互動與推播對應。`
            : ""
        }
        confirmLabel="確認刪除"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirm()}
      />
    </div>
  );
}
