import React, { useState } from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  reasonPlaceholder?: string;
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
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [reason, setReason] = useState("");

  useEscapeKey(open, () => {
    setReason("");
    onCancel();
  });

  if (!open) return null;

  const canConfirm = !requireReason || reason.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={() => {
        setReason("");
        onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white/90 backdrop-blur-md p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h3
            id="confirm-dialog-title"
            className={`text-lg font-bold ${danger ? "text-[#BA1A1A]" : "text-[#121C2A]"}`}
          >
            {title}
          </h3>
          <p className="text-sm text-[#424750] leading-relaxed">{description}</p>
        </div>

        {requireReason && (
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-[#121C2A]">
              操作原因 <span className="text-[#BA1A1A]">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-[#1E4F8A] focus:outline-none focus:ring-1 focus:ring-[#1E4F8A]"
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
            className="min-h-[48px] px-4 rounded-lg border border-slate-300 bg-white text-[#121C2A] text-sm font-semibold hover:bg-slate-50"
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
            className={`min-h-[48px] px-5 rounded-lg text-sm font-semibold text-white transition-colors ${
              !canConfirm
                ? "bg-slate-300 cursor-not-allowed"
                : danger
                ? "bg-[#BA1A1A] hover:bg-red-800"
                : "bg-[#1E4F8A] hover:bg-[#163C6B]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
