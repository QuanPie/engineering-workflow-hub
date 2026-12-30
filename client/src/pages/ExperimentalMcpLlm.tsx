import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createMcpToken,
  getAutomationSettings,
  getMcpCatalog,
  listMcpTokensPage,
  revokeMcpToken,
  testMcpTool,
  type AutomationSettingsData,
  type McpCatalogResponse,
  type McpTokenItem,
} from "../api";
import { AlertToast } from "../components/AlertToast";
import { Dialog } from "../components/Dialog";
import { McpAuditLogTable } from "../components/ai/McpAuditLogTable";
import { buildMcpAgentInstallPrompt, McpClientSnippets } from "../components/ai/McpClientSnippets";
import { McpProposalsPanel } from "../components/ai/McpProposalsPanel";
import { RefreshButton } from "../components/RefreshButton";
import { StitchSelect } from "../components/StitchSelect";
import { useI18n } from "../i18n";

const TOKEN_PAGE_SIZE = 3;
const TOKEN_EXPIRY_OPTIONS = [
  { value: "7", label: "一週（7 天）" },
  { value: "30", label: "一個月（30 天）" },
  { value: "90", label: "三個月（90 天）" },
  { value: "180", label: "半年（180 天）" },
  { value: "365", label: "一年（365 天）" },
];

