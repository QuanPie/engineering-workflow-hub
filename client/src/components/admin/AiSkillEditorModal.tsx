import { useEffect, useState, type FormEvent } from "react";
import {
  createAiSkill,
  updateAiSkill,
  type AiSkillItem,
  type AiSkillScope,
} from "../../api";
import { Dialog } from "../Dialog";
import { StitchSelect } from "../StitchSelect";
import { estimateTokens } from "../../utils/tokenEstimate";

const SKILL_MAX_TOKENS = 2250;
const SKILL_MAX_CHARS = 12000;

const SCOPE_OPTIONS: Array<{ value: AiSkillScope; label: string }> = [
  { value: "all", label: "通用（all）" },
  { value: "photo_prefill", label: "照片辨識（photo_prefill）" },
  { value: "case_field_assist", label: "PM 欄位建議（case_field_assist）" },
  { value: "mcp", label: "外部 MCP（mcp）" },
];

interface Props {
  open: boolean;
  skill: AiSkillItem | null;
  trades: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function AiSkillEditorModal({ open, skill, trades, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [scope, setScope] = useState<AiSkillScope>("photo_prefill");
  const [tradeId, setTradeId] = useState("");
  const [priority, setPriority] = useState("100");
  const [enabled, setEnabled] = useState(true);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDirty(false);
    if (skill) {
      setName(skill.name);
      setDescription(skill.description);
      setScope(skill.scope);
      setTradeId(skill.trade_id ?? "");
      setPriority(String(skill.priority));
      setEnabled(skill.enabled);
      setContent(skill.content);
    } else {
      setName("");
      setDescription("");
      setScope("photo_prefill");
      setTradeId("");
      setPriority("100");
      setEnabled(true);
      setContent("");
    }
  }, [open, skill]);

  const markDirty = () => setDirty(true);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    const trimmedContent = content.trim();
    const parsedPriority = Number(priority);

    if (!trimmedName) {
      setError("請輸入技能名稱");
      return;
    }
    if (!trimmedDesc) {
      setError("請輸入適用時機說明（讓系統與外部 AI 判斷何時載入）");
      return;
    }
    const estimatedTokens = estimateTokens(trimmedContent);
    if (!trimmedContent) {
      setError("請輸入技能內容");
      return;
    }
    if (estimatedTokens > SKILL_MAX_TOKENS) {
      setError(`技能內容上限約 ${SKILL_MAX_TOKENS} tokens（目前約 ${estimatedTokens} tokens）`);
      return;
    }
    if (trimmedContent.length > SKILL_MAX_CHARS) {
      setError(`技能內容長度超過系統安全上限（${SKILL_MAX_CHARS} 字元）`);
      return;
    }
    if (!Number.isInteger(parsedPriority) || parsedPriority < 0 || parsedPriority > 999) {
      setError("優先權須為 0–999 的整數");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        description: trimmedDesc,
        scope,
        trade_id: tradeId || null,
        priority: parsedPriority,
        enabled,
        content: trimmedContent,
      };
      if (skill) {
        await updateAiSkill(skill.id, payload);
        onSaved(`已更新技能「${trimmedName}」`);
      } else {
        await createAiSkill(payload);
        onSaved(`已建立技能「${trimmedName}」`);
      }
      setDirty(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存技能失敗");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      ariaLabelledBy="ai-skill-editor-title"
      backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
      panelClassName="w-full max-w-2xl rounded-3xl bg-surface border border-border/80 p-5 apple-shadow-float space-y-4"
    >
      {({ requestClose }) => (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id="ai-skill-editor-title" className="text-base font-bold tracking-[-0.015em] text-ink">
                {skill ? `編輯技能：${skill.name}` : "新增 AI 實務技能"}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                單筆內容上限約 {SKILL_MAX_TOKENS} tokens；建議用條列方式描述可執行的現場判讀條件。
              </p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label="關閉視窗"
              className="text-ink-muted hover:text-ink transition-colors"
            >
              <span className="material-symbols-outlined !text-[20px]">close</span>
            </button>
          </div>

          {error && (
            <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink">技能名稱 *</label>
              <input
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => { setName(e.target.value); markDirty(); }}
                placeholder="例：油漆瑕疵拍照判讀原則"
                className="w-full h-10 rounded-xl border border-border bg-canvas text-ink px-3 text-base md:text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink">適用情境 *</label>
              <StitchSelect
                ariaLabel="適用情境"
                value={scope}
                onChange={(v) => { setScope(v as AiSkillScope); markDirty(); }}
                options={SCOPE_OPTIONS}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-ink">適用時機說明（Description）*</label>
            <input
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => { setDescription(e.target.value); markDirty(); }}
              placeholder="簡述何時應該套用此技能（外部 AI 也會先讀取此目錄）"
              className="w-full h-10 rounded-xl border border-border bg-canvas text-ink px-3 text-base md:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink">限定工種（選填）</label>
              <StitchSelect
                ariaLabel="限定工種"
                value={tradeId}
                onChange={(v) => { setTradeId(v); markDirty(); }}
                options={[
                  { value: "", label: "不限工種（全體套用）" },
                  ...trades.map((tr) => ({ value: tr, label: tr })),
                ]}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink">優先權（0–999）</label>
              <input
                type="number"
                min={0}
                max={999}
                value={priority}
                onChange={(e) => { setPriority(e.target.value); markDirty(); }}
                className="w-full h-10 rounded-xl border border-border bg-canvas text-ink px-3 text-base md:text-sm font-mono-num"
              />
            </div>
            <div className="flex items-end h-full pb-2">
              <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => { setEnabled(e.target.checked); markDirty(); }}
                  className="accent-primary"
                />
                <span>啟用此技能</span>
              </label>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-ink">技能內容（Markdown / 條列規則）*</label>
              <span
                className={`font-mono-num ${
                  estimateTokens(content.trim()) > SKILL_MAX_TOKENS ? "text-danger font-semibold" : "text-ink-muted"
                }`}
              >
                約 {estimateTokens(content.trim())} / {SKILL_MAX_TOKENS} tokens
              </span>
            </div>
            <textarea
              rows={7}
              maxLength={SKILL_MAX_CHARS}
              value={content}
              onChange={(e) => { setContent(e.target.value); markDirty(); }}
              placeholder="- 描述判斷條件與例外狀況&#10;- 說明常見誤判案例與標準用語"
              className="w-full resize-y rounded-xl border border-border bg-canvas text-ink p-3 text-base md:text-sm leading-relaxed"
            />
            <p className="text-xs text-ink-muted">
              ※ Token 數為加權估算值（繁中約 1.5 tokens/字、英文約 0.25 tokens/字），實際消耗依各模型而異。
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={requestClose}
              className="px-4 py-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50"
            >
              {saving ? "儲存中..." : skill ? "儲存變更" : "建立技能"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
