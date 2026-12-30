import type { EvidenceItem } from "../types";
import { Dialog } from "./Dialog";
import { EvidenceImage } from "./EvidenceImage";

interface CaseLightboxModalProps {
  photo: EvidenceItem | null;
  phaseLabel: Record<string, string>;
  onClose: () => void;
}

export function CaseLightboxModal({ photo, phaseLabel, onClose }: CaseLightboxModalProps) {
  return (
    <Dialog
      open={Boolean(photo)}
      onClose={onClose}
      backdropClassName="bg-black/85"
      panelClassName="relative max-w-4xl w-full flex flex-col items-center gap-3"
      ariaLabel="照片預覽"
    >
      {photo && (
        <>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉預覽"
          className="self-end h-9 px-3.5 rounded-xl bg-surface hover:bg-surface-muted border border-border text-ink text-xs font-semibold transition-colors"
        >
          關閉
        </button>
        <EvidenceImage
          evidenceId={photo.id}
          cacheKey={photo.file_hash}
          alt={photo.caption ?? photo.phase}
          className="max-h-[75vh] w-auto rounded-2xl apple-shadow-float object-contain bg-black"
        />
        <div className="text-center text-xs text-white/90 space-y-0.5">
          <div className="font-semibold">
            {phaseLabel[photo.phase] ?? photo.phase}
            {photo.caption ? ` · ${photo.caption}` : ""}
          </div>
          <div className="font-mono-num text-white/60">
            {photo.uploaded_by_name || photo.uploaded_by || "—"} · {String(photo.uploaded_at ?? "").slice(0, 19)}
          </div>
        </div>
        </>
      )}
    </Dialog>
  );
}
