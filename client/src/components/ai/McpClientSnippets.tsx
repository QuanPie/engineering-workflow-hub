import { useState } from "react";

const SERVER_NAME = "engineering-workflow";

export function buildMcpAgentInstallPrompt(
  endpointUrl: string,
  token?: string | null,
): string {
  const safeToken = token?.trim() || "<YOUR_MCP_PAT>";

  return [
    `請幫我自動安裝並設定以下遠端唯讀 MCP Server（保留既有 MCP 設定，不要覆蓋其他項目）：`,
    ``,
    `- Server 名稱：${SERVER_NAME}`,
    `- Transport：Streamable HTTP（POST only）`,
    `- Endpoint URL：${endpointUrl}`,
    `- HTTP Header：Authorization: Bearer ${safeToken}`,
    ``,
    `請先自動判斷目前使用的 AI 工具與設定檔格式，並完成寫入或掛載：`,
    `- Claude Code：執行 \`claude mcp add --transport http ${SERVER_NAME} "${endpointUrl}" --header "Authorization: Bearer ${safeToken}"\``,
    `- Claude Desktop：在 \`claude_desktop_config.json\` 的 \`mcpServers\` 加入 \`npx -y mcp-remote "${endpointUrl}" --header "Authorization: Bearer ${safeToken}"\``,
    `- Codex：在 \`~/.codex/config.toml\` 加入 \`[mcp_servers.${SERVER_NAME}]\`（設定 \`url\` 與 \`http_headers = { "Authorization" = "Bearer ${safeToken}" }\`）`,
    `- Cursor：在 \`~/.cursor/mcp.json\` 的 \`mcpServers\` 加入 \`url\` 與 \`headers.Authorization\``,
    `- OpenCode：在 \`~/.config/opencode/opencode.json\` 的 \`mcp\` 加入 \`type: "remote"\`、\`url\` 與 \`headers.Authorization\``,
    `- 其他支援 MCP 的 Agent：請依該工具規範以 Streamable HTTP 與上述 Bearer Header 設定`,
    ``,
    `設定完成後，請直接呼叫工具 \`get_site_context_rules\` 驗證連線是否成功；若需要重新啟動或重載才能生效，請明確告訴我需要執行的操作。`,
  ].join("\n");
}

export function McpClientSnippets({
  endpointUrl,
  token,
  compact = false,
}: {
  endpointUrl: string;
  token?: string | null;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const hasToken = Boolean(token?.trim());
  const prompt = buildMcpAgentInstallPrompt(endpointUrl, token);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-ink">
            一鍵安裝 Prompt（貼給 Agent 自動完成）
          </div>
          <div className="text-[11px] text-ink-muted">
            直接貼到 Claude / Codex / Cursor / OpenCode 等 Agent，它會自動判斷格式並完成設定與驗證。
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover transition-[background-color,transform] apple-ease active:scale-[0.98] shrink-0"
        >
          <span className="material-symbols-outlined !text-[14px]">
            {copied ? "check" : "content_copy"}
          </span>
          <span>{copied ? "已複製" : "複製 Prompt"}</span>
        </button>
      </div>

      {!hasToken && (
        <div className="text-[11px] text-warning">
          尚未產生新的 Token，Prompt 中會使用 &lt;YOUR_MCP_PAT&gt; 佔位符；請先建立 Token 或貼上後自行替換。
        </div>
      )}

      <pre
        className={`whitespace-pre-wrap break-words overflow-y-auto rounded-xl border border-border bg-canvas p-3 font-mono-num text-ink ${
          compact ? "text-[11px] max-h-44" : "text-xs max-h-64"
        }`}
      >
        {prompt}
      </pre>
    </div>
  );
}
