import { EvidenceImage } from "./EvidenceImage";
import type { EvidenceItem } from "../types";

interface CasePhotoActionModalProps {
  target: EvidenceItem | null;
  busy: boolean;
  mode: "unlink" | "void";
  onModeChange: (mode: "unlink" | "void") => void;
  reason: string;
  onReasonChange: (val: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function CasePhotoActionModal({
  target,
  busy,
  mode,
  onModeChange,
  reason,
  onReasonChange,
  onClose,
  onConfirm,
}: CasePhotoActionModalProps) {
  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <h3 className="text-lg font-bold text-ink">移除或作廢照片</h3>
        <div className="flex items-center gap-3 p-2.5 rounded-lg bg-canvas border border-border">
          <EvidenceImage
            evidenceId={target.id}
            alt={target.caption ?? "photo"}
            className="w-16 h-16 object-cover rounded shrink-0"
          />
          <div className="text-xs text-ink-muted min-w-0">
            <div className="font-medium text-ink truncate">
              {target.caption || "無說明照片"}
            </div>
            {target.is_representative ? (
              <div className="text-warning font-semibold mt-1">
                ★ 此為代表照片，移除或作廢後將一併取消代表標記
              </div>
            ) : null}
          </div>
        </div>

        <div className="space-y-2 text-sm">
          <label
            className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${
              mode === "unlink" ? "border-primary bg-primary-light/40" : "border-border"
            }`}
          >
            <input
              type="radio"
              name="photoActionMode"
              checked={mode === "unlink"}
              onChange={() => onModeChange("unlink")}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-ink">僅從此案件移除</div>
              <div className="text-xs text-ink-muted">適合貼錯案件的情況，圖片檔案本身會保留</div>
            </div>
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${
              mode === "void" ? "border-danger bg-danger-bg/40" : "border-border"
            }`}
          >
            <input
              type="radio"
              name="photoActionMode"
              checked={mode === "void"}
              onChange={() => onModeChange("void")}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-danger">作廢此照片</div>
              <div className="text-xs text-ink-muted">適合拍錯、模糊或無效照片，作廢後將不再顯示</div>
            </div>
          </label>
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink mb-1">原因說明（選填）</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder={mode === "void" ? "例如：照片模糊、拍錯位置" : "例如：貼錯案件"}
            className="w-full h-10 border border-border rounded-lg px-3 text-sm bg-surface text-ink"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 ${
              mode === "void" ? "bg-danger hover:opacity-90" : "bg-primary hover:bg-primary-hover"
            }`}
          >
            {mode === "void" ? "確認作廢" : "確認移除"}
          </button>
        </div>
      </div>
    </div>
  );
}
