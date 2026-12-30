import { useRef } from "react";
import { useI18n } from "../i18n";
import type { Case } from "../types";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

const BLOCKER_REASONS = ["材料", "業主進場", "其他工種", "等待前置工序", "設計澄清", "天候", "其他"];
const TRADES = ["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"];

export interface BlockerFormState {
  reason_category: string;
  blocked_by_party_id: string;
  blocked_by_trade_id: string;
  expected_resume_date: string;
  note: string;
}

interface MyTaskModalsProps {
  blockerTarget: Case | null;
  setBlockerTarget: (c: Case | null) => void;
  blockerForm: BlockerFormState;
  setBlockerForm: (f: BlockerFormState) => void;
  submitBlocker: () => void;
  uploadTarget: Case | null;
  setUploadTarget: (c: Case | null) => void;
  uploadPhase: "before" | "during" | "after" | "other";
  setUploadPhase: (v: "before" | "during" | "after" | "other") => void;
  uploadFile: File | null;
  setUploadFile: (f: File | null) => void;
  uploadCaption: string;
  setUploadCaption: (s: string) => void;
  submitPhoto: () => void;
  busy: boolean;
}

export function MyTaskModals({
  blockerTarget, setBlockerTarget, blockerForm, setBlockerForm, submitBlocker,
  uploadTarget, setUploadTarget, uploadPhase, setUploadPhase, uploadFile, setUploadFile,
  uploadCaption, setUploadCaption, submitPhoto, busy,
}: MyTaskModalsProps) {
  const { t } = useI18n();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <Dialog
        open={Boolean(blockerTarget)}
        onClose={() => setBlockerTarget(null)}
        dirty={Boolean(blockerForm.expected_resume_date || blockerForm.note.trim()) && !busy}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabelledBy="my-task-blocker-title"
        variant="drawer-right"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="h-full w-full max-w-md bg-surface border-l border-border/80 apple-shadow-float p-5 overflow-y-auto space-y-4"
      >
        {({ requestClose }) => blockerTarget && (
          <>
            <div className="pb-2 border-b border-border/60">
              <h2 id="my-task-blocker-title" className="font-bold text-lg text-ink">登記卡關 — #{blockerTarget.case_no}</h2>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1.5">卡關原因（必填）</label>
              <div className="flex flex-wrap gap-1.5">
                {BLOCKER_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setBlockerForm({ ...blockerForm, reason_category: r })}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium border transition ${
                      blockerForm.reason_category === r ? "bg-blocker text-white border-blocker" : "bg-surface text-ink-muted border-border hover:bg-surface-muted"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {blockerForm.reason_category === "等待前置工序" || blockerForm.reason_category === "其他工種" ? (
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">前置工種（必填）</label>
                <StitchSelect ariaLabel="前置工種" value={blockerForm.blocked_by_trade_id} onChange={(v) => setBlockerForm({ ...blockerForm, blocked_by_trade_id: v })} buttonClassName="h-11 px-3 text-sm" options={TRADES.map((t) => ({ value: t, label: t }))} />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1">卡在誰（必填）</label>
                <StitchSelect
                  ariaLabel="卡在誰"
                  value={blockerForm.blocked_by_party_id}
                  onChange={(v) => setBlockerForm({ ...blockerForm, blocked_by_party_id: v })}
                  buttonClassName="h-11 px-3 text-sm"
                  options={[{ value: "承攬商", label: "承攬商" }, { value: "甲方", label: "甲方" }, { value: "監造", label: "監造" }, { value: "平行包", label: "平行包" }, { value: "我方", label: "我方" }]}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">預計可開始日（必填）</label>
              <input type="date" value={blockerForm.expected_resume_date} onChange={(e) => setBlockerForm({ ...blockerForm, expected_resume_date: e.target.value })} className="w-full min-h-[44px] border border-border bg-surface text-ink rounded-xl px-3 text-base md:text-sm" />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">備註</label>
              <textarea rows={2} placeholder="例如：等鋁窗進料" value={blockerForm.note} onChange={(e) => setBlockerForm({ ...blockerForm, note: e.target.value })} className="w-full resize-y border border-border bg-surface text-ink rounded-xl px-3 py-2 text-base md:text-sm" />
            </div>

            <div className="text-xs text-ink-muted bg-surface-muted rounded-2xl p-3">卡關不是狀態，Case 仍為處理中。非承攬商造成的卡關，會在延遲統計中扣除。</div>

            <div className="flex gap-2 justify-end pt-2">
              <button type="button" className="min-h-[44px] px-4 py-2 border border-border rounded-2xl text-sm font-medium text-ink-muted hover:bg-surface-muted" onClick={requestClose}>取消</button>
              <button type="button" disabled={busy} className="min-h-[44px] px-4 py-2 bg-blocker hover:opacity-90 text-white rounded-2xl text-sm font-semibold transition-[opacity,transform] active:scale-[0.98] apple-ease disabled:opacity-50" onClick={submitBlocker}>{busy ? "登記中..." : "登記卡關"}</button>
            </div>
          </>
        )}
      </Dialog>

      <Dialog
        open={Boolean(uploadTarget)}
        onClose={() => setUploadTarget(null)}
        dirty={Boolean(uploadFile || uploadCaption.trim()) && !busy}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabelledBy="my-task-upload-title"
        variant="responsive-bottom"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="bg-surface border border-border/80 w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 apple-shadow-float"
      >
        {({ requestClose }) => uploadTarget && (
          <>
            <h2 id="my-task-upload-title" className="font-bold text-lg text-ink">上傳照片 — #{uploadTarget.case_no}</h2>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">照片階段</label>
              <StitchSelect
                ariaLabel="照片階段"
                value={uploadPhase}
                onChange={(v) => setUploadPhase(v as "before" | "during" | "after" | "other")}
                buttonClassName="h-11 px-3 text-sm"
                options={[{ value: "before", label: "改善前" }, { value: "during", label: "施作中" }, { value: "after", label: "改善後" }]}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">選擇圖片</label>
              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { setUploadFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { setUploadFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => cameraInputRef.current?.click()} className="min-h-[48px] rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 hover:border-primary/70 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors">
                  <span className="material-symbols-outlined !text-[18px]">photo_camera</span>
                  <span>{t("photo.takeCamera")}</span>
                </button>
                <button type="button" onClick={() => galleryInputRef.current?.click()} className="min-h-[48px] rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 hover:border-primary/70 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors">
                  <span className="material-symbols-outlined !text-[18px]">photo_library</span>
                  <span>{t("photo.pickGallery")}</span>
                </button>
              </div>
              {uploadFile && <div className="text-xs text-ink-muted mt-1.5 truncate">{uploadFile.name}</div>}
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted mb-1">說明（選填）</label>
              <input placeholder="例如：填縫完工近照" value={uploadCaption} onChange={(e) => setUploadCaption(e.target.value)} className="w-full min-h-[44px] border border-border bg-surface text-ink rounded-xl px-3 text-base md:text-sm" />
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button type="button" className="min-h-[44px] px-4 py-2 border border-border rounded-2xl text-sm font-medium text-ink-muted hover:bg-surface-muted" onClick={requestClose}>取消</button>
              <button type="button" disabled={busy || !uploadFile} className="min-h-[44px] px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-2xl text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-50" onClick={submitPhoto}>{busy ? "上傳中..." : "上傳"}</button>
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
