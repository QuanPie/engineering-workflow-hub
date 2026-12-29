import type { BotPlatform, UserChannelItem } from "../api";
import { BotPlatformIcon } from "./BotPlatformIcon";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";

function maskExternalId(raw: string | null | undefined): string {
  const v = raw?.trim() ?? "";
  return !v ? "—" : v.length <= 6 ? v : `${v.slice(0, 3)}***${v.slice(-3)}`;
}

function formatUpdatedAt(iso: string | undefined): string {
  return iso ? iso.slice(0, 16).replace("T", " ") : "—";
}

interface ChannelBindingManageModalProps {
  platform: BotPlatform | null;
  row: UserChannelItem | undefined;
  userLabel: string;
  configured: boolean;
  testing: boolean;
  feedback: { tone: "success" | "danger"; text: string } | null;
  error: string | null;
  unbindOpen: boolean;
  unbinding: boolean;
  onClose: () => void;
  onTestPush: (platform: BotPlatform) => void;
  onRequestUnbind: (platform: BotPlatform) => void;
  onCancelUnbind: () => void;
  onConfirmUnbind: () => void;
}

export function ChannelBindingManageModal({
  platform,
  row,
  userLabel,
  configured,
  testing,
  feedback,
  error,
  unbindOpen,
  unbinding,
  onClose,
  onTestPush,
  onRequestUnbind,
  onCancelUnbind,
  onConfirmUnbind,
}: ChannelBindingManageModalProps) {
  const label = platform === "telegram" ? "Telegram" : "LINE";
  const externalId = platform === "line" ? row?.line_identity_id || row?.address : row?.address;

  return (
    <>
      <Dialog
        open={Boolean(platform)}
        onClose={onClose}
        ariaLabel="管理 Bot 綁定"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-full max-w-sm bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-float space-y-4"
      >
        {platform && (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <BotPlatformIcon platform={platform} size={22} muted={!configured} />
                <h4 className="text-sm font-bold text-ink truncate">
                  {label} 綁定 — {userLabel}
                </h4>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉"
                className="text-ink-muted hover:text-ink"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">綁定 ID</span>
                <span className="font-mono-num text-ink">{maskExternalId(externalId)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">更新時間</span>
                <span className="font-mono-num text-ink">{formatUpdatedAt(row?.updated_at)}</span>
              </div>
            </div>
            {!configured && (
              <div className="rounded-2xl border border-warning-border bg-warning-bg text-warning text-xs px-3 py-2">
                系統尚未設定 {label} 金鑰，無法發送測試推播。
              </div>
            )}
            {feedback && (
              <div className={`rounded-2xl border px-3 py-2 text-xs ${feedback.tone === "success" ? "border-success-border bg-success-bg text-success" : "border-danger-border bg-danger-bg text-danger"}`}>
                {feedback.text}
              </div>
            )}
            {error && <div className="text-xs text-danger">{error}</div>}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={testing || !configured}
                onClick={() => onTestPush(platform)}
                className="flex-1 px-3 py-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {testing ? "發送中..." : "測試推播"}
              </button>
              <button
                type="button"
                onClick={() => onRequestUnbind(platform)}
                className="flex-1 px-3 py-2 rounded-xl border border-danger-border text-xs font-semibold text-danger hover:bg-danger-bg transition-colors"
              >
                解除綁定
              </button>
            </div>
          </>
        )}
      </Dialog>
      <ConfirmDialog
        open={unbindOpen}
        title="確認解除 Bot 綁定？"
        description={platform ? `確定要解除「${userLabel}」的 ${label} 綁定嗎？解除後將不再收到即時推播，直到重新綁定。` : ""}
        confirmLabel={unbinding ? "解除中..." : "確認解除"}
        danger
        onCancel={onCancelUnbind}
        onConfirm={onConfirmUnbind}
      />
    </>
  );
}
