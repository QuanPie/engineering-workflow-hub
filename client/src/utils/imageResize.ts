export interface ResizedImagePayload {
  base64: string;
  mimeType: "image/jpeg";
  width: number;
  height: number;
}

const TARGET_MAX_BASE64_LEN = 260_000;

export async function resizeImageForAi(
  file: File,
  maxDim = 768,
  quality = 0.75,
): Promise<ResizedImagePayload> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("無法讀取圖片"));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法初始化 Canvas");
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    let base64 = dataUrl.split(",")[1] ?? "";
    if (base64.length > TARGET_MAX_BASE64_LEN) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.62);
      base64 = dataUrl.split(",")[1] ?? "";
    }
    return { base64, mimeType: "image/jpeg", width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
