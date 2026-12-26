import type { BotPlatform } from "../api";

interface BrandIconProps {
  size?: number;
  className?: string;
}

export function TelegramIcon({ size = 18, className = "" }: BrandIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="12" fill="#26A5E4" />
      <path
        d="M5.491 11.74l11.57-4.461c.537-.194 1.006.131.832.943l.001-.001-1.97 9.281c-.146.658-.537.818-1.084.508l-3-2.211-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.121l-6.871 4.326-2.962-.924c-.643-.204-.657-.643.136-.953z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function LineIcon({ size = 18, className = "" }: BrandIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="24" height="24" rx="5.5" fill="#06C755" />
      <path
        d="M19.365 10.671c0-3.296-3.307-5.977-7.372-5.977-4.064 0-7.371 2.681-7.371 5.977 0 2.955 2.62 5.43 6.16 5.898.24.052.567.158.65.363.074.186.049.477.024.664l-.105.631c-.032.186-.148.729.639.397.786-.331 4.242-2.498 5.787-4.277 1.067-1.17 1.588-2.359 1.588-3.676z"
        fill="#FFFFFF"
      />
      <path
        d="M9.671 12.164h-1.46a.198.198 0 01-.198-.198V9.04a.198.198 0 01.198-.198h.386a.198.198 0 01.198.198v2.341h.876a.198.198 0 01.198.198v.387a.198.198 0 01-.198.198zm1.224-.198a.198.198 0 01-.198.198h-.387a.198.198 0 01-.198-.198V9.04a.198.198 0 01.198-.198h.387a.198.198 0 01.198.198v2.926zm2.905 0a.198.198 0 01-.198.198h-.387a.197.197 0 01-.16-.082l-1.335-1.815v1.699a.198.198 0 01-.198.198h-.387a.198.198 0 01-.198-.198V9.04a.198.198 0 01.198-.198h.387c.064 0 .123.03.16.081l1.335 1.815V9.04a.198.198 0 01.198-.198h.387a.198.198 0 01.198.198v2.926zm2.369-2.152h-.876v.431h.876a.198.198 0 01.198.198v.387a.198.198 0 01-.198.198h-.876v.431h.876a.198.198 0 01.198.198v.387a.198.198 0 01-.198.198h-1.46a.198.198 0 01-.198-.198V9.04a.198.198 0 01.198-.198h1.46a.198.198 0 01.198.198v.387a.198.198 0 01-.198.198z"
        fill="#06C755"
      />
    </svg>
  );
}

interface BotPlatformIconProps {
  platform: BotPlatform;
  size?: number;
  className?: string;
  muted?: boolean;
}

export function BotPlatformIcon({
  platform,
  size = 18,
  className = "",
  muted = false,
}: BotPlatformIconProps) {
  const classes = `shrink-0 ${muted ? "opacity-45 grayscale" : ""} ${className}`.trim();
  if (platform === "telegram") {
    return <TelegramIcon size={size} className={classes} />;
  }
  return <LineIcon size={size} className={classes} />;
}
