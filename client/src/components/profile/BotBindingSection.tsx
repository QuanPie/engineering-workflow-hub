import { Link } from "react-router-dom";
import type { BotPlatform } from "../../api";
import { useI18n } from "../../i18n";
import { BotPlatformIcon } from "../BotPlatformIcon";
import { ConfirmDialog } from "../ConfirmDialog";
import {
  PROFILE_BADGE_ACTIVE_CLASS,
  PROFILE_BADGE_MUTED_CLASS,
  PROFILE_BADGE_UNBOUND_CLASS,
  PROFILE_ROW_BTN_CLASS,
  PROFILE_ROW_CARD_CLASS,
  PROFILE_ROW_CARD_MUTED_CLASS,
  PROFILE_ROW_LINK_CLASS,
} from "./profileCardStyles";
import { isChannelBound, useBotBinding } from "./useBotBinding";

interface BotBindingSectionProps {
  isAdmin: boolean;
  onNavigate: () => void;
  onBound?: (platform: BotPlatform) => void;
}

export function BotBindingSection({ isAdmin, onNavigate, onBound }: BotBindingSectionProps) {
  const { t } = useI18n();
  const binding = useBotBinding(onBound);
  const tgConfigured = binding.status?.telegram.configured !== false;
  const lineConfigured = binding.status?.line.configured === true;
  const showMutedLine = !lineConfigured && isAdmin;

  const renderBindCodeBox = (platform: BotPlatform) => {
    if (!binding.bindCode || binding.bindCode.platform !== platform) return null;
    const formatted = `${binding.bindCode.code.slice(0, 3)} ${binding.bindCode.code.slice(3)}`;
    return (
      <div className="rounded-2xl border border-dashed border-primary/40 bg-surface-muted/50 px-3 py-2.5 text-center space-y-1">
        <div className="flex items-center justify-center gap-2.5">
          <span className="text-lg font-bold tracking-[0.18em] font-mono-num text-primary">{formatted}</span>
          <button
            type="button"
            onClick={() => void binding.copyCode()}
            className="inline-flex items-center gap-1 h-7 px-2 rounded-xl border border-border bg-surface text-xs font-medium text-ink-muted hover:text-primary transition-colors"
          >
            <span className="material-symbols-outlined !text-[14px]">{binding.copied ? "check" : "content_copy"}</span>
            <span>{binding.copied ? t("bot.copied") : t("bot.copy")}</span>
          </button>
        </div>
        <div className="text-xs text-ink-muted">{t("bot.codeHint")}</div>
      </div>
    );
  };

  const renderPlatformRow = (platform: BotPlatform, label: string, handle: string | null, configured: boolean) => {
    const bound = isChannelBound(binding.channels, platform);
    const isLoading = binding.loadingPlatform === platform;
    const btnLabel = isLoading
      ? t("bot.generating")
      : binding.cooldownSec > 0
        ? `${binding.cooldownSec}s`
        : t("bot.generateCodeShort");

    return (
      <div key={platform} className="space-y-2">
        <div className={PROFILE_ROW_CARD_CLASS}>
          <div className="min-w-0 flex items-center gap-2">
            <BotPlatformIcon platform={platform} size={18} muted={!bound || !configured} />
            <span className="text-xs font-semibold text-ink shrink-0">{label}</span>
            {handle && (
              <span className="text-xs font-mono-num text-ink-muted whitespace-nowrap truncate">
                · {handle}
              </span>
            )}
            <span className={bound ? PROFILE_BADGE_ACTIVE_CLASS : PROFILE_BADGE_UNBOUND_CLASS}>
              {bound ? t("bot.bound") : t("bot.unbound")}
            </span>
          </div>
          {bound ? (
            <button
              type="button"
              onClick={() => binding.setUnbindTarget(platform)}
              className={PROFILE_ROW_BTN_CLASS}
            >
              {t("bot.unbind")}
            </button>
          ) : (
            <button
              type="button"
              disabled={!configured || Boolean(binding.loadingPlatform) || binding.cooldownSec > 0}
              onClick={() => void binding.generateCode(platform, t("bot.bindError"))}
              className={PROFILE_ROW_BTN_CLASS}
            >
              {btnLabel}
            </button>
          )}
        </div>
        {renderBindCodeBox(platform)}
      </div>
    );
  };

  const tgHandle = binding.status?.telegram.bot_username
    ? `@${binding.status.telegram.bot_username}`
    : null;
  const lineHandle = binding.status?.line.basic_id || binding.status?.line.bot_name || null;

  return (
    <div className="border-t border-border pt-4 space-y-2.5">
      <div className="text-xs font-semibold text-ink">{t("bot.bindingTitle")}</div>

      <div className="space-y-2.5">
        {renderPlatformRow("telegram", "Telegram", tgHandle, tgConfigured)}

        {lineConfigured && renderPlatformRow("line", "LINE", lineHandle, true)}

        {showMutedLine && (
          <div className={PROFILE_ROW_CARD_MUTED_CLASS}>
            <div className="min-w-0 flex items-center gap-2">
              <BotPlatformIcon platform="line" size={18} muted />
              <span className="text-xs font-semibold text-ink-muted shrink-0">LINE</span>
              <span className={PROFILE_BADGE_MUTED_CLASS}>{t("bot.notEnabled")}</span>
            </div>
            <Link to="/admin/keys" onClick={onNavigate} className={PROFILE_ROW_LINK_CLASS}>
              <span>{t("bot.configure")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </div>

      {binding.error && <div className="text-xs text-danger">{binding.error}</div>}

      <ConfirmDialog
        open={Boolean(binding.unbindTarget)}
        title={`確認解除 ${binding.unbindTarget === "line" ? "LINE" : "Telegram"} 綁定？`}
        description="解除後將停止透過此平台接收即時通知，後續仍可重新產生綁定碼綁定。"
        confirmLabel={binding.unbinding ? "處理中..." : t("bot.unbind")}
        danger
        onCancel={() => binding.setUnbindTarget(null)}
        onConfirm={() => void binding.confirmUnbind()}
      />
    </div>
  );
}
