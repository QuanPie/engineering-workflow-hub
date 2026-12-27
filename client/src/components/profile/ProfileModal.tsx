import { isExternalUser, type BotPlatform, type UserRole } from "../../api";
import { ROLE_KEY } from "../../constants/navigation";
import { useI18n } from "../../i18n";
import { Dialog } from "../Dialog";
import { BotBindingSection } from "./BotBindingSection";
import { McpConnectionSection } from "./McpConnectionSection";

interface ProfileModalProps {
  open: boolean;
  actor: string;
  displayName: string;
  role: UserRole | null;
  onClose: () => void;
  onBound: (platform: BotPlatform) => void;
}

export function ProfileModal({
  open,
  actor,
  displayName,
  role,
  onClose,
  onBound,
}: ProfileModalProps) {
  const { t } = useI18n();
  const isAdmin = role === "admin";
  const showMcpSection =
    role === "admin" || role === "pm" || (role === "engineer" && !isExternalUser());
  const email = actor.includes("@") ? actor : `${actor}@localhost.com`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      ariaLabel="個人資料"
      panelClassName="bg-surface border border-border rounded-xl max-w-lg w-full max-h-[85dvh] overflow-y-auto p-5 shadow-xl space-y-4"
    >
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary">badge</span>
          <h2 className="text-base font-bold text-ink">個人資料</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉"
          className="text-ink-muted hover:text-ink transition-colors"
        >
          <span className="material-symbols-outlined">close</span>
        </button>
      </div>

      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-base font-bold text-ink">{displayName || actor}</span>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary-light text-primary whitespace-nowrap">
            {role ? t(ROLE_KEY[role]) : "未指定"}
          </span>
        </div>
        <div className="mt-1 text-xs font-mono-num text-ink-muted">{email}</div>
      </div>

      <BotBindingSection isAdmin={isAdmin} onNavigate={onClose} onBound={onBound} />

      {showMcpSection && <McpConnectionSection isAdmin={isAdmin} onNavigate={onClose} />}

      <div className="flex justify-end pt-2 border-t border-border">
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors"
        >
          關閉
        </button>
      </div>
    </Dialog>
  );
}
