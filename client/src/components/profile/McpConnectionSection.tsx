import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getMcpAccess, listMcpTokens, type McpTokenItem } from "../../api";
import { useI18n } from "../../i18n";
import {
  PROFILE_BADGE_ACTIVE_CLASS,
  PROFILE_BADGE_MUTED_CLASS,
  PROFILE_ROW_CARD_CLASS,
} from "./profileCardStyles";

const MAX_VISIBLE_TOKENS = 2;

interface McpConnectionSectionProps {
  isAdmin: boolean;
  onNavigate: () => void;
}

export function McpConnectionSection({ isAdmin, onNavigate }: McpConnectionSectionProps) {
  const { t } = useI18n();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);

  const load = useCallback(async () => {
    try {
      const access = await getMcpAccess();
      setAllowed(access.allowed);
      if (access.allowed) setTokens(await listMcpTokens());
    } catch {
      setAllowed(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!allowed) return null;

  const activeTokens = tokens.filter((tk) => !tk.revoked_at);
  const visibleTokens = activeTokens.slice(0, MAX_VISIBLE_TOKENS);
  const hasOverflow = activeTokens.length > MAX_VISIBLE_TOKENS;

  return (
    <div className="border-t border-border pt-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">我的 MCP 連線</span>
        {isAdmin && (
          <Link
            to="/admin/experimental/mcp-llm"
            onClick={onNavigate}
            className="inline-flex items-center gap-1 h-6 px-1 text-xs font-medium text-primary hover:underline shrink-0 whitespace-nowrap"
          >
            <span>前往設定與安裝</span>
            <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>

      {activeTokens.length === 0 ? (
        <div className={PROFILE_ROW_CARD_CLASS}>
          <div className="min-w-0 flex items-center gap-2">
            <span className="material-symbols-outlined !text-[18px] text-ink-muted shrink-0">smart_toy</span>
            <span className="text-xs font-medium text-ink-muted truncate">尚未建立 MCP 連線憑證</span>
          </div>
          <span className={PROFILE_BADGE_MUTED_CLASS}>{t("bot.unbound")}</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleTokens.map((tk) => (
            <div key={tk.id} className={PROFILE_ROW_CARD_CLASS}>
              <div className="min-w-0 flex items-center gap-2">
                <span className="material-symbols-outlined !text-[18px] text-primary shrink-0">smart_toy</span>
                <span className="text-xs font-medium text-ink whitespace-nowrap truncate">{tk.name}</span>
                <span className="text-xs font-mono-num text-ink-muted whitespace-nowrap shrink-0">
                  · {tk.expires_at ? `到期 ${tk.expires_at.slice(0, 10)}` : "永久"}
                </span>
              </div>
              <span className={PROFILE_BADGE_ACTIVE_CLASS}>啟用中</span>
            </div>
          ))}
          {hasOverflow && isAdmin && (
            <div className="flex justify-end">
              <Link
                to="/admin/experimental/mcp-llm"
                onClick={onNavigate}
                className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
              >
                {t("mcp.viewAll").replace("{count}", String(activeTokens.length))} →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
