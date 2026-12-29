/**
 * Minimal, dependency-free JPEG EXIF timestamp reader.
 *
 * Reads DateTimeOriginal (0x9003), DateTimeDigitized (0x9004), or DateTime (0x0132)
 * from a JPEG APP1 EXIF segment on-device. Falls back to File.lastModified when
 * called via readPhotoTime(file).
 */

const TAG_DATE_TIME = 0x0132;
const TAG_EXIF_IFD_POINTER = 0x8769;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_DATE_TIME_DIGITIZED = 0x9004;
const TAG_OFFSET_TIME = 0x9010;
const TAG_OFFSET_TIME_ORIGINAL = 0x9011;

function readAscii(view, offset, length) {
  if (offset < 0 || length <= 0 || offset + length > view.byteLength) {
    return null;
  }
  let out = "";
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function parseExifDateString(raw, offsetStr) {
  if (!raw) return null;
  const match = raw.match(
    /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/
  );
  if (!match) return null;

  const [, y, mo, d, h, mi, s] = match;
  if (offsetStr && /^[+-]\d{2}:\d{2}$/.test(offsetStr)) {
    const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${offsetStr}`;
    const parsed = new Date(iso);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }

  const parsed = new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s)
  );
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function readIfdEntries(view, tiffStart, ifdOffset, littleEndian) {
  const start = tiffStart + ifdOffset;
  if (start < tiffStart || start + 2 > view.byteLength) {
    return new Map();
  }

  const count = view.getUint16(start, littleEndian);
  const entries = new Map();

  for (let i = 0; i < count; i++) {
    const entryOffset = start + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;

    const tag = view.getUint16(entryOffset, littleEndian);
    const type = view.getUint16(entryOffset + 2, littleEndian);
    const valueCount = view.getUint32(entryOffset + 4, littleEndian);
    const valueOffsetField = entryOffset + 8;

    if (type === 2 && valueCount > 0) {
      // ASCII string: stored inline if <= 4 bytes, otherwise offset from tiffStart.
      const dataOffset =
        valueCount <= 4
          ? valueOffsetField
          : tiffStart + view.getUint32(valueOffsetField, littleEndian);
      const str = readAscii(view, dataOffset, valueCount);
      if (str !== null) {
        entries.set(tag, str);
      }
    } else if (type === 4 && valueCount === 1) {
      // LONG (uint32), used for ExifIFD pointer.
      entries.set(tag, view.getUint32(valueOffsetField, littleEndian));
    }
  }

  return entries;
}

/**
 * Parse a timestamp from a JPEG's EXIF header.
 *
 * @param {ArrayBuffer | Uint8Array} buffer
 * @returns {{ date: Date, raw: string, tag: string } | null}
 */
export function parseExifTimestamp(buffer) {
  if (!buffer) return null;
  const bytes =
    buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 12) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Must start with JPEG SOI marker (0xFFD8).
  if (view.getUint16(0, false) !== 0xffd8) {
    return null;
  }

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;

    // Skip any padding 0xFF bytes.
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) {
      offset++;
    }
    if (offset >= view.byteLength) break;

    const marker = view.getUint8(offset);
    offset++;

    // Start of Scan (0xDA) or End of Image (0xD9): metadata is over.
    if (marker === 0xda || marker === 0xd9) break;

    if (offset + 2 > view.byteLength) break;
    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > view.byteLength) break;

    // APP1 marker (0xE1) with "Exif\0\0" header.
    if (
      marker === 0xe1 &&
      segmentLength >= 16 &&
      readAscii(view, offset + 2, 6) === "Exif"
    ) {
      const tiffStart = offset + 8;
      if (tiffStart + 8 > view.byteLength) return null;

      const byteOrder = view.getUint16(tiffStart, false);
      if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return null;
      const littleEndian = byteOrder === 0x4949;

      if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return null;

      const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
      const ifd0 = readIfdEntries(view, tiffStart, ifd0Offset, littleEndian);

      let exifIfd = new Map();
      const exifPointer = ifd0.get(TAG_EXIF_IFD_POINTER);
      if (typeof exifPointer === "number") {
        exifIfd = readIfdEntries(view, tiffStart, exifPointer, littleEndian);
      }

      const candidates = [
        {
          tag: "DateTimeOriginal",
          raw: exifIfd.get(TAG_DATE_TIME_ORIGINAL),
          tz: exifIfd.get(TAG_OFFSET_TIME_ORIGINAL) || exifIfd.get(TAG_OFFSET_TIME),
        },
        {
          tag: "DateTimeDigitized",
          raw: exifIfd.get(TAG_DATE_TIME_DIGITIZED),
          tz: exifIfd.get(TAG_OFFSET_TIME),
        },
        {
          tag: "DateTime",
          raw: ifd0.get(TAG_DATE_TIME),
          tz: exifIfd.get(TAG_OFFSET_TIME),
        },
      ];

      for (const candidate of candidates) {
        if (typeof candidate.raw === "string") {
          const date = parseExifDateString(candidate.raw, candidate.tz);
          if (date) {
            return { date, raw: candidate.raw, tag: candidate.tag };
          }
        }
      }

      return null;
    }

    offset += segmentLength;
  }

  return null;
}

/**
 * Read a photo's timestamp from a File (EXIF first, then File.lastModified).
 *
 * @param {File} file
 * @returns {Promise<{ date: Date | null, source: "exif" | "file" | "none", raw?: string }>}
 */
export async function readPhotoTime(file) {
  if (!file) {
    return { date: null, source: "none" };
  }

  try {
    // Only need the first 128 KB to locate JPEG EXIF headers.
    const head = typeof file.slice === "function" ? file.slice(0, 131072) : file;
    const buffer = await head.arrayBuffer();
    const exif = parseExifTimestamp(buffer);
    if (exif) {
      return { date: exif.date, source: "exif", raw: exif.raw };
    }
  } catch {
    // Fall through to File.lastModified.
  }

  if (typeof file.lastModified === "number" && file.lastModified > 0) {
    const date = new Date(file.lastModified);
    if (Number.isFinite(date.getTime())) {
      return { date, source: "file" };
    }
  }

  return { date: null, source: "none" };
}
