const EXIF_DATETIME_RE = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/;

function normalizeExifDateTime(raw: string): string | null {
  const m = raw.trim().match(EXIF_DATETIME_RE);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
}

export function formatTaipeiDateTime(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function readAscii(bytes: Uint8Array, offset: number, count: number): string {
  if (offset < 0 || count <= 0 || offset + count > bytes.length) return "";
  let end = offset + count;
  while (end > offset && bytes[end - 1] === 0) end -= 1;
  let out = "";
  for (let i = offset; i < end; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

function scanIfd(
  view: DataView,
  bytes: Uint8Array,
  tiffStart: number,
  ifdOffset: number,
  le: boolean,
): { exifPointer: number | null; dateTime: string | null; dateTimeOriginal: string | null; dateTimeDigitized: string | null } {
  const dirPos = tiffStart + ifdOffset;
  if (dirPos < tiffStart || dirPos + 2 > bytes.length) {
    return { exifPointer: null, dateTime: null, dateTimeOriginal: null, dateTimeDigitized: null };
  }
  const entryCount = Math.min(view.getUint16(dirPos, le), 512);
  let exifPointer: number | null = null;
  let dateTime: string | null = null;
  let dateTimeOriginal: string | null = null;
  let dateTimeDigitized: string | null = null;

  for (let i = 0; i < entryCount; i += 1) {
    const entryPos = dirPos + 2 + i * 12;
    if (entryPos + 12 > bytes.length) break;
    const tag = view.getUint16(entryPos, le);
    const type = view.getUint16(entryPos + 2, le);
    const count = view.getUint32(entryPos + 4, le);
    if (tag === 0x8769 && type === 4 && count >= 1) {
      exifPointer = view.getUint32(entryPos + 8, le);
    } else if (type === 2 && count >= 19 && count <= 64) {
      const valOffset = count <= 4 ? entryPos + 8 : tiffStart + view.getUint32(entryPos + 8, le);
      const parsed = normalizeExifDateTime(readAscii(bytes, valOffset, count));
      if (!parsed) continue;
      if (tag === 0x9003) dateTimeOriginal = parsed;
      else if (tag === 0x9004) dateTimeDigitized = parsed;
      else if (tag === 0x0132) dateTime = parsed;
    }
  }
  return { exifPointer, dateTime, dateTimeOriginal, dateTimeDigitized };
}

export function extractJpegApp1ExifSegment(bytes: Uint8Array): Uint8Array | null {
  try {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      const markerStart = pos;
      if (bytes[pos] !== 0xff) {
        pos += 1;
        continue;
      }
      while (pos < bytes.length && bytes[pos] === 0xff) pos += 1;
      if (pos >= bytes.length) break;
      const marker = bytes[pos];
      pos += 1;
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (pos + 2 > bytes.length) break;
      const segLen = view.getUint16(pos, false);
      if (segLen < 2 || pos + segLen > bytes.length) break;
      if (marker === 0xe1 && segLen >= 16 && readAscii(bytes, pos + 2, 6) === "Exif") {
        if (bytes[pos + 6] === 0 && bytes[pos + 7] === 0) {
          return bytes.slice(markerStart, pos + segLen);
        }
      }
      pos += segLen;
    }
    return null;
  } catch {
    return null;
  }
}

export function injectJpegApp1ExifSegment(jpegBytes: Uint8Array, app1: Uint8Array): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) return jpegBytes;
  if (app1.length < 16 || app1[0] !== 0xff || app1[1] !== 0xe1) return jpegBytes;
  const out = new Uint8Array(jpegBytes.length + app1.length);
  out.set(jpegBytes.subarray(0, 2), 0);
  out.set(app1, 2);
  out.set(jpegBytes.subarray(2), 2 + app1.length);
  return out;
}

export function parseExifDateTimeOriginal(bytes: Uint8Array): string | null {
  try {
    const app1 = extractJpegApp1ExifSegment(bytes);
    if (!app1 || app1.length < 18) return null;
    const tiffStart = 10;
    const view = new DataView(app1.buffer, app1.byteOffset, app1.byteLength);
    const endian = readAscii(app1, tiffStart, 2);
    if (endian !== "II" && endian !== "MM") return null;
    const le = endian === "II";
    if (view.getUint16(tiffStart + 2, le) !== 0x002a) return null;
    const ifd0Offset = view.getUint32(tiffStart + 4, le);
    const ifd0 = scanIfd(view, app1, tiffStart, ifd0Offset, le);
    if (ifd0.exifPointer !== null) {
      const exifIfd = scanIfd(view, app1, tiffStart, ifd0.exifPointer, le);
      if (exifIfd.dateTimeOriginal) return exifIfd.dateTimeOriginal;
      if (exifIfd.dateTimeDigitized) return exifIfd.dateTimeDigitized;
    }
    return ifd0.dateTime;
  } catch {
    return null;
  }
}
