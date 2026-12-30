import React, { useState } from "react";
import { Dialog } from "./Dialog";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  zIndexClass?: string;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "確認執行",
  cancelLabel = "取消",
  danger = false,
  requireReason = false,
  reasonPlaceholder = "請輸入原因說明（必填）",
  zIndexClass = "z-[60]",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [reason, setReason] = useState("");

  const handleCancel = () => {
    setReason("");
    onCancel();
  };

  const canConfirm = !requireReason || reason.trim().length > 0;

  return (
    <Dialog
      open={open}
      onClose={handleCancel}
      zIndexClass={zIndexClass}
      backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
      panelClassName="w-full max-w-md rounded-3xl bg-surface border border-border/80 p-6 apple-shadow-float space-y-4"
      ariaLabelledBy="confirm-dialog-title"
    >
        <div className="space-y-1.5">
          <h3
            id="confirm-dialog-title"
            className={`text-lg font-bold ${danger ? "text-danger" : "text-ink"}`}
          >
            {title}
          </h3>
          <p className="text-sm text-ink-muted leading-relaxed">{description}</p>
        </div>

        {requireReason && (
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">
              操作原因 <span className="text-danger">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="w-full rounded-xl border border-border bg-surface text-ink px-3 py-2 text-base focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              setReason("");
              onCancel();
            }}
            className="min-h-[44px] px-4 rounded-2xl border border-border bg-surface text-ink text-sm font-semibold hover:bg-surface-muted transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => {
              onConfirm(requireReason ? reason.trim() : undefined);
              setReason("");
            }}
            className={`min-h-[44px] px-5 rounded-2xl text-sm font-semibold text-white transition-[background-color,transform] duration-150 apple-ease ${
              !canConfirm
                ? "bg-surface-muted text-ink-muted cursor-not-allowed"
                : danger
                ? "bg-danger hover:bg-danger/90 active:scale-[0.98]"
                : "bg-primary hover:bg-primary-hover active:scale-[0.98]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
    </Dialog>
  );
}
