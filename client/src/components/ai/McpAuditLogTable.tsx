import { useCallback, useEffect, useState } from "react";
import { getAiAuditLogSummary, listAiAuditLogs, type AiCallLogRow, type AiCallLogSummary } from "../../api";
import { StitchSelect } from "../StitchSelect";

const STATUS_BADGE: Record<AiCallLogRow["status"], string> = {
  ok: "bg-success-bg text-success",
  error: "bg-danger-bg text-danger",
  blocked: "bg-warning-bg text-warning",
  aborted: "bg-surface-muted text-ink-muted",
};

export function McpAuditLogTable({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<AiCallLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<AiCallLogSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [feature, setFeature] = useState("");
  const [status, setStatus] = useState("");
  const [provider, setProvider] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listAiAuditLogs({
        feature: feature || undefined,
        status: status || undefined,
        provider: provider || undefined,
        limit,
        offset,
      });
      setRows(res.data);
      setTotal(res.total);
    } catch {
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [feature, status, provider, offset]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    getAiAuditLogSummary(7)
      .then((data) => setSummary(data))
      .catch(() => setSummary(null));
  }, [refreshKey]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;

  return (
    <section className="bg-surface border border-border/80 apple-shadow-card rounded-3xl min-h-[420px] flex flex-col">
      <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3 bg-canvas rounded-t-3xl">
        <div>
          <h2 className="text-sm font-bold tracking-[-0.015em] text-ink">AI 與 MCP 呼叫稽核紀錄（ai_call_logs）</h2>
          <p className="text-xs text-ink-muted">共 <span className="font-mono-num">{total}</span> 筆紀錄；僅保存參數雜湊與位元組數，不保存金鑰與原始照片。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <StitchSelect
              ariaLabel="篩選功能"
              value={feature}
              onChange={(v) => { setFeature(v); setOffset(0); }}
              options={[
                { value: "", label: "所有功能" },
                { value: "mcp_tool", label: "MCP Tool" },
                { value: "photo_prefill", label: "照片分析" },
                { value: "case_field_assist", label: "PM 建議" },
                { value: "sandbox", label: "Sandbox" },
              ]}
            />
          </div>
          <div className="w-32">
            <StitchSelect
              ariaLabel="篩選狀態"
              value={status}
              onChange={(v) => { setStatus(v); setOffset(0); }}
              options={[
                { value: "", label: "所有狀態" },
                { value: "ok", label: "ok" },
                { value: "error", label: "error" },
                { value: "blocked", label: "blocked" },
                { value: "aborted", label: "aborted" },
              ]}
            />
          </div>
          <div className="w-32">
            <StitchSelect
              ariaLabel="篩選供應商"
              value={provider}
              onChange={(v) => { setProvider(v); setOffset(0); }}
              options={[
                { value: "", label: "所有供應商" },
                { value: "mcp", label: "mcp" },
                { value: "openai", label: "openai" },
                { value: "gemini", label: "gemini" },
                { value: "anthropic", label: "anthropic" },
                { value: "openrouter", label: "openrouter" },
                { value: "ollama", label: "ollama" },
                { value: "custom", label: "custom" },
              ]}
            />
          </div>
        </div>
      </div>

      {summary && (
        <div className="px-5 py-2.5 border-b border-border bg-surface-muted/40 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
          <span className="text-ink-muted">
            近 {summary.window_days} 日呼叫：<strong className="font-mono-num text-ink">{summary.total_calls}</strong>
          </span>
          <span className="text-ink-muted">
            P95 延遲：<strong className="font-mono-num text-ink">{summary.p95_latency_ms}ms</strong>
          </span>
          <span className="text-ink-muted">
            截斷率：<strong className="font-mono-num text-ink">{(summary.truncation_rate * 100).toFixed(1)}%</strong>
          </span>
          <span className="text-ink-muted">
            封鎖率：<strong className="font-mono-num text-ink">{(summary.blocked_rate * 100).toFixed(1)}%</strong>
          </span>
          <span className="text-ink-muted">
            錯誤率：<strong className="font-mono-num text-ink">{(summary.error_rate * 100).toFixed(1)}%</strong>
          </span>
          <span className="text-ink-muted truncate max-w-[360px]">
            熱門工具：
            <strong className="font-mono-num text-ink ml-1">
              {summary.top_tools.length > 0
                ? summary.top_tools.slice(0, 3).map((t) => `${t.tool_name}(${t.count})`).join(" · ")
                : "—"}
            </strong>
          </span>
        </div>
      )}

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-xs text-left">
          <thead className="bg-surface-muted/60 border-b border-border text-ink-muted">
            <tr>
              <th className="px-4 py-2.5 whitespace-nowrap">時間</th>
              <th className="px-4 py-2.5 whitespace-nowrap">操作者</th>
              <th className="px-4 py-2.5 whitespace-nowrap">功能</th>
              <th className="px-4 py-2.5 whitespace-nowrap">模型 / 工具</th>
              <th className="px-4 py-2.5 whitespace-nowrap text-right">Tokens</th>
              <th className="px-4 py-2.5 whitespace-nowrap text-right">Bytes</th>
              <th className="px-4 py-2.5 whitespace-nowrap text-right">耗時</th>
              <th className="px-4 py-2.5 whitespace-nowrap">狀態</th>
              <th className="px-4 py-2.5">錯誤訊息</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {loading && rows.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-ink-muted">載入中...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-ink-muted">尚無呼叫紀錄</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="hover:bg-surface-muted/40">
                  <td className="px-4 py-2.5 font-mono-num whitespace-nowrap text-ink-muted">{r.created_at}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-ink">{r.actor_name || r.actor_id}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-ink">{r.feature}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap font-mono-num text-ink">{r.tool_name || `${r.provider ?? "—"}/${r.model ?? "—"}`}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-right font-mono-num text-ink-muted">
                    {r.prompt_tokens !== null || r.completion_tokens !== null ? `${r.prompt_tokens ?? 0}/${r.completion_tokens ?? 0}` : "—"}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-right font-mono-num text-ink-muted">
                    {r.result_bytes !== null ? r.result_bytes : "—"}
                    {r.truncated ? <span className="ml-1 px-1.5 py-0.5 rounded-xl bg-warning-bg text-warning text-[10px] font-semibold">截斷</span> : null}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-right font-mono-num text-ink-muted">{r.latency_ms}ms</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${STATUS_BADGE[r.status]}`}>{r.status}</span>
                  </td>
                  <td className="px-4 py-2.5 text-ink-muted max-w-[240px] truncate" title={r.error_message ?? ""}>{r.error_message || "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="px-5 py-2.5 border-t border-border flex items-center justify-between text-xs text-ink-muted rounded-b-3xl">
        <span className="font-mono-num">第 {currentPage} / {totalPages} 頁</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))} className="px-2.5 py-1 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted transition-colors disabled:opacity-40">上一頁</button>
          <button type="button" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)} className="px-2.5 py-1 rounded-xl border border-border bg-surface text-ink hover:bg-surface-muted transition-colors disabled:opacity-40">下一頁</button>
        </div>
      </div>
    </section>
  );
}
