import { useEffect, useRef, useState } from "react";
import {
  createChannelBindCode,
  listMyUserChannels,
  type UserChannelItem,
} from "../api";
import { useI18n } from "../i18n";

const COOLDOWN_STORAGE_KEY = "eng_bot_bind_cooldown_until";
const DEFAULT_COOLDOWN_SEC = 30;
const BIND_POLL_INTERVAL_MS = 3000;

interface ChannelBindingPanelProps {
  onBound?: (platform: "telegram" | "line") => void;
}

function readRemainingCooldownSec(): number {
  const raw = sessionStorage.getItem(COOLDOWN_STORAGE_KEY);
  const until = raw ? Number(raw) : 0;
  if (!Number.isFinite(until) || until <= Date.now()) return 0;
  return Math.ceil((until - Date.now()) / 1000);
}

function getChannelUpdatedAt(
  list: UserChannelItem[],
  platform: "telegram" | "line",
): string | null {
  const row = list.find(
    (c) =>
      c.channel === platform &&
      Boolean(platform === "line" ? c.line_identity_id || c.address : c.address),
  );
  return row ? (row.updated_at || "bound") : null;
}

export function ChannelBindingPanel({ onBound }: ChannelBindingPanelProps) {
  const { t } = useI18n();
  const [channels, setChannels] = useState<UserChannelItem[]>([]);
  const [bindCode, setBindCode] = useState<{ code: string; expires_at: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [justBound, setJustBound] = useState<"telegram" | "line" | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(() => readRemainingCooldownSec());

  const bindSnapshotRef = useRef<{ telegram: string | null; line: string | null } | null>(null);
  const onBoundRef = useRef(onBound);
  onBoundRef.current = onBound;

  useEffect(() => {
    listMyUserChannels()
      .then(setChannels)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec(readRemainingCooldownSec());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec > 0]);

  useEffect(() => {
    if (!bindCode) return;
    let active = true;

    const checkStatus = async () => {
      try {
        const latest = await listMyUserChannels();
        if (!active) return;
        const snap = bindSnapshotRef.current;
        const tgNow = getChannelUpdatedAt(latest, "telegram");
        const lineNow = getChannelUpdatedAt(latest, "line");
        let boundPlatform: "telegram" | "line" | null = null;
        if (snap) {
          if (tgNow && tgNow !== snap.telegram) boundPlatform = "telegram";
          else if (lineNow && lineNow !== snap.line) boundPlatform = "line";
        }
        setChannels(latest);
        if (boundPlatform) {
          bindSnapshotRef.current = null;
          sessionStorage.removeItem(COOLDOWN_STORAGE_KEY);
          setCooldownSec(0);
          setBindCode(null);
          setCopied(false);
          setJustBound(boundPlatform);
          onBoundRef.current?.(boundPlatform);
        }
      } catch {
        /* ignore transient polling failures */
      }
    };

    const timer = window.setInterval(() => void checkStatus(), BIND_POLL_INTERVAL_MS);
    const onFocus = () => void checkStatus();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void checkStatus();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [bindCode]);

  const tgBound = channels.some((c) => c.channel === "telegram" && Boolean(c.address));
  const lineBound = channels.some(
    (c) => c.channel === "line" && Boolean(c.line_identity_id || c.address),
  );

  const startCooldown = (seconds: number) => {
    const safeSec = Math.max(1, Math.ceil(seconds));
    sessionStorage.setItem(COOLDOWN_STORAGE_KEY, String(Date.now() + safeSec * 1000));
    setCooldownSec(safeSec);
  };

  const handleGenerate = async () => {
    if (loading || cooldownSec > 0) return;
    setLoading(true);
    setError(null);
    setCopied(false);
    setJustBound(null);
    try {
      bindSnapshotRef.current = {
        telegram: getChannelUpdatedAt(channels, "telegram"),
        line: getChannelUpdatedAt(channels, "line"),
      };
      const data = await createChannelBindCode();
      setBindCode(data);
      startCooldown(data.cooldown_sec ?? DEFAULT_COOLDOWN_SEC);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("bot.bindError");
      setError(msg);
      const match = msg.match(/(\d+)\s*秒/);
      if (match) startCooldown(Number(match[1]));
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!bindCode) return;
    try {
      await navigator.clipboard.writeText(bindCode.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const formattedCode = bindCode
    ? `${bindCode.code.slice(0, 3)} ${bindCode.code.slice(3)}`
    : "";

  const buttonLabel = loading
    ? t("bot.generating")
    : cooldownSec > 0
      ? `${t("bot.cooldownRetry")} (${cooldownSec}s)`
      : t("bot.generateCode");

  return (
    <div className="border-t border-border pt-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{t("bot.bindingTitle")}</span>
        <button
          type="button"
          disabled={loading || cooldownSec > 0}
          onClick={handleGenerate}
          className="inline-flex items-center gap-1 h-6 px-1.5 rounded text-xs font-medium text-primary hover:bg-primary-light/60 bg-transparent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className={`material-symbols-outlined !text-[15px] ${loading ? "animate-spin" : ""}`}>
            refresh
          </span>
          <span>{buttonLabel}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-border bg-surface">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">send</span>
            <span className="text-xs font-medium text-ink truncate">Telegram</span>
          </div>
          <span
            className={`px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0 ${
              tgBound ? "bg-success-bg text-success" : "bg-surface-muted text-ink-muted"
            }`}
          >
            {tgBound ? t("bot.bound") : t("bot.unbound")}
          </span>
        </div>

        <div className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-border bg-surface">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="material-symbols-outlined !text-[16px] text-ink-muted shrink-0">
              chat_bubble
            </span>
            <span className="text-xs font-medium text-ink truncate">LINE</span>
          </div>
          <span
            className={`px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0 ${
              lineBound ? "bg-success-bg text-success" : "bg-surface-muted text-ink-muted"
            }`}
          >
            {lineBound ? t("bot.bound") : t("bot.unbound")}
          </span>
        </div>
      </div>

      {justBound && (
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-bg px-3 py-2 text-xs text-success">
          <span className="material-symbols-outlined !text-[16px] shrink-0">check_circle</span>
          <span>
            {justBound === "telegram" ? "Telegram" : "LINE"} — {t("bot.boundSuccessMsg")}
          </span>
        </div>
      )}

      {bindCode && (
        <div className="rounded-xl border border-dashed border-primary/40 bg-surface-muted/60 px-3 py-3 text-center space-y-1.5">
          <div className="flex items-center justify-center gap-2.5">
            <span className="text-xl font-bold tracking-[0.18em] font-mono-num text-primary">
              {formattedCode}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-surface text-[11px] font-medium text-ink-muted hover:text-primary hover:border-primary/50 transition-colors"
            >
              <span className="material-symbols-outlined !text-[14px]">
                {copied ? "check" : "content_copy"}
              </span>
              <span>{copied ? t("bot.copied") : t("bot.copy")}</span>
            </button>
          </div>
          <div className="text-[11px] text-ink-muted">{t("bot.codeHint")}</div>
        </div>
      )}

      {error && <div className="text-xs text-danger">{error}</div>}
    </div>
  );
}
