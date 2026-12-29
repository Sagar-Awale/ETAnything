import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseExifTimestamp, readPhotoTime } from "../src/exif.js";

/**
 * Build a minimal valid JPEG containing an APP1 EXIF segment with DateTimeOriginal.
 */
function buildTestJpegWithExif(dateTimeStr, { littleEndian = true } = {}) {
  const asciiBytes = Buffer.from(`${dateTimeStr}\0`, "ascii");

  // TIFF layout:
  // 0..7   : TIFF header (II/MM, 0x002A, offset to IFD0 = 8)
  // 8..25  : IFD0 (1 entry: ExifIFD pointer = 26, next IFD = 0) -> 2 + 12 + 4 = 18 bytes
  // 26..43 : ExifIFD (1 entry: DateTimeOriginal at offset 44, next IFD = 0) -> 18 bytes
  // 44..   : ASCII date string
  const tiff = Buffer.alloc(44 + asciiBytes.length);
  const writeU16 = (off, val) =>
    littleEndian ? tiff.writeUInt16LE(val, off) : tiff.writeUInt16BE(val, off);
  const writeU32 = (off, val) =>
    littleEndian ? tiff.writeUInt32LE(val, off) : tiff.writeUInt32BE(val, off);

  tiff.write(littleEndian ? "II" : "MM", 0, "ascii");
  writeU16(2, 0x002a);
  writeU32(4, 8);

  // IFD0 at 8
  writeU16(8, 1);
  writeU16(10, 0x8769); // ExifIFD pointer
  writeU16(12, 4); // LONG
  writeU32(14, 1);
  writeU32(18, 26); // ExifIFD offset
  writeU32(22, 0);

  // ExifIFD at 26
  writeU16(26, 1);
  writeU16(28, 0x9003); // DateTimeOriginal
  writeU16(30, 2); // ASCII
  writeU32(32, asciiBytes.length);
  writeU32(36, 44); // String offset
  writeU32(40, 0);

  asciiBytes.copy(tiff, 44);

  const exifHeader = Buffer.from("Exif\0\0", "ascii");
  const app1Length = 2 + exifHeader.length + tiff.length;
  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(app1Length, 2);

  return Buffer.concat([
    Buffer.from([0xff, 0xd8]), // SOI
    app1Header,
    exifHeader,
    tiff,
    Buffer.from([0xff, 0xd9]), // EOI
  ]);
}

test("parseExifTimestamp reads little-endian DateTimeOriginal", () => {
  const jpeg = buildTestJpegWithExif("2026:12:28 14:10:00", { littleEndian: true });
  const result = parseExifTimestamp(jpeg);

  assert.ok(result);
  assert.equal(result.tag, "DateTimeOriginal");
  assert.equal(result.raw, "2026:12:28 14:10:00");
  assert.equal(result.date.getFullYear(), 2026);
  assert.equal(result.date.getMonth(), 11);
  assert.equal(result.date.getDate(), 28);
  assert.equal(result.date.getHours(), 14);
  assert.equal(result.date.getMinutes(), 10);
  assert.equal(result.date.getSeconds(), 0);
});

test("parseExifTimestamp reads big-endian DateTimeOriginal", () => {
  const jpeg = buildTestJpegWithExif("2026:12:28 14:20:00", { littleEndian: false });
  const result = parseExifTimestamp(jpeg);

  assert.ok(result);
  assert.equal(result.date.getHours(), 14);
  assert.equal(result.date.getMinutes(), 20);
});

test("parseExifTimestamp returns null for non-JPEG buffers", () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(parseExifTimestamp(pngHeader), null);
});

test("readPhotoTime prefers EXIF and falls back to file.lastModified", async () => {
  const jpeg = buildTestJpegWithExif("2026:12:28 14:10:00");
  const exifFile = {
    lastModified: Date.UTC(2025, 0, 1),
    async arrayBuffer() {
      return jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength);
    },
  };

  const fromExif = await readPhotoTime(exifFile);
  assert.equal(fromExif.source, "exif");
  assert.equal(fromExif.date.getFullYear(), 2026);

  const plainFile = {
    lastModified: Date.UTC(2026, 5, 15, 9, 30, 0),
    async arrayBuffer() {
      return new Uint8Array([1, 2, 3, 4]).buffer;
    },
  };

  const fromFile = await readPhotoTime(plainFile);
  assert.equal(fromFile.source, "file");
  assert.equal(fromFile.date.getTime(), Date.UTC(2026, 5, 15, 9, 30, 0));
});

test("bundled sample progress bar photos have EXIF timestamps 10 minutes apart", async () => {
  const [buf40, buf50] = await Promise.all([
    readFile(new URL("../samples/progress-40.jpg", import.meta.url)),
    readFile(new URL("../samples/progress-50.jpg", import.meta.url)),
  ]);

  const exif40 = parseExifTimestamp(buf40);
  const exif50 = parseExifTimestamp(buf50);

  assert.ok(exif40, "progress-40.jpg should contain an EXIF timestamp");
  assert.ok(exif50, "progress-50.jpg should contain an EXIF timestamp");
  assert.equal(
    exif50.date.getTime() - exif40.date.getTime(),
    10 * 60 * 1000
  );
});
