export type AiProvider = "openai" | "gemini" | "anthropic" | "ollama" | "openrouter" | "custom";

interface AiProviderIconProps {
  provider: AiProvider;
  size?: number;
  muted?: boolean;
  className?: string;
}

export function AiProviderIcon({
  provider,
  size = 24,
  muted = false,
  className = "",
}: AiProviderIconProps) {
  const cls = `shrink-0 ${muted ? "opacity-45 grayscale" : ""} ${className}`.trim();

  if (provider === "openai") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
        <rect width="24" height="24" rx="6" fill="#10A37F" />
        <path
          d="M17.57 11.1a3.48 3.48 0 00-.3-2.86 3.52 3.52 0 00-3.79-1.69 3.48 3.48 0 00-2.62-1.17 3.52 3.52 0 00-3.36 2.44 3.48 3.48 0 00-2.32 1.69 3.52 3.52 0 00.43 4.13 3.48 3.48 0 00.3 2.86 3.52 3.52 0 003.79 1.69 3.48 3.48 0 002.62 1.17 3.52 3.52 0 003.36-2.44 3.48 3.48 0 002.32-1.69 3.52 3.52 0 00-.43-4.13zm-5.25 7.36a2.6 2.6 0 01-1.67-.6l.08-.05 2.77-1.6a.46.46 0 00.23-.4v-3.91l1.17.68a.04.04 0 01.02.03v3.24a2.61 2.61 0 01-2.6 2.61zm-5.6-2.39a2.6 2.6 0 01-.31-1.75l.08.05 2.77 1.6a.45.45 0 00.45 0l3.38-1.95v1.35a.04.04 0 01-.02.04l-2.8 1.61a2.61 2.61 0 01-3.55-.95zm-.73-6.05a2.6 2.6 0 011.36-1.14v3.3a.45.45 0 00.22.39l3.38 1.95-1.17.68a.04.04 0 01-.04 0L6.94 13.57a2.61 2.61 0 01-.95-3.55zm9.62 2.24l-3.38-1.95 1.17-.68a.04.04 0 01.04 0l2.8 1.62a2.61 2.61 0 01-.4 4.71v-3.31a.46.46 0 00-.23-.39zm1.16-1.75l-.08-.05-2.77-1.6a.45.45 0 00-.45 0l-3.38 1.95V9.46a.04.04 0 01.02-.04l2.8-1.61a2.61 2.61 0 013.88 2.7zm-7.33 2.41l-1.17-.67a.04.04 0 01-.02-.04V8.97a2.61 2.61 0 014.28-2l-.08.04-2.77 1.6a.46.46 0 00-.23.4v3.91h-.01zm.64-1.37l1.51-.87 1.51.87v1.74l-1.51.87-1.51-.87v-1.74z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  if (provider === "gemini") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
        <defs>
          <linearGradient id="gemini-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1A73E8" />
            <stop offset="55%" stopColor="#7B61FF" />
            <stop offset="100%" stopColor="#E06C9F" />
          </linearGradient>
        </defs>
        <rect width="24" height="24" rx="6" fill="url(#gemini-grad)" />
        <path
          d="M12 4.5c.5 4.2 3.3 7 7.5 7.5-4.2.5-7 3.3-7.5 7.5-.5-4.2-3.3-7-7.5-7.5 4.2-.5 7-3.3 7.5-7.5z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }

  if (provider === "ollama") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
        <rect width="24" height="24" rx="6" fill="#111827" />
        <path
          d="M8.8 6.2c.6 0 1.2.6 1.5 1.8.5-.2 1.1-.3 1.7-.3s1.2.1 1.7.3c.3-1.2.9-1.8 1.5-1.8.8 0 1.4 1.1 1.4 2.6 0 .4-.1.9-.2 1.3.7.8 1.1 1.9 1.1 3 0 2.5-2.4 4.5-5.5 4.5s-5.5-2-5.5-4.5c0-1.1.4-2.2 1.1-3-.1-.4-.2-.9-.2-1.3 0-1.5.6-2.6 1.4-2.6z"
          fill="#FFFFFF"
        />
        <circle cx="10.2" cy="12.2" r="0.9" fill="#111827" />
        <circle cx="13.8" cy="12.2" r="0.9" fill="#111827" />
        <path d="M11.1 14.1c.3.4.6.6.9.6s.6-.2.9-.6" stroke="#111827" strokeWidth="1" strokeLinecap="round" />
      </svg>
    );
  }

  if (provider === "openrouter") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
        <rect width="24" height="24" rx="6" fill="#6366F1" />
        <path d="M6 12h4.2l3.4-4H18m0 0l-2-2m2 2l-2 2M10.2 12l3.4 4H18m0 0l-2-2m2 2l-2 2" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  if (provider === "custom") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
        <rect width="24" height="24" rx="6" fill="#334155" />
        <path d="M9.5 14.5l5-5M8 10.5l-1.5 1.5a3.5 3.5 0 005 5l1.5-1.5M16 13.5l1.5-1.5a3.5 3.5 0 00-5-5L11 8.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
      <rect width="24" height="24" rx="6" fill="#D97757" />
      <path
        d="M14.3 6.5h-2.1l4.1 11h2.1l-4.1-11zm-4.6 0l-4.1 11h2.1l.8-2.3h4.1l.8 2.3h2.1l-4.1-11H9.7zm-.6 6.8l1.4-4 1.4 4H9.1z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
