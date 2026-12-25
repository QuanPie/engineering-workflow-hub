import { useMemo, useState } from "react";
import {
  addUpdate,
  createCaseComment,
  deleteCaseComment,
  getActor,
  getRole,
  isExternalUser,
  updateCaseComment,
} from "../api";
import { useI18n } from "../i18n";
import type { CaseCommentItem, CaseUpdateItem } from "../types";
import { CaseCommentComposer } from "./CaseCommentComposer";
import { ConfirmDialog } from "./ConfirmDialog";

type TimelineFilter = "all" | "updates" | "comments";

type MergedTimelineEntry =
  | { kind: "update"; id: string; at: string; item: CaseUpdateItem }
  | { kind: "comment"; id: string; at: string; item: CaseCommentItem };

interface CaseDiscussionTimelineProps {
  caseId: string;
  updates: CaseUpdateItem[];
  comments: CaseCommentItem[];
  canEditFieldWork: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string | null) => void;
  onReload: () => Promise<void> | void;
}

export function CaseDiscussionTimeline({
  caseId,
  updates,
  comments,
  canEditFieldWork,
  busy,
  onBusyChange,
  onMessage,
  onError,
  onReload,
}: CaseDiscussionTimelineProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<TimelineFilter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CaseCommentItem | null>(null);

  const actor = getActor();
  const role = getRole();
  const canViewInternal =
    role === "admin" || role === "pm" || (role === "engineer" && !isExternalUser());

  const merged = useMemo<MergedTimelineEntry[]>(() => {
    const items: MergedTimelineEntry[] = [];
    for (const u of updates) {
      items.push({ kind: "update", id: `upd_${u.id}`, at: String(u.created_at ?? ""), item: u });
    }
    for (const c of comments) {
      items.push({ kind: "comment", id: `cmt_${c.id}`, at: String(c.created_at ?? ""), item: c });
    }
    items.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    return items;
  }, [updates, comments]);

  const filtered = useMemo(() => {
    if (filter === "updates") return merged.filter((e) => e.kind === "update");
    if (filter === "comments") return merged.filter((e) => e.kind === "comment");
    return merged;
  }, [merged, filter]);

  const handleCreateComment = async (payload: {
    body: string;
    visibility: "public" | "internal";
    mentioned_user_ids: string[];
  }): Promise<boolean> => {
    onBusyChange(true);
    onError(null);
    try {
      await createCaseComment(caseId, payload);
      onMessage(
        payload.visibility === "internal"
          ? t("comments.toast.internalCreated")
          : t("comments.toast.publicCreated"),
      );
      await onReload();
      return true;
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      onBusyChange(false);
    }
  };

  const handleCreateUpdate = async (body: string): Promise<boolean> => {
    onBusyChange(true);
    onError(null);
    try {
      await addUpdate(caseId, { body, visibility: "internal" });
      onMessage(t("comments.toast.updateCreated"));
      await onReload();
      return true;
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      onBusyChange(false);
    }
  };

  const handleSaveEdit = async (comment: CaseCommentItem) => {
    const trimmed = editBody.trim();
    if (!trimmed) return;
    onBusyChange(true);
    onError(null);
    try {
      await updateCaseComment(caseId, comment.id, {
        body: trimmed,
        mentioned_user_ids: comment.mentioned_user_ids,
      });
      setEditingId(null);
      setEditBody("");
      onMessage(t("comments.toast.edited"));
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      onBusyChange(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    onBusyChange(true);
    onError(null);
    try {
      await deleteCaseComment(caseId, deleteTarget.id);
      setDeleteTarget(null);
      onMessage(t("comments.toast.deleted"));
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <div className="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">forum</span>
          <span>{t("comments.title")}</span>
        </h2>
        <div className="inline-flex rounded-lg border border-border bg-surface-muted/60 p-0.5 text-[11px]">
          {(
            [
              ["all", t("comments.filter.all")],
              ["updates", t("comments.filter.updates")],
              ["comments", t("comments.filter.comments")],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-2 py-1 rounded-md font-medium transition-colors ${
                filter === key ? "bg-primary text-white" : "text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <ul className="space-y-2.5 text-sm max-h-96 overflow-y-auto pr-1">
        {filtered.map((entry) => {
          if (entry.kind === "update") {
            const u = entry.item;
            return (
              <li
                key={entry.id}
                className="rounded-lg border border-border/70 bg-surface-muted/40 px-3 py-2.5 space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-primary-light text-primary">
                    <span className="material-symbols-outlined !text-[12px]">engineering</span>
                    <span>{t("comments.badge.update")}</span>
                  </span>
                  <span className="text-xs font-mono-num text-ink-muted">
                    {u.entered_by ?? "—"} · {String(u.created_at).slice(0, 16)}
                  </span>
                </div>
                <div className="text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{u.body}</div>
              </li>
            );
          }

          const c = entry.item;
          const isInternal = c.visibility === "internal";
          const isAuthor = Boolean(actor && c.author_id === actor);
          const isEditing = editingId === c.id;

          return (
            <li
              key={entry.id}
              className={`rounded-lg px-3 py-2.5 space-y-1.5 ${
                isInternal
                  ? "bg-warning-bg/45 border border-dashed border-warning"
                  : "bg-surface border border-border"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                      isInternal
                        ? "bg-warning text-white"
                        : "bg-surface-muted text-ink-muted border border-border"
                    }`}
                  >
                    <span className="material-symbols-outlined !text-[12px]">
                      {isInternal ? "lock" : "chat"}
                    </span>
                    <span>
                      {isInternal ? t("comments.badge.internal") : t("comments.badge.public")}
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-ink">{c.author_display_name}</span>
                  {c.edited_at && (
                    <span className="text-[11px] text-ink-muted">({t("comments.edited")})</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono-num text-ink-muted">
                    {String(c.created_at).slice(0, 16)}
                  </span>
                  {isAuthor && !isEditing && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(c.id);
                          setEditBody(c.body);
                        }}
                        className="text-xs text-primary hover:underline"
                      >
                        {t("comments.edit")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        className="text-xs text-danger hover:underline"
                      >
                        {t("comments.delete")}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {isEditing ? (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    className="w-full border border-border rounded-lg px-2.5 py-1.5 text-sm bg-surface text-ink"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditBody("");
                      }}
                      className="h-7 px-2.5 rounded-md border border-border text-xs text-ink-muted hover:bg-surface-muted"
                    >
                      {t("comments.cancel")}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !editBody.trim()}
                      onClick={() => handleSaveEdit(c)}
                      className="h-7 px-2.5 rounded-md bg-primary text-white text-xs font-semibold hover:bg-primary-hover disabled:opacity-40"
                    >
                      {t("comments.save")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{c.body}</div>
              )}
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="py-4 text-center text-xs text-ink-muted">{t("comments.empty")}</li>
        )}
      </ul>

      <CaseCommentComposer
        caseId={caseId}
        canViewInternal={canViewInternal}
        canEditFieldWork={canEditFieldWork}
        busy={busy}
        onSubmitComment={handleCreateComment}
        onSubmitUpdate={handleCreateUpdate}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t("comments.deleteConfirmTitle")}
        description={t("comments.deleteConfirmDesc")}
        confirmLabel={t("comments.delete")}
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
