import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getMcpAccess,
  getRole,
  listMcpTokens,
  type McpTokenItem,
} from "../../api";

interface MyMcpTokensPanelProps {
  onNavigate?: () => void;
}

export function MyMcpTokensPanel({ onNavigate }: MyMcpTokensPanelProps) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);
  const isAdmin = getRole() === "admin";

  const load = useCallback(async () => {
    try {
      const access = await getMcpAccess();
      setAllowed(access.allowed);
      if (access.allowed) {
        setTokens(await listMcpTokens());
      }
    } catch {
      setAllowed(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!allowed) return null;

  const activeTokens = tokens.filter((t) => !t.revoked_at);

  return (
    <div className="border-t border-border pt-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">我的 MCP 連線</span>
        {isAdmin && (
          <Link
            to="/admin/experimental/mcp-llm"
            onClick={() => onNavigate?.()}
            className="inline-flex items-center gap-1 h-6 px-1.5 rounded-xl text-xs font-medium text-primary hover:bg-primary-light/60 bg-transparent transition-colors"
          >
            <span>前往設定與安裝</span>
            <span className="material-symbols-outlined !text-[15px]">arrow_forward</span>
          </Link>
        )}
      </div>

      {activeTokens.length === 0 ? (
        <div className="px-2.5 py-2 rounded-xl border border-border bg-surface flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="material-symbols-outlined !text-[18px] text-ink-muted shrink-0">smart_toy</span>
            <span className="text-xs font-medium text-ink-muted truncate">尚未綁定 MCP 權杖</span>
          </div>
          <span className="px-1.5 py-0.5 rounded-xl text-xs font-medium shrink-0 bg-surface-muted text-ink-muted">
            未綁定
          </span>
        </div>
      ) : (
        <div className="space-y-2">
          {activeTokens.map((tk) => (
            <div
              key={tk.id}
              className="px-2.5 py-2 rounded-xl border border-border bg-surface flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="material-symbols-outlined !text-[18px] text-primary shrink-0">smart_toy</span>
                <span className="text-xs font-medium text-ink truncate">
                  {tk.name}
                  <span className="ml-1 font-normal text-ink-muted font-mono-num">
                    · {tk.expires_at ? `到期 ${tk.expires_at.slice(0, 10)}` : "永久"}
                  </span>
                </span>
              </div>
              <span className="px-1.5 py-0.5 rounded-xl text-xs font-medium shrink-0 bg-success-bg text-success">
                已綁定
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
