import { findSlot, type AvatarSelection } from "./avatarSlots";

const SIZE_CLASSES = {
  md: "w-12 h-12 text-xs",
  lg: "w-14 h-14 text-xs",
  header: "w-20 h-20 text-sm",
  xl: "w-24 h-24 text-sm",
} as const;

interface UserAvatarTileProps {
  selection: AvatarSelection;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}

export function UserAvatarTile({
  selection,
  size = "lg",
  className = "",
}: UserAvatarTileProps) {
  const character = findSlot("character", selection.character);
  const expression = findSlot("expression", selection.expression);
  const accessory = findSlot("accessory", selection.accessory);
  const handheld = findSlot("handheld", selection.handheld);
  const colorSlot = findSlot("color", selection.color);
  const hasLayers = Boolean(
    character?.imageSrc || expression?.imageSrc || accessory?.imageSrc || handheld?.imageSrc,
  );
  const subBadges = [accessory?.code, handheld?.code, expression?.code, colorSlot?.code].filter(Boolean) as string[];
  // Selected color is the tile background; image layers render on top of it.
  const tintStyle = colorSlot?.color
    ? { backgroundColor: colorSlot.color, color: colorSlot.onColor }
    : undefined;

  return (
    <span
      style={tintStyle}
      className={`relative inline-flex flex-col items-center justify-center rounded-xl border border-border ${colorSlot?.color ? "" : "bg-surface-muted/60 text-ink-muted"} shrink-0 select-none overflow-hidden ${SIZE_CLASSES[size]} ${className}`}
    >
      {hasLayers ? (
        <>
          {character?.imageSrc && (
            <img
              src={character.imageSrc}
              alt={character.label}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-contain"
            />
          )}
          {expression?.imageSrc && (
            <img
              src={expression.imageSrc}
              alt={expression.label}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-contain"
            />
          )}
          {accessory?.imageSrc && (
            <img
              src={accessory.imageSrc}
              alt={accessory.label}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-contain"
            />
          )}
          {handheld?.imageSrc && (
            <img
              src={handheld.imageSrc}
              alt={handheld.label}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-contain"
            />
          )}
        </>
      ) : (
        <>
          <span className={`font-mono-num font-bold ${colorSlot?.color ? "" : "text-ink"}`}>
            {character?.code ?? "C1"}
          </span>
          {subBadges.length > 0 && size === "xl" && (
            <span className={`mt-1 font-mono-num text-xs ${colorSlot?.color ? "" : "text-ink-muted"}`}>
              {subBadges.join(" · ")}
            </span>
          )}
          {subBadges.length > 0 && size !== "xl" && (
            <span
              style={colorSlot?.color ? { backgroundColor: colorSlot.color } : undefined}
              className={`absolute top-1 right-1 w-2 h-2 rounded-full ${colorSlot?.color ? "border border-border" : "bg-primary"}`}
            />
          )}
        </>
      )}
    </span>
  );
}
