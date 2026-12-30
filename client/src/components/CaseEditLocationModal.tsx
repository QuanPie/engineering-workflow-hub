import { useEffect, useRef } from "react";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface LocationOption {
  id: string;
  name: string;
  drawing_code?: string | null;
}

interface CaseEditLocationModalProps {
  open: boolean;
  caseNo: string;
  busy: boolean;
  allLocations: LocationOption[];
  editLocationId: string;
  onEditLocationIdChange: (val: string) => void;
  editLocationDetail: string;
  onEditLocationDetailChange: (val: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export function CaseEditLocationModal({
  open,
  caseNo,
  busy,
  allLocations,
  editLocationId,
  onEditLocationIdChange,
  editLocationDetail,
  onEditLocationDetailChange,
  onClose,
  onSave,
}: CaseEditLocationModalProps) {
  const initialRef = useRef({ editLocationId: "", editLocationDetail: "" });

  useEffect(() => {
    if (open) {
      initialRef.current = { editLocationId, editLocationDetail };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const isDirty =
    open &&
    !busy &&
    (editLocationId !== initialRef.current.editLocationId ||
      editLocationDetail !== initialRef.current.editLocationDetail);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={isDirty}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      ariaLabelledBy="case-edit-location-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 motion-reduce:transition-none"
    >
      {({ requestClose }) => (
        <>
        <h3 id="case-edit-location-title" className="text-lg font-bold tracking-tight text-ink">編輯位置與區域 — <span className="font-mono-num">{caseNo}</span></h3>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">主要區域</label>
            <StitchSelect
              ariaLabel="主要區域"
              searchable
              searchPlaceholder="輸入區域編號或名稱搜尋..."
              value={editLocationId}
              onChange={onEditLocationIdChange}
              placeholder="選擇主要區域"
              options={[
                { value: "", label: "未指定主要區域" },
                ...allLocations.map((l) => ({
                  value: l.id,
                  label: l.drawing_code ? `${l.drawing_code} ${l.name}` : l.name,
                })),
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">詳細位置說明</label>
            <input
              type="text"
              value={editLocationDetail}
              onChange={(e) => onEditLocationDetailChange(e.target.value)}
              placeholder="例：穿堂層 N25 柱旁"
              className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm"
            />
          </div>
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
            onClick={onSave}
            className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors active:translate-y-px disabled:opacity-50"
          >
            {busy ? "儲存中..." : "儲存"}
          </button>
        </div>
        </>
      )}
    </Dialog>
  );
}
