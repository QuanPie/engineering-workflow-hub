import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import {
  AVATAR_CHARACTERS,
  type AvatarCharacterId,
  type AvatarConfig,
} from "../../config/avatarCatalog";
import { useI18n } from "../../i18n";
import { UserAvatar } from "../UserAvatar";

export type ConfirmState = "idle" | "confirming" | "saving";

const SWIPE_THRESHOLD_PX = 30;
const NEIGHBOUR_OFFSET_PX = 108;
const HIDDEN_OFFSET_PX = 156;
const NEIGHBOUR_SCALE = 0.45;

function circularOffset(index: number, activeIndex: number, count: number): number {
  const raw = (((index - activeIndex) % count) + count) % count;
  return raw > count / 2 ? raw - count : raw;
}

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
        className="w-full grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-1 outline-none touch-pan-y select-none"
      >
        <button
          type="button"
          onClick={() => stepBy(-1)}
          aria-label={t("avatar.prevCharacter")}
          className="w-8 h-8 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
        >
          <span className="material-symbols-outlined !text-[22px]">chevron_left</span>
        </button>

        <div className="relative h-40 w-full flex items-center justify-center overflow-hidden">
          {AVATAR_CHARACTERS.map((char, index) => {
            const offset = circularOffset(index, activeIndex, count);
            const absOffset = Math.abs(offset);
            const sign = offset < 0 ? -1 : 1;
            const isCurrent = absOffset === 0;
            const isNeighbour = absOffset === 1;
            const isHidden = absOffset >= 2;
            const tx = isCurrent
              ? 0
              : isNeighbour
                ? sign * NEIGHBOUR_OFFSET_PX
                : sign * HIDDEN_OFFSET_PX;
            const scale = isCurrent ? (popActive ? 1.05 : 1) : NEIGHBOUR_SCALE;
            const slotConfig: AvatarConfig = {
              mode: "preset",
              characterId: char.id,
              accessoryId: draft.accessoryId,
              bgToken: draft.bgToken,
            };

            return (
              <button
                key={char.id}
                type="button"
                data-avatar-confirm-root={isCurrent ? "" : undefined}
                data-position={isCurrent ? "current" : isNeighbour ? "neighbour" : "hidden"}
                aria-label={char.label}
                aria-current={isCurrent ? "true" : undefined}
                aria-hidden={isHidden ? "true" : undefined}
                disabled={isHidden || (isCurrent && confirmState === "saving")}
                onClick={() => {
                  if (isNeighbour) {
                    onSelectCharacter(char.id);
                  } else if (isCurrent) {
                    if (confirmState === "idle") onCenterClick();
                    else if (confirmState === "confirming") onConfirmSave();
                  }
                }}
                style={{ transform: `translateX(${tx}px) scale(${scale})` }}
                className={`absolute rounded-[24px] transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                  isCurrent
                    ? "z-20 opacity-100 cursor-pointer"
                    : isNeighbour
                      ? "z-10 opacity-45 hover:opacity-75 cursor-pointer"
                      : "z-0 opacity-0 pointer-events-none"
                }`}
              >
                <UserAvatar
                  avatarConfig={slotConfig}
                  name={char.label}
                  size="xl"
                  className={isCurrent ? "shadow-md" : ""}
                />

                {isCurrent && confirmState !== "idle" && (
                  <span className="absolute inset-0 rounded-[24px] bg-slate-950/45 flex items-center justify-center transition-opacity">
                    <span className="px-3.5 py-1.5 rounded-full bg-surface text-ink text-xs font-bold shadow-lg inline-flex items-center gap-1">
                      {confirmState === "saving" ? (
                        <span className="material-symbols-outlined !text-[16px] animate-spin">
                          progress_activity
                        </span>
                      ) : (
                        <span className="material-symbols-outlined !text-[16px] text-success">
                          check
                        </span>
                      )}
                      <span>{t("avatar.applyOverlay")}</span>
                    </span>
                  </span>
                )}
              </button>
            );
          })}

          <div
            data-avatar-confirm-root
            className="pointer-events-none relative z-30 w-36 h-36"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleDrawer();
              }}
              aria-label={t("avatar.toggleAccessories")}
              title={t("avatar.toggleAccessories")}
              aria-expanded={drawerOpen}
              className={`pointer-events-auto absolute -right-1 -bottom-1 w-9 h-9 rounded-full border shadow-md flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                drawerOpen
                  ? "bg-primary text-white border-primary"
                  : "bg-surface text-ink border-border hover:bg-surface-muted"
              }`}
            >
              <span className="material-symbols-outlined !text-[18px]">checkroom</span>
            </button>
          </div>
        </div>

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
