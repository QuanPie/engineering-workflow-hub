import { useEffect, useState } from "react";
import {
  createChannelBindCode,
  listMyUserChannels,
  type UserChannelItem,
} from "../api";
import { useI18n } from "../i18n";

export function ChannelBindingPanel() {
  const { t } = useI18n();
  const [channels, setChannels] = useState<UserChannelItem[]>([]);
  const [bindCode, setBindCode] = useState<{ code: string; expires_at: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listMyUserChannels()
      .then(setChannels)
      .catch(() => {});
  }, []);

  const tgBound = channels.some((c) => c.channel === "telegram" && Boolean(c.address));
  const lineBound = channels.some(
    (c) => c.channel === "line" && Boolean(c.line_identity_id || c.address),
  );

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await createChannelBindCode();
      setBindCode(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("bot.bindError"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="border-t border-border pt-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{t("bot.bindingTitle")}</span>
        <div className="flex items-center gap-1.5 text-[11px]">
          <span
            className={`px-2 py-0.5 rounded-full font-medium ${
              tgBound
                ? "bg-success-bg text-success"
                : "bg-surface-muted text-ink-muted"
            }`}
          >
            Telegram: {tgBound ? t("bot.bound") : t("bot.unbound")}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-medium ${
              lineBound
                ? "bg-success-bg text-success"
                : "bg-surface-muted text-ink-muted"
            }`}
          >
            LINE: {lineBound ? t("bot.bound") : t("bot.unbound")}
          </span>
        </div>
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={handleGenerate}
        className="w-full h-9 rounded-lg border border-primary/40 bg-primary-light/50 hover:bg-primary-light text-primary text-xs font-semibold transition-colors disabled:opacity-50"
      >
        {loading ? t("bot.generating") : t("bot.generateCode")}
      </button>

      {bindCode && (
        <div className="rounded-lg border border-dashed border-primary/50 bg-surface-muted/60 px-3 py-2 text-center space-y-1">
          <div className="text-lg font-bold tracking-[0.25em] font-mono-num text-primary">
            {bindCode.code}
          </div>
          <div className="text-[11px] text-ink-muted">
            {t("bot.codeHint")}
          </div>
        </div>
      )}

      {error && <div className="text-xs text-danger">{error}</div>}
    </div>
  );
}
