import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createMcpToken,
  getMcpAccess,
  listMcpTokens,
  revokeMcpToken,
  type McpTokenItem,
} from "../../api";
import { McpClientSnippets } from "./McpClientSnippets";

export function MyMcpTokensPanel() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);
  const [name, setName] = useState("");
  const [allowWriteDrafts, setAllowWriteDrafts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSnippets, setShowSnippets] = useState(false);

  const endpointUrl = `${window.location.origin}/api/mcp`;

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

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createMcpToken({
        name: name.trim(),
        expires_in_days: 90,
        scopes: allowWriteDrafts ? ["read", "write:drafts"] : ["read"],
      });
      setCreatedToken(res.token);
      setName("");
      setAllowWriteDrafts(false);
      setShowSnippets(true);
      setTokens(await listMcpTokens());
    } catch (err) {
      setError(err instanceof Error ? err.message : "建立 Token 失敗");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setError(null);
    try {
      await revokeMcpToken(id);
      setTokens(await listMcpTokens());
    } catch (err) {
      setError(err instanceof Error ? err.message : "撤銷 Token 失敗");
    }
  };

  const activeTokens = tokens.filter((t) => !t.revoked_at);

  return (
    <div className="pt-3 mt-2 border-t border-border space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[18px] text-primary">smart_toy</span>
          <span className="text-xs font-bold text-ink">我的 MCP 連線 Token（Claude / Agent）</span>
        </div>
        <button
          type="button"
          onClick={() => setShowSnippets((v) => !v)}
          className="text-[11px] font-semibold text-primary hover:underline"
        >
          {showSnippets ? "收起安裝 Prompt" : "一鍵安裝 Prompt"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-danger-border bg-danger-bg text-danger text-xs px-2.5 py-1.5">
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleCreate(e)} className="space-y-1.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="裝置名稱（如 Claude Desktop）"
            className="flex-1 min-w-0 h-8 rounded-lg border border-border bg-canvas px-2.5 text-xs text-ink"
          />
          <button
            type="submit"
            disabled={!name.trim() || busy}
            className="h-8 px-3 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors disabled:opacity-40 shrink-0"
          >
            {busy ? "建立中..." : "建立"}
          </button>
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted cursor-pointer select-none">
          <input
            type="checkbox"
            checked={allowWriteDrafts}
            onChange={(e) => setAllowWriteDrafts(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-border accent-primary"
          />
          <span>允許建立建議草稿 (write:drafts)</span>
        </label>
      </form>

      {createdToken && (
        <div className="rounded-lg border border-warning-border bg-warning-bg p-2.5 space-y-1">
          <div className="text-[11px] font-semibold text-warning">明文僅顯示一次，請立即複製：</div>
          <code className="block text-[11px] font-mono-num text-ink bg-surface px-2 py-1 rounded border border-border break-all">
            {createdToken}
          </code>
        </div>
      )}

      {activeTokens.length > 0 && (
        <ul className="space-y-1.5">
          {activeTokens.map((tk) => (
            <li key={tk.id} className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-surface-muted/60 border border-border/60">
              <div className="min-w-0">
                <div className="font-semibold text-ink truncate">{tk.name}</div>
                <div className="text-[10px] font-mono-num text-ink-muted">
                  到期：{tk.expires_at ? tk.expires_at.slice(0, 10) : "永久"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRevoke(tk.id)}
                className="px-2 py-0.5 rounded border border-danger-border text-[11px] font-semibold text-danger hover:bg-danger-bg shrink-0"
              >
                撤銷
              </button>
            </li>
          ))}
        </ul>
      )}

      {showSnippets && (
        <McpClientSnippets endpointUrl={endpointUrl} token={createdToken} compact />
      )}
    </div>
  );
}
