import React from "react";
import type { Case } from "../types";
import { Dialog } from "./Dialog";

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
  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={Boolean(mergeTargetId.trim() || mergeQuery.trim()) && !busy}
      ariaLabelledBy="case-merge-title"
      panelClassName="w-full max-w-xl bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float max-h-[85dvh] flex flex-col motion-reduce:transition-none"
    >
      {({ requestClose }) => (
      <form onSubmit={onSubmit} className="space-y-4 flex flex-col min-h-0">
        <div>
          <h3 id="case-merge-title" className="text-lg font-bold tracking-tight text-ink">合併重複案件 — <span className="font-mono-num">{caseNo}</span></h3>
          <p className="text-xs text-ink-muted mt-0.5">
            系統已依「相同區域」與「缺失描述相似度」自動排序建議主案；點選即可帶入。
          </p>
        </div>

        {/* TODO: 照片影像相似度比對預留區塊 */}
        <div className="rounded-2xl bg-surface-muted/80 border border-dashed border-primary/40 px-3 py-2 text-xs text-ink-muted flex items-center gap-2">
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
          className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm"
        />

        <div className="border border-border rounded-2xl overflow-y-auto max-h-60 divide-y divide-border">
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
                      <span className="text-xs px-1.5 py-0.5 rounded-xl bg-surface border border-border text-ink-muted">
                        {statusLabel[item.status] ?? item.status}
                      </span>
                      {sameLocation && (
                        <span className="text-xs px-1.5 py-0.5 rounded-xl bg-success-bg text-success font-semibold">
                          同區域
                        </span>
                      )}
                      {descPct >= 20 && (
                        <span className="text-xs px-1.5 py-0.5 rounded-xl bg-warning-bg text-warning font-semibold font-mono-num">
                          描述相似 {descPct}%
                        </span>
                      )}
                    </div>
                    {selected && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-primary shrink-0">
                        <span className="material-symbols-outlined !text-[15px]">check</span>
                        <span>已選為主案</span>
                      </span>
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
            className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-xs font-mono"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy || !mergeTargetId.trim()}
            className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors active:translate-y-px disabled:opacity-50"
          >
            確認合併至此主案
          </button>
        </div>
      </form>
      )}
    </Dialog>
  );
}
