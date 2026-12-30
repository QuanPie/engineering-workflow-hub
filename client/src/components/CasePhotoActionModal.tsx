import { useEffect, useRef } from "react";
import { Dialog } from "./Dialog";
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
  const initialRef = useRef({ mode: "unlink" as "unlink" | "void", reason: "" });

  useEffect(() => {
    if (target) {
      initialRef.current = { mode, reason };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const isDirty =
    Boolean(target) &&
    !busy &&
    (mode !== initialRef.current.mode || reason !== initialRef.current.reason);

  return (
    <Dialog
      open={Boolean(target)}
      onClose={onClose}
      dirty={isDirty}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      ariaLabelledBy="case-photo-action-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 motion-reduce:transition-none"
    >
      {({ requestClose }) =>
      target && (
        <>
        <h3 id="case-photo-action-title" className="text-lg font-bold tracking-tight text-ink">移除或作廢照片</h3>
        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-canvas border border-border">
          <EvidenceImage
            evidenceId={target.id}
            alt={target.caption ?? "photo"}
            className="w-16 h-16 object-cover rounded-xl shrink-0"
          />
          <div className="text-xs text-ink-muted min-w-0">
            <div className="font-medium text-ink truncate">
              {target.caption || "無說明照片"}
            </div>
            {target.is_representative ? (
              <div className="text-warning font-semibold mt-1 flex items-center gap-1">
                <span className="material-symbols-outlined !text-[14px] shrink-0" style={{ fontVariationSettings: "'FILL' 1" }}>star</span>
                <span>此為代表照片，移除或作廢後將一併取消代表標記</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="space-y-2 text-sm">
          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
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
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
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
            className="w-full h-10 border border-border rounded-xl px-3 text-base md:text-sm bg-surface text-ink"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-2xl text-white text-sm font-semibold transition-colors active:translate-y-px disabled:opacity-50 ${
              mode === "void" ? "bg-danger hover:opacity-90" : "bg-primary hover:bg-primary-hover"
            }`}
          >
            {busy ? "處理中..." : mode === "void" ? "確認作廢" : "確認移除"}
          </button>
        </div>
        </>
      )}
    </Dialog>
  );
}
