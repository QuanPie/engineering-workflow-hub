import { useCallback, useEffect, useRef, useState } from "react";
import {
  adminIssueUserBindCode,
  adminTestBotPush,
  adminUnbindUserChannel,
  createChannelBindCode,
  listMyUserChannels,
  listUserChannelsWithStatus,
  type AdminBindingsOverview,
  type BotPlatform,
  type UserChannelItem,
} from "../api";
import { useI18n } from "../i18n";
import { BotPlatformIcon } from "./BotPlatformIcon";
import { ChannelBindingManageModal } from "./ChannelBindingManageModal";

const COOLDOWN_STORAGE_KEY = "eng_bot_bind_cooldown_until";
const DEFAULT_COOLDOWN_SEC = 30;
const BIND_POLL_INTERVAL_MS = 3000;

interface ChannelBindingPanelProps {
  mode?: "self" | "admin";
  userId?: string;
  userName?: string;
  userActive?: boolean;
  channelsStatus?: AdminBindingsOverview["channels_status"];
  onBound?: (platform: BotPlatform) => void;
  onChanged?: (toastMsg?: string) => void;
}

function readRemainingCooldownSec(): number {
  const raw = sessionStorage.getItem(COOLDOWN_STORAGE_KEY);
  const until = raw ? Number(raw) : 0;
  if (!Number.isFinite(until) || until <= Date.now()) return 0;
  return Math.ceil((until - Date.now()) / 1000);
}

function getChannelUpdatedAt(list: UserChannelItem[], platform: BotPlatform): string | null {
  const row = list.find(
    (c) =>
      c.channel === platform &&
      Boolean(platform === "line" ? c.line_identity_id || c.address : c.address),
  );
  return row ? (row.updated_at || "bound") : null;
}

const maskExternalId = (raw: string | null | undefined) => {
  const v = raw?.trim() ?? "";
  return !v ? "—" : v.length <= 6 ? v : `${v.slice(0, 3)}***${v.slice(-3)}`;
};

