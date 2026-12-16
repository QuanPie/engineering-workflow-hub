import React from "react";
import type { Case } from "../types";

export interface MergeSuggestionItem {
  item: Case;
  sameLocation: boolean;
  descPct: number;
  score: number;
}

interface CaseMergeModalProps {
  open: boolean;
  caseNo: string;
  busy: boolean;
  mergeQuery: string;
  onMergeQueryChange: (val: string) => void;
  mergeTargetId: string;
  onMergeTargetIdChange: (val: string) => void;
  loadingCandidates: boolean;
  mergeSuggestions: MergeSuggestionItem[];
  statusLabel: Record<string, string>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function CaseMergeModal({
  open,
  caseNo,
  busy,
  mergeQuery,
  onMergeQueryChange,
  mergeTargetId,
  onMergeTargetIdChange,
  loadingCandidates,
  mergeSuggestions,
  statusLabel,
  onClose,
  onSubmit,
}: CaseMergeModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col"
      >
        <div>
          <h3 className="text-lg font-bold text-ink">合併重複案件 — {caseNo}</h3>
          <p className="text-xs text-ink-muted mt-0.5">
            系統已依「相同區域」與「缺失描述相似度」自動排序建議主案；點選即可帶入。
          </p>
        </div>

        {/* TODO: 照片影像相似度比對預留區塊 */}
        <div className="rounded-lg bg-surface-muted/80 border border-dashed border-primary/40 px-3 py-2 text-xs text-ink-muted flex items-center gap-2">
          <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">image_search</span>
          <span>
            <strong className="text-ink">TODO（Phase 2）：</strong>後續將串接現場照片影像辨識（Image Embedding），自動比對同區域相似照片提高重複偵測準確率。
          </span>
        </div>

        <input
          type="text"
          value={mergeQuery}
          onChange={(e) => onMergeQueryChange(e.target.value)}
          placeholder="搜尋候選案號、區域名稱或描述..."
          className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
        />

        <div className="border border-border rounded-lg overflow-y-auto max-h-60 divide-y divide-border">
          {loadingCandidates ? (
            <div className="p-4 text-center text-xs text-ink-muted">正在分析相似案件...</div>
          ) : mergeSuggestions.length === 0 ? (
            <div className="p-4 text-center text-xs text-ink-muted">找不到其他候選案件</div>
          ) : (
            mergeSuggestions.map(({ item, sameLocation, descPct }) => {
              const selected = mergeTargetId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onMergeTargetIdChange(item.id)}
                  className={`w-full p-3 text-left transition-colors flex flex-col gap-1 ${
                    selected ? "bg-primary-light/80" : "hover:bg-surface-muted/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-num text-xs font-bold text-primary">
                        #{item.case_no}
                      </span>
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-surface border border-border text-ink-muted">
                        {statusLabel[item.status] ?? item.status}
                      </span>
                      {sameLocation && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-success-bg text-success font-semibold">
                          同區域
                        </span>
                      )}
                      {descPct >= 20 && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-warning-bg text-warning font-semibold">
                          描述相似 {descPct}%
                        </span>
                      )}
                    </div>
                    {selected && (
                      <span className="text-xs font-bold text-primary shrink-0">✓ 已選為主案</span>
                    )}
                  </div>
                  <div className="text-xs font-medium text-ink truncate">
                    {item.primary_location_name || item.location_detail || "未指定區域"} — {item.description}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink mb-1">或手動輸入主案件 ID *</label>
          <input
            type="text"
            required
            value={mergeTargetId}
            onChange={(e) => onMergeTargetIdChange(e.target.value)}
            placeholder="點選上方建議案件自動帶入，或手動輸入 ID"
            className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-xs font-mono"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy || !mergeTargetId.trim()}
            className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
          >
            確認合併至此主案
          </button>
        </div>
      </form>
    </div>
  );
}
