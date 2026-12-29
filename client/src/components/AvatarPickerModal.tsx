import { useEffect, useRef, useState } from "react";
import { updateMyAvatar } from "../api";
import {
  AVATAR_ACCESSORIES,
  AVATAR_BG_TOKENS,
  DEFAULT_PICKER_AVATAR,
  avatarConfigsEqual,
  randomAvatarConfig,
  type AvatarAccessoryId,
  type AvatarBgToken,
  type AvatarCharacterId,
  type AvatarConfig,
} from "../config/avatarCatalog";
import { useI18n } from "../i18n";
import { Dialog } from "./Dialog";
import { AvatarCarouselStage, type ConfirmState } from "./profile/AvatarCarouselStage";
import { UserAvatar } from "./UserAvatar";

export interface AvatarToastPayload {
  tone: "success" | "error";
  message: string;
}

interface AvatarPickerModalProps {
  open: boolean;
  savedAvatar: AvatarConfig | null;
  onClose: () => void;
  onSaved: (next: AvatarConfig | null) => void;
  onToast: (toast: AvatarToastPayload) => void;
}

export function AvatarPickerModal({
  open,
  savedAvatar,
  onClose,
  onSaved,
  onToast,
}: AvatarPickerModalProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<AvatarConfig>(savedAvatar ?? DEFAULT_PICKER_AVATAR);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>("idle");
  const [popActive, setPopActive] = useState(false);
  const popTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(savedAvatar ?? DEFAULT_PICKER_AVATAR);
      setDrawerOpen(false);
      setConfirmState("idle");
    }
  }, [open, savedAvatar]);

  useEffect(() => {
    return () => {
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    };
  }, []);

  const isDirty = !avatarConfigsEqual(draft, savedAvatar);
  const resetConfirm = () => {
    setConfirmState((prev) => (prev === "confirming" ? "idle" : prev));
  };

  const triggerPop = () => {
    setPopActive(true);
    if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    popTimerRef.current = window.setTimeout(() => setPopActive(false), 180);
  };

  const handleSelectCharacter = (characterId: AvatarCharacterId) => {
    setDraft((prev) => ({ ...prev, characterId }));
    resetConfirm();
  };
  const handleSelectBg = (bgToken: AvatarBgToken) => {
    setDraft((prev) => ({ ...prev, bgToken }));
    resetConfirm();
  };
  const handleSelectAccessory = (accessoryId: AvatarAccessoryId) => {
    setDraft((prev) => ({ ...prev, accessoryId }));
    resetConfirm();
  };
  const handleRandomize = () => {
    setDraft(randomAvatarConfig());
    resetConfirm();
    triggerPop();
  };

  const handleSavePreset = async () => {
    if (confirmState === "saving") return;
    setConfirmState("saving");
    try {
      const res = await updateMyAvatar(draft);
      onSaved(res.data.user.avatarConfig);
      setConfirmState("idle");
      onToast({ tone: "success", message: t("avatar.toastUpdated") });
    } catch {
      setConfirmState("idle");
      onToast({ tone: "error", message: t("avatar.toastError") });
    }
  };

  const handleResetDefault = async () => {
    if (confirmState === "saving" || savedAvatar === null) return;
    setConfirmState("saving");
    try {
      const res = await updateMyAvatar(null);
      onSaved(res.data.user.avatarConfig);
      setDraft(DEFAULT_PICKER_AVATAR);
      setConfirmState("idle");
      onToast({ tone: "success", message: t("avatar.toastReset") });
    } catch {
      setConfirmState("idle");
      onToast({ tone: "error", message: t("avatar.toastError") });
    }
  };

  const handlePanelClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (confirmState !== "confirming") return;
    const target = e.target as HTMLElement | null;
    if (!target?.closest("[data-avatar-confirm-root]")) {
      setConfirmState("idle");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="responsive-bottom"
      zIndexClass="z-[60]"
      dirty={false}
      ariaLabelledBy="avatar-picker-title"
      panelClassName="bg-surface border border-border/80 w-full rounded-t-[24px] sm:max-w-[392px] sm:rounded-[24px] max-h-[88dvh] overflow-y-auto p-5 apple-shadow-float space-y-4"
    >
      <div onClick={handlePanelClick} className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 id="avatar-picker-title" className="text-base font-bold text-ink">
            {t("avatar.editTitle")}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="w-8 h-8 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <span className="material-symbols-outlined !text-[20px]">close</span>
          </button>
        </div>

        <AvatarCarouselStage
          draft={draft}
          isDirty={isDirty}
          confirmState={confirmState}
          drawerOpen={drawerOpen}
          popActive={popActive}
          onSelectCharacter={handleSelectCharacter}
          onCenterClick={() => setConfirmState("confirming")}
          onConfirmSave={handleSavePreset}
          onToggleDrawer={() => {
            setDrawerOpen((v) => !v);
            resetConfirm();
          }}
        />

        <div className="flex items-center sm:justify-center gap-0.5 overflow-x-auto no-scrollbar py-1 px-0.5">
          {AVATAR_BG_TOKENS.map((item) => {
            const active = draft.bgToken === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectBg(item.id)}
                aria-label={item.label}
                aria-pressed={active}
                title={item.label}
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 focus:outline-none"
              >
                <span
                  style={{ backgroundColor: item.cssVar }}
                  className={`w-7 h-7 rounded-full border border-border/60 transition-transform ${
                    active ? "ring-2 ring-primary ring-offset-2 ring-offset-surface scale-105" : "hover:scale-105"
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${
            drawerOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="overflow-hidden">
            <div className="pt-1 pb-1 grid grid-cols-4 sm:grid-cols-5 gap-2">
              {AVATAR_ACCESSORIES.map((acc) => {
                const active = draft.accessoryId === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => handleSelectAccessory(acc.id)}
                    aria-label={acc.label}
                    aria-pressed={active}
                    title={acc.label}
                    className={`flex items-center justify-center p-1 rounded-xl border transition-colors ${
                      active
                        ? "border-primary bg-primary-light/60 ring-2 ring-primary/30"
                        : "border-border bg-surface hover:bg-surface-muted"
                    }`}
                  >
                    <UserAvatar
                      avatarConfig={{ ...draft, accessoryId: acc.id }}
                      name={acc.label}
                      size="md"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-border">
          <button
            type="button"
            onClick={handleRandomize}
            disabled={confirmState === "saving"}
            className="h-9 px-3 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors disabled:opacity-40"
          >
            <span className="material-symbols-outlined !text-[18px]">shuffle</span>
            <span>{t("avatar.randomize")}</span>
          </button>

          <button
            type="button"
            onClick={handleResetDefault}
            disabled={savedAvatar === null || confirmState === "saving"}
            className="h-9 px-3 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors disabled:opacity-40"
          >
            <span className="material-symbols-outlined !text-[18px]">restart_alt</span>
            <span>{t("avatar.resetDefault")}</span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}