export function ChannelBindingPanel({
  mode = "self",
  userId,
  userName,
  userActive = true,
  channelsStatus,
  onBound,
  onChanged,
}: ChannelBindingPanelProps) {
  const { t } = useI18n();
  const isAdmin = mode === "admin";

  const [channels, setChannels] = useState<UserChannelItem[]>([]);
  const [fetchedStatus, setFetchedStatus] = useState<AdminBindingsOverview["channels_status"] | undefined>(undefined);
  const [bindCode, setBindCode] = useState<{ code: string; expires_at: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [justBound, setJustBound] = useState<BotPlatform | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(() =>
    isAdmin ? 0 : readRemainingCooldownSec(),
  );
  const [testingPlatform, setTestingPlatform] = useState<BotPlatform | null>(null);
  const [manageTarget, setManageTarget] = useState<BotPlatform | null>(null);
  const [unbindTarget, setUnbindTarget] = useState<BotPlatform | null>(null);
  const [unbinding, setUnbinding] = useState(false);

  const bindSnapshotRef = useRef<{ telegram: string | null; line: string | null } | null>(null);
  const onBoundRef = useRef(onBound);
  onBoundRef.current = onBound;

  const loadChannels = useCallback(async () => {
    if (isAdmin && !userId) return;
    try {
      const res = await listUserChannelsWithStatus(isAdmin ? userId : undefined);
      setChannels(res.data ?? []);
      if (res.channels_status) setFetchedStatus(res.channels_status);
    } catch (err) {
      if (isAdmin) setError(err instanceof Error ? err.message : "載入綁定狀態失敗");
    }
  }, [isAdmin, userId]);

  useEffect(() => {
    setError(null); setFeedback(null); setBindCode(null);
    setCopied(false); setJustBound(null); setManageTarget(null); setUnbindTarget(null);
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (isAdmin || cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec(readRemainingCooldownSec());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isAdmin, cooldownSec > 0]);

  useEffect(() => {
    if (isAdmin || !bindCode) return;
    let active = true;

    const checkStatus = async () => {
      try {
        const latest = await listMyUserChannels();
        if (!active) return;
        const snap = bindSnapshotRef.current;
        const tgNow = getChannelUpdatedAt(latest, "telegram");
        const lineNow = getChannelUpdatedAt(latest, "line");
        let boundPlatform: BotPlatform | null = null;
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
  }, [isAdmin, bindCode]);

  const getRow = (platform: BotPlatform): UserChannelItem | undefined =>
    channels.find((c) => {
      if (c.channel !== platform) return false;
      return platform === "line" ? Boolean(c.line_identity_id || c.address) : Boolean(c.address);
    });

  const startCooldown = (seconds: number) => {
    if (isAdmin) return;
    const safeSec = Math.max(1, Math.ceil(seconds));
    sessionStorage.setItem(COOLDOWN_STORAGE_KEY, String(Date.now() + safeSec * 1000));
    setCooldownSec(safeSec);
  };

  const handleGenerate = async () => {
    if (loading || (!isAdmin && cooldownSec > 0) || (isAdmin && (!userId || !userActive))) return;
    setLoading(true); setError(null); setFeedback(null); setCopied(false); setJustBound(null);
    try {
      if (!isAdmin) {
        bindSnapshotRef.current = {
          telegram: getChannelUpdatedAt(channels, "telegram"),
          line: getChannelUpdatedAt(channels, "line"),
        };
      }
      const data = isAdmin && userId ? await adminIssueUserBindCode(userId) : await createChannelBindCode();
      setBindCode(data);
      startCooldown(data.cooldown_sec ?? DEFAULT_COOLDOWN_SEC);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("bot.bindError");
      setError(msg);
      if (!isAdmin) {
        const match = msg.match(/(\d+)\s*秒/);
        if (match) startCooldown(Number(match[1]));
      }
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

  const handleTestPush = async (platform: BotPlatform) => {
    if (!isAdmin || !userId || testingPlatform) return;
    setTestingPlatform(platform); setError(null); setFeedback(null);
    try {
      const res = await adminTestBotPush(userId, platform);
      const label = platform === "telegram" ? "Telegram" : "LINE";
      setFeedback(res.ok
        ? { tone: "success", text: `${label} 測試推播已送出。` }
        : { tone: "danger", text: `${label} 測試推播失敗：${res.error ?? "未知錯誤"}` });
    } catch (err) {
      setError(err instanceof Error ? err.message : "發送測試推播失敗");
    } finally {
      setTestingPlatform(null);
    }
  };

  const confirmUnbind = async () => {
    if (!isAdmin || !userId || !unbindTarget || unbinding) return;
    const platform = unbindTarget;
    setUnbinding(true); setError(null); setFeedback(null);
    try {
      await adminUnbindUserChannel(userId, platform);
      setUnbindTarget(null);
      setManageTarget(null);
      await loadChannels();
      const msg = `已解除「${userName ?? userId}」的 ${platform === "telegram" ? "Telegram" : "LINE"} 綁定`;
      onChanged?.(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "解除綁定失敗");
      setUnbindTarget(null);
    } finally {
      setUnbinding(false);
    }
  };

  const effectiveStatus = fetchedStatus ?? channelsStatus;
  const noneConfigured = Boolean(
    effectiveStatus &&
      !effectiveStatus.telegram.configured &&
      !effectiveStatus.line.configured,
  );

  const formattedCode = bindCode ? `${bindCode.code.slice(0, 3)} ${bindCode.code.slice(3)}` : "";
  const buttonLabel = loading
    ? t("bot.generating")
    : !isAdmin && cooldownSec > 0
      ? `${t("bot.cooldownRetry")} (${cooldownSec}s)`
      : t("bot.generateCode");

  const platforms: Array<{ key: BotPlatform; label: string }> = [
    { key: "telegram", label: "Telegram" },
    { key: "line", label: "LINE" },
  ];

  return (
    <div className={isAdmin ? "space-y-3" : "border-t border-border pt-3.5 space-y-3"}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{t("bot.bindingTitle")}</span>
        <button
          type="button"
          disabled={loading || noneConfigured || (!isAdmin && cooldownSec > 0) || (isAdmin && !userActive)}
          onClick={() => void handleGenerate()}
          className="inline-flex items-center gap-1 h-6 px-1.5 rounded-xl text-xs font-medium text-primary hover:bg-primary-light/60 bg-transparent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className={`material-symbols-outlined !text-[15px] ${loading ? "animate-spin" : ""}`}>
            refresh
          </span>
          <span>{buttonLabel}</span>
        </button>
      </div>

      {isAdmin && !userActive && (
        <div className="text-[11px] text-danger">停用中的帳號無法產生綁定碼。</div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {platforms.map(({ key, label }) => {
          const row = getRow(key);
          const bound = Boolean(row);
          const externalId = key === "line" ? row?.line_identity_id || row?.address : row?.address;
          const configured = effectiveStatus?.[key]?.configured !== false;
          const disabledCard = !configured;
          const canManage = isAdmin && bound;

          const cardInner = (
            <div className="flex items-center justify-between gap-2 w-full min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <BotPlatformIcon platform={key} size={18} muted={!bound || disabledCard} />
                <span className="text-xs font-medium text-ink truncate">
                  {label}
                  {canManage && (
                    <span className="ml-1 text-[11px] font-normal text-ink-muted font-mono-num">
                      · {maskExternalId(externalId)}
                    </span>
                  )}
                </span>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded-xl text-[11px] font-medium shrink-0 ${
                  bound ? "bg-success-bg text-success" : "bg-surface-muted text-ink-muted"
                }`}
              >
                {bound ? t("bot.bound") : disabledCard ? "未設定" : t("bot.unbound")}
              </span>
            </div>
          );

          if (canManage) {
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setError(null);
                  setManageTarget(key);
                }}
                title="點擊管理測試推播或解除綁定"
                className={`px-2.5 py-2 rounded-2xl border border-border text-left transition-colors hover:border-primary/50 hover:bg-surface-muted/40 ${
                  disabledCard ? "opacity-60 bg-surface-muted/60" : "bg-surface"
                }`}
              >
                {cardInner}
              </button>
            );
          }

          const cardTitle = disabledCard
            ? "系統尚未設定此平台金鑰"
            : key === "telegram" && effectiveStatus?.telegram.bot_username
              ? `Telegram Bot：@${effectiveStatus.telegram.bot_username}`
              : key === "line" && (effectiveStatus?.line.bot_name || effectiveStatus?.line.basic_id)
                ? `LINE Bot：${effectiveStatus.line.bot_name ?? ""}${effectiveStatus.line.basic_id ? ` (${effectiveStatus.line.basic_id})` : ""}`
                : undefined;

          return (
            <div
              key={key}
              aria-disabled={disabledCard || undefined}
              title={cardTitle}
              className={`px-2.5 py-2 rounded-xl border border-border ${
                disabledCard ? "opacity-50 bg-surface-muted/60 cursor-not-allowed select-none" : "bg-surface"
              }`}
            >
              {cardInner}
            </div>
          );
        })}
      </div>

      {(effectiveStatus?.telegram.bot_username || effectiveStatus?.line.bot_name || effectiveStatus?.line.basic_id) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
          {effectiveStatus.telegram.configured && effectiveStatus.telegram.bot_username && (
            <a
              href={`https://t.me/${effectiveStatus.telegram.bot_username}`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-primary hover:underline font-mono-num"
            >
              Telegram：@{effectiveStatus.telegram.bot_username}
            </a>
          )}
          {effectiveStatus.line.configured && (effectiveStatus.line.bot_name || effectiveStatus.line.basic_id) && (
            <span className="font-mono-num">
              LINE：{effectiveStatus.line.bot_name ?? ""}{effectiveStatus.line.basic_id ? ` (${effectiveStatus.line.basic_id})` : ""}
            </span>
          )}
        </div>
      )}

      {justBound && (
        <div className="flex items-center gap-2 rounded-2xl border border-success/30 bg-success-bg px-3 py-2 text-xs text-success">
          <span className="material-symbols-outlined !text-[16px] shrink-0">check_circle</span>
          <span>
            {justBound === "telegram" ? "Telegram" : "LINE"} — {t("bot.boundSuccessMsg")}
          </span>
        </div>
      )}

      {bindCode && (
        <div className="rounded-2xl border border-dashed border-primary/40 bg-surface-muted/60 px-3 py-3 text-center space-y-1.5">
          <div className="flex items-center justify-center gap-2.5">
            <span className="text-xl font-bold tracking-[0.18em] font-mono-num text-primary">{formattedCode}</span>
            <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1 h-7 px-2 rounded-xl border border-border bg-surface text-[11px] font-medium text-ink-muted hover:text-primary hover:border-primary/50 transition-colors">
              <span className="material-symbols-outlined !text-[14px]">{copied ? "check" : "content_copy"}</span>
              <span>{copied ? t("bot.copied") : t("bot.copy")}</span>
            </button>
          </div>
          <div className="text-[11px] text-ink-muted">
            {isAdmin ? `有效期限：${bindCode.expires_at.slice(0, 16)}（UTC）` : t("bot.codeHint")}
          </div>
        </div>
      )}

      {error && <div className="text-xs text-danger">{error}</div>}

      {isAdmin && (
        <ChannelBindingManageModal
          platform={manageTarget}
          row={manageTarget ? getRow(manageTarget) : undefined}
          userLabel={userName ?? userId ?? ""}
          configured={manageTarget ? effectiveStatus?.[manageTarget]?.configured !== false : true}
          testing={Boolean(manageTarget && testingPlatform === manageTarget)}
          feedback={feedback}
          error={error}
          unbindOpen={Boolean(unbindTarget)}
          unbinding={unbinding}
          onClose={() => { setManageTarget(null); setFeedback(null); }}
          onTestPush={(p) => void handleTestPush(p)}
          onRequestUnbind={(p) => setUnbindTarget(p)}
          onCancelUnbind={() => setUnbindTarget(null)}
          onConfirmUnbind={() => void confirmUnbind()}
        />
      )}
    </div>
  );
}
