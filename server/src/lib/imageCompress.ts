import sharp from "sharp";

export const AI_IMAGE_MAX_DIM = 768;
export const AI_IMAGE_JPEG_QUALITY = 75;
const TINY_SKIP_BYTES = 120 * 1024;

export interface CompressedAiImage {
  base64: string;
  mimeType: string;
  bytes: number;
}

export async function compressImageForAi(
  buf: Buffer,
  detectedMime: string,
): Promise<CompressedAiImage> {
  const compressed = await sharp(buf)
    .rotate()
    .resize({
      width: AI_IMAGE_MAX_DIM,
      height: AI_IMAGE_MAX_DIM,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: AI_IMAGE_JPEG_QUALITY, mozjpeg: true })
    .toBuffer();

  if (buf.length <= TINY_SKIP_BYTES && compressed.length >= buf.length) {
    return {
      base64: buf.toString("base64"),
      mimeType: detectedMime,
      bytes: buf.length,
    };
  }

  return {
    base64: compressed.toString("base64"),
    mimeType: "image/jpeg",
    bytes: compressed.length,
  };
}
