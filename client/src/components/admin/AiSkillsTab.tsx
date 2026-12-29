import { useCallback, useEffect, useState } from "react";
import {
  archiveAiSkill,
  deleteAiSkillPermanently,
  listAiSkills,
  resetBuiltinAiSkill,
  restoreAiSkill,
  updateAiSkill,
  type AiSkillItem,
  type AiSkillScope,
  type AiSkillsListResponse,
} from "../../api";
import { ConfirmDialog } from "../ConfirmDialog";
import { StitchSelect } from "../StitchSelect";
import { AiSkillEditorModal } from "./AiSkillEditorModal";

const SCOPE_LABELS: Record<AiSkillScope, string> = {
  all: "通用 (all)",
  photo_prefill: "照片辨識",
  case_field_assist: "PM 建議",
  mcp: "外部 MCP",
};

interface Props {
  onToast: (t: { tone: "success" | "error"; title: string; message: string }) => void;
}

export function AiSkillsTab({ onToast }: Props) {
  const [data, setData] = useState<AiSkillsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [scopeFilter, setScopeFilter] = useState("");
  const [tradeFilter, setTradeFilter] = useState("");
  const [enabledFilter, setEnabledFilter] = useState("");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<AiSkillItem | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<AiSkillItem | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<AiSkillItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AiSkillItem | null>(null);
  const [confirmReset, setConfirmReset] = useState<AiSkillItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAiSkills(
        enabledFilter === "archived"
          ? { scope: scopeFilter || undefined, trade_id: tradeFilter || undefined, archived: "only" }
          : {
              scope: scopeFilter || undefined,
              trade_id: tradeFilter || undefined,
              enabled: enabledFilter || undefined,
            },
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "載入 AI 技能庫失敗");
    } finally {
      setLoading(false);
    }
  }, [enabledFilter, scopeFilter, tradeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleEnabled = async (skill: AiSkillItem) => {
    setBusyId(skill.id);
    try {
      await updateAiSkill(skill.id, { enabled: !skill.enabled });
      onToast({
        tone: "success",
        title: skill.enabled ? "已停用技能" : "已啟用技能",
        message: skill.name,
      });
      await load();
    } catch (err) {
      onToast({ tone: "error", title: "切換狀態失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveConfirmed = async () => {
    if (!confirmArchive) return;
    const target = confirmArchive;
    setConfirmArchive(null);
    setBusyId(target.id);
    try {
      await archiveAiSkill(target.id);
      onToast({ tone: "success", title: "已封存技能", message: `已封存「${target.name}」並保留稽核快照。` });
      await load();
    } catch (err) {
      onToast({ tone: "error", title: "封存失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreConfirmed = async () => {
    if (!confirmRestore) return;
    const target = confirmRestore;
    setConfirmRestore(null);
    setBusyId(target.id);
    try {
      await restoreAiSkill(target.id);
      onToast({
        tone: "success",
        title: "已還原技能",
        message: `已還原「${target.name}」（預設為已停用，確認後可重新啟用）。`,
      });
      await load();
    } catch (err) {
      onToast({ tone: "error", title: "還原失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    setBusyId(target.id);
    try {
      await deleteAiSkillPermanently(target.id);
      onToast({
        tone: "success",
        title: "已永久刪除技能",
        message: `已永久刪除「${target.name}」（稽核快照仍保留）。`,
      });
      await load();
    } catch (err) {
      onToast({ tone: "error", title: "永久刪除失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setBusyId(null);
    }
  };

  const handleResetConfirmed = async () => {
    if (!confirmReset) return;
    const target = confirmReset;
    setConfirmReset(null);
    setBusyId(target.id);
    try {
      await resetBuiltinAiSkill(target.id);
      onToast({ tone: "success", title: "已還原系統預設", message: `「${target.name}」已還原至預設內容。` });
      await load();
    } catch (err) {
      onToast({ tone: "error", title: "還原失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setBusyId(null);
    }
  };

  const budgets = data?.budgets;
  const skills = data?.skills ?? [];

  return (
    <div className="space-y-4">
      {budgets && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(["all", "photo_prefill", "case_field_assist", "mcp"] as AiSkillScope[]).map((sc) => {
              const b = budgets[sc];
              const pct = Math.min(100, Math.round((b.usedTokens / Math.max(1, b.budgetTokens)) * 100));
              return (
                <div key={sc} className="rounded-2xl border border-border/80 bg-surface apple-shadow-card p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-ink">{SCOPE_LABELS[sc]}</span>
                    {b.overflowCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-xl bg-warning-bg text-warning text-xs font-semibold font-mono-num">
                        +{b.overflowCount} 超額
                      </span>
                    )}
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${b.overflowCount > 0 ? "bg-warning" : "bg-primary"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-xs font-mono-num text-ink-muted">
                    約 {b.usedTokens} / {b.budgetTokens} tokens
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-ink-muted">
            ※ Token 數採語言加權估算（繁中／全形約 1.5 tokens/字、英文／數字約 0.25 tokens/字），僅供注入預算參考，實際用量依各模型詞表為準。
          </p>
        </div>
      )}

      <section className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-36">
              <StitchSelect
                ariaLabel="篩選情境"
                value={scopeFilter}
                onChange={setScopeFilter}
                options={[
                  { value: "", label: "所有情境" },
                  { value: "all", label: "通用 (all)" },
                  { value: "photo_prefill", label: "照片辨識" },
                  { value: "case_field_assist", label: "PM 建議" },
                  { value: "mcp", label: "外部 MCP" },
                ]}
              />
            </div>
            <div className="w-36">
              <StitchSelect
                ariaLabel="篩選工種"
                value={tradeFilter}
                onChange={setTradeFilter}
                options={[
                  { value: "", label: "所有工種" },
                  { value: "__none__", label: "不限工種" },
                  ...(data?.trades ?? []).map((tr) => ({ value: tr, label: tr })),
                ]}
              />
            </div>
            <div className="w-32">
              <StitchSelect
                ariaLabel="篩選狀態"
                value={enabledFilter}
                onChange={setEnabledFilter}
                options={[
                  { value: "", label: "所有狀態" },
                  { value: "true", label: "啟用中" },
                  { value: "false", label: "已停用" },
                  { value: "archived", label: "已封存" },
                ]}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => { setEditingSkill(null); setEditorOpen(true); }}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] shrink-0"
          >
            <span className="material-symbols-outlined !text-[16px]">add</span>
            <span>新增技能</span>
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="py-10 text-center text-sm text-ink-muted">載入技能庫中...</div>
        ) : skills.length === 0 ? (
          <div className="py-10 text-center text-sm text-ink-muted">目前沒有符合篩選條件的 AI 技能。</div>
        ) : (
          <div className="space-y-2.5">
            {skills.map((skill) => {
              const isArchived = Boolean(skill.archived_at);
              const excluded = !isArchived && skill.enabled && !skill.included_in_budget;
              return (
                <div
                  key={skill.id}
                  className="rounded-2xl border border-border bg-canvas p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{skill.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-muted text-ink-muted">
                        {SCOPE_LABELS[skill.scope]}
                      </span>
                      {skill.trade_id && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-primary-light text-primary">
                          工種：{skill.trade_id}
                        </span>
                      )}
                      {skill.is_builtin && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface border border-border text-ink-muted">
                          系統預設
                        </span>
                      )}
                      {isArchived && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-muted border border-border text-ink-muted">
                          已封存
                        </span>
                      )}
                      {excluded && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-warning-bg text-warning">
                          超出預算，目前不會注入
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">{skill.description}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num text-ink-muted">
                      <span>優先權：{skill.priority}</span>
                      <span>約 {skill.estimated_tokens} tokens</span>
                      {skill.archived_at && (
                        <span>封存於：{skill.archived_at.slice(0, 10)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isArchived ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === skill.id}
                          onClick={() => setConfirmRestore(skill)}
                          className="px-2.5 py-1 rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 text-xs font-semibold text-primary transition-colors disabled:opacity-50"
                        >
                          還原
                        </button>
                        {!skill.is_builtin && (
                          <button
                            type="button"
                            disabled={busyId === skill.id}
                            onClick={() => setConfirmDelete(skill)}
                            className="px-2.5 py-1 rounded-xl border border-danger-border bg-surface hover:bg-danger-bg text-xs font-semibold text-danger transition-colors disabled:opacity-50"
                          >
                            永久刪除
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyId === skill.id}
                          onClick={() => void handleToggleEnabled(skill)}
                          className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                            skill.enabled
                              ? "bg-success-bg border-success-border text-success hover:opacity-85"
                              : "bg-surface border-border text-ink-muted hover:text-ink hover:bg-surface-muted"
                          }`}
                        >
                          {skill.enabled ? "啟用中" : "已停用"}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEditingSkill(skill); setEditorOpen(true); }}
                          className="px-2.5 py-1 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors"
                        >
                          編輯
                        </button>
                        {skill.is_builtin ? (
                          <button
                            type="button"
                            disabled={busyId === skill.id}
                            onClick={() => setConfirmReset(skill)}
                            className="px-2.5 py-1 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink-muted hover:text-ink transition-colors"
                          >
                            還原預設
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === skill.id}
                            onClick={() => setConfirmArchive(skill)}
                            className="px-2.5 py-1 rounded-xl border border-danger-border bg-surface hover:bg-danger-bg text-xs font-semibold text-danger transition-colors"
                          >
                            封存
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <AiSkillEditorModal
        open={editorOpen}
        skill={editingSkill}
        trades={data?.trades ?? []}
        onClose={() => setEditorOpen(false)}
        onSaved={(message) => {
          onToast({ tone: "success", title: "已儲存技能", message });
          void load();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmArchive)}
        title="封存自訂技能"
        description={`確定要封存「${confirmArchive?.name ?? ""}」嗎？封存後將停止注入 AI 並保留稽核快照。`}
        confirmLabel="確認封存"
        danger
        onCancel={() => setConfirmArchive(null)}
        onConfirm={() => void handleArchiveConfirmed()}
      />

      <ConfirmDialog
        open={Boolean(confirmRestore)}
        title="還原已封存技能"
        description={`確定要還原「${confirmRestore?.name ?? ""}」嗎？還原後將預設為「已停用」，確認內容後可再手動啟用。`}
        confirmLabel="確認還原"
        onCancel={() => setConfirmRestore(null)}
        onConfirm={() => void handleRestoreConfirmed()}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="永久刪除技能"
        description={`確定要永久刪除「${confirmDelete?.name ?? ""}」嗎？此操作無法還原（僅會保留稽核紀錄快照）。`}
        confirmLabel="確認永久刪除"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void handlePermanentDeleteConfirmed()}
      />

      <ConfirmDialog
        open={Boolean(confirmReset)}
        title="還原系統預設技能"
        description={`確定將「${confirmReset?.name ?? ""}」還原為系統預設內容與優先權嗎？目前內容會保存於稽核紀錄。`}
        confirmLabel="確認還原"
        onCancel={() => setConfirmReset(null)}
        onConfirm={() => void handleResetConfirmed()}
      />
    </div>
  );
}
