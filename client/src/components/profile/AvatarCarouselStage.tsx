import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import {
  AVATAR_CHARACTERS,
  type AvatarAccessoryId,
  type AvatarBgToken,
  type AvatarCharacterId,
  type AvatarConfig,
} from "../../config/avatarCatalog";
import { useI18n } from "../../i18n";
import { UserAvatar } from "../UserAvatar";

export type ConfirmState = "idle" | "confirming" | "saving";

const SWIPE_THRESHOLD_PX = 30;

interface AvatarCarouselStageProps {
  draft: AvatarConfig;
  isDirty: boolean;
  confirmState: ConfirmState;
  drawerOpen: boolean;
  popActive: boolean;
  onSelectCharacter: (id: AvatarCharacterId) => void;
  onCenterClick: () => void;
  onConfirmSave: () => void;
  onToggleDrawer: () => void;
}

function getNeighbour(
  activeIndex: number,
  delta: number,
  accessoryId: AvatarAccessoryId,
  bgToken: AvatarBgToken,
): AvatarConfig {
  const count = AVATAR_CHARACTERS.length;
  const idx = (activeIndex + delta + count) % count;
  return {
    mode: "preset",
    characterId: AVATAR_CHARACTERS[idx].id,
    accessoryId,
    bgToken,
  };
}

export function AvatarCarouselStage({
  draft,
  isDirty,
  confirmState,
  drawerOpen,
  popActive,
  onSelectCharacter,
  onCenterClick,
  onConfirmSave,
  onToggleDrawer,
}: AvatarCarouselStageProps) {
  const { t } = useI18n();
  const pointerStartX = useRef<number | null>(null);
  const count = AVATAR_CHARACTERS.length;
  const activeIndex = Math.max(
    0,
    AVATAR_CHARACTERS.findIndex((c) => c.id === draft.characterId),
  );

  const stepBy = (delta: number) => {
    const nextIdx = (activeIndex + delta + count) % count;
    onSelectCharacter(AVATAR_CHARACTERS[nextIdx].id);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepBy(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepBy(1);
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    pointerStartX.current = e.clientX;
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (pointerStartX.current === null) return;
    const dx = e.clientX - pointerStartX.current;
    pointerStartX.current = null;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX) return;
    stepBy(dx < 0 ? 1 : -1);
  };

  const prevCfg = getNeighbour(activeIndex, -1, draft.accessoryId, draft.bgToken);
  const nextCfg = getNeighbour(activeIndex, 1, draft.accessoryId, draft.bgToken);
  const activeChar = AVATAR_CHARACTERS[activeIndex];

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        role="group"
        aria-roledescription="carousel"
        aria-label={t("avatar.editTitle")}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          pointerStartX.current = null;
        }}
        className="w-full flex items-center justify-between gap-1 sm:gap-2 outline-none touch-pan-y select-none"
      >
        <button
          type="button"
          onClick={() => stepBy(-1)}
          aria-label={t("avatar.prevCharacter")}
          className="w-8 h-8 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
        >
          <span className="material-symbols-outlined !text-[22px]">chevron_left</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectCharacter(prevCfg.characterId)}
          aria-label={t("avatar.prevCharacter")}
          className="opacity-45 hover:opacity-75 transition-opacity shrink-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <UserAvatar avatarConfig={prevCfg} name={prevCfg.characterId} size="lg" />
        </button>

        <div
          data-avatar-confirm-root
          className={`relative shrink-0 transition-transform duration-200 ${popActive ? "scale-105" : "scale-100"}`}
        >
          <button
            type="button"
            onClick={() => {
              if (confirmState === "idle") onCenterClick();
              else if (confirmState === "confirming") onConfirmSave();
            }}
            disabled={confirmState === "saving"}
            aria-label={activeChar?.label ?? draft.characterId}
            className="relative block rounded-[24px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <UserAvatar avatarConfig={draft} name={activeChar?.label} size="xl" className="shadow-md" />

            {confirmState !== "idle" && (
              <span className="absolute inset-0 rounded-[24px] bg-slate-950/45 flex items-center justify-center transition-opacity">
                <span className="px-3.5 py-1.5 rounded-full bg-surface text-ink text-xs font-bold shadow-lg inline-flex items-center gap-1">
                  {confirmState === "saving" ? (
                    <span className="material-symbols-outlined !text-[16px] animate-spin">progress_activity</span>
                  ) : (
                    <span className="material-symbols-outlined !text-[16px] text-success">check</span>
                  )}
                  <span>{t("avatar.applyOverlay")}</span>
                </span>
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleDrawer();
            }}
            aria-label={t("avatar.toggleAccessories")}
            title={t("avatar.toggleAccessories")}
            aria-expanded={drawerOpen}
            className={`absolute -right-1 -bottom-1 w-9 h-9 rounded-full border shadow-md flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
              drawerOpen
                ? "bg-primary text-white border-primary"
                : "bg-surface text-ink border-border hover:bg-surface-muted"
            }`}
          >
            <span className="material-symbols-outlined !text-[18px]">checkroom</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectCharacter(nextCfg.characterId)}
          aria-label={t("avatar.nextCharacter")}
          className="opacity-45 hover:opacity-75 transition-opacity shrink-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <UserAvatar avatarConfig={nextCfg} name={nextCfg.characterId} size="lg" />
        </button>

        <button
          type="button"
          onClick={() => stepBy(1)}
          aria-label={t("avatar.nextCharacter")}
          className="w-8 h-8 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
        >
          <span className="material-symbols-outlined !text-[22px]">chevron_right</span>
        </button>
      </div>

      <div className="h-4 flex items-center justify-center">
        {isDirty && confirmState === "idle" && (
          <span className="text-xs text-ink-muted/75">{t("avatar.tapToApplyHint")}</span>
        )}
      </div>
    </div>
  );
}