export default function ExperimentalMcpLlm() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<AutomationSettingsData | null>(null);
  const [catalog, setCatalog] = useState<McpCatalogResponse | null>(null);
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);
  const [tokenTotal, setTokenTotal] = useState(0);
  const [tokenOffset, setTokenOffset] = useState(0);
  const [includeRevoked, setIncludeRevoked] = useState(false);
  const [tokensLoading, setTokensLoading] = useState(false);
  const [tokenInfoOpen, setTokenInfoOpen] = useState(false);
  const [auditRefresh, setAuditRefresh] = useState(0);
  const [toast, setToast] = useState<{ tone: "success" | "error"; title: string; message: string } | null>(null);

  const [newTokenName, setNewTokenName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState("90");
  const [allowWriteDrafts, setAllowWriteDrafts] = useState(false);
  const [createdPlaintext, setCreatedPlaintext] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [selectedTool, setSelectedTool] = useState("get_site_context_rules");
  const [toolArgsText, setToolArgsText] = useState("{}");
  const [toolOutput, setToolOutput] = useState<string | null>(null);
  const [toolMeta, setToolMeta] = useState<{ result_bytes: number; truncated: boolean; latency_ms: number } | null>(null);
  const [runningTool, setRunningTool] = useState(false);

  const endpointUrl = `${window.location.origin}/api/mcp`;

  const loadTokens = useCallback(async (offset: number, showRevoked: boolean) => {
    setTokensLoading(true);
    try {
      const res = await listMcpTokensPage({
        limit: TOKEN_PAGE_SIZE,
        offset,
        include_revoked: showRevoked,
      });
      if (res.data.length === 0 && offset > 0 && res.total > 0) {
        const prevOffset = Math.max(0, offset - TOKEN_PAGE_SIZE);
        const prevRes = await listMcpTokensPage({
          limit: TOKEN_PAGE_SIZE,
          offset: prevOffset,
          include_revoked: showRevoked,
        });
        setTokens(prevRes.data);
        setTokenTotal(prevRes.total);
        setTokenOffset(prevOffset);
      } else {
        setTokens(res.data);
        setTokenTotal(res.total);
        setTokenOffset(offset);
      }
    } finally {
      setTokensLoading(false);
    }
  }, []);

  const load = useCallback(async (): Promise<boolean> => {
    try {
      const [s, c] = await Promise.all([
        getAutomationSettings(),
        getMcpCatalog(),
        loadTokens(tokenOffset, includeRevoked),
      ]);
      setSettings(s);
      setCatalog(c);
      setAuditRefresh((v) => v + 1);
      return true;
    } catch (err) {
      setToast({ tone: "error", title: "載入 MCP 控制台失敗", message: err instanceof Error ? err.message : "未知錯誤" });
      return false;
    }
  }, [includeRevoked, loadTokens, tokenOffset]);

  useEffect(() => {
    Promise.all([getAutomationSettings(), getMcpCatalog()])
      .then(([s, c]) => {
        setSettings(s);
        setCatalog(c);
      })
      .catch((err) => {
        setToast({ tone: "error", title: "載入 MCP 控制台失敗", message: err instanceof Error ? err.message : "未知錯誤" });
      });
  }, []);

  useEffect(() => {
    void loadTokens(tokenOffset, includeRevoked).catch((err) => {
      setToast({ tone: "error", title: "載入 MCP Token 失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    });
  }, [includeRevoked, loadTokens, tokenOffset]);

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
      const res = await createMcpToken({
        name: newTokenName.trim(),
        expires_in_days: Number(expiresInDays),
        scopes: allowWriteDrafts ? ["read", "write:drafts"] : ["read"],
      });
      setCreatedPlaintext(res.token);
      setNewTokenName("");
      setAllowWriteDrafts(false);
      await loadTokens(0, includeRevoked);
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
      await loadTokens(tokenOffset, includeRevoked);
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

  const tokenTotalPages = Math.max(1, Math.ceil(tokenTotal / TOKEN_PAGE_SIZE));
  const tokenCurrentPage = Math.floor(tokenOffset / TOKEN_PAGE_SIZE) + 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[24px]">smart_toy</span>
            <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink">{t("experimental.mcpLlm.title")}</h1>
            {settings?.ai_local_only && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-bg text-warning">地端隔離模式</span>
            )}
          </div>
          <p className="text-sm text-ink-muted">Stateless Streamable HTTP 唯讀 MCP Server 控制台：管理個人 PAT、測試 8 項唯讀工具並檢視稽核紀錄。</p>
        </div>
        <RefreshButton onRefresh={load} />
      </div>

      {/* Connection Header, Token Manager & Install Prompt */}
      <section className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-semibold text-ink-muted">Streamable HTTP MCP 端點（POST only）</div>
            <div className="text-sm font-mono-num text-ink truncate">{endpointUrl}</div>
            <div className="text-xs text-ink-muted">
              預設 Micro-AI：{settings?.ai_active_provider || "自動選擇"} / {settings?.ai_active_model || "預設模型"}
            </div>
          </div>
          <button type="button" onClick={() => void copyText(endpointUrl, "已複製 MCP 端點 URL")} className="px-3 py-2 rounded-2xl border border-border bg-surface-muted text-xs font-semibold text-ink hover:text-primary transition-colors shrink-0">
            複製端點
          </button>
        </div>

        <div className="pt-4 border-t border-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-base font-bold tracking-[-0.015em] text-ink">1. MCP 個人存取權杖（PAT）</h2>
              <button
                type="button"
                onClick={() => setTokenInfoOpen(true)}
                aria-label="了解 MCP 個人存取權杖說明"
                title="了解 MCP 個人存取權杖說明"
                className="inline-flex items-center justify-center text-ink-muted hover:text-primary transition-colors"
              >
                <span className="material-symbols-outlined !text-[16px] leading-none">info</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeRevoked}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setIncludeRevoked(next);
                    setTokenOffset(0);
                  }}
                  className="h-3.5 w-3.5 rounded border-border accent-primary"
                />
                <span>顯示已撤銷紀錄</span>
              </label>
              <form onSubmit={(e) => void handleCreateToken(e)} className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allowWriteDrafts}
                    onChange={(e) => setAllowWriteDrafts(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-border accent-primary"
                  />
                  <span>允許建立建議草稿 (write:drafts)</span>
                </label>
                <StitchSelect
                  ariaLabel="權杖有效期限"
                  value={expiresInDays}
                  onChange={setExpiresInDays}
                  className="w-36"
                  buttonClassName="h-9 px-2.5 text-xs"
                  options={TOKEN_EXPIRY_OPTIONS}
                />
                <input
                  type="text"
                  value={newTokenName}
                  onChange={(e) => setNewTokenName(e.target.value)}
                  placeholder="輸入裝置名稱（如 Claude Desktop）"
                  className="h-9 rounded-xl border border-border bg-canvas px-3 text-base md:text-xs text-ink w-56"
                />
                <button type="submit" disabled={!newTokenName.trim() || creating} className="h-9 px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-40">
                  {creating ? "建立中..." : "建立 Token"}
                </button>
              </form>
            </div>
          </div>

          {createdPlaintext && (
            <div className="rounded-2xl border border-warning-border bg-warning-bg p-3 space-y-1.5">
              <div className="text-xs font-semibold text-warning">請立即複製以下 Token（關閉後將不再顯示明文）：</div>
              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 min-w-[200px] text-xs font-mono-num text-ink bg-surface px-2.5 py-1.5 rounded-xl border border-border truncate">{createdPlaintext}</code>
                <button
                  type="button"
                  onClick={() => void copyText(buildMcpAgentInstallPrompt(endpointUrl, createdPlaintext), "已複製含 Token 的一鍵安裝 Prompt")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-xs font-semibold text-white transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined !text-[14px]">content_copy</span>
                  <span>複製一鍵安裝 Prompt</span>
                </button>
                <button type="button" onClick={() => void copyText(createdPlaintext, "已複製明文 Token")} className="px-2.5 py-1.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors shrink-0">複製</button>
                <button type="button" onClick={() => setCreatedPlaintext(null)} className="px-2 py-1.5 rounded-xl text-xs text-ink-muted hover:text-ink transition-colors shrink-0">關閉</button>
              </div>
            </div>
          )}

          <div className="overflow-auto max-h-72 rounded-2xl border border-border">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 z-10 bg-surface-muted border-b border-border text-ink-muted">
                <tr>
                  <th className="px-3 py-2">名稱</th>
                  <th className="px-3 py-2">建立者</th>
                  <th className="px-3 py-2">最後使用</th>
                  <th className="px-3 py-2">到期日</th>
                  <th className="px-3 py-2">狀態</th>
                  <th className="px-3 py-2 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {tokensLoading && tokens.length === 0 ? (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted">載入中...</td></tr>
                ) : tokens.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-ink-muted">
                      {includeRevoked ? (
                        "尚無任何 MCP Token 紀錄"
                      ) : (
                        <>
                          目前沒有啟用中的 MCP Token
                          <button
                            type="button"
                            onClick={() => {
                              setIncludeRevoked(true);
                              setTokenOffset(0);
                            }}
                            className="ml-2 text-primary underline hover:opacity-80 transition-opacity"
                          >
                            查看已撤銷紀錄
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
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
                          <button type="button" onClick={() => void handleRevoke(tk.id)} className="px-2.5 py-1 rounded-xl border border-danger-border text-danger hover:bg-danger-bg font-semibold transition-colors">撤銷</button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="font-mono-num">共 {tokenTotal} 筆・第 {tokenCurrentPage} / {tokenTotalPages} 頁（每頁最多 {TOKEN_PAGE_SIZE} 筆）</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={tokenOffset === 0 || tokensLoading}
                onClick={() => setTokenOffset(Math.max(0, tokenOffset - TOKEN_PAGE_SIZE))}
                className="px-2.5 py-1 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted transition-colors disabled:opacity-40"
              >
                上一頁
              </button>
              <button
                type="button"
                disabled={tokenOffset + TOKEN_PAGE_SIZE >= tokenTotal || tokensLoading}
                onClick={() => setTokenOffset(tokenOffset + TOKEN_PAGE_SIZE)}
                className="px-2.5 py-1 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted transition-colors disabled:opacity-40"
              >
                下一頁
              </button>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-border">
          <McpClientSnippets endpointUrl={endpointUrl} token={createdPlaintext} />
        </div>
      </section>

      {/* Governed Read-Only Tool Tester */}
      <section className="bg-surface border border-border/80 apple-shadow-card rounded-3xl grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border">
        <div className="p-5 space-y-3">
          <h2 className="text-base font-bold tracking-[-0.015em] text-ink">
            <span className="font-mono-num">{catalog?.tools.length ?? 0}</span> 項唯讀工具 &amp; <span className="font-mono-num">{catalog?.prompts.length ?? 0}</span> 組 Prompts
          </h2>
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

        <div className="p-5 space-y-3 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold font-mono-num text-ink">試跑：{selectedTool}</h2>
            <button type="button" disabled={runningTool} onClick={() => void handleRunTool()} className="px-3.5 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50">
              {runningTool ? "執行中..." : "執行唯讀測試"}
            </button>
          </div>
          <textarea
            rows={3}
            value={toolArgsText}
            onChange={(e) => setToolArgsText(e.target.value)}
            className="w-full rounded-xl border border-border bg-canvas p-2.5 text-xs font-mono-num text-ink"
            placeholder='{"limit": 10}'
          />
          {toolMeta && (
            <div className="flex items-center gap-3 text-[11px] font-mono-num text-ink-muted">
              <span>{toolMeta.result_bytes} bytes</span>
              <span>{toolMeta.latency_ms} ms</span>
              {toolMeta.truncated && <span className="px-1.5 py-0.5 rounded-xl bg-warning-bg text-warning font-semibold">truncated</span>}
            </div>
          )}
          <pre className="flex-1 min-h-[240px] max-h-[420px] overflow-auto rounded-2xl border border-border bg-canvas p-3 text-[11px] font-mono-num text-ink">
            {toolOutput ?? "點擊「執行唯讀測試」檢視結果（會以目前登入者權限執行並寫入稽核紀錄）。"}
          </pre>
        </div>
      </section>

      <McpProposalsPanel onToast={setToast} />

      <McpAuditLogTable refreshKey={auditRefresh} />

      <Dialog
        open={tokenInfoOpen}
        onClose={() => setTokenInfoOpen(false)}
        ariaLabelledBy="mcp-pat-help-title"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-full max-w-lg rounded-3xl bg-surface border border-border/80 p-5 apple-shadow-float space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[22px]">info</span>
            <h3 id="mcp-pat-help-title" className="text-base font-bold tracking-[-0.015em] text-ink">
              MCP 個人存取權杖（PAT）說明
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setTokenInfoOpen(false)}
            aria-label="關閉說明"
            className="text-ink-muted hover:text-ink"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="space-y-3 text-xs text-ink-muted leading-relaxed">
          <div className="rounded-2xl border border-border bg-canvas p-3 space-y-1">
            <div className="font-bold text-ink">1. 為什麼要保留這些權杖紀錄？</div>
            <p>
              系統只儲存權杖的雜湊值（不儲存明文），保留紀錄是為了追蹤「哪位使用者、哪台裝置」曾經建立與撤銷過連線憑證，方便稽核與異常排查。為避免畫面過於冗長，表格預設只顯示<strong>啟用中</strong>的權杖，且採後端分頁（每頁 3 筆）；需要查看歷史時，再勾選「顯示已撤銷紀錄」。
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-canvas p-3 space-y-1">
            <div className="font-bold text-ink">2. 為什麼可以設定多個權杖？</div>
            <p>
              主要用於<strong>多端隔離</strong>（例如 Claude Desktop、Cursor、CLI 各用一把），某台裝置遺失或停用時只需撤銷對應權杖，不影響其他端；同時也方便 90 天到期前進行<strong>無縫輪換</strong>（先建新權杖，更換設定後，再撤銷舊權杖）。若您只使用單一 AI 客戶端，保留 1 把啟用中權杖即可。
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-canvas p-3 space-y-1">
            <div className="font-bold text-ink">3. 如何設定與使用？</div>
            <ol className="list-decimal list-inside space-y-0.5">
              <li>輸入可辨識的裝置名稱（如「Claude Desktop」），點擊「建立 Token」。</li>
              <li>明文權杖僅在建立當下顯示一次，請立即複製保存。</li>
              <li>搭配下方的「一鍵安裝 Prompt」或於客戶端加入 <code className="font-mono-num text-ink">Authorization: Bearer &lt;token&gt;</code> 標頭。</li>
            </ol>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => setTokenInfoOpen(false)}
            className="h-9 px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover transition-[background-color,transform] apple-ease active:scale-[0.98]"
          >
            知道了
          </button>
        </div>
      </Dialog>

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
