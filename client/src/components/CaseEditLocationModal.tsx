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
  if (!open) return null;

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
        <h3 className="text-lg font-bold text-ink">編輯位置與區域 — {caseNo}</h3>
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
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
            />
          </div>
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
            onClick={onSave}
            className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
          >
            儲存
          </button>
        </div>
      </div>
    </div>
  );
}
