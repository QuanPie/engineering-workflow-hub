import type { BoardMetadata } from "../types";
import {
  extractJpegApp1ExifSegment,
  formatTaipeiDateTime,
  injectJpegApp1ExifSegment,
  parseExifDateTimeOriginal,
} from "./exif";

export type { BoardMetadata };

export const MAX_PHOTO_EDGE = 1920;

async function loadImageElement(src: Blob | File | string): Promise<{
  img: HTMLImageElement;
  revoke?: () => void;
}> {
  let url: string;
  let revoke: (() => void) | undefined;
  if (typeof src === "string") {
    url = src;
  } else {
    url = URL.createObjectURL(src);
    revoke = () => URL.revokeObjectURL(url);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve({ img, revoke });
    img.onerror = () => {
      revoke?.();
      reject(new Error("無法載入圖片"));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("圖片合成失敗"));
      },
      "image/jpeg",
      quality,
    );
  });
}

export async function prepareOriginalPhoto(file: File): Promise<{
  originalFile: File;
  previewUrl: string;
  capturedAt: string;
  capturedAtSource: "exif" | "upload";
}> {
  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const exifDt = parseExifDateTimeOriginal(rawBuffer);
  const app1 = extractJpegApp1ExifSegment(rawBuffer);
  const capturedAt = exifDt ?? formatTaipeiDateTime();
  const capturedAtSource: "exif" | "upload" = exifDt ? "exif" : "upload";

  try {
    const { img, revoke } = await loadImageElement(file);
    try {
      const srcW = img.naturalWidth || img.width || 1;
      const srcH = img.naturalHeight || img.height || 1;
      const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(srcW, srcH));
      const dstW = Math.max(1, Math.round(srcW * scale));
      const dstH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = dstW;
      canvas.height = dstH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no_ctx");
      ctx.drawImage(img, 0, 0, dstW, dstH);

      let blob = await canvasToBlob(canvas, 0.88);
      if (app1) {
        const jpegBytes = new Uint8Array(await blob.arrayBuffer());
        const withExif = injectJpegApp1ExifSegment(jpegBytes, app1);
        const safeCopy = new Uint8Array(withExif.byteLength);
        safeCopy.set(withExif);
        blob = new Blob([safeCopy], { type: "image/jpeg" });
      }
      const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
      const originalFile = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
      return {
        originalFile,
        previewUrl: URL.createObjectURL(originalFile),
        capturedAt,
        capturedAtSource,
      };
    } finally {
      revoke?.();
    }
  } catch {
    return {
      originalFile: file,
      previewUrl: URL.createObjectURL(file),
      capturedAt,
      capturedAtSource,
    };
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.trim() || "—";
  const lines: string[] = [];
  let current = "";
  for (const ch of clean) {
    if (ch === "\n") {
      lines.push(current);
      current = "";
      if (lines.length >= maxLines) return lines;
      continue;
    }
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length ? lines : ["—"];
}

/**
 * Renders a non-occluding high-contrast white engineering whiteboard table
 * appended BELOW the photo (0% of photo area covered), capped at 1920px max edge.
 */
export async function compositeWhiteboardPhoto(
  photoSource: Blob | File | string,
  meta: BoardMetadata,
): Promise<{ watermarkedFile: File; dataUrl: string }> {
  const { img, revoke } = await loadImageElement(photoSource);
  try {
    const rawW = Math.max(1, img.naturalWidth || img.width || 800);
    const rawH = Math.max(1, img.naturalHeight || img.height || 600);

    // Ensure enough width for crisp readable engineering table text
    const baseW = Math.max(640, rawW);
    const photoScaleToBase = baseW / rawW;
    const basePhotoH = Math.round(rawH * photoScaleToBase);

    const fontPx = Math.max(16, Math.round(baseW * 0.022));
    const headerH = Math.round(fontPx * 2.2);
    const rowH = Math.round(fontPx * 2.25);
    const summaryH = Math.round(fontPx * 3.6);
    const boardPad = Math.round(fontPx * 0.6);
    const baseBoardH = headerH + rowH * 2 + summaryH + boardPad;

    // Fit total (photo + appended board) inside MAX_PHOTO_EDGE
    const totalBaseH = basePhotoH + baseBoardH;
    const finalScale = Math.min(1, MAX_PHOTO_EDGE / Math.max(baseW, totalBaseH));

    const finalW = Math.max(1, Math.round(baseW * finalScale));
    const finalPhotoH = Math.max(1, Math.round(basePhotoH * finalScale));
    const finalBoardH = Math.max(1, Math.round(baseBoardH * finalScale));
    const finalTotalH = finalPhotoH + finalBoardH;

    const canvas = document.createElement("canvas");
    canvas.width = finalW;
    canvas.height = finalTotalH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法建立畫布");

    // 1. Clean photo (0% occluded)
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, finalW, finalTotalH);
    ctx.drawImage(img, 0, 0, finalW, finalPhotoH);

    // 2. Non-occluding white engineering table appended below
    const boardY = finalPhotoH;
    const fs = Math.max(11, Math.round(fontPx * finalScale));
    const hdrH = Math.round(headerH * finalScale);
    const rH = Math.round(rowH * finalScale);
    const padX = Math.max(8, Math.round(fs * 0.6));
    const fontFamily = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, boardY, finalW, finalBoardH);

    // Dark high-contrast header bar
    ctx.fillStyle = "#1E3A5F";
    ctx.fillRect(0, boardY, finalW, hdrH);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 ${Math.round(fs * 1.05)}px ${fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.fillText("工程現場電子小白板", padX, boardY + hdrH / 2);

    const srcBadge = meta.capturedAtSource === "exif" ? "EXIF 拍攝時間" : "上傳時間";
    ctx.font = `600 ${Math.round(fs * 0.85)}px ${fontFamily}`;
    const badgeW = ctx.measureText(srcBadge).width;
    ctx.fillText(srcBadge, finalW - padX - badgeW, boardY + hdrH / 2);

    // Grid lines
    const tableY = boardY + hdrH;
    const colMid = Math.round(finalW / 2);
    const labelColW = Math.max(58, Math.round(finalW * 0.14));
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = Math.max(1, Math.round(finalScale * 1.5));

    ctx.strokeRect(1, boardY + 1, finalW - 2, finalBoardH - 2);
    ctx.beginPath();
    ctx.moveTo(0, tableY + rH);
    ctx.lineTo(finalW, tableY + rH);
    ctx.moveTo(0, tableY + rH * 2);
    ctx.lineTo(finalW, tableY + rH * 2);
    ctx.moveTo(colMid, tableY);
    ctx.lineTo(colMid, tableY + rH * 2);
    ctx.moveTo(labelColW, tableY);
    ctx.lineTo(labelColW, finalBoardH + boardY);
    ctx.moveTo(colMid + labelColW, tableY);
    ctx.lineTo(colMid + labelColW, tableY + rH * 2);
    ctx.stroke();

    const drawCell = (x: number, y: number, w: number, h: number, label: string, value: string, locked: boolean) => {
      ctx.fillStyle = locked ? "#F1F5F9" : "#FFFFFF";
      ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
      ctx.fillStyle = "#1E293B";
      ctx.font = `700 ${Math.round(fs * 0.9)}px ${fontFamily}`;
      ctx.textBaseline = "middle";
      ctx.fillText(label, x + Math.max(6, Math.round(fs * 0.35)), y + h / 2);
      const valX = x + w + Math.max(6, Math.round(fs * 0.4));
      ctx.fillStyle = "#0F172A";
      ctx.font = `500 ${fs}px ${fontFamily}`;
      const displayVal = value.trim() || "—";
      const maxValW = Math.max(40, colMid - w - Math.round(fs * 0.8));
      let clipped = displayVal;
      while (clipped.length > 1 && ctx.measureText(clipped).width > maxValW) {
        clipped = clipped.slice(0, -1);
      }
      if (clipped !== displayVal && clipped.length > 1) clipped = `${clipped.slice(0, -1)}…`;
      ctx.fillText(clipped, valX, y + h / 2);
    };

    drawCell(0, tableY, labelColW, rH, "專案", meta.projectName, true);
    drawCell(colMid, tableY, labelColW, rH, "記錄人", meta.reporter, true);
    drawCell(0, tableY + rH, labelColW, rH, "位置", meta.location, false);
    drawCell(colMid, tableY + rH, labelColW, rH, "時間", meta.capturedAt, true);

    // Summary row spanning full width
    const sumY = tableY + rH * 2;
    const sumH = Math.max(24, finalBoardH - hdrH - rH * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(1, sumY + 1, labelColW - 2, sumH - 2);
    ctx.fillStyle = "#1E293B";
    ctx.font = `700 ${Math.round(fs * 0.9)}px ${fontFamily}`;
    ctx.fillText("說明", Math.max(6, Math.round(fs * 0.35)), sumY + Math.min(sumH / 2, fs * 1.3));

    ctx.fillStyle = "#0F172A";
    ctx.font = `500 ${fs}px ${fontFamily}`;
    const summaryMaxW = Math.max(80, finalW - labelColW - padX * 2);
    const lines = wrapTextLines(ctx, meta.summary, summaryMaxW, 2);
    const lineGap = Math.round(fs * 1.3);
    lines.forEach((line, idx) => {
      ctx.fillText(line, labelColW + padX, sumY + Math.round(fs * 1.05) + idx * lineGap);
    });

    const blob = await canvasToBlob(canvas, 0.9);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const watermarkedFile = new File([blob], `whiteboard_${Date.now()}.jpg`, { type: "image/jpeg" });
    return { watermarkedFile, dataUrl };
  } finally {
    revoke?.();
  }
}
