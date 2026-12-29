import { useEffect, useState } from "react";
import { isExternalUser, type BotPlatform, type UserRole } from "../../api";
import type { AvatarConfig } from "../../config/avatarCatalog";
import { ROLE_KEY } from "../../constants/navigation";
import { useI18n } from "../../i18n";
import { AvatarPickerModal, type AvatarToastPayload } from "../AvatarPickerModal";
import { Dialog } from "../Dialog";
import { UserAvatar } from "../UserAvatar";
import { BotBindingSection } from "./BotBindingSection";
import { McpConnectionSection } from "./McpConnectionSection";

interface ProfileModalProps {
  open: boolean;
  actor: string;
  displayName: string;
  role: UserRole | null;
  avatarConfig: AvatarConfig | null;
  onAvatarChange: (next: AvatarConfig | null) => void;
  onAvatarToast: (toast: AvatarToastPayload) => void;
  onClose: () => void;
  onBound: (platform: BotPlatform) => void;
}

export function ProfileModal({
  open,
  actor,
  displayName,
  role,
  avatarConfig,
  onAvatarChange,
  onAvatarToast,
  onClose,
  onBound,
}: ProfileModalProps) {
  const { t } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);
  const isAdmin = role === "admin";
  const showMcpSection =
    role === "admin" || role === "pm" || (role === "engineer" && !isExternalUser());
  const email = actor.includes("@") ? actor : `${actor}@localhost.com`;

  useEffect(() => {
    if (!open) setPickerOpen(false);
  }, [open]);

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        closeOnEscape={!pickerOpen}
        ariaLabel="個人資料"
        panelClassName="bg-surface border border-border rounded-3xl max-w-lg w-full max-h-[85dvh] overflow-y-auto p-5 shadow-xl space-y-4"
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

        <div className="flex items-center gap-5 py-1">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label={t("avatar.editTriggerAria")}
            aria-expanded={pickerOpen}
            className="relative rounded-2xl shrink-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <UserAvatar avatarConfig={avatarConfig} name={displayName} actorId={actor} size="lg" />
            <span
              aria-hidden="true"
              className="absolute -right-1.5 -bottom-1.5 w-6 h-6 rounded-full bg-surface border border-border text-ink shadow-sm flex items-center justify-center group-hover:bg-primary group-hover:text-white group-hover:border-primary transition-colors"
            >
              <span className="material-symbols-outlined !text-[14px]">edit</span>
            </span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-bold text-ink">{displayName || actor}</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary-light text-primary whitespace-nowrap">
                {role ? t(ROLE_KEY[role]) : "未指定"}
              </span>
            </div>
            <div className="mt-1 text-xs font-mono-num text-ink-muted truncate">{email}</div>
          </div>
        </div>

        <BotBindingSection isAdmin={isAdmin} onNavigate={onClose} onBound={onBound} />

        {showMcpSection && <McpConnectionSection isAdmin={isAdmin} onNavigate={onClose} />}

        <div className="flex justify-end pt-2 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors"
          >
            關閉
          </button>
        </div>
      </Dialog>

      <AvatarPickerModal
        open={open && pickerOpen}
        savedAvatar={avatarConfig}
        onClose={() => setPickerOpen(false)}
        onSaved={onAvatarChange}
        onToast={onAvatarToast}
      />
    </>
  );
}
