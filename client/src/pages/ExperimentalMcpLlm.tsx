import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createMcpToken,
  getAutomationSettings,
  getMcpCatalog,
  listMcpTokens,
  revokeMcpToken,
  testMcpTool,
  type AutomationSettingsData,
  type McpCatalogResponse,
  type McpTokenItem,
} from "../api";
import { AlertToast } from "../components/AlertToast";
import { McpAuditLogTable } from "../components/ai/McpAuditLogTable";
import { RefreshButton } from "../components/RefreshButton";
import { useI18n } from "../i18n";

export default function ExperimentalMcpLlm() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<AutomationSettingsData | null>(null);
  const [catalog, setCatalog] = useState<McpCatalogResponse | null>(null);
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);
  const [auditRefresh, setAuditRefresh] = useState(0);
  const [toast, setToast] = useState<{ tone: "success" | "error"; title: string; message: string } | null>(null);

  const [newTokenName, setNewTokenName] = useState("");
  const [createdPlaintext, setCreatedPlaintext] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [selectedTool, setSelectedTool] = useState("get_site_context_rules");
  const [toolArgsText, setToolArgsText] = useState("{}");
  const [toolOutput, setToolOutput] = useState<string | null>(null);
  const [toolMeta, setToolMeta] = useState<{ result_bytes: number; truncated: boolean; latency_ms: number } | null>(null);
  const [runningTool, setRunningTool] = useState(false);

  const endpointUrl = `${window.location.origin}/api/mcp`;

  const load = useCallback(async (): Promise<boolean> => {
    try {
      const [s, c, tk] = await Promise.all([
        getAutomationSettings(),
        getMcpCatalog(),
        listMcpTokens(),
      ]);
      setSettings(s);
      setCatalog(c);
      setTokens(tk);
      setAuditRefresh((v) => v + 1);
      return true;
    } catch (err) {
      setToast({ tone: "error", title: "載入 MCP 控制台失敗", message: err instanceof Error ? err.message : "未知錯誤" });
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setToast({ tone: "success", title: "已複製", message: label });
    } catch {
      setToast({ tone: "error", title: "複製失敗", message: "請手動選取複製" });
    }
  };

  const handleCreateToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTokenName.trim() || creating) return;
    setCreating(true);
    try {
      const res = await createMcpToken({ name: newTokenName.trim(), expires_in_days: 90 });
      setCreatedPlaintext(res.token);
      setNewTokenName("");
      setTokens(await listMcpTokens());
      setToast({ tone: "success", title: "已建立 MCP Token", message: "明文僅顯示這一次，請妥善保存。" });
    } catch (err) {
      setToast({ tone: "error", title: "建立失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await revokeMcpToken(id);
      setTokens(await listMcpTokens());
      setToast({ tone: "success", title: "已撤銷 Token", message: "該 Token 已無法再連線 /api/mcp。" });
    } catch (err) {
      setToast({ tone: "error", title: "撤銷失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    }
  };

  const handleRunTool = async () => {
    setRunningTool(true);
    setToolOutput(null);
    setToolMeta(null);
    try {
      const parsedArgs = JSON.parse(toolArgsText || "{}") as Record<string, unknown>;
      const res = await testMcpTool(selectedTool, parsedArgs);
      setToolOutput(JSON.stringify(res.data, null, 2));
      setToolMeta(res.meta ?? null);
      setAuditRefresh((v) => v + 1);
    } catch (err) {
      setToolOutput(JSON.stringify({ error: err instanceof Error ? err.message : "執行失敗" }, null, 2));
    } finally {
      setRunningTool(false);
    }
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "engineering-workflow": {
          url: endpointUrl,
          headers: { Authorization: `Bearer ${createdPlaintext || "<YOUR_MCP_PAT>"}` },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[24px]">smart_toy</span>
            <h1 className="text-2xl font-bold text-ink">{t("experimental.mcpLlm.title")}</h1>
            {settings?.ai_local_only && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-bg text-warning">地端隔離模式</span>
            )}
          </div>
          <p className="text-sm text-ink-muted">Stateless Streamable HTTP 唯讀 MCP Server 控制台：管理個人 PAT、測試 8 項唯讀工具並檢視稽核紀錄。</p>
        </div>
        <RefreshButton onRefresh={load} />
      </div>

      {/* Connection Header */}
      <section className="bg-surface border border-border rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-semibold text-ink-muted">Streamable HTTP MCP 端點（POST only）</div>
          <div className="text-sm font-mono-num text-ink truncate">{endpointUrl}</div>
          <div className="text-xs text-ink-muted">
            預設 Micro-AI：{settings?.ai_active_provider || "自動選擇"} / {settings?.ai_active_model || "預設模型"}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={() => void copyText(endpointUrl, "已複製 MCP 端點 URL")} className="px-3 py-2 rounded-lg border border-border bg-surface-muted text-xs font-semibold text-ink hover:text-primary">
            複製端點
          </button>
          <button type="button" onClick={() => void copyText(mcpSnippet, "已複製 Claude/Cursor JSON 設定")} className="px-3 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-hover">
            複製 JSON 連線片段
          </button>
        </div>
      </section>

      {/* Token Manager */}
      <section className="bg-surface border border-border rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">MCP 個人存取權杖（PAT）</h2>
          <form onSubmit={(e) => void handleCreateToken(e)} className="flex items-center gap-2">
            <input
              type="text"
              value={newTokenName}
              onChange={(e) => setNewTokenName(e.target.value)}
              placeholder="輸入裝置名稱（如 Claude Desktop）"
              className="h-9 rounded-lg border border-border bg-canvas px-3 text-xs text-ink w-56"
            />
            <button type="submit" disabled={!newTokenName.trim() || creating} className="h-9 px-3.5 rounded-lg bg-primary text-white text-xs font-semibold disabled:opacity-40">
              {creating ? "建立中..." : "建立 Token"}
            </button>
          </form>
        </div>

        {createdPlaintext && (
          <div className="rounded-xl border border-warning-border bg-warning-bg p-3 space-y-1.5">
            <div className="text-xs font-semibold text-warning">請立即複製以下 Token（關閉後將不再顯示明文）：</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono-num text-ink bg-surface px-2.5 py-1.5 rounded border border-border truncate">{createdPlaintext}</code>
              <button type="button" onClick={() => void copyText(createdPlaintext, "已複製明文 Token")} className="px-2.5 py-1.5 rounded border border-border bg-surface text-xs font-semibold text-ink">複製</button>
              <button type="button" onClick={() => setCreatedPlaintext(null)} className="px-2 py-1.5 text-xs text-ink-muted hover:text-ink">關閉</button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-surface-muted/60 border-b border-border text-ink-muted">
              <tr>
                <th className="px-3 py-2">名稱</th>
                <th className="px-3 py-2">建立者</th>
                <th className="px-3 py-2">最後使用</th>
                <th className="px-3 py-2">到期日</th>
                <th className="px-3 py-2">狀態</th>
                <th className="px-3 py-2 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {tokens.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted">尚未建立任何 MCP Token</td></tr>
              ) : (
                tokens.map((tk) => (
                  <tr key={tk.id}>
                    <td className="px-3 py-2 font-semibold text-ink">{tk.name}</td>
                    <td className="px-3 py-2 text-ink-muted">{tk.user_name || tk.user_id}</td>
                    <td className="px-3 py-2 font-mono-num text-ink-muted">{tk.last_used_at ?? "未使用"}</td>
                    <td className="px-3 py-2 font-mono-num text-ink-muted">{tk.expires_at ? tk.expires_at.slice(0, 10) : "永久"}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${tk.revoked_at ? "bg-surface-muted text-ink-muted" : "bg-success-bg text-success"}`}>
                        {tk.revoked_at ? "已撤銷" : "啟用中"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {!tk.revoked_at && (
                        <button type="button" onClick={() => void handleRevoke(tk.id)} className="px-2.5 py-1 rounded border border-danger-border text-danger hover:bg-danger-bg font-semibold">撤銷</button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Governed Read-Only Tool Tester */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-surface border border-border rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-ink">8 項唯讀工具 &amp; 3 組 Prompts</h2>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {(catalog?.tools ?? []).map((tool) => (
              <button
                key={tool.name}
                type="button"
                onClick={() => { setSelectedTool(tool.name); setToolArgsText("{}"); }}
                className={`w-full text-left rounded-xl border p-3 transition-colors ${
                  selectedTool === tool.name ? "border-primary bg-primary-light/50" : "border-border bg-canvas hover:bg-surface-muted"
                }`}
              >
                <div className="text-xs font-bold font-mono-num text-ink">{tool.name}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">{tool.description}</div>
              </button>
            ))}
          </div>
          <div className="pt-2 border-t border-border space-y-1.5">
            <div className="text-xs font-semibold text-ink-muted">內建 Prompt 模板</div>
            {(catalog?.prompts ?? []).map((p) => (
              <div key={p.name} className="text-[11px] text-ink-muted">
                <span className="font-mono-num font-semibold text-ink">{p.name}</span>：{p.description}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-5 space-y-3 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold font-mono-num text-ink">試跑：{selectedTool}</h2>
            <button type="button" disabled={runningTool} onClick={() => void handleRunTool()} className="px-3.5 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-hover disabled:opacity-50">
              {runningTool ? "執行中..." : "執行唯讀測試"}
            </button>
          </div>
          <textarea
            rows={3}
            value={toolArgsText}
            onChange={(e) => setToolArgsText(e.target.value)}
            className="w-full rounded-lg border border-border bg-canvas p-2.5 text-xs font-mono-num text-ink"
            placeholder='{"limit": 10}'
          />
          {toolMeta && (
            <div className="flex items-center gap-3 text-[11px] font-mono-num text-ink-muted">
              <span>{toolMeta.result_bytes} bytes</span>
              <span>{toolMeta.latency_ms} ms</span>
              {toolMeta.truncated && <span className="px-1.5 py-0.5 rounded bg-warning-bg text-warning font-semibold">truncated</span>}
            </div>
          )}
          <pre className="flex-1 min-h-[160px] max-h-72 overflow-auto rounded-lg border border-border bg-canvas p-3 text-[11px] font-mono-num text-ink">
            {toolOutput ?? "點擊「執行唯讀測試」檢視結果（會以目前登入者權限執行並寫入稽核紀錄）。"}
          </pre>
        </div>
      </section>

      <McpAuditLogTable refreshKey={auditRefresh} />

      <AlertToast
        open={Boolean(toast)}
        title={toast?.title ?? ""}
        message={toast?.message ?? ""}
        tone={toast?.tone ?? "success"}
        position="top-right"
        onClose={() => setToast(null)}
      />
    </div>
  );
}
