import { useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import { Dialog } from "../Dialog";
import {
  AVATAR_SLOTS_BY_CATEGORY,
  randomAvatarSelection,
  type AvatarCategory,
  type AvatarSelection,
} from "./avatarSlots";
import { UserAvatarTile } from "./UserAvatarTile";

const CATEGORY_TABS: readonly { key: AvatarCategory; label: string }[] = [
  { key: "character", label: "角色" },
  { key: "accessory", label: "配飾" },
  { key: "handheld", label: "手持" },
  { key: "expression", label: "表情" },
  { key: "color", label: "背景" },
];

interface ProfileAvatarButtonProps {
  selection: AvatarSelection;
  open: boolean;
  onToggle: () => void;
}

export function ProfileAvatarButton({ selection, open, onToggle }: ProfileAvatarButtonProps) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={t("更換頭像")}
      aria-expanded={open}
      title={t("更換頭像")}
      className="relative rounded-xl shrink-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <UserAvatarTile selection={selection} size="header" className="transition-colors group-hover:border-primary/50" />
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-xl bg-ink/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
      >
        <span className="material-symbols-outlined !text-[22px]">edit</span>
      </span>
    </button>
  );
}

interface ProfileAvatarModalProps {
  open: boolean;
  selection: AvatarSelection;
  onClose: () => void;
  onSave: (next: AvatarSelection) => void;
}

export function ProfileAvatarModal({
  open,
  selection,
  onClose,
  onSave,
}: ProfileAvatarModalProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<AvatarCategory>("character");
  const [draft, setDraft] = useState<AvatarSelection>(selection);

  useEffect(() => {
    if (open) {
      setDraft(selection);
      setTab("character");
    }
  }, [open, selection]);

  const isDirty =
    open &&
    (draft.character !== selection.character ||
      draft.accessory !== selection.accessory ||
      draft.handheld !== selection.handheld ||
      draft.expression !== selection.expression ||
      draft.color !== selection.color);

  const slots = AVATAR_SLOTS_BY_CATEGORY[tab];
  const selectedId = draft[tab];

  const handlePickSlot = (id: string) => {
    if (tab === "character") {
      setDraft((prev) => ({ ...prev, character: id }));
      return;
    }
    setDraft((prev) => ({ ...prev, [tab]: prev[tab] === id ? null : id }));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      zIndexClass="z-[60]"
      dirty={isDirty}
      ariaLabelledBy="profile-avatar-modal-title"
      panelClassName="bg-surface border border-border rounded-3xl max-w-md w-full max-h-[85dvh] overflow-y-auto p-5 shadow-xl space-y-4"
    >
      {({ requestClose }) => (
        <>
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 id="profile-avatar-modal-title" className="text-base font-bold text-ink">
              {t("編輯頭像")}
            </h3>
            <button
              type="button"
              onClick={requestClose}
              aria-label="關閉"
              className="text-ink-muted hover:text-ink transition-colors"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          <div className="flex flex-col items-center gap-3 py-3">
            <UserAvatarTile selection={draft} size="xl" />
            <button
              type="button"
              onClick={() => setDraft(randomAvatarSelection())}
              className="h-8 px-2.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink inline-flex items-center gap-1 transition-colors"
            >
              <span className="material-symbols-outlined !text-[16px]">shuffle</span>
              <span>{t("隨機搭配")}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border">
            <div className="flex flex-wrap items-center gap-1">
              {CATEGORY_TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                    tab === item.key
                      ? "border-primary text-primary"
                      : "border-transparent text-ink-muted hover:text-ink"
                  }`}
                >
                  {t(item.label)}
                </button>
              ))}
            </div>
            {tab !== "character" && selectedId && (
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, [tab]: null }))}
                className="text-xs font-medium text-ink-muted hover:text-ink pb-1"
              >
                {t("不使用")}
              </button>
            )}
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            {slots.map((slot) => {
              const active = slot.id === selectedId;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => handlePickSlot(slot.id)}
                  aria-label={slot.label}
                  aria-pressed={active}
                  style={slot.color ? { backgroundColor: slot.color } : undefined}
                  className={`aspect-square rounded-xl border flex flex-col items-center justify-center transition-colors overflow-hidden ${
                    active
                      ? "border-solid border-primary ring-2 ring-primary/30 text-primary"
                      : slot.color
                        ? "border-solid border-border hover:ring-2 hover:ring-primary/30"
                        : "border-dashed border-border bg-surface-muted/40 hover:bg-surface-muted text-ink-muted"
                  }`}
                >
                  {slot.color ? (
                    <span className="px-1.5 py-0.5 rounded-xl bg-surface/90 font-mono-num text-xs font-semibold text-ink">
                      {slot.code}
                    </span>
                  ) : slot.imageSrc ? (
                    <img
                      src={slot.imageSrc}
                      alt={slot.label}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <span className="font-mono-num text-xs font-semibold">{slot.code}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={requestClose}
              className="h-9 px-4 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => onSave(draft)}
              className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors"
            >
              {t("套用頭像")}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
