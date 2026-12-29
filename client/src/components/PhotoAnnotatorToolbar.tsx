import { COLOR_OPTIONS, STROKE_OPTIONS, type ToolMode } from "../utils/photoAnnotatorFabric";

interface PhotoAnnotatorToolbarProps {
  tool: ToolMode;
  setTool: (t: ToolMode) => void;
  textInput: string;
  setTextInput: (v: string) => void;
  color: string;
  strokeWidth: number;
  hasSelection: boolean;
  objectCount: number;
  onStyleChange: (patch: { color?: string; strokeWidth?: number }) => void;
  onDeleteSelected: () => void;
  onUndo: () => void;
}

const TOOL_BUTTONS: Array<{ id: ToolMode; label: string }> = [
  { id: "select", label: "✋ 移動／縮放" },
  { id: "rect", label: "□ 框線" },
  { id: "circle", label: "○ 圓圈" },
  { id: "arrow", label: "↗ 箭頭" },
  { id: "text", label: "T 文字" },
];

export function PhotoAnnotatorToolbar({
  tool, setTool, textInput, setTextInput, color, strokeWidth, hasSelection,
  objectCount, onStyleChange, onDeleteSelected, onUndo,
}: PhotoAnnotatorToolbarProps) {
  return (
    <div className="bg-slate-900 border-t border-slate-700 p-3 space-y-2.5">
      {tool === "text" && (
        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder="輸入標註文字後點擊照片放置（放置後可雙擊文字修改）"
          className="w-full h-10 rounded-xl bg-slate-800 border border-slate-600 px-3 text-base md:text-sm text-white placeholder-slate-400"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-400 mr-1">顏色</span>
          {COLOR_OPTIONS.map((opt) => (
            <button
              key={opt.hex}
              type="button"
              title={opt.label}
              onClick={() => onStyleChange({ color: opt.hex })}
              className={`w-6 h-6 rounded-full border-2 transition-transform ${color === opt.hex ? "border-sky-400 scale-110" : "border-slate-500 hover:scale-110 hover:border-slate-300"}`}
              style={{ backgroundColor: opt.hex }}
            />
          ))}
        </div>

        <div className="flex items-center gap-1">
          <span className="text-xs text-slate-400 mr-1">粗細</span>
          {STROKE_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => onStyleChange({ strokeWidth: opt.value })}
              className={`h-7 px-2.5 rounded-xl text-xs font-medium border transition-colors ${strokeWidth === opt.value ? "bg-[#1E4F8A] border-sky-400 text-white" : "bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700 hover:border-slate-500"}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {TOOL_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setTool(btn.id)}
              className={`h-10 px-2.5 rounded-2xl text-xs font-semibold border transition-colors ${tool === btn.id ? "bg-[#1E4F8A] border-sky-400 text-white" : "bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700 hover:border-slate-500"}`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {hasSelection && (
            <button type="button" onClick={onDeleteSelected} className="h-10 px-2.5 rounded-2xl bg-red-600/80 hover:bg-red-600 text-xs font-semibold text-white">
              刪除選取
            </button>
          )}
          <button type="button" disabled={objectCount === 0} onClick={onUndo} className="h-10 px-3 rounded-2xl bg-slate-800 border border-slate-600 text-xs text-slate-200 hover:bg-slate-700 hover:border-slate-500 transition-colors disabled:opacity-40">
            復原
          </button>
        </div>
      </div>
    </div>
  );
}
