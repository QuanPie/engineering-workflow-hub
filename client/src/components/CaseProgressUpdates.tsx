import type { FormEvent } from "react";
import type { CaseUpdateItem } from "../types";
import { UserAvatar } from "./UserAvatar";

interface CaseProgressUpdatesProps {
  updates: CaseUpdateItem[];
  canEditFieldWork: boolean;
  updateBody: string;
  onUpdateBodyChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  busy: boolean;
}

export function CaseProgressUpdates({
  updates,
  canEditFieldWork,
  updateBody,
  onUpdateBodyChange,
  onSubmit,
  busy,
}: CaseProgressUpdatesProps) {
  return (
    <div className="bg-surface border border-border/80 rounded-3xl p-5 space-y-3 apple-shadow-card">
      <h2 className="text-base font-semibold tracking-[-0.015em] text-ink flex items-center gap-2">
        <span className="material-symbols-outlined text-primary text-[20px]">chat</span>
        <span>進度紀錄與留言板</span>
      </h2>
      {canEditFieldWork ? (
        <form onSubmit={onSubmit} className="flex gap-2">
          <input
            type="text"
            value={updateBody}
            onChange={(e) => onUpdateBodyChange(e.target.value)}
            placeholder="輸入現場最新一句話進度..."
            className="h-10 flex-1 border border-border rounded-xl px-3 text-base md:text-sm bg-surface text-ink"
          />
          <button
            type="submit"
            disabled={busy || !updateBody.trim()}
            className="h-10 px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-40"
          >
            送出
          </button>
        </form>
      ) : (
        <div className="text-xs text-ink-muted">
          目前狀態已鎖定新增進度（僅「處理中」可回報現場進度）。
        </div>
      )}
      <ul className="divide-y divide-border/60 text-sm max-h-80 overflow-y-auto pr-1">
        {updates.map((u) => (
          <li key={u.id} className="py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <UserAvatar
                avatarConfig={u.entered_by_avatar}
                name={u.entered_by_name}
                actorId={u.entered_by}
                size="xs"
                className="mt-0.5"
              />
              <span className="text-ink min-w-0 break-words">{u.body}</span>
            </div>
            <span className="text-xs font-mono-num text-ink-muted shrink-0">
              {u.entered_by_name || u.entered_by || "系統"} · {String(u.created_at).slice(0, 16)}
            </span>
          </li>
        ))}
        {updates.length === 0 && (
          <li className="py-3 text-xs text-ink-muted">尚無進度紀錄</li>
        )}
      </ul>
    </div>
  );
}
