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

function readAsciiString(buf: Buffer, offset: number, count: number): string {
  if (offset < 0 || count <= 0 || offset + count > buf.length) return "";
  let end = offset + count;
  while (end > offset && buf[end - 1] === 0) end -= 1;
  return buf.subarray(offset, end).toString("ascii");
}

function scanIfd(
  buf: Buffer,
  tiffStart: number,
  ifdOffset: number,
  le: boolean,
): { exifPointer: number | null; dateTime: string | null; dateTimeOriginal: string | null; dateTimeDigitized: string | null } {
  const readU16 = (pos: number) => (le ? buf.readUInt16LE(pos) : buf.readUInt16BE(pos));
  const readU32 = (pos: number) => (le ? buf.readUInt32LE(pos) : buf.readUInt32BE(pos));

  const dirPos = tiffStart + ifdOffset;
  if (dirPos < tiffStart || dirPos + 2 > buf.length) {
    return { exifPointer: null, dateTime: null, dateTimeOriginal: null, dateTimeDigitized: null };
  }
  const entryCount = Math.min(readU16(dirPos), 512);
  let exifPointer: number | null = null;
  let dateTime: string | null = null;
  let dateTimeOriginal: string | null = null;
  let dateTimeDigitized: string | null = null;

  for (let i = 0; i < entryCount; i += 1) {
    const entryPos = dirPos + 2 + i * 12;
    if (entryPos + 12 > buf.length) break;
    const tag = readU16(entryPos);
    const type = readU16(entryPos + 2);
    const count = readU32(entryPos + 4);

    if (tag === 0x8769 && type === 4 && count >= 1) {
      exifPointer = readU32(entryPos + 8);
    } else if (type === 2 && count >= 19 && count <= 64) {
      const valueOffset = count <= 4 ? entryPos + 8 : tiffStart + readU32(entryPos + 8);
      const parsed = normalizeExifDateTime(readAsciiString(buf, valueOffset, count));
      if (!parsed) continue;
      if (tag === 0x9003) dateTimeOriginal = parsed;
      else if (tag === 0x9004) dateTimeDigitized = parsed;
      else if (tag === 0x0132) dateTime = parsed;
    }
  }

  return { exifPointer, dateTime, dateTimeOriginal, dateTimeDigitized };
}

export function parseExifDateTimeOriginal(buf: Buffer): string | null {
  try {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let pos = 2;
    while (pos + 4 <= buf.length) {
      if (buf[pos] !== 0xff) {
        pos += 1;
        continue;
      }
      while (pos < buf.length && buf[pos] === 0xff) pos += 1;
      if (pos >= buf.length) break;
      const marker = buf[pos];
      pos += 1;
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (pos + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(pos);
      if (segLen < 2 || pos + segLen > buf.length) break;
      const payloadStart = pos + 2;
      if (marker === 0xe1 && segLen >= 16 && buf.subarray(payloadStart, payloadStart + 6).toString("ascii") === "Exif\0\0") {
        const tiffStart = payloadStart + 6;
        if (tiffStart + 8 > buf.length) return null;
        const endian = buf.subarray(tiffStart, tiffStart + 2).toString("ascii");
        if (endian !== "II" && endian !== "MM") return null;
        const le = endian === "II";
        const magic = le ? buf.readUInt16LE(tiffStart + 2) : buf.readUInt16BE(tiffStart + 2);
        if (magic !== 0x002a) return null;
        const ifd0Offset = le ? buf.readUInt32LE(tiffStart + 4) : buf.readUInt32BE(tiffStart + 4);
        const ifd0 = scanIfd(buf, tiffStart, ifd0Offset, le);
        if (ifd0.exifPointer !== null) {
          const exifIfd = scanIfd(buf, tiffStart, ifd0.exifPointer, le);
          if (exifIfd.dateTimeOriginal) return exifIfd.dateTimeOriginal;
          if (exifIfd.dateTimeDigitized) return exifIfd.dateTimeDigitized;
        }
        return ifd0.dateTime;
      }
      pos += segLen;
    }
    return null;
  } catch {
    return null;
  }
}

export function readImageDimensions(buf: Buffer): { width: number; height: number } | null {
  try {
    // PNG
    if (
      buf.length >= 24 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a &&
      buf.subarray(12, 16).toString("ascii") === "IHDR"
    ) {
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    // GIF (require GIF trailer 0x3b so ASCII polyglot payloads are not misread as dimensions)
    if (buf.length >= 14 && buf[buf.length - 1] === 0x3b) {
      const sig = buf.subarray(0, 6).toString("ascii");
      if (sig === "GIF87a" || sig === "GIF89a") {
        const width = buf.readUInt16LE(6);
        const height = buf.readUInt16LE(8);
        return width > 0 && height > 0 ? { width, height } : null;
      }
    }

    // WebP
    if (
      buf.length >= 30 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      const chunk = buf.subarray(12, 16).toString("ascii");
      if (chunk === "VP8X" && buf.length >= 30) {
        const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (chunk === "VP8 " && buf.length >= 30) {
        const width = buf.readUInt16LE(26) & 0x3fff;
        const height = buf.readUInt16LE(28) & 0x3fff;
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (chunk === "VP8L" && buf.length >= 25) {
        const bits = buf.readUInt32LE(21);
        const width = (bits & 0x3fff) + 1;
        const height = ((bits >> 14) & 0x3fff) + 1;
        return width > 0 && height > 0 ? { width, height } : null;
      }
      return null;
    }

    // JPEG
    if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let pos = 2;
      while (pos + 4 <= buf.length) {
        if (buf[pos] !== 0xff) {
          pos += 1;
          continue;
        }
        while (pos < buf.length && buf[pos] === 0xff) pos += 1;
        if (pos >= buf.length) break;
        const marker = buf[pos];
        pos += 1;
        if (marker === 0xda || marker === 0xd9) break;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (pos + 2 > buf.length) break;
        const segLen = buf.readUInt16BE(pos);
        if (segLen < 2 || pos + segLen > buf.length) break;
        const isSof =
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2 ||
          marker === 0xc3 ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf);
        if (isSof && segLen >= 7 && pos + 7 <= buf.length) {
          const height = buf.readUInt16BE(pos + 3);
          const width = buf.readUInt16BE(pos + 5);
          return width > 0 && height > 0 ? { width, height } : null;
        }
        pos += segLen;
      }
    }
    return null;
  } catch {
    return null;
  }
}
