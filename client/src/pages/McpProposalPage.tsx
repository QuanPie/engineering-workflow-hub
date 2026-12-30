import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertToast } from "../components/AlertToast";
import { McpProposalsPanel } from "../components/ai/McpProposalsPanel";

export default function McpProposalPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [toast, setToast] = useState<{ tone: "success" | "error"; title: string; message: string } | null>(null);

  return (
    <div className="space-y-4 pb-12">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-[-0.022em] text-ink">AI 提案審核</h1>
          <p className="text-xs text-ink-muted">檢視來自 MCP Agent 的建議草稿，確認後套用或駁回。</p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/admin/experimental/mcp-llm")}
          className="px-3 py-1.5 rounded-xl border border-border bg-surface text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          返回 MCP 控制台
        </button>
      </div>
      <McpProposalsPanel initialProposalId={id} onToast={setToast} />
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
