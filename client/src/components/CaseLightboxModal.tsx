import type { EvidenceItem } from "../types";
import { EvidenceImage } from "./EvidenceImage";

interface CaseLightboxModalProps {
  photo: EvidenceItem | null;
  phaseLabel: Record<string, string>;
  onClose: () => void;
}

export function CaseLightboxModal({ photo, phaseLabel, onClose }: CaseLightboxModalProps) {
  if (!photo) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="relative max-w-4xl w-full flex flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉預覽"
          className="self-end h-9 px-3.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold"
        >
          關閉
        </button>
        <EvidenceImage
          evidenceId={photo.id}
          alt={photo.caption ?? photo.phase}
          className="max-h-[75vh] w-auto rounded-lg shadow-2xl object-contain bg-black"
        />
        <div className="text-center text-xs text-white/90 space-y-0.5">
          <div className="font-semibold">
            {phaseLabel[photo.phase] ?? photo.phase}
            {photo.caption ? ` · ${photo.caption}` : ""}
          </div>
          <div className="font-mono-num text-white/60">
            {photo.uploaded_by ?? "—"} · {String(photo.uploaded_at ?? "").slice(0, 19)}
          </div>
        </div>
      </div>
    </div>
  );
}
