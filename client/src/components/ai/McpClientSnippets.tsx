import { useState } from "react";

type ClientTab = "claude_desktop" | "claude_code" | "cursor" | "opencode";

const CLIENT_TABS: Array<{ id: ClientTab; label: string; hint: string }> = [
  { id: "claude_desktop", label: "Claude Desktop", hint: "貼入 claude_desktop_config.json（透過 mcp-remote 橋接 HTTP MCP）" },
  { id: "claude_code", label: "Claude Code", hint: "在終端機執行此指令即可掛載" },
  { id: "cursor", label: "Cursor", hint: "貼入 .cursor/mcp.json 或 Cursor Settings → MCP" },
  { id: "opencode", label: "OpenCode", hint: "貼入 opencode.json 的 mcp 區段" },
];

export function buildMcpClientSnippet(client: ClientTab, endpointUrl: string, token: string): string {
  const safeToken = token || "<YOUR_MCP_PAT>";
  if (client === "claude_desktop") {
    return JSON.stringify(
      {
        mcpServers: {
          "engineering-workflow": {
            command: "npx",
            args: [
              "-y",
              "mcp-remote",
              endpointUrl,
              "--header",
              `Authorization: Bearer ${safeToken}`,
            ],
          },
        },
      },
      null,
      2,
    );
  }
  if (client === "claude_code") {
    return `claude mcp add --transport http engineering-workflow ${endpointUrl} --header "Authorization: Bearer ${safeToken}"`;
  }
  if (client === "opencode") {
    return JSON.stringify(
      {
        mcp: {
          "engineering-workflow": {
            type: "remote",
            url: endpointUrl,
            headers: {
              Authorization: `Bearer ${safeToken}`,
            },
          },
        },
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    {
      mcpServers: {
        "engineering-workflow": {
          url: endpointUrl,
          headers: {
            Authorization: `Bearer ${safeToken}`,
          },
        },
      },
    },
    null,
    2,
  );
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
  const [tab, setTab] = useState<ClientTab>("claude_desktop");
  const [copied, setCopied] = useState(false);

  const meta = CLIENT_TABS.find((t) => t.id === tab) ?? CLIENT_TABS[0];
  const snippet = buildMcpClientSnippet(tab, endpointUrl, token ?? "");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {CLIENT_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => { setTab(item.id); setCopied(false); }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                tab === item.id
                  ? "bg-primary text-white border-primary"
                  : "bg-surface text-ink-muted border-border hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-surface-muted text-xs font-semibold text-ink hover:text-primary shrink-0"
        >
          <span className="material-symbols-outlined !text-[14px]">{copied ? "check" : "content_copy"}</span>
          <span>{copied ? "已複製" : "複製設定"}</span>
        </button>
      </div>
      <div className="text-[11px] text-ink-muted">{meta.hint}</div>
      <pre
        className={`overflow-x-auto rounded-lg border border-border bg-canvas p-3 font-mono-num text-ink ${
          compact ? "text-[11px] max-h-40" : "text-xs max-h-56"
        }`}
      >
        {snippet}
      </pre>
    </div>
  );
}
