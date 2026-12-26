import { useState } from "react";

type ClientTab = "claude_desktop" | "claude_code" | "codex" | "cursor" | "opencode";
type SnippetMode = "install" | "config";

const SERVER_NAME = "engineering-workflow";

const CLIENT_TABS: Array<{ id: ClientTab; label: string; installHint: string; configHint: string }> = [
  {
    id: "claude_desktop",
    label: "Claude Desktop",
    installHint: "在 macOS 終端機貼上執行，會自動合併寫入 claude_desktop_config.json（保留既有設定）",
    configHint: "手動貼入 ~/Library/Application Support/Claude/claude_desktop_config.json",
  },
  {
    id: "claude_code",
    label: "Claude Code",
    installHint: "在終端機貼上執行即可掛載",
    configHint: "手動貼入 .mcp.json（專案層級或使用者設定）",
  },
  {
    id: "codex",
    label: "Codex",
    installHint: "在終端機貼上執行，會自動寫入 ~/.codex/config.toml",
    configHint: "手動貼入 ~/.codex/config.toml",
  },
  {
    id: "cursor",
    label: "Cursor",
    installHint: "在終端機貼上執行，會自動合併寫入 ~/.cursor/mcp.json",
    configHint: "手動貼入 ~/.cursor/mcp.json 或 Cursor Settings → MCP",
  },
  {
    id: "opencode",
    label: "OpenCode",
    installHint: "在終端機貼上執行，會自動合併寫入 ~/.config/opencode/opencode.json",
    configHint: "手動貼入 ~/.config/opencode/opencode.json",
  },
];

function buildJsonMergeCommand(relPathExpr: string, keyPath: string, entryJson: unknown): string {
  const entry = JSON.stringify(entryJson);
  return `node -e 'const fs=require("fs"),p=require("path"),os=require("os");const f=p.join(os.homedir(),${relPathExpr});fs.mkdirSync(p.dirname(f),{recursive:true});let d={};try{d=JSON.parse(fs.readFileSync(f,"utf8"))}catch{};d.${keyPath}=d.${keyPath}||{};d.${keyPath}["${SERVER_NAME}"]=${entry};fs.writeFileSync(f,JSON.stringify(d,null,2)+"\\n");console.log("Installed ->",f);'`;
}

export function buildMcpClientSnippet(
  client: ClientTab,
  endpointUrl: string,
  token: string,
  mode: SnippetMode = "install",
): string {
  const safeToken = token || "<YOUR_MCP_PAT>";

  if (client === "claude_desktop") {
    const entry = {
      command: "npx",
      args: ["-y", "mcp-remote", endpointUrl, "--header", `Authorization: Bearer ${safeToken}`],
    };
    if (mode === "install") {
      return buildJsonMergeCommand(
        '"Library","Application Support","Claude","claude_desktop_config.json"',
        "mcpServers",
        entry,
      );
    }
    return JSON.stringify({ mcpServers: { [SERVER_NAME]: entry } }, null, 2);
  }

  if (client === "claude_code") {
    if (mode === "install") {
      return `claude mcp add --transport http ${SERVER_NAME} "${endpointUrl}" --header "Authorization: Bearer ${safeToken}"`;
    }
    return JSON.stringify(
      { mcpServers: { [SERVER_NAME]: { type: "http", url: endpointUrl, headers: { Authorization: `Bearer ${safeToken}` } } } },
      null,
      2,
    );
  }

  if (client === "codex") {
    const tomlBlock = [
      `[mcp_servers.${SERVER_NAME}]`,
      `url = "${endpointUrl}"`,
      `http_headers = { "Authorization" = "Bearer ${safeToken}" }`,
    ].join("\n");
    if (mode === "install") {
      const encoded = JSON.stringify(`\n${tomlBlock}\n`);
      return `node -e 'const fs=require("fs"),p=require("path"),os=require("os");const f=p.join(os.homedir(),".codex","config.toml");fs.mkdirSync(p.dirname(f),{recursive:true});let s="";try{s=fs.readFileSync(f,"utf8")}catch{};s=s.replace(/\\n?\\[mcp_servers\\.${SERVER_NAME}\\][\\s\\S]*?(?=\\n\\[|$)/,"").trimEnd();fs.writeFileSync(f,s+${encoded});console.log("Installed ->",f);'`;
    }
    return tomlBlock;
  }

  if (client === "opencode") {
    const entry = {
      type: "remote",
      url: endpointUrl,
      headers: { Authorization: `Bearer ${safeToken}` },
    };
    if (mode === "install") {
      return buildJsonMergeCommand('".config","opencode","opencode.json"', "mcp", entry);
    }
    return JSON.stringify({ mcp: { [SERVER_NAME]: entry } }, null, 2);
  }

  const cursorEntry = {
    url: endpointUrl,
    headers: { Authorization: `Bearer ${safeToken}` },
  };
  if (mode === "install") {
    return buildJsonMergeCommand('".cursor","mcp.json"', "mcpServers", cursorEntry);
  }
  return JSON.stringify({ mcpServers: { [SERVER_NAME]: cursorEntry } }, null, 2);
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
  const [tab, setTab] = useState<ClientTab>("claude_code");
  const [mode, setMode] = useState<SnippetMode>("install");
  const [copied, setCopied] = useState(false);

  const meta = CLIENT_TABS.find((t) => t.id === tab) ?? CLIENT_TABS[0];
  const snippet = buildMcpClientSnippet(tab, endpointUrl, token ?? "", mode);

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

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex rounded-lg border border-border bg-canvas p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => { setMode("install"); setCopied(false); }}
              className={`px-2 py-0.5 rounded-md transition-colors ${
                mode === "install" ? "bg-surface text-primary shadow-sm" : "text-ink-muted hover:text-ink"
              }`}
            >
              一鍵安裝指令
            </button>
            <button
              type="button"
              onClick={() => { setMode("config"); setCopied(false); }}
              className={`px-2 py-0.5 rounded-md transition-colors ${
                mode === "config" ? "bg-surface text-primary shadow-sm" : "text-ink-muted hover:text-ink"
              }`}
            >
              設定檔內容
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-surface-muted text-xs font-semibold text-ink hover:text-primary"
          >
            <span className="material-symbols-outlined !text-[14px]">{copied ? "check" : "content_copy"}</span>
            <span>{copied ? "已複製" : "複製"}</span>
          </button>
        </div>
      </div>

      <div className="text-[11px] text-ink-muted">
        {mode === "install" ? meta.installHint : meta.configHint}
      </div>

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
