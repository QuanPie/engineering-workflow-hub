import { useEffect, useState } from "react";
import {
  AVATAR_ASSET_MODE,
  getAvatarBgVar,
  getAvatarImageUrl,
  getFallbackBgToken,
  getInitials,
  isValidAvatarConfig,
  type AvatarConfig,
} from "../config/avatarCatalog";
import { AvatarPlaceholderSvg } from "./AvatarPlaceholderSvg";

export type UserAvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: "w-6 h-6 rounded-[6px] text-[10px]",
  sm: "w-8 h-8 rounded-[8px] text-xs",
  md: "w-10 h-10 rounded-[10px] text-sm",
  lg: "w-16 h-16 rounded-2xl text-lg",
  xl: "w-36 h-36 rounded-[24px] text-3xl",
};

interface UserAvatarProps {
  avatarConfig?: AvatarConfig | null;
  name?: string | null;
  actorId?: string | null;
  size?: UserAvatarSize;
  className?: string;
}

export function UserAvatar({
  avatarConfig,
  name,
  actorId,
  size = "sm",
  className = "",
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const validConfig = isValidAvatarConfig(avatarConfig) ? avatarConfig : null;
  const imgUrl =
    validConfig && AVATAR_ASSET_MODE === "image"
      ? getAvatarImageUrl(validConfig.characterId, validConfig.accessoryId)
      : null;

  useEffect(() => {
    setImgFailed(false);
  }, [imgUrl]);

  const bgVar = validConfig
    ? getAvatarBgVar(validConfig.bgToken)
    : getAvatarBgVar(getFallbackBgToken(actorId || name));

  const label = name || actorId || "User";

  if (validConfig) {
    return (
      <span
        role="img"
        aria-label={label}
        style={{ backgroundColor: bgVar }}
        className={`relative inline-flex items-center justify-center overflow-hidden shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
      >
        {imgUrl && !imgFailed ? (
          <img
            src={imgUrl}
            alt={label}
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain p-[6%]"
          />
        ) : (
          <AvatarPlaceholderSvg
            characterId={validConfig.characterId}
            accessoryId={validConfig.accessoryId}
            className="w-full h-full"
          />
        )}
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={label}
      style={{ backgroundColor: bgVar }}
      className={`relative inline-flex items-center justify-center overflow-hidden shrink-0 select-none font-bold text-slate-900 dark:text-slate-100 ${SIZE_CLASSES[size]} ${className}`}
    >
      {getInitials(name, actorId)}
    </span>
  );
}
