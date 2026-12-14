import { useEffect, useState, type ImgHTMLAttributes } from "react";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { evidenceId: string };

export function EvidenceImage({ evidenceId, alt, ...props }: Props) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let objectUrl = "";
    const controller = new AbortController();
    const token = localStorage.getItem("eng_token");
    fetch(`/api/evidence/${encodeURIComponent(evidenceId)}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error("not_ok");
        return r.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => setSrc(""));
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [evidenceId]);

  if (!src) return <div className={props.className} aria-label={alt} />;
  return <img {...props} src={src} alt={alt} />;
}
